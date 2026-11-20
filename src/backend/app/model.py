from dataclasses import dataclass, replace

import numpy as np
import time
import hashlib
import json
import os
import threading
import logging

from pathlib import Path
from .config import DEFAULT_K, IMG_H, IMG_W, PIXEL_SCALE, CACHE_DIR, RESAMPLE
from .linalg.pca import choose_k, fit_pca, nearest, project, project_matrix, validate_k
from . import dataset as ds

CACHE_FORMAT_VERSION = 2

log = logging.getLogger(__name__)

#UPDATE_IN_PROGRESS
class UpdateInProgressError(Exception):  
    pass

#MODEL_NOT_READY
class ModelNotReadyError(Exception):      
    pass

@dataclass(frozen=True)
class Model:
    mu: np.ndarray
    U_k: np.ndarray
    sigma: np.ndarray
    Z: np.ndarray
    labels: tuple
    paths: tuple
    k: int
    img_h: int = IMG_H
    img_w: int = IMG_W
    pixel_scale: float = PIXEL_SCALE
    version: int = 1
    build_time_s: float = 0.0

    @property
    def n_components(self):
        return len(self.sigma)

def _kunci(arr):
    arr = np.ascontiguousarray(arr)
    arr.flags.writeable = False
    return arr


def build_model(X, labels, k=None, target=None, paths=None, version=1, on_phase=None):
    notify = on_phase or (lambda _: None)
    t0 = time.perf_counter()
    X = np.asarray(X, dtype=np.float64)
    if X.ndim != 2:
        raise ValueError("X harus matriks 2D (d x N).")
    N = X.shape[1]
    if len(labels) != N:
        raise ValueError(f"Jumlah label ({len(labels)}) tidak sama dengan jumlah citra ({N}).")
    if paths is None:
        paths = [""] * N
    elif len(paths) != N:
        raise ValueError(f"Jumlah path ({len(paths)}) tidak sama dengan jumlah citra ({N}).")
    if k is not None and target is not None:
        raise ValueError("Pilih salah satu: k atau target, jangan dua-duanya.")
    notify("menghitung SVD")
    mu, U, sigma = fit_pca(X)
    r = len(sigma)
    if k is not None:
        k = validate_k(k, r)
    elif target is not None:
        k = choose_k(sigma, target)
    else:
        k = min(DEFAULT_K, r)

    U_k = U[:, :k].copy()
    notify("memproyeksikan")
    Z = project_matrix(X, mu, U_k)
    return Model(
        mu=_kunci(mu),
        U_k=_kunci(U_k),
        sigma=_kunci(sigma),
        Z=_kunci(Z),
        labels=tuple(labels),
        paths=tuple(paths),
        k=k,
        version=version,
        build_time_s=time.perf_counter() - t0,
    )


def recognize(model, x):
    x = np.asarray(x, dtype=np.float64)
    if x.shape != model.mu.shape:
        raise ValueError(f"Ukuran vektor citra {x.shape} tidak sesuai model {model.mu.shape}.")
    c = project(x, model.mu, model.U_k)
    return nearest(c, model.Z, model.labels)

def save_model(model, path, fingerprint):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    try:
        with open(tmp, "wb") as f:
            np.savez_compressed(
                f,
                mu = model.mu,
                U_k = model.U_k,
                sigma = model.sigma,
                Z = model.Z,
                labels = np.array(model.labels, dtype=str),
                paths = np.array(model.paths, dtype=str),
                k = np.array(model.k),
                version = np.array(model.version),
                img_h = np.array(model.img_h),
                img_w = np.array(model.img_w),
                pixel_scale = np.array(model.pixel_scale),
                build_time_s = np.array(model.build_time_s),
                format_version = np.array(CACHE_FORMAT_VERSION),
                fingerprint = np.array(fingerprint),
            )
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        tmp.unlink(missing_ok = True)
        raise

def load_model(path, expected_fingerprint):
    path = Path(path)
    if not path.exists():
        return None
    try:
        with np.load(path, allow_pickle = False) as d:
            if int(d["format_version"]) != CACHE_FORMAT_VERSION:
                return None
            if str(d["fingerprint"]) != expected_fingerprint:
                return None
            return Model(
                mu = _kunci(d["mu"]),
                U_k = _kunci(d["U_k"]),
                sigma = _kunci(d["sigma"]),
                Z = _kunci(d["Z"]),
                labels = tuple(d["labels"].tolist()),
                paths = tuple(d["paths"].tolist()),
                k = int(d["k"]),
                img_h = int(d["img_h"]),
                img_w = int(d["img_w"]),
                pixel_scale = float(d["pixel_scale"]),
                version = int(d["version"]),
                build_time_s = float(d["build_time_s"]),
            )
    except Exception:
        return None

def dataset_fingerprint(files, data_root):
    data_root = Path(data_root)
    entries = []
    for f in files:
        f = Path(f)
        st = f.stat()
        rel = f.relative_to(data_root).as_posix()
        entries.append([rel, st.st_size, st.st_mtime_ns])
    entries.sort()
    payload = {
        "format": CACHE_FORMAT_VERSION,
        "img_h": IMG_H,
        "img_w": IMG_W,
        "pixel_scale": PIXEL_SCALE,
        "resample": int(RESAMPLE),
        "files": entries,
    }
    blob = json.dumps(payload, sort_keys=True).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()

def decide(distance, threshold):
    if threshold is not None and distance > threshold:
        return "unknown"
    return "recognized"

class ModelStore:
    def __init__(self, k = DEFAULT_K, cache_path=None):
        self._k = k
        self._cache_path = Path(cache_path) if cache_path else CACHE_DIR/"model.npz"
        self._lock = threading.Lock()
        self._model = None
        self._state = "empty"
        self._phase = None
        self._message = None
        self._thread = None

    def get_model(self):
        return self._model

    def require_model(self):
        m = self._model
        if m is None:
            raise ModelNotReadyError("Model belum siap digunakan." if self._state != "error" else "Model gagal dibangun. Periksa dataset dan konfigurasi.")
        return m

    def status(self):
        with self._lock:
            m = self._model
            return{
                "state": self._state,
                "phase": self._phase,
                "version": m.version if m else None,
                "k": m.k if m else None,
                "n_components": m.n_components if m else None,
                "build_time_s": m.build_time_s if m else None,
                "n_images": len(m.labels) if m else 0,
                "n_subjects": len(set(m.labels)) if m else 0,
                "message": self._message,
            }

    def initialize(self):
        ds.cleanup_temp()
        self._reserve()
        self._launch([], use_cache=True)

    def request_update(self, added_files):
        self._reserve()
        self._launch(added_files, use_cache=False)

    def add_and_update(self, mode, subject, files):
        prev = self._reserve()
        try:
            added = ds.add_images(mode, subject, files)
        except BaseException:
            self._release(prev)
            raise
        self._launch(added, use_cache=False)
        return {"state": "training", "added": len(added), "subject": subject}

    def remove_and_update(self, subject):
        prev = self._reserve()
        try:
            trash, n = ds.remove_subject(subject)
        except BaseException:
            self._release(prev)
            raise
        self._launch([], use_cache=False, trash=trash)
        return {"state": "training", "removed": n, "subject": subject}

    def wait(self, timeout=None):
        t = self._thread
        if t is not None:
            t.join(timeout)

    def _reserve(self):
        with self._lock:
            if self._state == "training":
                raise UpdateInProgressError("Pembaruan model sedang berjalan. Coba lagi setelah selesai.")
            prev = (self._state, self._phase, self._message)
            self._state, self._phase, self._message = "training", "memuat citra", None
            return prev

    def _release(self, prev):
        with self._lock:
            self._state, self._phase, self._message = prev
    
    def _launch(self, added, use_cache, trash=None):
        t = threading.Thread(target=self._run, args=(list(added), use_cache, trash), name="model-retrain", daemon=True)
        self._thread = t
        t.start()

    def _set_phase(self, phase):
        with self._lock:
            self._phase = phase

    @staticmethod
    def _cek_k_konfigurasi(k):
        if isinstance(k, bool) or not isinstance(k, (int, np.integer)) or k < 1:
            raise ValueError(
                f"Nilai k di konfigurasi tidak valid: {k!r}. Harus bilangan bulat >= 1."
            )
        return int(k)

    def _run(self, added, use_cache, trash=None):
        try:
            k = self._cek_k_konfigurasi(self._k)
            files = ds.collect_training_files()
            if not files and trash is not None:
                raise ValueError("Dataset tidak boleh kosong setelah penghapusan.")
            if not files:
                with self._lock:
                    self._state, self._phase = "empty", None
                    self._message = "Dataset training kosong."
                return

            fp = dataset_fingerprint(files, ds.DATA_DIR)
            if use_cache:
                cached = load_model(self._cache_path, fp)
                if cached is not None and cached.k == k:
                    self._publish(cached)
                    return

            t0 = time.perf_counter()
            self._set_phase("memuat citra")
            X, labels, paths = ds.load_files(files)
            old = self._model
            model = build_model(X, labels, k = k, paths = paths, version = old.version+1 if old else 1, on_phase = self._set_phase)
            model = replace(model, build_time_s = time.perf_counter() - t0)

            try:
                save_model(model, self._cache_path, fp)
            except Exception:
                log.warning("Gagal menyimpan cache model", exc_info = True)
            if trash is not None:
                ds.purge_removed(trash)
            self._publish(model)
        except Exception as e:
            log.exception("Pembangunan/pembaruan model gagal")
            ds.rollback_added(added)
            if trash is not None:
                ds.restore_removed(trash)
            msg = str(e) if isinstance(e, ValueError) else "Terjadi kesalahan saat membangun model."
            with self._lock:
                self._state, self._phase = "error", None
                self._message = f"Pembaruan model gagal: {msg}"

    def _publish(self, model):
        with self._lock:
            self._model = model
            self._state, self._phase, self._message = "ready", None, None
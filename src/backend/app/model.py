from dataclasses import dataclass

import numpy as np
import time
import hashlib
import json
import os
from pathlib import Path

from .config import DEFAULT_K, IMG_H, IMG_W, PIXEL_SCALE, TRAIN_DIR
from .linalg.pca import choose_k, fit_pca, nearest, project, project_matrix, validate_k
from .preprocessing import load_dataset

CACHE_FORMAT_VERSION = 1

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


def build_model(X, labels, k=None, target=None, paths=None, version=1):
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

    mu, U, sigma = fit_pca(X)
    r = len(sigma)
    if k is not None:
        k = validate_k(k, r)
    elif target is not None:
        k = choose_k(sigma, target)
    else:
        k = min(DEFAULT_K, r)

    U_k = U[:, :k].copy()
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


def build_model_from_folder(folder=TRAIN_DIR, k=None, target=None, version=1):
    X, labels, paths = load_dataset(folder)
    return build_model(X, labels, k=k, target=target, paths=paths, version=version)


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
        "files": entries,
    }
    blob = json.dumps(payload, sort_keys=True).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()


import io
import logging
import os
import re
import shutil
import tempfile
import time
import numpy as np

from pathlib import Path
from PIL import Image

from .config import ADDED_DIR, ALLOWED_EXT, TRAIN_DIR
from .preprocessing import ImageLoadError, load_image

log = logging.getLogger(__name__)

DATA_DIR = TRAIN_DIR.parent
SUBJECT_RE = re.compile(r"[A-Za-z0-9_-]{1,32}")
FORMAT_EXT = {"JPEG": ".jpg", "MPO": ".jpg", "PNG": ".png"}


class DatasetError(Exception):
    pass

#INVALID_IMAGE
class InvalidImageError(DatasetError):
    def __init__(self, message, filenames=None):
        super().__init__(message)
        self.filenames = list(filenames or [])

#INVALID_SUBJECT
class InvalidSubjectError(DatasetError):
    pass

#SUBJECT_NOT_FOUND
class SubjectNotFoundError(DatasetError):
    pass

#SUBJECT_EXISTS
class SubjectExistsError(DatasetError):
    pass

def _is_image(p):
    return p.is_file() and p.suffix.lower() in ALLOWED_EXT

def _rel(path):
    return Path(path).relative_to(DATA_DIR).as_posix()

def _label_of(path):
    path = Path(path)
    if ADDED_DIR in path.parents:
        return path.relative_to(ADDED_DIR).parts[0]
    rel = path.relative_to(TRAIN_DIR)
    if len(rel.parts) > 1:
        return rel.parts[0]
    return path.stem.split("_")[0]

def _safe_name(name):
    return os.path.basename(str(name))[:80]

def list_subjects():
    groups = {}
    for p in collect_training_files():
        groups.setdefault(_label_of(p), []).append(_rel(p))
    return [{"id": s, "n_images": len(v), "images": v} for s, v in sorted(groups.items())]

def collect_training_files():
    files = []
    if TRAIN_DIR.is_dir():
        files += [p for p in TRAIN_DIR.rglob("*") if _is_image(p)]
    if ADDED_DIR.is_dir():
        files += [p for p in ADDED_DIR.rglob("*") if _is_image(p) and p.parent != ADDED_DIR]
    return sorted(files, key = _rel)

def load_files(files):
    cols, labels, paths = [], [], []
    for p in files:
        try:
            cols.append(load_image(p))
        except ImageLoadError as e:
            log.warning("Lewati %s: %s", p, e)
            continue
        labels.append(_label_of(p))
        paths.append(_rel(p))
    if not cols:
        raise ValueError("Tidak ada citra training yang dapat dibaca.")
    return np.column_stack(cols), labels, paths

def read_upload(data):
    if not data:
        raise InvalidImageError("Berkas kosong.")
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = img.format
        if fmt not in FORMAT_EXT:
            raise InvalidImageError(f"Format {fmt} tidak didukung, gunakan PNG atau JPEG.")
        x = load_image(data)
    except InvalidImageError:
        raise
    except Exception as e:
        log.debug("Unggahan ditolak: %s", e)
        raise InvalidImageError("Berkas tidak dapat dibaca sebagai gambar PNG/JPEG.") from e
    return x, FORMAT_EXT[fmt]

def validate_upload(data):
    return read_upload(data)[1]

def add_images(mode, subject, files):
    if mode not in ("new", "existing"):
        raise ValueError("mode harus 'new' atau 'existing'.")
    if not isinstance(subject, str) or not SUBJECT_RE.fullmatch(subject):
        raise InvalidSubjectError("Nama subjek tidak valid: gunakan 1-32 karakter huruf, angka, '_' atau '-'.")
    if not files:
        raise InvalidImageError("Tidak ada berkas yang diunggah.")

    ids = [s["id"] for s in list_subjects()]
    if mode == "existing" and subject not in ids:
        raise SubjectNotFoundError(f"Subjek '{subject}' tidak ditemukan.")
    if mode == "new" and subject.lower() in (i.lower() for i in ids):
        raise SubjectExistsError(f"Subjek '{subject}' sudah ada.")

    ok, bad = [], []
    for name, data in files:
        try:
            ok.append((data, validate_upload(data)))
        except InvalidImageError:
            bad.append(_safe_name(name))
    if bad:
        raise InvalidImageError(f"Berkas tidak valid: {', '.join(bad)}. Tidak ada berkas yang disimpan.", bad)

    DATA_DIR.mkdir(parents = True, exist_ok = True)
    ADDED_DIR.mkdir(parents = True, exist_ok = True)
    dest = ADDED_DIR / subject
    created_dir = not dest.exists()
    tmp = Path(tempfile.mkdtemp(prefix=".upload_", dir=DATA_DIR))
    written = []
    try:
        stamp = time.time_ns()
        staged = []
        for n, (data, ext) in enumerate(ok):
            f = tmp/f"{subject}_{stamp}_{n}{ext}"
            f.write_bytes(data)
            staged.append(f)
        try:
            dest.mkdir(exist_ok = (mode == "existing"))
        except FileExistsError:
            created_dir = False
            raise SubjectExistsError(f"Subjek '{subject}' sudah ada.")
        for f in staged:
            final = dest/f.name
            os.replace(f, final)
            written.append(final)
    except BaseException:
        rollback_added(written)
        if created_dir:
            try:
                dest.rmdir()
            except OSError:
                pass
        raise
    finally: 
        shutil.rmtree(tmp, ignore_errors=True)
    return written

def rollback_added(files):
    folders = {Path(f).parent for f in files}
    for f in files:
        Path(f).unlink(missing_ok=True)
    for d in folders:
        if d.parent == ADDED_DIR:
            try:
                d.rmdir()
            except OSError:
                pass

def remove_subject(subject):
    """Pindahkan foto tambahan milik subjek ke folder sampah sementara.

    Foto bawaan dataset (train) tidak pernah disentuh. Return (trash, n):
    folder sampah untuk dipulihkan/dibuang setelah retrain, dan jumlah foto.
    """
    if not isinstance(subject, str) or not SUBJECT_RE.fullmatch(subject):
        raise InvalidSubjectError("Nama subjek tidak valid: gunakan 1-32 karakter huruf, angka, '_' atau '-'.")
    src = ADDED_DIR / subject
    n = sum(1 for p in src.iterdir() if _is_image(p)) if src.is_dir() else 0
    if n == 0:
        raise SubjectNotFoundError(f"Subjek '{subject}' tidak memiliki foto tambahan yang dapat dihapus.")
    trash = Path(tempfile.mkdtemp(prefix=".trash_", dir=DATA_DIR))
    os.replace(src, trash / subject)
    return trash, n

def restore_removed(trash):
    for d in Path(trash).iterdir():
        dest = ADDED_DIR / d.name
        if dest.exists():
            # subjek dengan nama sama sudah ditambahkan lagi, gabungkan saja
            for f in d.iterdir():
                os.replace(f, dest / f.name)
        else:
            ADDED_DIR.mkdir(parents=True, exist_ok=True)
            os.replace(d, dest)
    shutil.rmtree(trash, ignore_errors=True)

def purge_removed(trash):
    shutil.rmtree(trash, ignore_errors=True)

def cleanup_temp():
    if DATA_DIR.is_dir():
        # .trash_* sisa server mati di tengah penghapusan: hapusnya memang sudah diminta
        for pola in (".upload_*", ".trash_*"):
            for d in DATA_DIR.glob(pola):
                shutil.rmtree(d, ignore_errors=True)
            
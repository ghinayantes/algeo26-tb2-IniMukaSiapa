import io
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import IMG_H, IMG_W, PIXEL_SCALE, RESAMPLE, ALLOWED_EXT


class ImageLoadError(ValueError):
    """Gambar tidak dapat dibaca / tidak valid."""


def load_image(path_or_bytes) -> np.ndarray:
    """Path / file-like / bytes -> vektor float64 (d,), d = IMG_H*IMG_W."""
    source = path_or_bytes
    if isinstance(source, (bytes, bytearray)):
        source = io.BytesIO(source)
    try:
        with Image.open(source) as img:
            # foto dari HP sering disimpan miring dan baru tegak lewat tag EXIF Orientation
            img = ImageOps.exif_transpose(img)
            img = img.convert("L")
            img = img.resize((IMG_W, IMG_H), resample=RESAMPLE)
            arr = np.asarray(img, dtype=np.float64) / PIXEL_SCALE
    except (UnidentifiedImageError, OSError, ValueError) as e:
        raise ImageLoadError(f"Berkas gambar tidak dapat dibaca: {e}") from e
    return flatten_image(arr)


def flatten_image(img) -> np.ndarray:
    arr = np.asarray(img, dtype=np.float64)
    if arr.ndim != 2:
        raise ValueError(f"Citra harus matriks 2D, dapat bentuk {arr.shape}.")
    return arr.flatten(order="F")


def vector_to_image(v: np.ndarray) -> np.ndarray:
    """Kebalikan flatten_image: vektor (d,) -> matriks (IMG_H, IMG_W), kolom demi kolom."""
    v = np.asarray(v)
    if v.shape != (IMG_H * IMG_W,):
        raise ValueError(f"Panjang vektor harus {IMG_H * IMG_W}, dapat bentuk {v.shape}.")
    return v.reshape((IMG_H, IMG_W), order="F")


def _label_from_path(path: Path, root: Path) -> str:
    """Label subjek: nama subfolder, kalau tidak ada pakai awalan nama file sebelum '_'."""
    rel = path.relative_to(root)
    if len(rel.parts) > 1:
        return rel.parts[0]
    return path.stem.split("_")[0]


def load_dataset(folder):
    """Baca semua gambar di folder (rekursif).

    Return:
        X      : (d, N) satu gambar = satu kolom
        labels : list[str] panjang N
        paths  : list[str] panjang N
    Urutan labels/paths = urutan kolom X.
    """
    root = Path(folder)
    if not root.is_dir():
        raise FileNotFoundError(f"Folder dataset tidak ditemukan: {root}")

    files = sorted(p for p in root.rglob("*") if p.suffix.lower() in ALLOWED_EXT)
    if not files:
        raise ValueError(f"Tidak ada gambar (.png/.jpg/.jpeg) di folder: {root}")

    cols, labels, paths = [], [], []
    for p in files:
        try:
            cols.append(load_image(p))
        except ImageLoadError as e:
            print(f"[WARN] Lewati {p}: {e}")
            continue
        labels.append(_label_from_path(p, root))
        paths.append(str(p))

    if not cols:
        raise ValueError("Semua gambar gagal dibaca.")
    return np.column_stack(cols), labels, paths
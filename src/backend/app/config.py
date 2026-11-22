from pathlib import Path

from PIL import Image

# ukuran gambar pas udah resize (lebar, tinggi)
IMG_W = 64
IMG_H = 80

# metode interpolasi saat resize
RESAMPLE = Image.Resampling.BICUBIC

# skala piksel (0-255) biar rentangnya jadi 0-1
PIXEL_SCALE = 255.0

# parameter
DEFAULT_K = 80
TARGET_ENERGY = 0.95
RECOMMENDED_THRESHOLD = 9.0
DEFAULT_THRESHOLD = None

# path data
ROOT_DIR = Path(__file__).resolve().parent.parent
TRAIN_DIR = ROOT_DIR / "data" / "train"
VALIDATION_DIR = ROOT_DIR / "data" / "validation"
ADDED_DIR = ROOT_DIR / "data" / "added"
CACHE_DIR = ROOT_DIR / "data" / "cache"

# ext yg diterima
ALLOWED_EXT = {".png", ".jpg", ".jpeg"}
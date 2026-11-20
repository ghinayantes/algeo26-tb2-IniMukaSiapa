import numpy as np

from pathlib import Path
from app import dataset as ds
from app.model import ModelStore, recognize
from app.preprocessing import load_image
from app.config import RECOMMENDED_THRESHOLD

EXTS = {".jpg",".png", ".jpeg"}

def list_images(folder: Path):
    return sorted([p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in EXTS])

store = ModelStore()
store.initialize()
store.wait()
m = store.get_model()
assert m is not None, "Model belum siap setelah store.wait()"

val_dir = Path("src/backend/data/validation")
unk_test_dir = Path("src/backend/data/unknown_test")

validation_files = list_images(val_dir)
unknown_test_files = list_images(unk_test_dir)

assert len(validation_files) > 0, "validation_files kosong"
assert len(unknown_test_files) > 0, "unknown_test_files kosong"

kenal = [(f, recognize(m, load_image(f))[2]) for f in validation_files]
asing = [(f, recognize(m, load_image(f))[2]) for f in unknown_test_files]

kenal_d = np.array([d for _, d in kenal])
asing_d = np.array([d for _, d in asing])

tpr = (kenal_d <= RECOMMENDED_THRESHOLD).mean()
tnr = (asing_d > RECOMMENDED_THRESHOLD).mean()
bal_acc = 0.5*(tpr + tnr)

print(f"tau={RECOMMENDED_THRESHOLD:.3f} | TPR={tpr:.2f} | TNR={tnr:.2f} | BalAcc={bal_acc:.3f}")
print(f"Kenal (n={len(kenal_d)}): min={kenal_d.min():.3f}, median={np.median(kenal_d):.3f}, max={kenal_d.max():.3f}")
print(f"Asing test (n={len(asing_d)}): min={asing_d.min():.3f}, median={np.median(asing_d):.3f}, max={asing_d.max():.3f}")

gagal_tolak = [(f.name, d) for f, d in kenal if d > RECOMMENDED_THRESHOLD]
gagal_terima = [(f.name, d) for f, d in asing if d <= RECOMMENDED_THRESHOLD]

print(f"\nWajah dikenal tertolak (d > {RECOMMENDED_THRESHOLD}): {len(gagal_tolak)}")
for name, d in gagal_tolak:
    print(f" - {name}: jarak={d:.3f}")

print(f"\nWajah asing diterima (d <= {RECOMMENDED_THRESHOLD}): {len(gagal_terima)}")
for name, d in gagal_terima:
    print(f" - {name}: jarak={d:.3f}")
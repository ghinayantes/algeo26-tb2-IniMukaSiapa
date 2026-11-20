import numpy as np
from app.model import ModelStore, recognize
from app import dataset as ds
from app.preprocessing import load_image
from pathlib import Path

store = ModelStore()
store.initialize()
store.wait()
m = store.get_model()
assert m is not None, "Model belum siap setelah store.wait()"

def jarak(files):
    return np.array([recognize(m, load_image(f))[2] for f in files])

EXTS = {".jpg", ".jpeg", ".png"}

val_dir  = Path("src/backend/data/validation")
unk_val_dir = Path("src/backend/data/unknown_tune")

validation_files = sorted([p for p in val_dir.rglob("*") if p.is_file() and p.suffix.lower() in EXTS])
unknown_files = sorted([p for p in unk_val_dir.rglob("*") if p.is_file() and p.suffix.lower() in EXTS])

kenal = jarak(validation_files)
unknown = jarak(unknown_files)


for q in (90, 95, 97.5, 99):
    print(f"persentil {q}: {np.percentile(kenal, q):.3f}")

print(f"{'tau':>6} {'TPR':>5} {'TNR':>5} {'BalAcc':>7}")
for tau in np.arange(8.0, 12.01, 0.5):
    tpr = (kenal <= tau).mean()
    tnr = (unknown > tau).mean()
    print(f"{tau:6.2f} {tpr:5.2f} {tnr:5.2f} {0.5*(tpr+tnr):7.3f}")

print(f"\nkenal  : n={len(kenal)}, min={kenal.min():.3f}, median={np.median(kenal):.3f}, max={kenal.max():.3f}")
print(f"unknown: n={len(unknown)}, min={unknown.min():.3f}, median={np.median(unknown):.3f}, max={unknown.max():.3f}")
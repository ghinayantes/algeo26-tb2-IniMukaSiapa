"""Bikin data untuk animasi simulasi di halaman Kenali.

PCA beneran pada 24 foto training (12 subjek x 2) yang diperkecil ke 12x15 piksel,
lalu hasilnya disimpan ke public/sim/sim.json. Fotonya ikut disalin ke public/sim/.

Jalankan dari src/backend:  .venv/bin/python ../frontend/scripts/build_sim_data.py
"""
import json
import os
import numpy as np
from PIL import Image

W, H, K = 12, 15, 6
SUBJECTS = ['s02', 's05', 's09', 's13', 's17', 's21', 's26', 's30', 's34', 's38', 's43', 's47']
QUERIES = [('s05', 's05_03.jpg'), ('s43', 's43_15.jpg'), ('s26', 's26_12.jpg'), ('s38', 's38_14.jpg')]
DATA = 'data'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sim')


def vec(path):
    im = Image.open(path).convert('RGB').resize((W, H), Image.BILINEAR)
    a = np.asarray(im, float) / 255
    g = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    return g.T.reshape(-1)  # flatten per kolom


def thumb(src, dst):
    im = Image.open(src).convert('RGB')
    im.thumbnail((120, 160))
    im.save(dst, quality=82)


def r(x, d=4):
    return np.round(np.asarray(x, float), d).tolist()


os.makedirs(OUT, exist_ok=True)
train = []
for s in SUBJECTS:
    for f in sorted(os.listdir(f'{DATA}/train/{s}'))[:2]:
        thumb(f'{DATA}/train/{s}/{f}', f'{OUT}/{f}')
        train.append((s, f, vec(f'{DATA}/train/{s}/{f}')))

X = np.stack([v for _, _, v in train], 1)
mu = X.mean(1, keepdims=True)
A = X - mu
U, S, _ = np.linalg.svd(A, full_matrices=False)
Uk = U[:, :K]
Z = Uk.T @ A

queries = []
for s, f in QUERIES:
    thumb(f'{DATA}/validation/{s}/{f}', f'{OUT}/{f}')
    x = vec(f'{DATA}/validation/{s}/{f}')
    c = Uk.T @ (x[:, None] - mu)
    d = np.linalg.norm(Z - c, axis=0)
    i = int(d.argmin())
    assert train[i][0] == s, f'{f} salah dikenali sebagai {train[i][0]}'
    queries.append({'file': f, 'label': s, 'pixels': r(x, 3), 'c': r(c[:, 0]), 'd': r(d), 'nearest': i})

json.dump(
    {
        'w': W,
        'h': H,
        'k': K,
        'sigma': r(S[:K]),
        'eta': round(float((S[:K] ** 2).sum() / (S**2).sum()), 4),
        'mean': r(mu[:, 0], 3),
        'eigenfaces': [r(u) for u in Uk.T],
        'train': [{'file': f, 'label': s, 'c': r(z)} for (s, f, _), z in zip(train, Z.T)],
        'queries': queries,
    },
    open(f'{OUT}/sim.json', 'w'),
    separators=(',', ':'),
)
print('ok', len(train), 'train,', len(queries), 'queries')

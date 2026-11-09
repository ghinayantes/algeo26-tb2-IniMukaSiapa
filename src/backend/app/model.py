from dataclasses import dataclass

import numpy as np

from .config import DEFAULT_K, IMG_H, IMG_W, PIXEL_SCALE, TRAIN_DIR
from .linalg.pca import choose_k, fit_pca, nearest, project, project_matrix, validate_k
from .preprocessing import load_dataset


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


def _kunci(arr):
    arr = np.ascontiguousarray(arr)
    arr.flags.writeable = False
    return arr


def build_model(X, labels, k=None, target=None, paths=None, version=1):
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

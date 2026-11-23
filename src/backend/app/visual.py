"""Vektor citra -> data URL PNG untuk ditampilkan di web."""
import base64
import io

import numpy as np
from PIL import Image

from .linalg.pca import project
from .preprocessing import vector_to_image

N_EIGENFACES = 16


def _png_data_url(img01: np.ndarray) -> str:
    arr = np.clip(np.rint(img01 * 255.0), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="L").save(buf, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def intensity_to_url(v: np.ndarray) -> str:
    return _png_data_url(vector_to_image(np.asarray(v, dtype=np.float64)))


def basis_to_url(u: np.ndarray) -> str:
    # eigenface bisa bernilai negatif, jadi dinormalisasi min-maks
    img = vector_to_image(np.asarray(u, dtype=np.float64))
    lo, hi = float(img.min()), float(img.max())
    return _png_data_url((img - lo) / (hi - lo) if hi > lo else np.zeros_like(img))


def reconstruct(model, x: np.ndarray) -> np.ndarray:
    # x_hat = mu + U_k c, dengan c = U_k^T (x - mu)
    c = project(x, model.mu, model.U_k)
    return model.mu + model.U_k @ c


def query_images(model, x: np.ndarray) -> tuple[str, str]:
    return intensity_to_url(x), intensity_to_url(reconstruct(model, x))


# dibandingkan per objek, bukan nomor versi: ModelStore baru bisa mulai lagi dari versi 1
_eigen_cache: tuple[object, dict] | None = None


def eigenfaces_payload(model, n: int = N_EIGENFACES) -> dict:
    global _eigen_cache
    if _eigen_cache is not None and _eigen_cache[0] is model:
        return _eigen_cache[1]
    m = min(n, model.U_k.shape[1])
    payload = {
        "model_version": model.version,
        "k": model.k,
        "mean_face": intensity_to_url(model.mu),
        "eigenfaces": [
            {"index": i + 1, "image": basis_to_url(model.U_k[:, i]), "sigma": float(model.sigma[i])}
            for i in range(m)
        ],
        "singular_values": [float(s) for s in model.sigma],
    }
    _eigen_cache = (model, payload)
    return payload


# wajah tiap subjek menurut model: mu + U_k w_bar, w_bar = rata-rata bobot semua citranya
_subject_cache: tuple[object, dict[str, str]] | None = None


def subject_faces(model) -> dict[str, str]:
    global _subject_cache
    if _subject_cache is not None and _subject_cache[0] is model:
        return _subject_cache[1]
    labels = np.asarray(model.labels)
    faces = {}
    for s in dict.fromkeys(model.labels):
        w_bar = model.Z[:, labels == s].mean(axis=1)
        faces[s] = intensity_to_url(model.mu + model.U_k @ w_bar)
    _subject_cache = (model, faces)
    return faces

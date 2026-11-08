import numpy as np

from linalg.svd import svd_via_gram   # Orang 2: sesuaikan nama/signature


def mean_face(X: np.ndarray) -> np.ndarray:
    """Rata-rata tiap baris (posisi pixelnya) -> (d,)."""
    if X.ndim != 2 or X.shape[1] == 0:
        raise ValueError("Matriks data X harus 2 dimensi dan berisi minimal satu citra.")
    return X.mean(axis=1)


def center(X: np.ndarray, mu: np.ndarray) -> np.ndarray:
    """A = X - mu (broadcast ke setiap kolom)."""
    return X - mu[:, None]


def fit_pca(X: np.ndarray):
    """Return mu (d,), U (d, r), sigma (r,)."""
    if X.shape[1] < 2:
        raise ValueError("PCA butuh minimal 2 citra training.")
    mu = mean_face(X)
    A = center(X, mu)
    if np.allclose(A, 0):
        raise ValueError("Citra identik, tidak ada komponen utama dengan variansi positif.")
    U, sigma, _V = svd_via_gram(A)
    if len(sigma) == 0:
        raise ValueError("Tidak ada nilai singular yang valid dari SVD.")
    return mu, U, sigma


def energy_ratio(sigma: np.ndarray) -> np.ndarray:
    """eta(k) untuk k = 1..r."""
    s2 = np.asarray(sigma, dtype=np.float64) ** 2
    return np.cumsum(s2) / np.sum(s2)


def choose_k(sigma: np.ndarray, target: float) -> int:
    """k terkecil dengan eta(k) >= target."""
    if not (0 < target <= 1):
        raise ValueError("Target energi harus di (0, 1].")
    ratio = energy_ratio(sigma)
    k = int(np.searchsorted(ratio, target - 1e-12) + 1)
    return min(k, len(sigma))


def validate_k(k, r: int) -> int:
    """Pastikan bahwa 1 <= k <= r dan bilangan bulat."""
    if isinstance(k, bool) or not isinstance(k, (int, np.integer)):
        raise ValueError(f"Jumlah komponen k harus bilangan bulat. Yang diinput: {k!r}")
    if k < 1:
        raise ValueError("Jumlah komponen k minimal 1.")
    if k > r:
        raise ValueError(f"Jumlah komponen k={k} melebihi komponen tersedia (r={r}).")
    return int(k)


def project(x: np.ndarray, mu: np.ndarray, Uk: np.ndarray) -> np.ndarray:
    """c = Uk^T (x - mu) -> (k,)."""
    return Uk.T @ (x - mu)


def project_matrix(X: np.ndarray, mu: np.ndarray, Uk: np.ndarray) -> np.ndarray:
    """Z = Uk^T (X - mu) -> (k, N)."""
    return Uk.T @ (X - mu[:, None])


def nearest(cq: np.ndarray, Z: np.ndarray, labels):
    """Tetangga terdekat (Euclidean).

    Tie-break: indeks terkecil (np.argmin mengembalikan kemunculan pertama).
    Return (label, idx, jarak).
    """
    dist = np.sqrt(np.sum((Z - cq[:, None]) ** 2, axis=0))
    idx = int(np.argmin(dist))
    return labels[idx], idx, float(dist[idx])
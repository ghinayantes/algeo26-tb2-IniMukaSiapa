import numpy as np
from .eigen import jacobi_eigen

def svd_via_gram(A, tol=1e-10):
    A = np.asarray(A, dtype=np.float64)
    if A.ndim != 2:
        raise ValueError("A harus matriks 2D!")
    d, N = A.shape

    # matriks Gram
    G = A.T @ A
    G = (G + G.T) / 2

    # dekomposisi eigen
    gam, V = jacobi_eigen(G)

    idx = np.argsort(gam)[::-1]
    gam = gam[idx]
    V = V[:, idx]

    gam = np.clip(gam, 0.0, None)
    if gam.size == 0 or gam[0] <= 0:
        return np.zeros((d, 0)), np.zeros(0), np.zeros((N, 0))
    r = int(np.sum(gam > tol * gam[0]))

    gam_r = gam[:r]
    V_r = V[:, :r]

    sigma_r = np.sqrt(gam_r)
    U_r = (A @ V_r) / sigma_r

    return U_r, sigma_r, V_r

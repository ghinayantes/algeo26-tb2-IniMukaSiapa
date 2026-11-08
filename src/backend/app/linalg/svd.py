import numpy as np
from .eigen import jacobi_eigen

_TOL_NEGATIF = 1e-8

def svd_via_gram(A, tol=1e-10):
    A = np.asarray(A, dtype=np.float64)
    if A.ndim != 2 or A.size == 0:
        raise ValueError("A harus matriks 2D yang tidak kosong!")
    if not np.all(np.isfinite(A)):
        raise ValueError("A tidak boleh mengandung NaN atau tak hingga.")
    if not 0.0 < tol < 1.0:
        raise ValueError("tol harus di antara 0 dan 1.")

    # matriks Gram
    G = A.T @ A
    G = (G + G.T) / 2

    # dekomposisi eigen
    gam, V = jacobi_eigen(G)

    order = np.argsort(-gam, kind="stable")
    gam, V = gam[order], V[:, order]

    if gam[-1] < -_TOL_NEGATIF * max(gam[0], 0.0):
        raise ArithmeticError(
            "Nilai eigen negatif terlalu besar pada matriks Gram "
            f"({gam[-1]:.3e}); periksa perhitungan Jacobi atau data masukan."
        )

    gam = np.maximum(gam, 0.0)
    r = int(np.count_nonzero(gam > tol * gam[0]))

    sigma_r = np.sqrt(gam[:r])
    V_r = V[:, :r]
    U_r = A @ V_r
    U_r /= sigma_r

    return U_r, sigma_r, V_r

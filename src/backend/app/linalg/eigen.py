import numpy as np
import time
import numpy as np

def jacobi_eigen(B, eps_abs=1e-10, eps_rel=1e-10, max_sweeps=100):
    B = np.asarray(B, dtype=float)
    if (B.shape[0] != B.shape[1]):
        raise ValueError("Matriks harus persegi!")
    if not np.allclose(B, B.T):
        raise ValueError("Matriks harus simetris!")

    n = B.shape[0]
    D = np.array(B, dtype=float)
    Q = np.eye(n)
    norm_b = np.sqrt(np.sum(B**2))

    def off(matrix):
       return np.sqrt(2 * np.sum(np.tril(matrix, -1)**2))

    for sweep in range(max_sweeps):
        current_off = off(D)

        if current_off <= eps_abs or current_off <= eps_rel*norm_b:
            break

        for p in range (n-1):
            for q in range (p+1, n):
                apq = D[p, q]
                if abs(apq) < 1e-15*norm_b:
                    continue

                theta = (D[q,q] - D[p,p])/(2*apq)
                t_sign = np.sign(theta)
                if t_sign == 0:
                    t_sign = 1
                t = t_sign/(abs(theta) + np.sqrt(theta**2 + 1))
                c = 1/np.sqrt(t**2 + 1)
                s = t*c

                cp = D[:,p].copy()
                cq = D[:,q].copy()
                D[:,p] = c*cp-s*cq
                D[:,q] = s*cp+c*cq

                rp = D[p,:].copy()
                rq = D[q,:].copy()
                D[p,:] = c*rp-s*rq
                D[q,:] = s*rp+c*rq

                D[p,q] = 0
                D[q,p] = 0

                qp = Q[:,p].copy()
                qq = Q[:,q].copy()
                Q[:,p] = c*qp-s*qq
                Q[:,q] = s*qp+c*qq

    lam = np.diag(D).copy()
    return lam, Q
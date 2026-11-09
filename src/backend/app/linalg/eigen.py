import math
import numpy as np

def jacobi_eigen(B, eps_abs=1e-10, eps_rel=1e-10, max_sweeps=100):
    B = np.asarray(B, dtype=np.float64)
    if B.ndim != 2 or B.shape[0] != B.shape[1]:
        raise ValueError("Matriks harus persegi!")
    if not np.allclose(B, B.T):
        raise ValueError("Matriks harus simetris!")

    n = B.shape[0]
    D = (B + B.T) / 2  
    Qt = np.eye(n)     
    norm_b = math.sqrt(float(np.sum(B * B)))
    target = max(eps_abs, eps_rel * norm_b)

    def off(M):
        return math.sqrt(2.0 * float(np.sum(np.tril(M, -1) ** 2)))

    for _ in range(max_sweeps):
        current_off = off(D)
        if current_off <= target:
            break

        thr = max(1e-15 * norm_b, 0.5 * current_off / n)

        for p in range(n - 1):
            for q in range(p + 1, n):
                apq = D.item(p, q)
                if abs(apq) < thr:
                    continue

                app = D.item(p, p)
                aqq = D.item(q, q)
                theta = (aqq - app) / (2.0 * apq)
                if theta >= 0:
                    t = 1.0 / (theta + math.sqrt(theta * theta + 1.0))
                else:
                    t = -1.0 / (-theta + math.sqrt(theta * theta + 1.0))
                c = 1.0 / math.sqrt(t * t + 1.0)
                s = t * c

                rp = D[p].copy()
                rq = D[q]
                baru_p = c * rp - s * rq
                baru_q = s * rp + c * rq
                D[p] = baru_p
                D[q] = baru_q
                D[:, p] = baru_p
                D[:, q] = baru_q
                D[p, p] = app - t * apq
                D[q, q] = aqq + t * apq
                D[p, q] = 0.0
                D[q, p] = 0.0

                qp = Qt[p].copy()
                qq = Qt[q]
                Qt[p] = c * qp - s * qq
                Qt[q] = s * qp + c * qq
    else:
        final_off = off(D)
        if final_off > target:
            raise ArithmeticError(
                f"Jacobi tidak konvergen setelah {max_sweeps} sapuan "
                f"(off = {final_off:.3e}, target = {target:.3e})."
            )

    return np.diag(D).copy(), np.ascontiguousarray(Qt.T)

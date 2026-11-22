import type { CSSProperties } from 'react'
import { Tex } from './Tex'

const r = String.raw

// Posisi x dalam px dihitung dari tengah layar, kecuali yang bertanda left (diukur dari tepi kiri),
// agar selalu mengisi ruang kosong di sekitar judul apa pun lebar layarnya.
const FORMULAS: { tex: string; x: number; y: number; size: number; alpha: number; dur: number; delay: number; blur?: boolean; left?: boolean }[] = [
  { tex: r`B = Q \Lambda Q^T`, x: 44, y: 30, size: 18, alpha: 0.34, dur: 20, delay: 0.8, left: true },
  { tex: r`x_i \approx \mu + \sum_{j=1}^{k} c_{ij}\, u_j`, x: 40, y: 84, size: 13, alpha: 0.26, dur: 23, delay: 3.5, left: true, blur: true },
  { tex: r`D \leftarrow J^T D J, \quad Q \leftarrow QJ`, x: 28, y: 146, size: 13, alpha: 0.28, dur: 18, delay: 1.8, left: true },
  { tex: r`J = \begin{bmatrix} c & s \\ -s & c \end{bmatrix}`, x: 64, y: 206, size: 15, alpha: 0.32, dur: 22, delay: 2.6, left: true },
  { tex: r`\mu = \frac{1}{N}\sum_{i=1}^{N} x_i`, x: -250, y: 30, size: 17, alpha: 0.4, dur: 17, delay: 0 },
  { tex: r`Bv = \lambda v`, x: -10, y: 16, size: 21, alpha: 0.36, dur: 21, delay: 2 },
  { tex: r`A = U \Sigma V^T`, x: 235, y: 78, size: 17, alpha: 0.38, dur: 19, delay: 1 },
  { tex: r`G = A^T A`, x: -335, y: 268, size: 15, alpha: 0.34, dur: 23, delay: 3 },
  { tex: r`d_i = \lVert c_q - c_i \rVert_2`, x: 105, y: 64, size: 14, alpha: 0.36, dur: 18, delay: 1.5 },
  { tex: r`c_q = U_k^T (x_q - \mu)`, x: -230, y: 356, size: 13, alpha: 0.3, dur: 20, delay: 0.5, blur: true },
  { tex: r`i^* = \arg\min_{1 \le i \le N} d_i`, x: 70, y: 352, size: 12, alpha: 0.26, dur: 24, delay: 2.5, blur: true },
  { tex: r`\eta(k) = \frac{\sum_{i=1}^{k} \sigma_i^2}{\sum_{i=1}^{r} \sigma_i^2}`, x: -170, y: 100, size: 12, alpha: 0.26, dur: 22, delay: 4, blur: true },
]

export default function FloatingFormulas() {
  return (
    <div className="hero-formulas" aria-hidden="true">
      {FORMULAS.map((f, i) => (
        <div
          key={i}
          className={f.blur ? 'hero-formula is-far' : 'hero-formula'}
          style={
            {
              left: f.left ? f.x : `calc(50% + ${f.x}px)`,
              top: f.y,
              fontSize: f.size,
              '--alpha': f.alpha,
              '--ox': f.left ? '0px' : '-50%',
              '--dur': `${f.dur}s`,
              '--delay': `${f.delay}s`,
              '--dx': `${i % 2 ? -10 : 12}px`,
              '--dy': `${i % 3 ? 10 : -12}px`,
              '--rot': `${i % 2 ? 1.5 : -1.5}deg`,
            } as CSSProperties
          }
        >
          <Tex>{f.tex}</Tex>
        </div>
      ))}
    </div>
  )
}

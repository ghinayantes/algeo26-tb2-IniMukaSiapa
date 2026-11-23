import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { Banner, Nav } from './components/ui'
import { ModelStatusProvider, useModelStatus } from './hooks/useModelStatus'
import AddData from './pages/AddData'
import Eigenfaces from './pages/Eigenfaces'
import Gallery from './pages/Gallery'
import Recognize from './pages/Recognize'
import Splash from './components/Splash'

const Theory = lazy(() => import('./pages/Theory'))

// x dalam satuan sel 16px agar pas di grid; nilai negatif diukur dari tepi kanan
const PIXELS = [
  { x: 1, y: 7, d: 0 },
  { x: 3, y: 22, d: 2.6 },
  { x: 2, y: 38, d: 4.9 },
  { x: -3, y: 4, d: 1.2 },
  { x: -2, y: 27, d: 3.8 },
  { x: -4, y: 44, d: 5.7 },
]

function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="pixel-grid">
        {PIXELS.map((p, i) => (
          <span
            key={i}
            style={{
              left: p.x > 0 ? `${p.x * 16 + 1}px` : `calc(round(down, 100% + ${p.x * 16}px, 16px) + 1px)`,
              top: `${p.y * 16 + 1}px`,
              animationDelay: `${p.d}s`,
            }}
          />
        ))}
      </div>
      <div className="grain" />
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function OfflineNotice() {
  const { error, status } = useModelStatus()
  if (!error || status) return null
  return (
    <div className="container" style={{ marginTop: 16 }}>
      <Banner tone="error">
        <strong>Server belum tersambung.</strong> {error}
      </Banner>
    </div>
  )
}

function NotFound() {
  return (
    <section className="hero">
      <div className="container">
        <h1 className="headline">Halaman ini <em>tidak ada.</em></h1>
        <p className="lede">
          <Link to="/" className="link-arrow">Kembali ke halaman utama</Link>
        </p>
      </div>
    </section>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ModelStatusProvider>
        <ScrollToTop />
        <Backdrop />
        <Splash />
        <Nav />
        <OfflineNotice />
        <main>
          <Routes>
            <Route path="/" element={<Recognize />} />
            <Route path="/galeri" element={<Gallery />} />
            <Route path="/tambah" element={<AddData />} />
            <Route path="/eigenfaces" element={<Eigenfaces />} />
            <Route path="/teori" element={<Suspense fallback={null}><Theory /></Suspense>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <footer className="footer">
          <div className="container footer-inner">
            <div className="footer-title">
              <span className="footer-course">Tugas Besar 2 IF2123 Aljabar Linier dan Geometri</span>
              <strong>
                EigenTsar: Sistem Keamanan Biometrik dengan Pengenalan Wajah dan Pembaruan Dataset Dinamis Berbasis
                PCA-SVD
              </strong>
              <span>Semester I Tahun 2026/2027</span>
            </div>
            <img className="footer-logo" src="/itb-stei.png" alt="Institut Teknologi Bandung dan STEI ITB" />
          </div>
        </footer>
      </ModelStatusProvider>
    </BrowserRouter>
  )
}

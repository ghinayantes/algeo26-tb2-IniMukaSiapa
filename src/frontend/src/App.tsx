import { Suspense, lazy, useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { USE_MOCK } from './api/client'
import { Banner, Nav } from './components/ui'
import { ModelStatusProvider, useModelStatus } from './hooks/useModelStatus'
import AddData from './pages/AddData'
import Eigenfaces from './pages/Eigenfaces'
import Gallery from './pages/Gallery'
import Recognize from './pages/Recognize'

const Theory = lazy(() => import('./pages/Theory'))

function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <span className="blob blob-deep" />
      <span className="blob blob-teal" />
      <span className="blob blob-cyan" />
      <span className="blob blob-mist" />
      <div className="vignette" />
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
          <Link to="/" className="link-arrow">Balik ke halaman utama</Link>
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
            <span>IniMukaSiapa · Tugas Besar 2 IF2123 Aljabar Linier dan Geometri</span>
            <span>Eigenfaces, SVD, dan metode Jacobi, semuanya ditulis sendiri{USE_MOCK ? ' · sedang memakai data tiruan' : ''}</span>
          </div>
        </footer>
      </ModelStatusProvider>
    </BrowserRouter>
  )
}

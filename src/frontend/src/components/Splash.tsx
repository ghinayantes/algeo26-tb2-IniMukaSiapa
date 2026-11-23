import { useEffect, useRef, useState } from 'react'

const SEEN_KEY = 'imsiapa:splash-seen'

const STROKES = [
  { t: 'matrix(0.727183, -0.18359, 0.18359, 0.727183, 224.108685, 227.456576)', d: 'M 42.239152 127.683064 C 182.892061 -2.718761 313.516726 -3.227779 434.111874 126.16106' },
  { t: 'matrix(-0.107536, 0.742251, -0.742251, -0.107536, 736.538346, 255.194197)', d: 'M 41.278979 190.212461 C 360.098786 -22.873829 634.89268 -24.062372 865.665067 186.640929' },
  { t: 'matrix(0.543784, 0.516526, -0.516526, 0.543784, 553.589578, 197.299489)', d: 'M 38.537353 32.365169 C 58.93124 28.538568 79.322416 28.543324 99.71447 32.383215' },
  { t: 'matrix(0.749304, -0.0322963, 0.0322963, 0.749304, 811.210091, 258.905612)', d: 'M 42.079513 43.837908 C 154.418987 113.484837 303.798927 111.629211 490.219108 38.276233' },
  { t: 'matrix(0.666399, 0.34411, -0.34411, 0.666399, 1172.56774, 220.904947)', d: 'M 43.228383 51.877731 C 82.342406 22.020194 121.456204 22.039991 160.574558 51.946378' },
  { t: 'matrix(-0.358452, 0.658796, -0.658796, -0.358452, 1446.783653, 381.115963)', d: 'M 41.904059 252.386008 C 392.340161 -44.565078 730.367814 -44.794401 1055.986616 251.686398' },
  { t: 'matrix(-0.622943, 0.417662, -0.417662, -0.622943, 1001.177755, 970.252336)', d: 'M 36.156622 35.984182 C 376.13121 123.469701 574.232986 129.736274 630.480726 54.783951' },
  { t: 'matrix(-0.666703, -0.343521, 0.343521, -0.666703, 677.644967, 1006.771765)', d: 'M 38.136465 47.234508 C 118.74994 23.579975 199.361532 23.585272 279.973766 47.266675' },
]

const HOLD_MS = 1850
const FLY_MS = 700

function shouldPlay() {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try {
    return sessionStorage.getItem(SEEN_KEY) !== '1'
  } catch {
    return true
  }
}

function SplashLogo() {
  return (
    <svg viewBox="0 0 1500 1500" className="splash-svg" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth={59} strokeLinecap="round">
        {STROKES.map((s, i) => (
          <path
            key={i}
            className="splash-stroke"
            transform={s.t}
            d={s.d}
            pathLength={1}
            style={{ animationDelay: `${120 + i * 75}ms` }}
          />
        ))}
      </g>
      <g fill="currentColor">
        <g className="splash-eye" style={{ animationDelay: '520ms, 1360ms' }}>
          <ellipse cx={441.17} cy={457.41} rx={147.07} ry={73.87} />
        </g>
        <g className="splash-eye" style={{ animationDelay: '600ms, 1360ms' }}>
          <ellipse cx={972.65} cy={457.41} rx={147.07} ry={73.87} />
        </g>
        <circle className="splash-dot" cx={594.58} cy={1320.45} r={50.2} />
      </g>
    </svg>
  )
}

export default function Splash() {
  const [active, setActive] = useState(shouldPlay)
  const rootRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    try {
      sessionStorage.setItem(SEEN_KEY, '1')
    } catch {
      void 0
    }

    const html = document.documentElement
    html.classList.add('splash-active')
    let flying = false
    let flight: Animation | undefined
    let fade: Animation | undefined

    const finish = () => {
      html.classList.remove('splash-active')
      setActive(false)
    }

    const fly = () => {
      if (flying) return
      flying = true
      const root = rootRef.current
      const logo = logoRef.current
      const target = document.querySelector('.nav .brand-mark')?.getBoundingClientRect()
      if (!root || !logo) return finish()

      root.classList.add('is-leaving')
      fade = root.animate([{ backgroundColor: getComputedStyle(root).backgroundColor }, { backgroundColor: 'transparent' }], {
        duration: FLY_MS,
        easing: 'ease',
        fill: 'forwards',
      })

      if (!target || target.width === 0) {
        flight = logo.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 320, fill: 'forwards' })
        flight.onfinish = finish
        return
      }

      const from = logo.getBoundingClientRect()
      const dx = target.left + target.width / 2 - (from.left + from.width / 2)
      const dy = target.top + target.height / 2 - (from.top + from.height / 2)
      const s = target.width / from.width
      flight = logo.animate(
        [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }],
        { duration: FLY_MS, easing: 'cubic-bezier(0.65, 0, 0.25, 1)', fill: 'forwards' },
      )
      flight.onfinish = finish
    }

    const timer = window.setTimeout(fly, HOLD_MS)
    const skip = () => {
      window.clearTimeout(timer)
      fly()
    }
    window.addEventListener('keydown', skip)
    window.addEventListener('pointerdown', skip)
    window.addEventListener('wheel', skip, { passive: true })

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', skip)
      window.removeEventListener('pointerdown', skip)
      window.removeEventListener('wheel', skip)
      flight?.cancel()
      fade?.cancel()
      html.classList.remove('splash-active')
    }
  }, [active])

  if (!active) return null

  return (
    <div className="splash" ref={rootRef} aria-hidden="true">
      <div className="splash-stage">
        <div className="splash-halo" />
        <div className="splash-logo" ref={logoRef}>
          <SplashLogo />
        </div>
        <span className="splash-word">IniMukaSiapa</span>
      </div>
    </div>
  )
}

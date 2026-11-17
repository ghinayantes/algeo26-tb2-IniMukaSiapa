// Scroll halus dengan easing sendiri. Smooth scroll bawaan browser tidak bisa diatur
// durasinya dan sering terasa patah untuk jarak jauh.

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

let cancelCurrent: (() => void) | null = null

export function smoothScrollTo(el: HTMLElement, { offset = 0 } = {}) {
  cancelCurrent?.()

  const start = window.scrollY
  const target = Math.max(0, el.getBoundingClientRect().top + start - offset)
  const distance = target - start
  if (Math.abs(distance) < 2) return

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce) {
    window.scrollTo({ top: target, behavior: 'instant' })
    return
  }

  // durasi ikut jarak: 450 ms untuk dekat, maksimal 1000 ms untuk jauh
  const duration = Math.min(1000, Math.max(450, Math.abs(distance) * 0.6))
  const html = document.documentElement
  const prevBehavior = html.style.scrollBehavior
  html.style.scrollBehavior = 'auto' // matikan smooth CSS supaya tidak bentrok tiap frame

  let raf = 0
  let t0: number | null = null
  const stop = () => {
    cancelAnimationFrame(raf)
    html.style.scrollBehavior = prevBehavior
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchstart', stop)
    window.removeEventListener('keydown', stop)
    if (cancelCurrent === stop) cancelCurrent = null
  }
  // pengguna ikut scroll sendiri -> animasi berhenti, tidak dilawan
  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('touchstart', stop, { passive: true })
  window.addEventListener('keydown', stop)

  const step = (now: number) => {
    t0 ??= now
    const p = Math.min(1, (now - t0) / duration)
    window.scrollTo(0, start + distance * easeInOutCubic(p))
    if (p < 1) raf = requestAnimationFrame(step)
    else stop()
  }
  raf = requestAnimationFrame(step)
  cancelCurrent = stop
}

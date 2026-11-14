interface Tile {
  file: string
  side: 'left' | 'right'
  off: number
  y: number
  w: number
  dur: number
  delay: number
}

const COLUMN_HALF = 380

const TILES: Tile[] = [
  { file: 's02_02.jpg', side: 'left', off: 170, y: 40, w: 84, dur: 9, delay: 0 },
  { file: 's05_05.jpg', side: 'left', off: 30, y: 10, w: 112, dur: 11, delay: 0.6 },
  { file: 's09_02.jpg', side: 'left', off: 110, y: 190, w: 128, dur: 10, delay: 1.2 },
  { file: 's13_02.jpg', side: 'left', off: 20, y: 380, w: 150, dur: 12, delay: 0.3 },
  { file: 's17_03.jpg', side: 'left', off: 150, y: 560, w: 104, dur: 9.5, delay: 0.9 },
  { file: 's21_06.jpg', side: 'left', off: 40, y: 700, w: 96, dur: 10.5, delay: 1.5 },
  { file: 's26_02.jpg', side: 'right', off: 30, y: 20, w: 104, dur: 10, delay: 0.4 },
  { file: 's30_03.jpg', side: 'right', off: 170, y: 60, w: 80, dur: 8.5, delay: 1.1 },
  { file: 's34_02.jpg', side: 'right', off: 100, y: 200, w: 132, dur: 11.5, delay: 0.2 },
  { file: 's38_04.jpg', side: 'right', off: 175, y: 390, w: 84, dur: 9, delay: 1.4 },
  { file: 's43_03.jpg', side: 'right', off: 20, y: 470, w: 148, dur: 12.5, delay: 0.7 },
  { file: 's47_02.jpg', side: 'right', off: 120, y: 690, w: 100, dur: 10, delay: 1.8 },
]

const anchor = (side: Tile['side'], off: number) => ({
  [side === 'left' ? 'right' : 'left']: `calc(50% + ${COLUMN_HALF + off}px)`,
})

export default function FloatingFaces() {
  return (
    <div className="floating-faces" aria-hidden="true">
      {TILES.map((t, i) => (
        <div
          key={t.file}
          className="float-tile"
          style={{
            ...anchor(t.side, t.off),
            top: t.y,
            width: t.w,
            animationDuration: `${t.dur}s, 1.2s`,
            animationDelay: `${t.delay}s, ${0.15 + i * 0.07}s`,
          }}
        >
          <img src={`/hero/${t.file}`} alt="" loading="eager" decoding="async" />
        </div>
      ))}
      <span className="float-chip" style={{ ...anchor('right', 150), top: 640 }}>
        s43_03.jpg
      </span>
      <span className="float-chip" style={{ ...anchor('left', 150), top: 330 }}>
        s09_02.jpg
      </span>
    </div>
  )
}

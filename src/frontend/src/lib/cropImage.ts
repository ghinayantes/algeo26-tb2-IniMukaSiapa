export interface PixelArea {
  x: number
  y: number
  width: number
  height: number
}

const MAX_HEIGHT = 800
const QUALITY = 0.92

// <img> menerapkan orientasi EXIF, sama seperti yang ditampilkan react-easy-crop,
// sehingga koordinat potongan cocok dengan piksel yang digambar
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Foto tidak dapat dibaca. Pastikan berkasnya PNG atau JPEG yang valid.'))
    img.src = src
  })
}

export function croppedName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'foto'
  return `${base}-wajah.jpg`
}

export async function cropToFile(file: File, area: PixelArea): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const scale = Math.min(1, MAX_HEIGHT / area.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(area.width * scale))
    canvas.height = Math.max(1, Math.round(area.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Foto gagal dipotong. Coba lagi.')
    // latar putih untuk PNG transparan, karena JPEG tidak punya kanal alfa
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', QUALITY))
    if (!blob) throw new Error('Foto gagal dipotong. Coba lagi.')
    return new File([blob], croppedName(file.name), { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(url)
  }
}

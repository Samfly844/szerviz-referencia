// Favicon / PWA / apple-touch ikonok legenerálása a public/logo.png pajzs-jelvényéből.
// Újrafuttatandó, ha a logó változik: `node scripts/generate-icons.mjs`
import sharp from 'sharp'

const SOURCE = 'public/logo.png'
// A pajzs-jelvény (szöveg nélkül) bounding boxa az 1536x1024-es forrásban.
const CROP = { left: 418, top: 40, width: 700, height: 700 }
const BACKGROUND = { r: 255, g: 255, b: 255, alpha: 1 }

async function makeIcon(outPath, size, padding = 0.12) {
  const inner = Math.round(size * (1 - padding * 2))
  const mark = await sharp(SOURCE)
    .extract(CROP)
    .resize(inner, inner, { fit: 'contain' })
    .toBuffer()

  await sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
    .composite([{ input: mark, gravity: 'center' }])
    .flatten({ background: BACKGROUND })
    .png()
    .toFile(outPath)

  console.log('generated', outPath)
}

async function main() {
  await makeIcon('public/icon-512.png', 512)
  await makeIcon('public/icon-192.png', 192)
  await makeIcon('public/favicon-32.png', 32, 0.06)
  await makeIcon('public/apple-touch-icon.png', 180, 0.08)
}

main()

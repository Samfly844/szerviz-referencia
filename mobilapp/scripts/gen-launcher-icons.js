/**
 * VideoCheck launcher + PWA ikon generátor.
 * Forrás: public/logo.png (fekete logó, átlátszó háttér).
 * Kimenet: Android mipmap ikonok (legacy + round + adaptív foreground) minden
 * sűrűségre, fehér háttérrel (egyezik az ic_launcher_background #FFFFFF-fel),
 * valamint a PWA logo192/logo512.
 *
 * Újrafuttatás (pl. logócsere után):  node scripts/gen-launcher-icons.js
 * Utána: APK újrabuild (a natív res-be írunk, cap sync az ikonhoz nem kell).
 */
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'public', 'logo.png');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

// density → { legacy: ic_launcher px, fg: adaptív foreground px (108dp) }
const DENSITIES = {
  mdpi:    { legacy: 48,  fg: 108 },
  hdpi:    { legacy: 72,  fg: 162 },
  xhdpi:   { legacy: 96,  fg: 216 },
  xxhdpi:  { legacy: 144, fg: 324 },
  xxxhdpi: { legacy: 192, fg: 432 },
};

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

let logoBuf; // trimmelt logó (átlátszó szél levágva)

// A logót `scale` arányban, `bg` háttérrel egy size×size négyzetbe helyezi.
async function square(size, scale, bg) {
  const inner = Math.round(size * scale);
  const logo = await sharp(logoBuf)
    .resize(inner, inner, { fit: 'contain', background: CLEAR })
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();
}

// Round ikon: fehér kör átlátszó háttéren, középen a logó.
async function round(size, scale) {
  const inner = Math.round(size * scale);
  const logo = await sharp(logoBuf)
    .resize(inner, inner, { fit: 'contain', background: CLEAR })
    .toBuffer();
  const circle = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
    `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`
  );
  try {
    return await sharp(circle).composite([{ input: logo, gravity: 'center' }]).png().toBuffer();
  } catch {
    // ha az SVG-render nem elérhető: fehér négyzet (a launcher maszkolja)
    return square(size, scale, WHITE);
  }
}

async function main() {
  logoBuf = await sharp(SRC).trim().png().toBuffer();

  for (const [d, { legacy, fg }] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${d}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), await square(legacy, 0.82, WHITE));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), await round(legacy, 0.78));
    // adaptív foreground: logó a biztonságos zónában (~58%), ÁTLÁTSZÓ háttéren
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), await square(fg, 0.58, CLEAR));
  }

  // PWA ikonok (manifest.json) — fehér négyzet
  fs.writeFileSync(path.join(ROOT, 'public', 'logo192.png'), await square(192, 0.82, WHITE));
  fs.writeFileSync(path.join(ROOT, 'public', 'logo512.png'), await square(512, 0.82, WHITE));

  console.log('Launcher + PWA ikonok generálva (5 density + logo192/512).');
}

main().catch((e) => { console.error(e); process.exit(1); });

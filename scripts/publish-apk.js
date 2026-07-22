#!/usr/bin/env node
/**
 * APK publikálás: kimásolja a friss buildet a mobilapp/android/-ból a public/apk/
 * mappába `videocheck.apk` néven, és írja a version.json-t.
 *
 * Futtatás (a projekt gyökeréből vagy a mobilapp/-ból):
 *   node scripts/publish-apk.js [--version=1.0.1] [--min=1.0.0] [--release]
 *
 * Alapból debug build-et keres. --release esetén release build.
 * --min=X.Y.Z: kötelező (force) frissítés küszöb — az ennél régebbi appok
 *   blokkoló frissítési modalt kapnak. Megadás nélkül megőrzi a korábbi értéket.
 */

const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
const versionArg = args.find(a => a.startsWith('--version='))?.split('=')[1]
const minArg = args.find(a => a.startsWith('--min='))?.split('=')[1]
const releaseMode = args.includes('--release')

const ROOT = path.resolve(__dirname, '..')
const MOBILAPP = path.join(ROOT, 'mobilapp')
const SRC_DIR = path.join(MOBILAPP, 'android', 'app', 'build', 'outputs', 'apk', releaseMode ? 'release' : 'debug')
const SRC_FILE = releaseMode ? 'app-release.apk' : 'app-debug.apk'
const SRC = path.join(SRC_DIR, SRC_FILE)

const DEST_DIR = path.join(ROOT, 'public', 'apk')
const DEST = path.join(DEST_DIR, 'videocheck.apk')
const META = path.join(DEST_DIR, 'version.json')

if (!fs.existsSync(SRC)) {
  console.error(`❌ APK nem található: ${SRC}`)
  console.error(`   Először buildeld: cd mobilapp && npm run apk:${releaseMode ? 'release' : 'debug'}`)
  process.exit(1)
}

if (!fs.existsSync(DEST_DIR)) {
  fs.mkdirSync(DEST_DIR, { recursive: true })
}

fs.copyFileSync(SRC, DEST)

let version = versionArg
if (!version) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(MOBILAPP, 'package.json'), 'utf8'))
    version = pkg.version || '1.0.0'
  } catch {
    version = '1.0.0'
  }
}

// build.gradle szinkron — versionName + versionCode konzisztencia
const GRADLE = path.join(MOBILAPP, 'android', 'app', 'build.gradle')
if (fs.existsSync(GRADLE)) {
  try {
    const [maj, min, pat] = version.split('.').map(Number)
    const versionCode = maj * 10000 + min * 100 + pat
    let gradle = fs.readFileSync(GRADLE, 'utf8')
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${version}"`)
    fs.writeFileSync(GRADLE, gradle, 'utf8')
    console.log(`   build.gradle szinkronizálva: ${version} (code ${versionCode})`)
  } catch (e) {
    console.warn(`⚠️  build.gradle sync sikertelen: ${e.message}`)
  }
}

// minVersion (kötelező frissítés küszöb): --min= flag, vagy a korábbi version.json
// értékének megőrzése, egyébként "0.0.0" (nincs kényszerített frissítés).
let minVersion = minArg
if (!minVersion) {
  try {
    const prev = JSON.parse(fs.readFileSync(META, 'utf8'))
    minVersion = prev.minVersion || '0.0.0'
  } catch {
    minVersion = '0.0.0'
  }
}

const meta = {
  version,
  minVersion,
  releasedAt: new Date().toISOString(),
  build: releaseMode ? 'release' : 'debug',
}
fs.writeFileSync(META, JSON.stringify(meta, null, 2) + '\n')

const stat = fs.statSync(DEST)
const mb = Math.round((stat.size / (1024 * 1024)) * 10) / 10

console.log(`✅ APK publikálva:`)
console.log(`   ${DEST}`)
console.log(`   verzió: ${version}, méret: ${mb} MB, build: ${meta.build}, minVersion: ${minVersion}`)
console.log(`\nMost futtasd a deploy-t: fly deploy`)

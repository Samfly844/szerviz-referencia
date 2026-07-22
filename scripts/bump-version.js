#!/usr/bin/env node
/**
 * Mobilapp verzió bumper — egyetlen forrás: mobilapp/package.json
 *
 * Szinkronizálja:
 *   - mobilapp/package.json          version field
 *   - mobilapp/android/app/build.gradle  versionName + versionCode (auto-increment)
 *
 * Futtatás a projekt gyökeréből:
 *   node scripts/bump-version.js patch      → 2.8.0 → 2.8.1
 *   node scripts/bump-version.js minor      → 2.8.0 → 2.9.0
 *   node scripts/bump-version.js major      → 2.8.0 → 3.0.0
 *   node scripts/bump-version.js 2.9.1      → explicit verzió
 *   node scripts/bump-version.js            → csak kiírja a jelenlegi verziót
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const PKG_PATH = path.join(ROOT, 'mobilapp', 'package.json')
const GRADLE_PATH = path.join(ROOT, 'mobilapp', 'android', 'app', 'build.gradle')

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'))
}

function bumpSemver(version, type) {
  const [major, minor, patch] = version.split('.').map(Number)
  if (type === 'major') return `${major + 1}.0.0`
  if (type === 'minor') return `${major}.${minor + 1}.0`
  if (type === 'patch') return `${major}.${minor}.${patch + 1}`
  throw new Error(`Ismeretlen bump típus: ${type}`)
}

function semverToCode(version) {
  const [major, minor, patch] = version.split('.').map(Number)
  // versionCode: MAJOR*10000 + MINOR*100 + PATCH → monoton növekvő, max 2.28.99
  return major * 10000 + minor * 100 + patch
}

function syncGradle(gradlePath, versionName, versionCode) {
  let content = fs.readFileSync(gradlePath, 'utf8')
  content = content.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  content = content.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`)
  fs.writeFileSync(gradlePath, content, 'utf8')
}

// --- main ---
const arg = process.argv[2]
const pkg = readJson(PKG_PATH)
const currentVersion = pkg.version

if (!arg) {
  // Csak kiírja az aktuális állapotot
  let gradleCode = '?', gradleName = '?'
  try {
    const g = fs.readFileSync(GRADLE_PATH, 'utf8')
    gradleCode = (g.match(/versionCode\s+(\d+)/) || [])[1] || '?'
    gradleName = (g.match(/versionName\s+"([^"]+)"/) || [])[1] || '?'
  } catch {}
  console.log(`Jelenlegi verzió:`)
  console.log(`  package.json : ${currentVersion}`)
  console.log(`  build.gradle : ${gradleName} (versionCode ${gradleCode})`)
  console.log(`\nHasználat: node scripts/bump-version.js [patch|minor|major|X.Y.Z]`)
  process.exit(0)
}

let newVersion
if (/^\d+\.\d+\.\d+$/.test(arg)) {
  newVersion = arg
} else if (['patch', 'minor', 'major'].includes(arg)) {
  newVersion = bumpSemver(currentVersion, arg)
} else {
  console.error(`Hibás argumentum: "${arg}". Használj: patch | minor | major | X.Y.Z`)
  process.exit(1)
}

const newVersionCode = semverToCode(newVersion)

// package.json frissítés
pkg.version = newVersion
fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n', 'utf8')

// build.gradle szinkron
syncGradle(GRADLE_PATH, newVersion, newVersionCode)

console.log(`✅ Verzió frissítve: ${currentVersion} → ${newVersion}`)
console.log(`   package.json       : ${newVersion}`)
console.log(`   build.gradle name  : ${newVersion}`)
console.log(`   build.gradle code  : ${newVersionCode}`)
console.log(`\nKövetkező lépések:`)
console.log(`  1. cd mobilapp && npm run apk:release`)
console.log(`  2. node scripts/publish-apk.js --release`)
console.log(`  3. fly deploy`)

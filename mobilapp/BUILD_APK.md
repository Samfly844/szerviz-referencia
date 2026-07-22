# VideoCheck – APK build útmutató

A `mobilapp/` (React + Create React App) Capacitor segítségével natív Android
applikációként van becsomagolva. A buildelt `videocheck.apk` a dashboard QR
kódján keresztül lesz letölthető.

## Mit csinál az app?

Bejelentkezés után a főmenüben két nagy gomb:

1. **🛠️ Munkafelvétel** — érkezéskor a munkafelvevő képeket készít (műszerfal,
   rendszám, sérülések), csak a rendszámot kell kötelezően megadni. A többi
   adatot (alvázszám, ügyfél neve, telefon, email, műszaki lejárat) a dashboardon
   tudja kiegészíteni. Megjelenik: `/dashboard/munkak`.

2. **🎥 VideoCheck** — emelőgépen videót készít az autóról. Először az autót
   választja ki a meglévők közül (rendszám/VIN/ügyfél keresés), vagy újat
   rögzít. Új autó esetén minden kötelező mezőt ki kell tölteni (rendszám, VIN,
   ügyfél név, email, telefon) — feltöltés csak hiánytalan adatokkal lehetséges.
   Megjelenik: `/dashboard/videocheck`.

---

## 1) Egyszeri előfeltételek (csak elsőre)

A Capacitor Android build-hez kell:

- **Node.js 18+** (a projektben már megvan)
- **Java JDK 17** — letöltés: <https://adoptium.net/temurin/releases/?version=17>
- **Android Studio** + Android SDK — letöltés: <https://developer.android.com/studio>
  - Android Studio első indításkor: telepítse az ajánlott SDK-t (API 34 / Android 14)
  - Hozza létre a `local.properties` fájlt a `mobilapp/android/` mappában:
    ```properties
    sdk.dir=C:\\Users\\<USER>\\AppData\\Local\\Android\\Sdk
    ```

Környezeti változók (Windows):
```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.x.x-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
```

---

## 2) Capacitor inicializálás (egyszer, az első APK build előtt)

A `mobilapp/` gyökérben:

```bash
cd mobilapp

# 1. Capacitor dependencyk telepítése (a package.json már tartalmazza)
npm install

# 2. CRA production build (REACT_APP_API_URL=https://szerviz-videocheck.fly.dev)
npm run build

# 3. Android platform hozzáadása (csak elsőre kell)
npx cap add android

# 4. Web → natív szinkron
npx cap sync android
```

Ezután a `mobilapp/android/` mappa létrejön — ezt **nem commit-oljuk** a build
artifakt részeket (ld. `.gitignore`), csak a forrás fájlokat ha szeretnéd.

> **Tipp:** A `mobilapp/android/` mappát opcionálisan teljesen kihagyhatod a
> repóból, és minden buildkor regenerálod `npx cap add android`-dal. Ez tisztább
> CI-flow-t ad.

---

## 3) Debug APK build (gyors, signing key nélkül)

```bash
cd mobilapp
npm run apk:debug

# vagy manuálisan:
npm run build
npx cap sync android
cd android
./gradlew assembleDebug    # Linux/Mac
gradlew.bat assembleDebug  # Windows
```

Az APK ide kerül:
```
mobilapp/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 4) Release APK build (signed, éles használatra)

### 4a) Signing keystore generálás (egyszer)

```bash
cd mobilapp
keytool -genkeypair -v -keystore videocheck-release.keystore \
  -alias videocheck -keyalg RSA -keysize 2048 -validity 10000
```

Jegyzeted le biztos helyre:
- a keystore jelszót
- a key alias-t (`videocheck`)
- a key jelszót

> ⚠️ **A `.keystore` fájl NEM kerülhet repóba** (a `.gitignore` már kizárja).
> Tárold biztonságos helyen — ha elveszik, nem tudod frissíteni az appot a
> Google Play-en, és a felhasználóknak újra kell telepíteniük.

### 4b) Gradle signing config

Hozz létre egy `mobilapp/android/keystore.properties` fájlt:

```properties
storeFile=../videocheck-release.keystore
storePassword=A_KEYSTORE_JELSZO
keyAlias=videocheck
keyPassword=A_KEY_JELSZO
```

És a `mobilapp/android/app/build.gradle`-ban (a `cap add android` után
generálódik) szúrd be a `signingConfigs`-ot:

```gradle
android {
    // ...
    signingConfigs {
        release {
            def keystoreProps = new Properties()
            keystoreProps.load(new FileInputStream(file("../keystore.properties")))
            storeFile file(keystoreProps['storeFile'])
            storePassword keystoreProps['storePassword']
            keyAlias keystoreProps['keyAlias']
            keyPassword keystoreProps['keyPassword']
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled false
        }
    }
}
```

### 4c) Release APK build

```bash
cd mobilapp
npm run apk:release
```

Output:
```
mobilapp/android/app/build/outputs/apk/release/app-release.apk
```

---

## 5) APK publikálás a dashboardra

A `scripts/publish-apk.js` automatikusan kimásolja az APK-t a
`public/apk/videocheck.apk` helyre és frissíti a `version.json`-t.

```bash
# Debug build publikálás
node scripts/publish-apk.js

# Release build publikálás konkrét verzióval
node scripts/publish-apk.js --release --version=1.0.1
```

Ezután:

```bash
fly deploy
```

A dashboardon a QR kód innentől a friss APK-t adja le.

---

## 6) Mit kell tudni a felhasználónak telepítéskor?

Mobiltelefonon:

1. Beolvassa a dashboardon megjelenő QR kódot a kamerájával.
2. A megnyíló `/app-letoltes` oldalon megnyomja az „APK letöltése" gombot.
3. A letöltött `videocheck.apk`-t megnyitja → a rendszer kérdezi:
   „Ismeretlen forrásból származó alkalmazások telepítése" → engedélyezi.
4. Telepítés → az ikon megjelenik a kezdőképernyőn.

A `/app-letoltes` oldalon ez a sorrend lépésről lépésre le van írva magyarul.

---

## 7) Verziónövelés

Új release esetén:

1. `mobilapp/package.json` → `version` mező növelése (pl. `1.0.0` → `1.0.1`)
2. `mobilapp/android/app/build.gradle` → `versionCode` és `versionName`
   szinkronizálása (a `versionCode` integer, mindig nő)
3. Build + publish + deploy:
   ```bash
   cd mobilapp && npm run apk:release
   node ../scripts/publish-apk.js --release --version=1.0.1
   cd .. && fly deploy
   ```

---

## Hibakeresés

- **„SDK location not found"** — hiányzik a `mobilapp/android/local.properties`
  vagy az `ANDROID_HOME` env változó.
- **„Could not find JDK 17"** — `$env:JAVA_HOME` nincs beállítva 17-es JDK-ra.
- **„App nem nyit URL-t, fehér képernyő"** — `mobilapp/.env.production` rossz
  `REACT_APP_API_URL`-t tartalmaz; ellenőrizd hogy `https://` és nem `http://`.
- **„Gradle build failure: SDK 34 nincs telepítve"** — Android Studio →
  SDK Manager → telepítsd az API 34 / Android 14-et.

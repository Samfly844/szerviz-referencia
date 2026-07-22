# APK kiadási mappa

A `videocheck.apk` fájlnak ide kell kerülnie, hogy a dashboard QR kódos
letöltése működjön.

A buildelési lépéseket lásd: [`mobilapp/BUILD_APK.md`](../../mobilapp/BUILD_APK.md).

## Tartalom

- `videocheck.apk` – a kiadott Android applikáció
- `version.json` – verzió meta (opcionális, automatikus a publish scriptből)

```json
{
  "version": "1.0.0",
  "releasedAt": "2026-05-20T00:00:00.000Z"
}
```

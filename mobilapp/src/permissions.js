/**
 * A natív kamera + mikrofon permission "warm-up" — a sikeres bejelentkezés után
 * meghívjuk, hogy az Android system permission dialog felugorjon. Néhány másodpercig
 * elindítjuk a streamet, majd azonnal leállítjuk. A felhasználó látja a dialog-ot
 * és engedélyezheti — onnantól a tényleges kamera felhasználáshoz nem kell újra kérni.
 */
export async function warmUpKameraPermission() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    // Azonnal leállítjuk — csak a permission megszerzése volt a cél
    stream.getTracks().forEach(t => t.stop());
  } catch {
    // Csendben elnyeljük — ha a user nem engedélyezte, majd a tényleges kameranyitásnál
    // még egyszer megpróbáljuk és akkor mutatjuk a hibát
  }
}

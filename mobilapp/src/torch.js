// Vaku (torch) vezérlés — natív Capacitor plugin elsődleges úttal, web fallbackkel.
//
// Miért: a web MediaStream `applyConstraints({ torch })` API Android WebView-ban
// megbízhatatlan (sok eszközön a capability false, vagy „lefut de nem fog"). A
// @capawesome/capacitor-torch natívon a Camera2 `setTorchMode()`-ot hívja, ami a
// getUserMedia stream-től FÜGGETLENÜL kapcsolja a hátsó LED-et — ez a megbízható út.
//
// Stratégia (torchSet): 1) natív plugin → 2) plugin web-módban (stream) → 3) nyers
// applyConstraints az élő stream-en. Az első sikeres nyer; minden ág hibatűrő.
import { Capacitor } from '@capacitor/core';
import { Torch } from '@capawesome/capacitor-torch';

const isNative = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};

// Bekapcsolható-e a vaku? Natívon a plugin Camera2 alapján válaszol (a stream
// lejátszásától függetlenül), web-en a track capability a tartalék.
export async function torchAvailable(stream) {
  try {
    const { available } = await Torch.isAvailable();
    if (available) return true;
  } catch { /* plugin nem elérhető (pl. böngészős dev) — web becslés alább */ }
  try {
    const track = stream?.getVideoTracks?.()[0];
    return !!track?.getCapabilities?.().torch;
  } catch { return false; }
}

// Vaku be/ki. Visszatérés: true ha valamelyik út elfogadta, false ha egyik sem.
export async function torchSet(on, stream) {
  // 1) Natív plugin — Camera2 setTorchMode, stream-független, legmegbízhatóbb.
  if (isNative()) {
    try {
      if (on) await Torch.enable(); else await Torch.disable();
      return true;
    } catch { /* ütközhet aktív capture-rel egyes eszközökön → web fallback */ }
  }
  // 2) Plugin web-módban: az aktív stream video-trackjén alkalmazza a torch-ot.
  try {
    if (on) await Torch.enable({ stream }); else await Torch.disable({ stream });
    return true;
  } catch { /* utolsó tartalék alább */ }
  // 3) Nyers applyConstraints az élő stream-en.
  try {
    const track = stream?.getVideoTracks?.()[0];
    if (!track) return false;
    await track.applyConstraints({ advanced: [{ torch: on }] });
    return true;
  } catch {
    return false;
  }
}

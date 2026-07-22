// Auth-adatok (API token + felhasználó) tárolása.
// Androidon a Capacitor Preferences natív SharedPreferences-be ír — a WebView
// localStorage-ával ellentétben nem része a WebView-adatbázisnak, és az
// allowBackup=false manifest-beállítással backupból sem nyerhető ki.
// Weben/dev-ben a plugin localStorage-ra esik vissza (ott nincs jobb opció).
//
// Migráció: az első betöltéskor a korábbi localStorage-ban tárolt tokent
// átköltöztetjük Preferences-be, majd töröljük a localStorage-ból.

import { Preferences } from '@capacitor/preferences';

const TOKEN_KEY = 'vc_token';
const USER_KEY = 'vc_user';

// Szinkron cache — a queue-worker (UploadQueue) stale-ref fallbackjéhez.
let cachedToken = null;

export function getCachedToken() {
  return cachedToken;
}

export async function loadAuth() {
  try {
    let { value: token } = await Preferences.get({ key: TOKEN_KEY });
    let { value: userJson } = await Preferences.get({ key: USER_KEY });

    // Egyszeri migráció a régi localStorage-ból
    if (!token) {
      const legacyToken = localStorage.getItem(TOKEN_KEY);
      const legacyUser = localStorage.getItem(USER_KEY);
      if (legacyToken) {
        token = legacyToken;
        userJson = legacyUser;
        await Preferences.set({ key: TOKEN_KEY, value: legacyToken });
        if (legacyUser) await Preferences.set({ key: USER_KEY, value: legacyUser });
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }

    if (token && userJson) {
      cachedToken = token;
      return { token, felhasznalo: JSON.parse(userJson) };
    }
  } catch {}
  return null;
}

export async function saveAuth(token, felhasznalo) {
  cachedToken = token;
  try {
    await Preferences.set({ key: TOKEN_KEY, value: token });
    await Preferences.set({ key: USER_KEY, value: JSON.stringify(felhasznalo) });
  } catch {}
}

export async function clearAuth() {
  cachedToken = null;
  try {
    await Preferences.remove({ key: TOKEN_KEY });
    await Preferences.remove({ key: USER_KEY });
  } catch {}
  // Védekező takarítás: ha egy régi appverzió még localStorage-ba írt volna
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {}
}

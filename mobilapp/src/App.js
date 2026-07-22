import React, { useState, useEffect, useRef } from 'react';
import { LogOut } from 'lucide-react';
import pkg from '../package.json';
import Login from './pages/Login';
import Register from './pages/Register';
import Videocheck from './pages/Videocheck';
import { UploadQueueProvider } from './UploadQueue';
import UploadStatusBar from './UploadStatusBar';
import UpdateChecker from './UpdateChecker';
import { warmUpKameraPermission } from './permissions';
import { loadAuth, saveAuth, clearAuth } from './authStorage';
import './App.css';

const APP_VERSION = pkg.version;

function AppCore() {
  const [betoltve, setBetoltve] = useState(false);
  const [token, setToken] = useState(null);
  const [felhasznalo, setFelhasznalo] = useState(null);
  const [oldal, setOldal] = useState('login');
  const [initialForm, setInitialForm] = useState(null);
  // A felvétel képernyő remount-kulcsa — az „Újrafelvenni" (initialForm) váltásnál nő
  const [felvKey, setFelvKey] = useState(0);
  const [reauthMsg, setReauthMsg] = useState(null);
  const oldalRef = useRef(oldal);
  useEffect(() => { oldalRef.current = oldal; }, [oldal]);

  // Mentett munkamenet betöltése (natív Preferences, localStorage-migrációval).
  useEffect(() => {
    let mounted = true;
    loadAuth().then(mentett => {
      if (!mounted) return;
      if (mentett) {
        setToken(mentett.token);
        setFelhasznalo(mentett.felhasznalo);
        setOldal('felvetel');
      }
      setBetoltve(true);
    });
    return () => { mounted = false; };
  }, []);

  // Érvénytelen/lejárt API kulcs (401) → kijelentkeztetés + újra-belépés kérése.
  // A feltöltési queue automatikusan folytatódik, amint friss token érkezik.
  useEffect(() => {
    const handler = () => {
      clearAuth();
      setToken(null);
      setFelhasznalo(null);
      setReauthMsg('A munkamenet lejárt. Jelentkezzen be újra — a feltöltés automatikusan folytatódik.');
      setOldal('login');
    };
    window.addEventListener('vc-auth-invalid', handler);
    return () => window.removeEventListener('vc-auth-invalid', handler);
  }, []);

  // Android hardware back gomb — Capacitor App plugin
  useEffect(() => {
    let kezelo;
    let mounted = true;
    (async () => {
      try {
        const { App: CapApp } = await import('@capacitor/app');
        kezelo = await CapApp.addListener('backButton', () => {
          if (!mounted) return;
          const akt = oldalRef.current;
          if (akt === 'register') {
            // Regisztrációból vissza a loginba
            setOldal('login');
          } else {
            // A felvétel képernyő a főoldal → kilépés az appból
            CapApp.exitApp();
          }
        });
      } catch {
        // web/dev környezet: nincs Capacitor — figyelmen kívül hagyjuk
      }
    })();
    return () => {
      mounted = false;
      kezelo?.remove?.();
    };
  }, []);

  const bejelentkezve = (adat) => {
    saveAuth(adat.token, { nev: adat.nev, email: adat.email });
    setReauthMsg(null);
    setToken(adat.token);
    setFelhasznalo({ nev: adat.nev, email: adat.email });
    setOldal('felvetel');
    // A felvétel képernyő betöltése után 500 ms múlva proaktívan kérjük a
    // kamera+mic permission-t — így a felhasználó már a belépést követően
    // találkozik a system dialog-gal, nem az első felvétel indításakor.
    setTimeout(() => { warmUpKameraPermission(); }, 500);
  };

  const kijelentkezes = () => {
    clearAuth();
    setToken(null);
    setFelhasznalo(null);
    setOldal('login');
  };

  const ujFelvetel = (form = null) => {
    setInitialForm(form);
    setFelvKey(k => k + 1); // remount, hogy az előtöltött adatok érvényesüljenek
    setOldal('felvetel');
  };

  return (
    <UploadQueueProvider token={token}>
      <div className="mobil-app">
        <div className="mobil-topbar">
          <div className="mobil-logo-ikon">
            <img src="/logo.png" alt="VideoCheck" style={{ width: 22, height: 22, objectFit: 'contain' }} />
          </div>
          <span className="mobil-logo-cim">VideoCheck</span>
          <div className="topbar-ikonok">
            <span className="mobil-logo-ver">v{APP_VERSION}</span>
            {felhasznalo ? (
              <button className="topbar-icon-btn" onClick={kijelentkezes} title="Kijelentkezés">
                <LogOut size={16} />
              </button>
            ) : null}
          </div>
        </div>

        <UpdateChecker />

        {/* betoltve-gate: a mentett munkamenet aszinkron töltődik (Preferences) —
            addig ne villanjon fel a login képernyő bejelentkezett usernek. */}
        {betoltve && oldal === 'login' && (
          <Login onSiker={bejelentkezve} onRegiszter={() => setOldal('register')} figyelmeztetes={reauthMsg} />
        )}
        {betoltve && oldal === 'register' && (
          <Register onSiker={bejelentkezve} onLogin={() => setOldal('login')} />
        )}
        {oldal === 'felvetel' && (
          <Videocheck key={felvKey} initialForm={initialForm} />
        )}

        {felhasznalo && (
          <UploadStatusBar
            onUjraFelvenni={(tipus, payload) => ujFelvetel(payload)}
          />
        )}
      </div>
    </UploadQueueProvider>
  );
}

export default function App() {
  return <AppCore />;
}

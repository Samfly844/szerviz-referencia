import React, { useEffect, useState } from 'react';
import { Download, X, AlertTriangle } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import pkg from '../package.json';

const API = process.env.REACT_APP_API_URL || 'http://localhost:3000';

// Egyszerű semver-összehasonlítás: igaz, ha `remote` újabb, mint `local`.
function ujabbVerzio(remote, local) {
  const r = String(remote).split('.').map(n => parseInt(n, 10) || 0);
  const l = String(local).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((r[i] || 0) > (l[i] || 0)) return true;
    if ((r[i] || 0) < (l[i] || 0)) return false;
  }
  return false;
}

// Natív (telepített) verzió lekérése Capacitorból; web/fallback: package.json.
async function helyiVerzio() {
  try {
    const info = await CapApp.getInfo();
    if (info?.version) return info.version;
  } catch { /* web vagy nem elérhető — fallback */ }
  return pkg.version;
}

// App indításkor lekéri a publikált /apk/version.json-t.
//  - ha az app a minVersion alatt van  → KÖTELEZŐ (blokkoló) frissítési modal
//  - ha csak a legújabbnál régebbi      → elrejthető soft frissítési sáv
// Hiba/offline esetén néma.
export default function UpdateChecker() {
  const [ujVer, setUjVer] = useState(null);
  const [force, setForce] = useState(false);
  const [helyi, setHelyi] = useState(pkg.version);
  const [elrejt, setElrejt] = useState(false);

  useEffect(() => {
    let aktiv = true;
    (async () => {
      const local = await helyiVerzio();
      if (!aktiv) return;
      setHelyi(local);
      try {
        const r = await fetch(`${API}/apk/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const d = await r.json();
        if (!aktiv || !d?.version) return;
        // Kötelező frissítés, ha a telepített verzió a minVersion alatt van.
        if (d.minVersion && ujabbVerzio(d.minVersion, local)) {
          setUjVer(d.version);
          setForce(true);
        } else if (ujabbVerzio(d.version, local)) {
          setUjVer(d.version);
        }
      } catch { /* offline / nincs publikált verzió — néma */ }
    })();
    return () => { aktiv = false; };
  }, []);

  if (!ujVer) return null;

  // ── KÖTELEZŐ FRISSÍTÉS — blokkoló, nem elrejthető overlay ──
  if (force) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
        background: 'rgba(7,12,13,0.92)', backdropFilter: 'blur(6px)',
      }}>
        <div style={{
          width: '100%', maxWidth: 360, borderRadius: 18, padding: '28px 22px',
          background: 'linear-gradient(180deg,#101A1C,#0A0F11)',
          border: '1px solid rgba(45,212,191,0.30)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.6), 0 0 40px -8px rgba(45,212,191,0.35)',
          textAlign: 'center', color: '#ECF7F5',
        }}>
          <div style={{
            width: 56, height: 56, margin: '0 auto 16px', borderRadius: 16,
            display: 'grid', placeItems: 'center',
            background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.3)',
          }}>
            <AlertTriangle size={28} color="#FBBF24" />
          </div>
          <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 8, letterSpacing: '-0.01em' }}>
            Kötelező frissítés
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'rgba(236,247,245,0.62)', marginBottom: 20 }}>
            Az alkalmazás új, kötelező verziója elérhető (<strong style={{ color: '#5EEAD4' }}>v{ujVer}</strong>).
            A folytatáshoz frissítsd az appot — a jelenlegi verzió (v{helyi}) már nem támogatott.
          </div>
          <a
            href={`${API}/app-letoltes`}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              width: '100%', boxSizing: 'border-box',
              fontWeight: 800, fontSize: 14.5, textDecoration: 'none', color: '#04211d',
              background: 'linear-gradient(135deg,#2DD4BF,#22D3EE)',
              padding: '13px 18px', borderRadius: 12,
              boxShadow: '0 8px 22px -6px rgba(45,212,191,0.5)',
            }}
          >
            <Download size={17} /> Frissítés letöltése
          </a>
        </div>
      </div>
    );
  }

  // ── SOFT frissítési sáv — elrejthető ──
  if (elrejt) return null;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '10px 14px', margin: '0',
      background: 'rgba(45,212,191,0.12)',
      borderBottom: '1px solid rgba(45,212,191,0.22)',
      fontSize: 13, color: 'var(--text, #ECF7F5)',
    }}>
      <Download size={16} style={{ flexShrink: 0, color: '#2DD4BF' }} />
      <span style={{ flex: 1, lineHeight: 1.3 }}>
        Új verzió elérhető: <strong>v{ujVer}</strong>
        <span style={{ color: 'var(--text2, rgba(236,247,245,0.58))' }}> (jelenlegi: v{helyi})</span>
      </span>
      <a
        href={`${API}/app-letoltes`}
        target="_blank"
        rel="noreferrer"
        style={{
          flexShrink: 0, fontWeight: 700, textDecoration: 'none',
          color: '#04211d', background: 'linear-gradient(135deg,#2DD4BF,#22D3EE)',
          padding: '5px 12px', borderRadius: 8, fontSize: 12.5,
        }}
      >
        Frissítés
      </a>
      <button
        onClick={() => setElrejt(true)}
        aria-label="Bezárás"
        style={{ flexShrink: 0, background: 'none', border: 'none', color: 'var(--text2, rgba(236,247,245,0.58))', cursor: 'pointer', display: 'flex', padding: 2 }}
      >
        <X size={15} />
      </button>
    </div>
  );
}

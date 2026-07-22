import React, { useState } from 'react';
import axios from 'axios';
import { Mail, Lock, LogIn, UserPlus, AlertCircle, ShieldCheck } from 'lucide-react';

const API = process.env.REACT_APP_API_URL || 'http://localhost:3000';

export default function Login({ onSiker, onRegiszter, figyelmeztetes }) {
  const [form, setForm] = useState({ email: '', jelszo: '' });
  const [totpKod, setTotpKod] = useState('');
  const [mfaSzukseges, setMfaSzukseges] = useState(false);
  const [betoltes, setBetoltes] = useState(false);
  const [hiba, setHiba] = useState(null);

  const v = e => setForm({ ...form, [e.target.name]: e.target.value });

  const bejelentkezes = async () => {
    if (!form.email || !form.jelszo) { setHiba('Email és jelszó kötelező!'); return; }
    if (mfaSzukseges && !totpKod.trim()) { setHiba('Add meg a hitelesítő kódot!'); return; }
    setBetoltes(true); setHiba(null);
    try {
      const res = await axios.post(`${API}/api/mobile/auth/login`, {
        email: form.email.trim(),
        password: form.jelszo,
        ...(mfaSzukseges ? { totpCode: totpKod.trim() } : {}),
      });
      if (res.data?.mfaRequired) {
        setMfaSzukseges(true);
        return;
      }
      onSiker(res.data);
    } catch (err) {
      setHiba(err.response?.data?.hiba || 'Bejelentkezési hiba!');
    } finally {
      setBetoltes(false);
    }
  };

  return (
    <main className="auth-oldal">
      <div className="auth-logo">
        <div className="mobil-logo-ikon"><img src="/logo.png" alt="VideoCheck" style={{ width: 22, height: 22, objectFit: 'contain' }} /></div>
        <span className="auth-logo-cim">VideoCheck</span>
      </div>

      <h2 className="auth-cim">Bejelentkezés</h2>
      <p className="auth-alcim">Lépjen be a műhely fiókjába</p>

      {figyelmeztetes && (
        <div className="m-uzenet" role="status" aria-live="polite" style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)', color: '#f59e0b' }}>
          <AlertCircle size={14} />{figyelmeztetes}
        </div>
      )}

      <div className="m-form-csoport">
        <label className="m-label" htmlFor="login-email"><Mail size={11} style={{ marginRight: 5 }} />Email cím</label>
        <input
          id="login-email"
          name="email" type="email" value={form.email} onChange={v}
          placeholder="pl. nev@email.hu" autoComplete="email" inputMode="email"
          disabled={mfaSzukseges}
        />
      </div>
      <div className="m-form-csoport">
        <label className="m-label" htmlFor="login-jelszo"><Lock size={11} style={{ marginRight: 5 }} />Jelszó</label>
        <input
          id="login-jelszo"
          name="jelszo" type="password" value={form.jelszo} onChange={v}
          placeholder="••••••••" autoComplete="current-password"
          disabled={mfaSzukseges}
        />
      </div>

      {mfaSzukseges && (
        <div className="m-form-csoport">
          <label className="m-label" htmlFor="login-totp"><ShieldCheck size={11} style={{ marginRight: 5 }} />Hitelesítő kód</label>
          <input
            id="login-totp"
            name="totpKod" type="text" inputMode="numeric" autoComplete="one-time-code"
            value={totpKod} onChange={e => setTotpKod(e.target.value)}
            placeholder="6 jegyű kód" maxLength={6} autoFocus
          />
        </div>
      )}

      {hiba && <div className="m-uzenet m-uzenet-hiba" role="alert" aria-live="assertive"><AlertCircle size={14} />{hiba}</div>}

      <button className="m-gomb m-gomb-primary" onClick={bejelentkezes} disabled={betoltes}>
        <LogIn size={16} />
        {betoltes ? 'Bejelentkezés...' : 'Bejelentkezés'}
      </button>

      <button className="m-gomb m-gomb-ghost" onClick={onRegiszter}>
        <UserPlus size={16} />
        Nincs még fiókod? Regisztrálj
      </button>
    </main>
  );
}

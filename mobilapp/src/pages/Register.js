import React, { useState } from 'react';
import axios from 'axios';
import { User, Mail, Phone, Building2, Lock, UserPlus, LogIn, AlertCircle } from 'lucide-react';

const API = process.env.REACT_APP_API_URL || 'http://localhost:3000';

export default function Register({ onSiker, onLogin }) {
  const [form, setForm] = useState({ nev: '', email: '', jelszo: '', jelszo2: '', telefon: '', ceg: '' });
  const [betoltes, setBetoltes] = useState(false);
  const [hiba, setHiba] = useState(null);

  const v = e => setForm({ ...form, [e.target.name]: e.target.value });

  const regisztracio = async () => {
    if (!form.nev)    { setHiba('Név megadása kötelező!'); return; }
    if (!form.email)  { setHiba('Email megadása kötelező!'); return; }
    if (!form.jelszo) { setHiba('Jelszó megadása kötelező!'); return; }
    if (form.jelszo.length < 8) { setHiba('A jelszónak legalább 8 karakter hosszúnak kell lennie.'); return; }
    if (form.jelszo !== form.jelszo2) { setHiba('A két jelszó nem egyezik!'); return; }

    setBetoltes(true); setHiba(null);
    try {
      const res = await axios.post(`${API}/api/mobile/auth/register`, {
        nev: form.nev.trim(),
        email: form.email.trim(),
        password: form.jelszo,
        telefon: form.telefon.trim() || undefined,
        ceg: form.ceg.trim() || undefined,
      });
      onSiker(res.data);
    } catch (err) {
      setHiba(err.response?.data?.hiba || 'Regisztrációs hiba!');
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

      <h2 className="auth-cim">Regisztráció</h2>
      <p className="auth-alcim">30 napos ingyenes próbaidőszak</p>

      {/* Tableten/nagyobb nézetben a rövidebb mezőpárok 2 oszlopba rendeződnek
          (.m-form-grid), mobilon a DOM-sorrend szerint egymás alatt maradnak. */}
      <div className="m-form-grid">
        <div className="m-form-csoport">
          <label className="m-label" htmlFor="reg-nev"><User size={11} style={{ marginRight: 5 }} />Teljes név *</label>
          <input id="reg-nev" name="nev" value={form.nev} onChange={v} placeholder="pl. Kovács János" autoComplete="name" />
        </div>
        <div className="m-form-csoport">
          <label className="m-label" htmlFor="reg-email"><Mail size={11} style={{ marginRight: 5 }} />Email cím *</label>
          <input id="reg-email" name="email" type="email" value={form.email} onChange={v} placeholder="pl. nev@email.hu" autoComplete="email" inputMode="email" />
        </div>
      </div>
      <div className="m-form-grid">
        <div className="m-form-csoport">
          <label className="m-label" htmlFor="reg-telefon"><Phone size={11} style={{ marginRight: 5 }} />Telefonszám</label>
          <input id="reg-telefon" name="telefon" type="tel" value={form.telefon} onChange={v} placeholder="pl. +36 30 123 4567" autoComplete="tel" inputMode="tel" />
        </div>
        <div className="m-form-csoport">
          <label className="m-label" htmlFor="reg-ceg"><Building2 size={11} style={{ marginRight: 5 }} />Cég neve</label>
          <input id="reg-ceg" name="ceg" value={form.ceg} onChange={v} placeholder="pl. Kovács Autószerviz Kft." autoComplete="organization" />
        </div>
      </div>
      <div className="m-form-csoport">
        <label className="m-label" htmlFor="reg-jelszo"><Lock size={11} style={{ marginRight: 5 }} />Jelszó *</label>
        <input id="reg-jelszo" name="jelszo" type="password" value={form.jelszo} onChange={v} placeholder="Min. 8 karakter" autoComplete="new-password" />
      </div>
      <div className="m-form-csoport">
        <label className="m-label" htmlFor="reg-jelszo2"><Lock size={11} style={{ marginRight: 5 }} />Jelszó megerősítése *</label>
        <input id="reg-jelszo2" name="jelszo2" type="password" value={form.jelszo2} onChange={v} placeholder="••••••••" autoComplete="new-password" />
      </div>

      {hiba && <div className="m-uzenet m-uzenet-hiba" role="alert" aria-live="assertive"><AlertCircle size={14} />{hiba}</div>}

      <button className="m-gomb m-gomb-primary" onClick={regisztracio} disabled={betoltes}>
        <UserPlus size={16} />
        {betoltes ? 'Regisztráció...' : 'Regisztráció'}
      </button>

      <button className="m-gomb m-gomb-ghost" onClick={onLogin}>
        <LogIn size={16} />
        Már van fiókod? Jelentkezz be
      </button>
    </main>
  );
}

import React from 'react';
import { CheckCircle2, Wrench, Video, ArrowLeft } from 'lucide-react';

export default function Siker({ id, tipus, ujFelvetel }) {
  const cimke = tipus === 'munkafelvetel' ? 'Munkafelvétel' : 'VideoCheck';
  const TipusIkon = tipus === 'munkafelvetel' ? Wrench : Video;

  return (
    <main className="m-siker-oldal" role="status" aria-live="polite">
      <div className="m-siker-ikon"><CheckCircle2 size={42} /></div>
      <h2 className="m-siker-cim">{cimke} sikeresen feltöltve!</h2>
      <p className="m-siker-szoveg">
        Az adatok és médiafájlok feltöltésre kerültek a szerverre.
        A műhely dashboardján bármikor megnyitható és kiegészíthető.
      </p>
      <div className="m-id-doboz hud-corners-sm">
        <TipusIkon size={13} style={{ verticalAlign: -2, marginRight: 6 }} /> Azonosító: {id}
      </div>
      <button className="m-gomb m-gomb-primary" onClick={ujFelvetel}>
        <ArrowLeft size={16} /> Vissza a főmenübe
      </button>
    </main>
  );
}

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Wrench, Camera, RefreshCw, X, Upload, AlertCircle, Image as ImageIcon, Zap, ZapOff } from 'lucide-react';
import { useUploadQueue } from '../UploadQueue';
import { torchAvailable, torchSet } from '../torch';

const CAPTURE_JPEG_Q = 0.85;

export default function Munkafelvetel({ onSiker, initialForm }) {
  const { enqueue } = useUploadQueue();
  const [mediaLista, setMediaLista] = useState([]);
  const [kameraAktiv, setKameraAktiv] = useState(false);
  const [kameraHiba, setKameraHiba] = useState(null);
  const [hatra, setHatra] = useState(true);
  const [kameraValt, setKameraValt] = useState(false);
  const [flashAktiv, setFlashAktiv] = useState(false);
  const [flashTamogatott, setFlashTamogatott] = useState(false);
  const [kepFlash, setKepFlash] = useState(false); // fehér felvillanás kép készítésekor

  const videoElemRef = useRef(null);
  const streamRef = useRef(null);
  // flashAktiv → ref szinkron, hogy a stabil (üres deps) kameraLeall/kameraCsere
  // callback-ek a torch tényleges állapotát lássák leálláskor/váltáskor.
  const flashAktivRef = useRef(false);
  useEffect(() => { flashAktivRef.current = flashAktiv; }, [flashAktiv]);

  // mediaLista → ref szinkron, hogy az unmount-cleanup a legfrissebb blob URL-eket
  // lássa. Vissza-navigációnál (megszakított felvétel) ezek felszabadulnak; sikeres
  // feltöltésnél a lista addigra üres (feltolt() resetel), nincs interferencia.
  const mediaListaRef = useRef([]);
  useEffect(() => { mediaListaRef.current = mediaLista; }, [mediaLista]);
  useEffect(() => () => {
    mediaListaRef.current.forEach(m => { try { URL.revokeObjectURL(m.url); } catch {} });
  }, []);

  const [form, setForm] = useState({
    rendszam: initialForm?.rendszam || '',
    alvazsszam: initialForm?.alvazsszam || '',
    megjegyzes: initialForm?.megjegyzes || '',
  });

  const [hiba, setHiba] = useState(null);

  const v = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  // Közös helper — facingMode 'exact'-et NEM használ (Androidon problémás)
  const kameraStreamSzerez = async (facing) => {
    const proba = async (videoConstraints) => navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...videoConstraints },
    });
    let stream;
    try {
      stream = await proba({ facingMode: facing });
    } catch {
      stream = await proba({});
    }
    const videoTracks = stream.getVideoTracks();
    if (!videoTracks.length || videoTracks[0].readyState !== 'live') {
      stream.getTracks().forEach(t => t.stop());
      throw new Error('Nincs élő videó track');
    }
    return stream;
  };

  const kameraStreamRogzit = async (stream) => {
    const v = videoElemRef.current;
    if (!v) throw new Error('Video elem nem található');
    v.srcObject = stream;
    v.muted = true;
    v.playsInline = true;
    try {
      await v.play();
    } catch (e) {
      await new Promise(r => setTimeout(r, 100));
      try { await v.play(); } catch { throw new Error('Videó nem indítható: ' + (e.message || 'autoplay blokkolva')); }
    }
  };

  const flashKapcsol = async () => {
    const uj = !flashAktiv;
    flashAktivRef.current = uj;
    setFlashAktiv(uj);
    setKameraHiba(null);
    const ok = await torchSet(uj, streamRef.current);
    if (!ok) {
      flashAktivRef.current = !uj;
      setFlashAktiv(!uj);
      setKameraHiba(hatra ? 'A vaku ezen a kamerán nem támogatott.' : 'A vaku csak a hátsó kamerával működik — váltson kamerát.');
      setTimeout(() => setKameraHiba(null), 2500);
    }
  };

  const kameraMegnyit = useCallback(async () => {
    setKameraHiba(null);
    try {
      const stream = await kameraStreamSzerez(hatra ? 'environment' : 'user');
      streamRef.current = stream;
      setKameraAktiv(true);
      setFlashTamogatott(await torchAvailable(stream));
      // Várjunk 2 frame-et hogy a video elem mountolódjon
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await kameraStreamRogzit(stream);
      // A torch capability sok eszközön csak a stream tényleges elindulása után
      // jelenik meg — ezért a play() után újra ellenőrizzük.
      setFlashTamogatott(await torchAvailable(stream));
    } catch (e) {
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      setKameraAktiv(false);
      setKameraHiba('Kamera nem elérhető: ' + (e.message || 'engedély szükséges'));
    }
  }, [hatra]);

  const kameraLeall = useCallback(() => {
    // A natív torch (Camera2 setTorchMode) a stream-től FÜGGETLENÜL ég — a stream
    // track-jeinek leállítása önmagában NEM oltja el a vakut, ki kell kapcsolni.
    if (flashAktivRef.current) {
      torchSet(false, streamRef.current).catch(() => {});
      flashAktivRef.current = false;
    }
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoElemRef.current) videoElemRef.current.srcObject = null;
    setKameraAktiv(false);
    setFlashAktiv(false);
    setFlashTamogatott(false);
  }, []);

  useEffect(() => () => kameraLeall(), [kameraLeall]);

  // Body scroll lock + fullscreen mode amikor a kamera aktív
  useEffect(() => {
    if (kameraAktiv) {
      document.body.classList.add('kamera-aktiv');
    } else {
      document.body.classList.remove('kamera-aktiv');
    }
    return () => document.body.classList.remove('kamera-aktiv');
  }, [kameraAktiv]);

  const kepKeszit = async () => {
    if (!videoElemRef.current || !streamRef.current) return;
    const vid = videoElemRef.current;

    // Valódi vaku a fotóhoz: ha a vaku be van kapcsolva, a LED már világít.
    // Ha támogatott, de nincs bekapcsolva, a felvétel idejére felvillantjuk.
    const villantsunk = flashTamogatott && !flashAktiv;
    if (villantsunk) {
      await torchSet(true, streamRef.current);
      await new Promise(r => setTimeout(r, 320)); // expozíció beállása
    }

    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 1280;
    canvas.height = vid.videoHeight || 720;
    canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (villantsunk) { torchSet(false, streamRef.current); }
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      setMediaLista(prev => [...prev, { blob, url, tipus: 'kep', nev: `kep_${Date.now()}.jpg` }]);
      // Vizuális visszajelzés: fehér felvillanás
      setKepFlash(true);
      setTimeout(() => setKepFlash(false), 180);
    }, 'image/jpeg', CAPTURE_JPEG_Q);
  };

  const mediaTöröl = index => {
    setMediaLista(prev => {
      URL.revokeObjectURL(prev[index].url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const kameraCsere = async () => {
    setKameraValt(true);
    // A natív torch a stream-től FÜGGETLENÜL ég — kikapcsolás ELŐBB, amíg a
    // régi stream még él (a web-fallback torchSet ehhez élő track-et igényel).
    if (flashAktivRef.current) {
      await torchSet(false, streamRef.current).catch(() => {});
      flashAktivRef.current = false;
    }
    setFlashAktiv(false);

    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoElemRef.current) videoElemRef.current.srcObject = null;

    const ujErtek = !hatra;
    setHatra(ujErtek);

    await new Promise(r => setTimeout(r, 250));

    try {
      const stream = await kameraStreamSzerez(ujErtek ? 'environment' : 'user');
      streamRef.current = stream;
      setFlashTamogatott(await torchAvailable(stream));
      await new Promise(r => requestAnimationFrame(r));
      await kameraStreamRogzit(stream);
      setKameraHiba(null);
    } catch (e) {
      setKameraAktiv(false);
      setKameraHiba('Kamera csere sikertelen: ' + (e.message || 'nem elérhető'));
    } finally {
      setKameraValt(false);
    }
  };

  const feltolt = () => {
    if (!form.rendszam.trim()) { setHiba('Rendszám megadása kötelező!'); return; }
    if (!mediaLista.length)    { setHiba('Legalább egy kép szükséges!'); return; }

    setHiba(null);
    // Háttér queue-ba tesszük — a blob URL-eket NEM szabadítjuk fel,
    // a queue fogja megtenni amikor a feltöltés sikerült
    const payload = {
      tipus: 'munkafelvetel',
      rendszam: form.rendszam.trim().toUpperCase(),
      alvazsszam: form.alvazsszam.trim().toUpperCase() || undefined,
      megjegyzes: form.megjegyzes.trim() || undefined,
    };
    enqueue('munkafelvetel', [...mediaLista], payload);

    // Reset & azonnal vissza a főmenübe — a feltöltés a háttérben fut
    setMediaLista([]);
    setForm({ rendszam: '', alvazsszam: '', megjegyzes: '' });
    onSiker(null); // onSiker(null) → főmenübe ugrunk
  };

  return (
    <main className="mobil-tartalom">
      <div className="m-fejlec">
        <div className="m-fejlec-ikon"><Wrench size={22} /></div>
        <div className="m-fejlec-szoveg">
          <div className="m-fejlec-cim">Munkafelvétel</div>
          <div className="m-fejlec-alcim">
            Készíts képeket a műszerfalról, rendszámról és az autóról.
            Az ügyfél további adatait a műhelyben tudja kitölteni a dashboardon.
          </div>
        </div>
      </div>

      <div className="m-szekció"><Camera size={11} />1. Képek készítése</div>

      {!kameraAktiv ? (
        <div className="m-video-zona hud-corners" onClick={kameraMegnyit}>
          <div className="m-video-ikon"><Camera size={28} /></div>
          <div className="m-video-cim">Kamera megnyitása</div>
          <div className="m-video-sub">Fotók készítése a műszerfalról és az autóról</div>
          {kameraHiba && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--error)' }}>{kameraHiba}</div>}
        </div>
      ) : (
        <div className="kamera-blokk kamera-fullscreen">
          <video
            ref={videoElemRef}
            className="kamera-preview"
            playsInline
            autoPlay
            muted
            controls={false}
            disablePictureInPicture
            disableRemotePlayback
          />
          {kepFlash && <div className="kamera-kep-flash" />}
          {mediaLista.length > 0 && (
            <div className="kamera-kepszam-badge">
              <ImageIcon size={12} /> {mediaLista.length}
            </div>
          )}
          {kameraValt && (
            <div className="kamera-valto-overlay">
              <div className="kamera-valto-spinner" />
              <div className="kamera-valto-szoveg">Kamera váltása…</div>
            </div>
          )}
          <div className="kamera-gombok">
            <button
              className={`k-gomb k-gomb-flash ${flashAktiv ? 'k-gomb-flash-on' : ''}`}
              onClick={flashKapcsol}
              title={flashAktiv ? 'Vaku ki' : 'Vaku be'}
              aria-label={flashAktiv ? 'Vaku kikapcsolása' : 'Vaku bekapcsolása'}
            >
              {flashAktiv ? <Zap size={20} /> : <ZapOff size={20} />}
            </button>
            <button className="k-gomb k-gomb-foto" onClick={kepKeszit} title="Fotó" aria-label="Fotó készítése">
              <Camera size={26} />
            </button>
            <button className="k-gomb k-gomb-csere" onClick={kameraCsere} title="Kamera csere" aria-label="Kamera csere">
              <RefreshCw size={20} />
            </button>
            <button className="k-gomb k-gomb-be" onClick={kameraLeall} title="Kamera bezárás" aria-label="Kamera bezárás">
              <X size={20} />
            </button>
          </div>
        </div>
      )}

      {mediaLista.length > 0 && (
        <div className="media-lista">
          {mediaLista.map((m, i) => (
            <div key={i} className="media-elem">
              <div className="hud-corners-sm"><img src={m.url} className="media-thumb" alt="" /></div>
              <div className="media-info">
                <span><ImageIcon size={12} />{m.nev.substring(0, 28)}</span>
                <button onClick={() => mediaTöröl(i)} className="media-torol"><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="m-szekció"><Wrench size={11} />2. Alap adatok</div>

      <div className="m-form-csoport">
        <label className="m-label" htmlFor="mf-rendszam">Rendszám *</label>
        <input
          id="mf-rendszam"
          name="rendszam"
          value={form.rendszam}
          onChange={v}
          placeholder="pl. ABC-123"
          style={{ textTransform: 'uppercase' }}
          autoCapitalize="characters"
        />
      </div>

      <div className="m-form-csoport">
        <label className="m-label" htmlFor="mf-alvazsszam">Alvázszám <span className="m-hint">(opcionális)</span></label>
        <input
          id="mf-alvazsszam"
          name="alvazsszam"
          value={form.alvazsszam}
          onChange={v}
          placeholder="pl. WBA12345678901234"
          maxLength={17}
          style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
          autoCapitalize="characters"
        />
        {form.alvazsszam && <div className="vin-szamlalo">{form.alvazsszam.length}/17</div>}
      </div>

      <div className="m-form-csoport">
        <label className="m-label" htmlFor="mf-megjegyzes">Megjegyzés <span className="m-hint">(opcionális)</span></label>
        <textarea
          id="mf-megjegyzes"
          name="megjegyzes"
          value={form.megjegyzes}
          onChange={v}
          placeholder="pl. Sérült bal hátsó sárvédő..."
          rows={3}
        />
      </div>

      {hiba && <div className="m-uzenet m-uzenet-hiba" role="alert" aria-live="assertive"><AlertCircle size={14} />{hiba}</div>}

      <button className="m-gomb m-gomb-primary" onClick={feltolt} style={{ marginBottom: 40 }}>
        <Upload size={16} /> Munkafelvétel elküldése
      </button>
    </main>
  );
}

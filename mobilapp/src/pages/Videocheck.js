import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera, Video, X, RefreshCw, Pause, Play, Check, Zap, ZapOff,
  ChevronDown, Upload,
} from 'lucide-react';
import { useUploadQueue } from '../UploadQueue';
import fixWebmDuration from 'fix-webm-duration';
import { torchAvailable, torchSet } from '../torch';
import './Videocheck.css';

const MAX_VIDEO_SEC = 270; // 4:30 – takarékos limit, ~32 MB VP9-cel
const CAPTURE_JPEG_Q = 0.85; // canvas-snap JPEG minőség
const ARC_LEN = 289; // a felvételi ív stroke hossza (design szerinti dasharray)

function getVideoMimeType() {
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';
}
function mediaExt(mt) { return mt.includes('mp4') ? 'mp4' : 'webm'; }

// VP9 ~40%-kal hatékonyabb, mint VP8/H.264 → kisebb bitrate ugyanaz a minőség
function getVideoBitrate(mimeType) {
  if (mimeType.includes('vp9')) return 900_000;  // 900 kbps VP9
  return 1_300_000;                              // 1.3 Mbps VP8/MP4
}

const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function Videocheck({ initialForm }) {
  const { jobs, enqueue, retry } = useUploadQueue();

  // Nézet-állapotgép a design szerint:
  // ready → countdown → recording → preview (videó)
  // ready → photo (élő kereső) → preview (fotók)
  const [nezet, setNezetState] = useState('ready');
  const [rogzitesMod, setRogzitesMod] = useState('video');
  const [panelOpen, setPanelOpen] = useState(false);

  // --- Autó / ügyfél adatok (fejléc rendszám + lenyíló panel) ---
  const [autoForm, setAutoForm] = useState({
    rendszam: initialForm?.rendszam || '',
    alvazsszam: initialForm?.alvazsszam || '',
    ugyfel_nev: initialForm?.ugyfel_nev || '',
    ugyfel_email: initialForm?.ugyfel_email || '',
    ugyfel_telefon: initialForm?.ugyfel_telefon || '',
    megjegyzes: initialForm?.megjegyzes || '',
  });
  const [plateError, setPlateError] = useState(false);

  // --- Kamera / média ---
  const [kameraAktiv, setKameraAktiv] = useState(false);
  const [kameraNyilik, setKameraNyilik] = useState(false);
  const [kameraValt, setKameraValt] = useState(false);
  const [kameraHiba, setKameraHiba] = useState(null);
  const [hatra, setHatra] = useState(true);
  const [countdown, setCountdown] = useState(0);
  const [eltelt, setEltelt] = useState(0);
  const [szunet, setSzunet] = useState(false);
  const [flashAktiv, setFlashAktiv] = useState(false);
  const [flashTamogatott, setFlashTamogatott] = useState(false);
  const [kepFlash, setKepFlash] = useState(false);
  const [fotoLista, setFotoLista] = useState([]);
  // Felvett videó: { blob, url, mime, nev, masodperc }
  const [pendingVideo, setPendingVideo] = useState(null);
  const [videoJatszik, setVideoJatszik] = useState(false);

  // --- Feltöltés (háttér-queue job követése) ---
  const [jobId, setJobId] = useState(null);
  const [feltoltve, setFeltoltve] = useState(false);
  const [hiba, setHiba] = useState(null);

  const videoElemRef = useRef(null);
  const previewVideoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const countdownRef = useRef(null);
  // 3-2-1 utáni indítás-késleltetés timer (hogy az indító beep ne kerüljön a felvételbe)
  const startDelayRef = useRef(null);
  // Web Audio context a beep-ekhez (lusta inicializálás user gesture alatt)
  const audioCtxRef = useRef(null);
  // A ténylegesen rögzített hossz mérése (szünet-folytatás kezelésével) —
  // ezzel foltozzuk be a WebM duration metaadatát a felvétel végén.
  const recStartRef = useRef(0);
  const recAccumMsRef = useRef(0);
  // A vaku állapota ref-ben is — így a felvétel-indító/timer closure-ök mindig a
  // friss értéket látják (a state stale closure-t okozhatna).
  const flashAktivRef = useRef(false);
  // Ha a média már a queue-ban van, a blob URL-ek a queue tulajdonai — reset nem revoke-olja.
  const enqueuedRef = useRef(false);
  // Reset felvétel közben: a stop() után érkező utolsó chunk ellenére eldobjuk a felvételt
  const discardRef = useRef(false);
  // A nézet ref-ben is — az async kamera-nyitás után ellenőrizzük, hogy a
  // felhasználó időközben nem szakította-e meg a folyamatot (stale resume ellen).
  const nezetRef = useRef('ready');

  const setNezet = (n) => { nezetRef.current = n; setNezetState(n); };

  const a = e => setAutoForm(f => ({ ...f, [e.target.name]: e.target.value }));

  // flashAktiv → ref szinkron
  useEffect(() => { flashAktivRef.current = flashAktiv; }, [flashAktiv]);

  // --- Beep (Web Audio) a 3-2-1 visszaszámláláshoz ---
  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtxRef.current = new AC();
    }
    return audioCtxRef.current;
  };
  // Rövid sípszó adott frekvencián; kattanásmentes exponenciális lecsengéssel.
  const beep = (freq = 760, durationMs = 130, volume = 0.2) => {
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
      osc.start(now);
      osc.stop(now + durationMs / 1000);
    } catch { /* hang nem kritikus */ }
  };

  // --- Kamera ---
  // Robusztus kamera open: lefokozó constraint-tel próbálja meg, ellenőrzi a track-et,
  // várja a play() promise-t — ha a video nem indul el, hibát dob (látható lesz a UI-n).
  const kameraStreamSzerez = async (facing) => {
    const proba = async (videoConstraints) => navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...videoConstraints },
      audio: true,
    });
    let stream;
    try {
      stream = await proba({ facingMode: facing });
    } catch {
      try {
        stream = await proba({});
      } catch (e2) {
        // Még egy fallback: csak video, audio nélkül (egyes Android device-okon a
        // kamera+audio kombinált request kapni szokott NotReadableError-t)
        stream = await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => { throw e2; });
      }
    }
    // Ellenőrzés: van-e élő video track?
    const videoTracks = stream.getVideoTracks();
    if (!videoTracks.length || videoTracks[0].readyState !== 'live') {
      stream.getTracks().forEach(t => t.stop());
      throw new Error('Nincs élő videó track — a kamera nem indult el');
    }
    return stream;
  };

  const kameraStreamRogzit = async (stream) => {
    streamRef.current = stream;
    const v = videoElemRef.current;
    if (!v) return;
    v.srcObject = stream;
    v.muted = true;
    v.playsInline = true;
    try {
      await v.play();
    } catch (e) {
      // Néhány Android WebView-en az autoplay nem engedélyezett — a play() rejected.
      // Próbálkozzunk újra rövid várakozás után
      await new Promise(r => setTimeout(r, 100));
      try { await v.play(); } catch { throw new Error('Videó lejátszás nem indítható: ' + (e.message || 'autoplay blokkolva')); }
    }
  };

  // A torch (vaku) tényleges beállítása — natív Capacitor plugin elsődleges úttal,
  // web fallbackkel (lásd ../torch.js). Visszatérés: true ha valamelyik út elfogadta.
  const torchAllit = async (on) => torchSet(on, streamRef.current);

  const flashKapcsol = async () => {
    const uj = !flashAktiv;
    // Ha még nincs élő stream (ready nézet), csak az igényt jegyezzük meg —
    // a kamera megnyitásakor automatikusan érvényesítjük.
    if (!streamRef.current) {
      flashAktivRef.current = uj;
      setFlashAktiv(uj);
      return;
    }
    flashAktivRef.current = uj;
    setFlashAktiv(uj);
    setKameraHiba(null);
    const ok = await torchAllit(uj);
    if (!ok) {
      flashAktivRef.current = false;
      setFlashAktiv(false);
      setKameraHiba(hatra ? 'A vaku ezen a kamerán nem támogatott.' : 'A vaku csak a hátsó kamerával működik — váltson kamerát.');
      setTimeout(() => setKameraHiba(null), 2500);
    }
  };

  const kameraMegnyit = useCallback(async (facingHatra) => {
    setKameraHiba(null);
    setKameraNyilik(true);
    try {
      const stream = await kameraStreamSzerez(facingHatra ? 'environment' : 'user');
      // ELŐSZÖR aktiváljuk a UI-t hogy a <video> elem felkerüljön a DOM-ra,
      // CSAK UTÁNA rendeljük hozzá a stream-et (különben a videoElemRef null lenne)
      streamRef.current = stream;
      setKameraAktiv(true);
      // 2 frame várás, hogy a React biztosan mountolja a video elemet
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await kameraStreamRogzit(stream);
      // Torch capability ellenőrzés a stream tényleges elindulása után
      setFlashTamogatott(await torchAvailable(stream));
      // A fejlécben előre bekapcsolt vaku érvényesítése
      if (flashAktivRef.current) torchAllit(true);
      return true;
    } catch (e) {
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      setKameraAktiv(false);
      setKameraHiba('Kamera nem elérhető: ' + (e.message || 'engedély szükséges'));
      return false;
    } finally {
      setKameraNyilik(false);
    }
  }, []);

  const kameraLeall = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoElemRef.current) videoElemRef.current.srcObject = null;
    setKameraAktiv(false);
    setSzunet(false);
    setCountdown(0);
    clearInterval(timerRef.current);
    clearInterval(countdownRef.current);
    clearTimeout(startDelayRef.current);
    setFlashAktiv(false);
    flashAktivRef.current = false;
    setFlashTamogatott(false);
  }, []);

  useEffect(() => () => kameraLeall(), [kameraLeall]);

  // Belső: tényleges MediaRecorder indítás (a countdown után hívódik)
  const tenyleges_felvetelIndit = () => {
    if (!streamRef.current) return;
    chunksRef.current = [];
    const mimeType = getVideoMimeType();
    const rec = new MediaRecorder(streamRef.current, {
      mimeType,
      videoBitsPerSecond: getVideoBitrate(mimeType),
      audioBitsPerSecond: 64_000, // műhely zaj / beszélt megjegyzés bőven elég 64 kbps-en
    });
    rec.ondataavailable = e => { if (e.data?.size > 0) chunksRef.current.push(e.data); };
    rec.onstop = async () => {
      clearInterval(timerRef.current);
      setSzunet(false);
      if (discardRef.current) { discardRef.current = false; return; } // reset dobta el
      let blob = new Blob(chunksRef.current, { type: mimeType });
      if (blob.size === 0) { kameraLeall(); setNezet('ready'); return; } // megszakítás
      // A MediaRecorder WebM kimenete nem tartalmaz érvényes időtartam-metaadatot,
      // ezért a lejátszó egy hosszú felvételt is csak pár másodpercesnek mutat és
      // nem tekerhető. A ténylegesen mért hosszal befoltozzuk az EBML header-t.
      const totalMs = recAccumMsRef.current + (performance.now() - recStartRef.current);
      if (mimeType.includes('webm') && totalMs > 0) {
        try { blob = await fixWebmDuration(blob, totalMs, { logger: false }); } catch {}
      }
      const url = URL.createObjectURL(blob);
      const ext = mediaExt(mimeType);
      setPendingVideo({
        blob, url, mime: mimeType,
        nev: `video_${Date.now()}.${ext}`,
        masodperc: Math.round(totalMs / 1000),
      });
      kameraLeall();
      setVideoJatszik(false);
      setNezet('preview');
    };
    recAccumMsRef.current = 0;
    recStartRef.current = performance.now();
    rec.start(1000);
    recorderRef.current = rec;
    setSzunet(false);
    setNezet('recording');

    // Zseblámpa újra-érvényesítés: a torch constraint több Android eszközön
    // elveszik a MediaRecorder indulásakor → ha be volt kapcsolva, többször is
    // visszaállítjuk (a ref a friss állapotot adja, nem stale closure-t).
    if (flashAktivRef.current) {
      torchAllit(true);
      setTimeout(() => torchAllit(true), 350);
      setTimeout(() => torchAllit(true), 900);
    }

    // FELFELÉ számláló (eltelt idő), MAX_VIDEO_SEC felső korláttal
    let masodperc = 0;
    setEltelt(0);
    timerRef.current = setInterval(() => {
      masodperc++;
      setEltelt(masodperc);
      if (masodperc >= MAX_VIDEO_SEC) felvetelMegall();
    }, 1000);
  };

  const plateEllenoriz = () => {
    if (!autoForm.rendszam.trim()) {
      setPlateError(true);
      return false;
    }
    return true;
  };

  // Videó felvétel indítása: kamera nyitás → 3-2-1 vizuális visszaszámlálás +
  // sípszó minden számnál; a végén hosszabb indító beep, majd ~410 ms
  // késleltetés, hogy a síp NE kerüljön a felvételbe.
  const felvetelIndit = async () => {
    if (nezet !== 'ready') return;
    if (!plateEllenoriz()) return;
    getAudioCtx(); // user gesture alatt inicializáljuk az AudioContext-et
    setCountdown(0);
    setNezet('countdown');
    const ok = await kameraMegnyit(hatra);
    // Ha a nyitás alatt a felhasználó megszakította (Megszakítás/X), ne folytassuk
    if (nezetRef.current !== 'countdown') { kameraLeall(); return; }
    if (!ok) { setNezet('ready'); return; }
    setCountdown(3);
    beep(760, 130); // "3" sípszó
    let n = 3;
    countdownRef.current = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(countdownRef.current);
        beep(1050, 240, 0.24); // hosszabb, magasabb indító beep
        // Várjuk meg, míg az indító beep lecseng, csak utána indul a rögzítés,
        // így a síp nem hallatszik a videó hangsávján.
        startDelayRef.current = setTimeout(() => { setCountdown(0); tenyleges_felvetelIndit(); }, 410);
      } else {
        setCountdown(n);
        beep(760, 130); // "2", "1" sípszó
      }
    }, 1000);
  };

  const countdownMegszakit = () => {
    clearInterval(countdownRef.current);
    clearTimeout(startDelayRef.current);
    kameraLeall();
    setNezet('ready');
  };

  const felvetelMegall = () => {
    recorderRef.current?.stop();
    clearInterval(timerRef.current);
  };

  // Pause / Resume MediaRecorder API-val
  const felvetelSzunet = () => {
    if (!recorderRef.current) return;
    if (recorderRef.current.state === 'recording') {
      recorderRef.current.pause();
      setSzunet(true);
      clearInterval(timerRef.current);
      recAccumMsRef.current += performance.now() - recStartRef.current;
    }
  };

  const felvetelFolytat = () => {
    if (!recorderRef.current) return;
    if (recorderRef.current.state === 'paused') {
      recorderRef.current.resume();
      setSzunet(false);
      recStartRef.current = performance.now();
      // timer folytatás — felfelé számlálva a MAX_VIDEO_SEC korlátig
      timerRef.current = setInterval(() => {
        setEltelt(v => {
          const nv = v + 1;
          if (nv >= MAX_VIDEO_SEC) { felvetelMegall(); return MAX_VIDEO_SEC; }
          return nv;
        });
      }, 1000);
    }
  };

  // Fotó mód: kereső megnyitása (első exponálás), majd exponálás
  const fotoIndit = async () => {
    if (nezet !== 'ready') return;
    if (!plateEllenoriz()) return;
    setNezet('photo');
    const ok = await kameraMegnyit(hatra);
    // Ha a nyitás alatt a felhasználó kilépett a fotó módból, ne hagyjuk égve a kamerát
    if (nezetRef.current !== 'photo') { kameraLeall(); return; }
    if (!ok) setNezet('ready');
  };

  const kepKeszit = async () => {
    if (!videoElemRef.current || !streamRef.current) return;
    const vid = videoElemRef.current;

    // Vaku a fotóhoz: ha a kamera támogatja, de nincs kézzel bekapcsolva, a
    // felvétel idejére felvillantjuk (a kézzel bekapcsolt vaku amúgy is égve marad).
    const villantsunk = flashTamogatott && !flashAktiv;
    if (villantsunk) {
      await torchAllit(true);
      await new Promise(r => setTimeout(r, 320));
    }

    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 1280;
    canvas.height = vid.videoHeight || 720;
    canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (villantsunk) { torchAllit(false); }
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      setFotoLista(prev => [...prev, { blob, url, tipus: 'kep', nev: `kep_${Date.now()}.jpg` }]);
      setKepFlash(true);
      setTimeout(() => setKepFlash(false), 180);
    }, 'image/jpeg', CAPTURE_JPEG_Q);
  };

  const fotoKesz = () => {
    kameraLeall();
    setNezet(fotoLista.length > 0 ? 'preview' : 'ready');
  };

  const kameraCsere = async () => {
    // Ready nézetben nincs élő stream — csak az irány-preferenciát váltjuk
    if (!streamRef.current) { setHatra(h => !h); return; }
    // Mutassunk overlay-t hogy ne látszodjon a placeholder amíg a stream cserélődik
    setKameraValt(true);
    setFlashAktiv(false);
    flashAktivRef.current = false;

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
      setNezet('ready');
      setKameraHiba('Kamera csere sikertelen: ' + (e.message || 'nem elérhető'));
    } finally {
      setKameraValt(false);
    }
  };

  // Média elvetése (csak ha még nem került a queue-ba — utána a blob a queue-é)
  const mediaElvet = () => {
    if (!enqueuedRef.current) {
      if (pendingVideo) { try { URL.revokeObjectURL(pendingVideo.url); } catch {} }
      fotoLista.forEach(m => { try { URL.revokeObjectURL(m.url); } catch {} });
    }
    setPendingVideo(null);
    setFotoLista([]);
    setVideoJatszik(false);
  };

  // Újrafelvétel / fejléc X: minden rögzítés eldobása, vissza a ready képernyőre.
  // Az űrlap adatai megmaradnak (ugyanarra az autóra több felvétel készülhet).
  const resetAll = () => {
    clearInterval(countdownRef.current);
    clearTimeout(startDelayRef.current);
    // Futó felvételt csendben leállítjuk és eldobjuk (a discard flag miatt az
    // onstop nem viszi az utolsó chunkot az előnézetbe)
    if (recorderRef.current?.state === 'recording' || recorderRef.current?.state === 'paused') {
      discardRef.current = true;
      chunksRef.current = [];
      try { recorderRef.current.stop(); } catch {}
    }
    kameraLeall();
    mediaElvet();
    enqueuedRef.current = false;
    setJobId(null);
    setFeltoltve(false);
    setHiba(null);
    setPlateError(false);
    setEltelt(0);
    setNezet('ready');
  };

  // Sikeres feltöltés után: teljes reset, űrlap ürítéssel (következő autó)
  const ujFelvetelInditasa = () => {
    resetAll();
    setAutoForm({ rendszam: '', alvazsszam: '', ugyfel_nev: '', ugyfel_email: '', ugyfel_telefon: '', megjegyzes: '' });
  };

  // --- Feltöltés a háttér-queue-ba + job követés ---
  const feltoltesIndit = () => {
    if (feltoltve) return;
    const aktJob = jobId ? jobs.find(j => j.id === jobId) : null;
    // Már folyamatban — dupla koppintás ne indítson második jobot
    if (aktJob && ['queued', 'uploading', 'retrying'].includes(aktJob.status)) return;
    // Sikertelen job újrapróbálása ugyanazzal a médiával
    if (aktJob?.status === 'failed') {
      setHiba(null);
      retry(jobId);
      return;
    }

    const vanVideo = !!pendingVideo;
    const r = autoForm.rendszam.trim().toUpperCase();
    if (!r) { setPlateError(true); setHiba('Rendszám megadása kötelező!'); return; }

    let payload;
    if (vanVideo) {
      const v = autoForm.alvazsszam.trim().toUpperCase();
      const em = autoForm.ugyfel_email.trim();
      const tel = autoForm.ugyfel_telefon.trim();
      if (!v) { setHiba('Videós felvételhez az alvázszám (VIN) kötelező!'); setPanelOpen(true); return; }
      if (v.length !== 17) { setHiba('A VIN számnak pontosan 17 karakter hosszúnak kell lennie!'); setPanelOpen(true); return; }
      if (!em) { setHiba('Videós felvételhez az ügyfél email kötelező!'); setPanelOpen(true); return; }
      if (!tel) { setHiba('Videós felvételhez az ügyfél telefonszám kötelező!'); setPanelOpen(true); return; }
      payload = {
        tipus: 'videocheck',
        rendszam: r,
        alvazsszam: v,
        ugyfel_nev: autoForm.ugyfel_nev.trim() || undefined,
        ugyfel_email: em,
        ugyfel_telefon: tel,
      };
    } else {
      payload = {
        tipus: 'munkafelvetel',
        rendszam: r,
        alvazsszam: autoForm.alvazsszam.trim().toUpperCase() || undefined,
        ugyfel_nev: autoForm.ugyfel_nev.trim() || undefined,
        ugyfel_email: autoForm.ugyfel_email.trim() || undefined,
        ugyfel_telefon: autoForm.ugyfel_telefon.trim() || undefined,
      };
    }
    if (autoForm.megjegyzes.trim()) payload.megjegyzes = autoForm.megjegyzes.trim();
    if (initialForm?.auto?.id) payload.auto_id = initialForm.auto.id;
    else if (initialForm?.auto_id) payload.auto_id = initialForm.auto_id;

    setHiba(null);
    const media = vanVideo ? [{ blob: pendingVideo.blob, url: pendingVideo.url, tipus: 'video', nev: pendingVideo.nev }] : [...fotoLista];
    enqueuedRef.current = true;
    setJobId(enqueue(payload.tipus, media, payload));
  };

  const aktJob = jobId ? jobs.find(j => j.id === jobId) : null;
  const feltoltesFut = !feltoltve && !!aktJob && ['queued', 'uploading', 'retrying'].includes(aktJob.status);
  const feltoltesPct = feltoltve ? 100 : Math.round(aktJob?.progress || 0);

  // Job státusz követése: siker → FELTÖLTVE képernyő; hiba → üzenet + újrapróbálás
  useEffect(() => {
    if (!jobId) return;
    if (aktJob?.status === 'success') { setFeltoltve(true); setHiba(null); }
    else if (aktJob?.status === 'failed') setHiba(aktJob.hiba || 'Feltöltési hiba — próbálja újra.');
    else if (!aktJob && !feltoltve) setJobId(null); // job törölve a státuszsávból
  }, [jobId, aktJob, feltoltve]);

  // --- Származtatott megjelenítési értékek ---
  const vanFoto = fotoLista.length > 0;
  const osszMeret = pendingVideo
    ? pendingVideo.blob.size
    : fotoLista.reduce((s, m) => s + m.blob.size, 0);
  const meretLabel = `${(osszMeret / 1_048_576).toFixed(1)} MB`;
  const arcOffset = ARC_LEN * (1 - Math.min(1, eltelt / MAX_VIDEO_SEC));

  const subtitles = {
    ready: plateError ? 'Add meg a rendszámot!' : 'Felvétel',
    countdown: 'Indítás…',
    recording: szunet ? 'Szüneteltetve' : 'Felvétel folyamatban',
    photo: 'Fotó mód',
    preview: feltoltve ? 'Kész' : feltoltesFut ? 'Feltöltés…' : 'Előnézet',
  };

  const keszenAllHint = rogzitesMod === 'video'
    ? `Nyomd meg a felvétel gombot a videó indításához. ${fmt(MAX_VIDEO_SEC)} max.`
    : 'Nyomd meg az exponáló gombot a fotózás indításához.';

  return (
    // Ha van job a feltöltési sorban, az App alján fix státuszsáv jelenik meg —
    // extra alsó padding, hogy ne takarja el a vezérlőket.
    <div className={`vc2-screen ${jobs.length > 0 ? 'vc2-screen--statusz-sav' : ''}`}>

      {/* ── Fejléc: reset · rendszám + panel-nyitó · vaku ── */}
      <div className="vc2-header">
        <button className="vc2-icon-btn" onClick={resetAll} aria-label="Alaphelyzet">
          <X size={16} />
        </button>
        <div className="vc2-plate-col">
          <div className="vc2-plate-row">
            <input
              className={`vc2-plate ${plateError ? 'vc2-plate--error' : ''}`}
              value={autoForm.rendszam}
              onChange={e => { setAutoForm(f => ({ ...f, rendszam: e.target.value.toUpperCase() })); setPlateError(false); }}
              placeholder="RENDSZÁM"
              maxLength={10}
              autoCapitalize="characters"
            />
            <button
              className={`vc2-panel-toggle ${panelOpen ? 'vc2-panel-toggle--open' : ''}`}
              onClick={() => setPanelOpen(o => !o)}
              aria-label="Jármű adatai"
              aria-expanded={panelOpen}
            >
              <ChevronDown size={15} />
            </button>
          </div>
          <div className={`vc2-subtitle ${plateError ? 'vc2-subtitle--error' : ''}`}>{subtitles[nezet]}</div>
        </div>
        <button
          className={`vc2-icon-btn ${flashAktiv ? 'vc2-icon-btn--active' : ''}`}
          onClick={flashKapcsol}
          aria-label={flashAktiv ? 'Vaku kikapcsolása' : 'Vaku bekapcsolása'}
        >
          {flashAktiv ? <Zap size={16} /> : <ZapOff size={16} />}
        </button>
      </div>

      {/* ── Jármű adatai panel (lenyíló overlay) ── */}
      {panelOpen && (
        <>
          <div className="vc2-panel-backdrop" onClick={() => setPanelOpen(false)} />
          <div className="vc2-panel">
            <div className="vc2-panel-cim">Jármű adatai</div>
            <div className="vc2-field">
              <label className="vc2-label">Alvázszám (VIN)</label>
              <input
                className="vc2-input"
                name="alvazsszam"
                value={autoForm.alvazsszam}
                onChange={a}
                maxLength={17}
                placeholder="pl. WVWZZZ1JZXW000001"
                style={{ textTransform: 'uppercase' }}
                autoCapitalize="characters"
              />
            </div>
            <div className="vc2-field-row">
              <div className="vc2-field">
                <label className="vc2-label">Ügyfél neve</label>
                <input className="vc2-input" name="ugyfel_nev" value={autoForm.ugyfel_nev} onChange={a} placeholder="Teszt János" />
              </div>
              <div className="vc2-field">
                <label className="vc2-label">Telefonszám</label>
                <input className="vc2-input" name="ugyfel_telefon" type="tel" inputMode="tel" value={autoForm.ugyfel_telefon} onChange={a} placeholder="+3612345678" />
              </div>
            </div>
            <div className="vc2-field">
              <label className="vc2-label">Ügyfél email</label>
              <input className="vc2-input" name="ugyfel_email" type="email" inputMode="email" value={autoForm.ugyfel_email} onChange={a} placeholder="pl. kovacs@email.hu" />
            </div>
            <div className="vc2-field">
              <label className="vc2-label">Megjegyzés</label>
              <textarea className="vc2-input vc2-textarea" name="megjegyzes" value={autoForm.megjegyzes} onChange={a} rows={2} placeholder="pl. bal első lengéscsillapító zörgés" />
            </div>
            <button className="vc2-btn-primary" onClick={() => setPanelOpen(false)}>Kész</button>
          </div>
        </>
      )}

      {/* ── Fő kártya ── */}
      <div className="vc2-main">
        <div className="vc2-card">
          <div className="vc2-card-csikok" />

          {/* Élő kamera kereső (countdown / recording / photo) */}
          {kameraAktiv && (
            <video
              ref={videoElemRef}
              className="vc2-video"
              playsInline
              autoPlay
              muted
              controls={false}
              disablePictureInPicture
              disableRemotePlayback
            />
          )}

          {kepFlash && <div className="vc2-kep-flash" />}

          {kameraValt && (
            <div className="vc2-sotet-overlay">
              <div className="vc2-spinner" />
              <div className="vc2-overlay-szoveg">Kamera váltása…</div>
            </div>
          )}

          {/* READY */}
          {nezet === 'ready' && (
            <div className="vc2-ready">
              <svg width="220" height="120" viewBox="0 0 220 120" className="vc2-ready-ivek">
                <path d="M 25 112 A 88 88 0 0 1 195 112" fill="none" stroke="rgba(90,220,228,0.22)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 26" />
                <path d="M 60 45 A 88 88 0 0 1 160 45" fill="none" stroke="rgba(90,220,228,0.35)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 34" />
              </svg>
              <div className="vc2-ready-cim">KÉSZEN ÁLL</div>
              <div className={`vc2-ready-hint ${kameraHiba ? 'vc2-ready-hint--hiba' : ''}`}>
                {kameraHiba || keszenAllHint}
              </div>
              <div className="vc2-tabok">
                <button
                  className={`vc2-tab ${rogzitesMod === 'foto' ? 'vc2-tab--aktiv' : ''}`}
                  onClick={() => setRogzitesMod('foto')}
                  aria-pressed={rogzitesMod === 'foto'}
                >
                  <Camera size={15} /> Fotó
                </button>
                <button
                  className={`vc2-tab ${rogzitesMod === 'video' ? 'vc2-tab--aktiv' : ''}`}
                  onClick={() => setRogzitesMod('video')}
                  aria-pressed={rogzitesMod === 'video'}
                >
                  <Video size={15} /> Videó
                </button>
              </div>
            </div>
          )}

          {/* COUNTDOWN (kamera nyitás + 3-2-1 a kereső felett) */}
          {nezet === 'countdown' && (
            <div className="vc2-count-overlay">
              {kameraNyilik ? (
                <>
                  <div className="vc2-spinner" />
                  <div className="vc2-overlay-szoveg">Kamera indítása…</div>
                </>
              ) : (
                <>
                  <div className="vc2-count-kor">
                    <div className="vc2-count-belso">
                      <div className="vc2-count-szam">{countdown || 1}</div>
                    </div>
                  </div>
                  <div className="vc2-beep-sor">
                    <svg width="20" height="18" viewBox="0 0 20 18" fill="currentColor">
                      <path d="M0 6 L4 6 L9 1.5 L9 16.5 L4 12 L0 12 Z" />
                      <path d="M12 5 C13.2 6 13.2 12 12 13" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
                    </svg>
                    <div className="vc2-beep-savok">
                      {[6, 12, 8, 14, 7].map((h, i) => (
                        <div key={i} className="vc2-beep-sav" style={{ height: h, animationDelay: `${i * 0.1}s` }} />
                      ))}
                    </div>
                    <div className="vc2-beep-cimke">BEEP</div>
                  </div>
                </>
              )}
              <button className="vc2-megszakit" onClick={countdownMegszakit}>
                <X size={12} /> Megszakítás
              </button>
            </div>
          )}

          {/* RECORDING */}
          {nezet === 'recording' && (
            <div className="vc2-rec">
              <div className="vc2-rec-fejlec">
                <div className="vc2-rec-badge">
                  <span className="vc2-rec-pont" />
                  <span className="vc2-rec-felirat">{szunet ? 'SZÜNET' : 'REC'}</span>
                </div>
                <div className="vc2-timer-badge">
                  <div className="vc2-timer-szamok">
                    <span className="vc2-timer-perc">{'0' + Math.floor(eltelt / 60)}</span>
                    <span className="vc2-timer-perc">:</span>
                    <span className="vc2-timer-mp">{String(eltelt % 60).padStart(2, '0')}</span>
                  </div>
                  <svg width="52" height="27" viewBox="0 0 230 118">
                    <path d="M 27 112 A 92 92 0 0 1 203 112" fill="none" stroke="rgba(90,220,228,0.14)" strokeWidth="11" strokeLinecap="round" />
                    <path d="M 27 112 A 92 92 0 0 1 203 112" fill="none" stroke="rgba(90,220,228,0.3)" strokeWidth="11" strokeLinecap="round" strokeDasharray="3 30" />
                    <path
                      d="M 27 112 A 92 92 0 0 1 203 112"
                      fill="none" stroke="#4dd8e0" strokeWidth="11" strokeLinecap="round"
                      style={{
                        strokeDasharray: ARC_LEN,
                        strokeDashoffset: arcOffset,
                        transition: 'stroke-dashoffset 1s linear',
                        filter: 'drop-shadow(0 0 6px rgba(77,216,224,0.7))',
                      }}
                    />
                  </svg>
                </div>
              </div>
              <div className="vc2-rec-hint">Koppints a STOP-ra a befejezéshez</div>
            </div>
          )}

          {/* PHOTO (élő kereső exponáláshoz) */}
          {nezet === 'photo' && (
            <div className="vc2-rec">
              <div className="vc2-rec-fejlec">
                <div className="vc2-media-badge">
                  <Camera size={13} color="#4dd8e0" /> {fotoLista.length} FOTÓ
                </div>
                {kameraHiba && <div className="vc2-media-badge vc2-media-badge--hiba">{kameraHiba}</div>}
              </div>
              <div className="vc2-rec-hint">Koppints az exponáló gombra · a pipával fejezd be</div>
            </div>
          )}

          {/* PREVIEW / FELTÖLTVE */}
          {nezet === 'preview' && (
            feltoltve ? (
              <div className="vc2-feltoltve">
                <div className="vc2-feltoltve-kor">
                  <Check size={44} strokeWidth={3} />
                </div>
                <div className="vc2-feltoltve-cim">FELTÖLTVE</div>
                <div className="vc2-feltoltve-sub">
                  {pendingVideo ? 'A videó megérkezett a szervizhez.' : 'A fotók megérkeztek a szervizhez.'}
                </div>
              </div>
            ) : (
              <>
                {pendingVideo ? (
                  <video
                    ref={previewVideoRef}
                    className="vc2-preview-media"
                    src={pendingVideo.url}
                    controls={videoJatszik}
                    playsInline
                  />
                ) : (
                  vanFoto && <img className="vc2-preview-media" src={fotoLista[fotoLista.length - 1].url} alt="Utolsó fotó" />
                )}
                <div className="vc2-media-badge vc2-media-badge--balfent">
                  {pendingVideo
                    ? <><Video size={13} color="#4dd8e0" /> {fmt(pendingVideo.masodperc)}</>
                    : <><Camera size={13} color="#4dd8e0" /> {fotoLista.length} FOTÓ</>}
                </div>
                <div className="vc2-media-badge vc2-media-badge--jobbfent">{meretLabel}</div>
                {pendingVideo && !videoJatszik && (
                  <>
                    <button
                      className="vc2-play-gomb"
                      onClick={() => { setVideoJatszik(true); previewVideoRef.current?.play(); }}
                      aria-label="Videó lejátszása"
                    >
                      <Play size={30} fill="#4dd8e0" color="#4dd8e0" style={{ marginLeft: 5 }} />
                    </button>
                    <div className="vc2-preview-hint">Videó előnézet · koppints a lejátszáshoz</div>
                  </>
                )}
              </>
            )
          )}
        </div>

        {/* Feltöltés folyamatjelző */}
        {nezet === 'preview' && feltoltesFut && (
          <div className="vc2-upload-doboz">
            <div className="vc2-upload-fejlec">
              <div className="vc2-upload-cimke">{aktJob?.status === 'retrying' ? 'Újrapróbálkozás…' : 'Feltöltés…'}</div>
              <div className="vc2-upload-pct">{feltoltesPct}%</div>
            </div>
            <div className="vc2-upload-sav">
              <div className="vc2-upload-toltes" style={{ width: `${feltoltesPct}%` }} />
            </div>
          </div>
        )}

        {hiba && nezet === 'preview' && !feltoltve && <div className="vc2-hiba">{hiba}</div>}

        {/* Előnézet akciók */}
        {nezet === 'preview' && !feltoltesFut && !feltoltve && (
          <div className="vc2-akciok">
            <button className="vc2-btn-masodlagos" onClick={() => { mediaElvet(); setJobId(null); setHiba(null); setNezet('ready'); }}>
              <RefreshCw size={16} /> Újrafelvétel
            </button>
            <button className="vc2-btn-primary vc2-btn-primary--feltolt" onClick={feltoltesIndit}>
              <Upload size={16} /> Feltöltés
            </button>
          </div>
        )}

        {nezet === 'preview' && feltoltve && (
          <button className="vc2-btn-masodlagos vc2-btn-ujfelvetel" onClick={ujFelvetelInditasa}>
            Új felvétel indítása
          </button>
        )}

        {/* Alsó kerek vezérlők */}
        {nezet === 'ready' && (
          <div className="vc2-vezerlok">
            <button className="vc2-mellek-gomb" onClick={kameraCsere} aria-label="Kamera csere">
              <RefreshCw size={20} />
            </button>
            <button
              className="vc2-expo-gomb"
              onClick={rogzitesMod === 'video' ? felvetelIndit : fotoIndit}
              aria-label={rogzitesMod === 'video' ? 'Videófelvétel indítása' : 'Fotózás indítása'}
            >
              <span className="vc2-expo-belso" />
            </button>
            <button className="vc2-mellek-gomb" onClick={resetAll} aria-label="Alaphelyzet">
              <X size={18} />
            </button>
          </div>
        )}

        {nezet === 'recording' && (
          <div className="vc2-vezerlok">
            <button
              className={`vc2-mellek-gomb ${szunet ? 'vc2-mellek-gomb--aktiv' : ''}`}
              onClick={szunet ? felvetelFolytat : felvetelSzunet}
              aria-label={szunet ? 'Felvétel folytatása' : 'Felvétel szüneteltetése'}
            >
              {szunet ? <Play size={20} fill="currentColor" /> : <Pause size={20} fill="currentColor" />}
            </button>
            <button className="vc2-expo-gomb vc2-expo-gomb--stop" onClick={felvetelMegall} aria-label="Felvétel leállítása">
              <span className="vc2-stop-belso" />
            </button>
            <div className="vc2-mellek-hely" />
          </div>
        )}

        {nezet === 'photo' && (
          <div className="vc2-vezerlok">
            <button className="vc2-mellek-gomb" onClick={kameraCsere} aria-label="Kamera csere">
              <RefreshCw size={20} />
            </button>
            <button className="vc2-expo-gomb" onClick={kepKeszit} aria-label="Fotó készítése">
              <span className="vc2-expo-belso" />
            </button>
            <button
              className={`vc2-mellek-gomb ${vanFoto ? 'vc2-mellek-gomb--kesz' : ''}`}
              onClick={fotoKesz}
              aria-label={vanFoto ? 'Fotózás befejezése' : 'Vissza'}
            >
              {vanFoto ? <Check size={20} /> : <X size={18} />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

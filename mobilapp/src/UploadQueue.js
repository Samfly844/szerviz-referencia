import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react';
import axios from 'axios';
import { saveJob, updateJobMeta, deleteJob, deleteJobBlobs, loadAllJobs, cleanupOldSuccessJobs } from './uploadStorage';
import { getCachedToken, clearAuth } from './authStorage';

const API = process.env.REACT_APP_API_URL || 'http://localhost:3000';
const MAX_PARALLEL = 1; // egyszerre 1 feltöltés a hálózat / battery kímélésére

// Exponential backoff retry (korlátlan próbálkozás — a videó SOHA nem vész el)
const RETRY_DELAYS_MS = [
  5_000, 10_000, 30_000, 60_000, 120_000, 300_000, 600_000,
];
const getRetryDelay = (retries) => RETRY_DELAYS_MS[Math.min(retries, RETRY_DELAYS_MS.length - 1)];

const UploadQueueContext = createContext(null);

export function useUploadQueue() {
  const ctx = useContext(UploadQueueContext);
  if (!ctx) throw new Error('useUploadQueue csak UploadQueueProvider-en belül');
  return ctx;
}

let _id = 0;
const nextId = () => `up_${Date.now()}_${++_id}`;

export function UploadQueueProvider({ token, children }) {
  const [jobs, setJobs] = useState([]);
  const aktivCountRef = useRef(0);
  const tokenRef = useRef(token);
  const jobsRef = useRef(jobs);
  const processingRef = useRef(false);

  useEffect(() => { tokenRef.current = token; }, [token]);
  useEffect(() => { jobsRef.current = jobs; }, [jobs]);

  // App indításkor: IndexedDB-ből visszatöltés (crash recovery)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await cleanupOldSuccessJobs();
        const saved = await loadAllJobs();
        if (!mounted || saved.length === 0) return;
        setJobs(saved);
        // A queued-re visszaállított job-okat indítsuk
        setTimeout(() => processNext(), 500);
      } catch (e) {
        console.warn('Queue restore hiba:', e);
      }
    })();
    return () => { mounted = false; };
  }, []); // intentionally empty: csak egyszer fut app induláskor

  const updateJob = useCallback((id, patch) => {
    setJobs(prev => prev.map(j => j.id === id ? { ...j, ...patch } : j));
    // Asynchronously perzisztencia
    updateJobMeta(id, patch).catch(e => console.warn('updateJobMeta hiba:', e));
  }, []);

  const removeJob = useCallback((id) => {
    setJobs(prev => {
      const j = prev.find(x => x.id === id);
      if (j?.mediaLista) j.mediaLista.forEach(m => { try { URL.revokeObjectURL(m.url); } catch {} });
      return prev.filter(x => x.id !== id);
    });
    deleteJob(id).catch(e => console.warn('deleteJob hiba:', e));
  }, []);

  const dismissCompleted = useCallback(() => {
    setJobs(prev => {
      const sikerek = prev.filter(j => j.status === 'success');
      sikerek.forEach(j => {
        j.mediaLista?.forEach(m => { try { URL.revokeObjectURL(m.url); } catch {} });
        deleteJob(j.id).catch(() => {});
      });
      return prev.filter(j => j.status !== 'success');
    });
  }, []);

  // Egy feltöltés feldolgozása
  const runJob = useCallback(async (jobId) => {
    const job = jobsRef.current.find(j => j.id === jobId);
    if (!job) return false;

    // Token: prop → ref → authStorage cache fallback (stale ref ellen)
    const t = tokenRef.current || getCachedToken();

    if (!t) {
      // A token még nincs készen — retry-zuk pár mp múlva
      updateJob(jobId, {
        status: 'retrying',
        hiba: 'Bejelentkezés betöltése…',
        progressSzoveg: 'Várakozás bejelentkezésre…',
      });
      await new Promise(r => setTimeout(r, 2000));
      return runJob(jobId);
    }

    try {
      updateJob(jobId, { status: 'uploading', progressSzoveg: 'Fájlok feltöltése...', hiba: null });

      const total = job.mediaLista.length;
      const fileProgress = new Array(total).fill(0);

      const refreshProgress = () => {
        const overallFrac = fileProgress.reduce((s, v) => s + v, 0) / total;
        const overall = Math.round(overallFrac * 95);
        const aktivak = fileProgress.filter(p => p > 0 && p < 1).length;
        updateJob(jobId, {
          progress: overall,
          progressSzoveg: aktivak > 0
            ? `Feltöltés (${aktivak} fájl párhuzamosan): ${Math.round(overallFrac * 100)}%`
            : `Feltöltés: ${Math.round(overallFrac * 100)}%`,
        });
      };

      // Párhuzamos feltöltés — nem várnak egymásra
      const feltoltottek = await Promise.all(job.mediaLista.map(async (media, i) => {
        const contentType = media.blob.type || (media.tipus === 'video' ? 'video/webm' : 'image/jpeg');
        const uploadRes = await axios.post(
          `${API}/api/mobile/upload-stream?content_type=${encodeURIComponent(contentType)}`,
          media.blob,
          {
            headers: { 'X-API-Key': t, 'Content-Type': contentType },
            timeout: 600_000,
            onUploadProgress: e => {
              fileProgress[i] = Math.min(1, e.loaded / (e.total || media.blob.size || 1));
              refreshProgress();
            },
          },
        );
        fileProgress[i] = 1;
        refreshProgress();
        const { publicUrl, key } = uploadRes.data;
        return { url: publicUrl, public_id: key, tipus: media.tipus };
      }));

      updateJob(jobId, { progress: 97, progressSzoveg: 'Mentés...' });

      const res = await axios.post(`${API}/api/mobile/feltoltes`,
        { ...job.payload, fajlok: feltoltottek },
        { headers: { 'X-API-Key': t, 'Content-Type': 'application/json' }, timeout: 60_000 }
      );

      // Sikeres → felszabadítjuk a blob URL-eket (de a meta marad IndexedDB-ben státusz=success)
      job.mediaLista.forEach(m => { try { URL.revokeObjectURL(m.url); } catch {} });

      updateJob(jobId, {
        status: 'success',
        progress: 100,
        progressSzoveg: 'Kész!',
        eredmenyId: res.data.id,
      });

      // Sikeres feltöltés után a blob-okat azonnal kitöröljük (helyet spórolunk).
      deleteJobBlobs(jobId).catch(e => console.warn('deleteJobBlobs hiba:', e));

      // Automatikus eltüntetés: pár másodpercig látszik a "Kész!" visszajelzés,
      // majd a job teljesen törlődik (meta + UI) — a user-nek nem kell külön
      // rákoppintania az "Eltüntetés"-re a képernyő alján.
      setTimeout(() => removeJob(jobId), 4000);

      return true;
    } catch (err) {
      const hibaSzoveg = err.response?.data?.hiba || err.message || 'Hálózati hiba';
      const status = err.response?.status;

      // 401 → érvénytelen/lejárt API kulcs (pl. elavult mentett token).
      // Ne véglegesítsük hibaként: töröljük a tokent, kérjünk újra-bejelentkezést,
      // a job 'retrying'-ban marad és a friss token megjelenése után automatikusan fut.
      if (status === 401) {
        clearAuth();
        try { window.dispatchEvent(new Event('vc-auth-invalid')); } catch {}
        updateJob(jobId, {
          status: 'retrying',
          hiba: 'Munkamenet lejárt',
          progressSzoveg: 'Jelentkezzen be újra — a feltöltés automatikusan folytatódik.',
        });
        // A runJob eleje token nélkül 2 mp-enként újrapróbál, amíg a friss token meg nem jön
        await new Promise(r => setTimeout(r, 2000));
        return runJob(jobId);
      }

      const veglegesHiba = status >= 400 && status < 500 && status !== 408 && status !== 429;

      if (veglegesHiba) {
        updateJob(jobId, {
          status: 'failed',
          hiba: hibaSzoveg,
          progressSzoveg: `Adathiba: ${hibaSzoveg}. Javításhoz használja az „Újra" gombot.`,
        });
        return false;
      }

      // Hálózati / 5xx / timeout — korlátlan retry
      const current = jobsRef.current.find(j => j.id === jobId);
      const retries = (current?.retries || 0) + 1;
      const delay = getRetryDelay(retries - 1);
      const nextRetryAt = Date.now() + delay;

      updateJob(jobId, {
        status: 'retrying',
        hiba: hibaSzoveg,
        retries,
        nextRetryAt,
        progressSzoveg: `Hiba: ${hibaSzoveg}. Újrapróbálkozás ${Math.round(delay / 1000)} mp múlva (${retries}. próba)...`,
      });

      // Várakozás (online esemény megszakíthatja)
      await new Promise(resolve => {
        let resolved = false;
        const doResolve = () => { if (!resolved) { resolved = true; resolve(); } };
        const timer = setTimeout(doResolve, delay);
        const onlineHandler = () => { clearTimeout(timer); doResolve(); };
        window.addEventListener('online', onlineHandler, { once: true });
        setTimeout(() => window.removeEventListener('online', onlineHandler), delay + 100);
      });

      return runJob(jobId);
    }
  }, [updateJob, removeJob]);

  const processNext = useCallback(async () => {
    if (processingRef.current) return;
    if (aktivCountRef.current >= MAX_PARALLEL) return;

    const job = jobsRef.current.find(j => j.status === 'queued');
    if (!job) return;

    processingRef.current = true;
    aktivCountRef.current++;
    try {
      await runJob(job.id);
    } finally {
      aktivCountRef.current--;
      processingRef.current = false;
      setTimeout(() => processNext(), 100);
    }
  }, [runJob]);

  // Job hozzáadása — IndexedDB-be is mentjük
  const enqueue = useCallback((tipus, mediaLista, payload) => {
    const id = nextId();
    const job = {
      id, tipus,
      status: 'queued',
      progress: 0,
      progressSzoveg: 'Várakozik...',
      hiba: null,
      payload,
      mediaLista,
      eredmenyId: null,
      retries: 0,
      nextRetryAt: null,
      createdAt: Date.now(),
    };
    setJobs(prev => [...prev, job]);
    // Async perzisztencia (nem blokkoljuk a UI-t)
    saveJob(job).catch(e => console.warn('saveJob hiba:', e));
    setTimeout(() => processNext(), 0);
    return id;
  }, [processNext]);

  // Manuális újrapróbálkozás
  const retry = useCallback((id) => {
    updateJob(id, {
      status: 'queued',
      retries: 0,
      hiba: null,
      nextRetryAt: null,
      progressSzoveg: 'Várakozik...',
    });
    setTimeout(() => processNext(), 0);
  }, [updateJob, processNext]);

  // Online esemény figyelő
  useEffect(() => {
    const onOnline = () => {
      jobsRef.current.filter(j => j.status === 'retrying').forEach(j => {
        updateJob(j.id, { progressSzoveg: 'Hálózat visszajött, újrapróbálkozás...' });
      });
      setTimeout(() => processNext(), 100);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [updateJob, processNext]);

  const aktivak = jobs.filter(j => j.status === 'queued' || j.status === 'uploading' || j.status === 'retrying').length;
  const sikeresek = jobs.filter(j => j.status === 'success').length;
  const sikertelenek = jobs.filter(j => j.status === 'failed').length;

  return (
    <UploadQueueContext.Provider value={{
      jobs, enqueue, retry, removeJob, dismissCompleted,
      aktivak, sikeresek, sikertelenek,
    }}>
      {children}
    </UploadQueueContext.Provider>
  );
}

/**
 * IndexedDB-alapú perzisztens tárolás a feltöltési queue-hoz.
 *
 * Két store:
 *  - "jobs"  : a queue meta-adatai (rendszám, payload, status, retry-count stb.)
 *  - "blobs" : a média fájlok (Blob/File) — kulcs: jobId-mediaIdx
 *
 * Ha az app újraindul (force-quit, akku lemerült, frissítés), a függő job-ok
 * automatikusan visszatöltődnek a memóriába, és folytatódik a feltöltés.
 */

import { openDB } from 'idb';

const DB_NAME = 'videocheck-videocheck-uploads';
const DB_VERSION = 1;

let dbPromise = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('jobs')) {
          const store = db.createObjectStore('jobs', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Job mentése IndexedDB-be. A media blob-okat külön store-ba tesszük,
 * a meta-ban csak a fájl meta-adatai szerepelnek.
 */
export async function saveJob(job) {
  const db = await getDb();
  const tx = db.transaction(['jobs', 'blobs'], 'readwrite');

  const mediaMeta = [];
  for (let i = 0; i < job.mediaLista.length; i++) {
    const m = job.mediaLista[i];
    const key = `${job.id}-${i}`;
    // Csak akkor tároljuk el a blob-ot, ha még nincs ott (ne duplikáljunk)
    const existing = await tx.objectStore('blobs').get(key);
    if (!existing) {
      await tx.objectStore('blobs').put({ key, blob: m.blob });
    }
    mediaMeta.push({ key, tipus: m.tipus, nev: m.nev });
  }

  // A meta-ban NEM mentjük a blob-ot vagy a blob URL-t (URL.createObjectURL eredménye)
  const jobMeta = {
    id: job.id,
    tipus: job.tipus,
    status: job.status,
    progress: job.progress || 0,
    progressSzoveg: job.progressSzoveg || '',
    hiba: job.hiba || null,
    payload: job.payload,
    retries: job.retries || 0,
    eredmenyId: job.eredmenyId || null,
    createdAt: job.createdAt,
    media: mediaMeta,
  };

  await tx.objectStore('jobs').put(jobMeta);
  await tx.done;
}

/**
 * Job állapot frissítése (lightweight, csak a meta-t).
 */
export async function updateJobMeta(id, patch) {
  const db = await getDb();
  const tx = db.transaction('jobs', 'readwrite');
  const existing = await tx.store.get(id);
  if (!existing) {
    await tx.done;
    return;
  }
  const updated = { ...existing, ...patch };
  // A media tömböt nem írjuk felül ha nincs benne
  if (!patch.media) updated.media = existing.media;
  await tx.store.put(updated);
  await tx.done;
}

/**
 * Job + hozzá tartozó blob-ok törlése.
 */
export async function deleteJob(id) {
  const db = await getDb();
  const tx = db.transaction(['jobs', 'blobs'], 'readwrite');

  const job = await tx.objectStore('jobs').get(id);
  if (job?.media) {
    for (const m of job.media) {
      await tx.objectStore('blobs').delete(m.key);
    }
  }
  await tx.objectStore('jobs').delete(id);
  await tx.done;
}

/**
 * Az összes mentett job betöltése. Visszaadja a media blob-okkal együtt,
 * a UI-hez használható {blob, url, tipus, nev} formátumban.
 */
export async function loadAllJobs() {
  const db = await getDb();
  const jobs = await db.getAllFromIndex('jobs', 'createdAt');
  const result = [];
  for (const j of jobs) {
    const mediaLista = [];
    for (const m of j.media || []) {
      const stored = await db.get('blobs', m.key);
      if (!stored?.blob) continue;
      mediaLista.push({
        blob: stored.blob,
        url: URL.createObjectURL(stored.blob),
        tipus: m.tipus,
        nev: m.nev,
      });
    }
    // Crash-recovery: ha a status uploading volt, állítsuk vissza queued-re
    const status = (j.status === 'uploading') ? 'queued' : j.status;
    result.push({
      ...j,
      status,
      progress: status === 'queued' ? 0 : j.progress,
      progressSzoveg: status === 'queued' ? 'Folytatás...' : j.progressSzoveg,
      mediaLista,
      nextRetryAt: null,
    });
  }
  return result;
}

/**
 * Egy job blob-jainak törlése (sikeres feltöltés után helymegtakarítás),
 * a meta marad — a UI tudja mutatni a "success" badge-et.
 */
export async function deleteJobBlobs(id) {
  const db = await getDb();
  const job = await db.get('jobs', id);
  if (!job?.media) return;
  const tx = db.transaction('blobs', 'readwrite');
  for (const m of job.media) {
    await tx.store.delete(m.key);
  }
  await tx.done;
}

/**
 * Régi job-ok takarítása:
 *  - "success": 24 órán túl törölhető (a UI addigra már megmutatta a badge-et).
 *  - "failed": 7 napon túl törölhető — enélkül egy véglegesen hibás (pl. hibás
 *    VIN miatt elutasított) job a teljes felbontású médiát örökre az IndexedDB-ben
 *    tartaná, feltöltve az eszköz tárhelyét, ha a felhasználó sosem javítja/törli.
 * A "queued"/"retrying" (függő) job-okat érintetlenül hagyjuk.
 */
export async function cleanupOldSuccessJobs(
  olderThanMs = 24 * 60 * 60 * 1000,
  failedOlderThanMs = 7 * 24 * 60 * 60 * 1000,
) {
  const db = await getDb();
  const jobs = await db.getAll('jobs');
  const now = Date.now();
  for (const j of jobs) {
    const age = now - (j.createdAt || 0);
    if (j.status === 'success' && age > olderThanMs) {
      await deleteJob(j.id);
    } else if (j.status === 'failed' && age > failedOlderThanMs) {
      await deleteJob(j.id);
    }
  }
}

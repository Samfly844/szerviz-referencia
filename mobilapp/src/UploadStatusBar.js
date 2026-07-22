import React, { useState } from 'react';
import {
  ChevronUp, ChevronDown, Wrench, Video, AlertTriangle, CheckCircle2,
  RefreshCw, Camera, Trash2, X, Hourglass, CheckCheck, XCircle,
} from 'lucide-react';
import { useUploadQueue } from './UploadQueue';

export default function UploadStatusBar({ onUjraFelvenni }) {
  const { jobs, retry, removeJob, dismissCompleted, aktivak, sikeresek, sikertelenek } = useUploadQueue();
  const [reszletek, setReszletek] = useState(false);

  if (jobs.length === 0) return null;

  const futo = jobs.find(j => j.status === 'uploading') || jobs.find(j => j.status === 'retrying') || jobs.find(j => j.status === 'queued');
  const tipusIkon = (t) => t === 'munkafelvetel' ? <Wrench size={14} /> : <Video size={14} />;

  const ujraFelvenni = (job) => {
    if (!onUjraFelvenni) return;
    const ok = window.confirm(
      'Biztosan újra szeretné felvenni? A jelenlegi videók/képek elvesznek, ' +
      'de az adatok (rendszám, ügyfél) megmaradnak.'
    );
    if (!ok) return;
    onUjraFelvenni(job.tipus, job.payload);
    removeJob(job.id);
  };

  const torlesMegerositessel = (job) => {
    const ok = window.confirm(
      `Biztosan törli ezt a feltöltést?\n\nRendszám: ${job.payload?.rendszam || '?'}\n` +
      `Típus: ${job.tipus === 'munkafelvetel' ? 'Munkafelvétel' : 'VideoCheck'}\n\n` +
      'A videók és képek elvesznek!'
    );
    if (!ok) return;
    removeJob(job.id);
  };

  // Tömör fejléc ikonja
  const fejlecIkonClass = aktivak > 0
    ? ''
    : sikertelenek > 0 ? 'upload-status-ikon-error' : 'upload-status-ikon-success';
  const fejlecIkon = aktivak > 0
    ? <div className="upload-spinner" />
    : sikertelenek > 0
      ? <AlertTriangle size={16} />
      : <CheckCircle2 size={16} />;

  return (
    <div className="upload-status-bar">
      <button className="upload-status-tomör" onClick={() => setReszletek(r => !r)}>
        <div className={`upload-status-ikon ${fejlecIkonClass}`}>{fejlecIkon}</div>
        <div className="upload-status-szoveg">
          {aktivak > 0 && (
            <>
              <div className="upload-status-cim">
                Feltöltés folyamatban ({aktivak})
              </div>
              <div className="upload-status-alcim">
                {futo?.progressSzoveg || 'Várakozik...'}
              </div>
            </>
          )}
          {aktivak === 0 && sikertelenek > 0 && (
            <>
              <div className="upload-status-cim">{sikertelenek} sikertelen feltöltés</div>
              <div className="upload-status-alcim">Koppintson a részletekért</div>
            </>
          )}
          {aktivak === 0 && sikertelenek === 0 && sikeresek > 0 && (
            <>
              <div className="upload-status-cim">{sikeresek} feltöltés sikeres</div>
              <div className="upload-status-alcim">Automatikusan eltűnik…</div>
            </>
          )}
        </div>
        <div className="upload-status-nyil">
          {reszletek ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </div>
      </button>

      {futo && (futo.status === 'uploading' || futo.status === 'retrying') && (
        <div className="upload-progress-csik">
          <div className="upload-progress-bar" style={{ width: `${futo.progress}%` }} />
        </div>
      )}

      {reszletek && (
        <div className="upload-reszletek">
          {jobs.map(j => (
            <div key={j.id} className={`upload-job upload-job-${j.status}`}>
              <div className="upload-job-fej">
                {tipusIkon(j.tipus)}
                <span className="upload-job-rendszam">
                  {j.payload?.rendszam || 'Új felvétel'}
                </span>
                <span className={`upload-job-statusz upload-job-statusz-${j.status}`}>
                  {j.status === 'queued' && <><Hourglass size={9} />Vár</>}
                  {j.status === 'uploading' && `${j.progress}%`}
                  {j.status === 'retrying' && <><RefreshCw size={9} />{j.retries}. próba</>}
                  {j.status === 'success' && <><CheckCheck size={9} />Kész</>}
                  {j.status === 'failed' && <><XCircle size={9} />Hiba</>}
                </span>
              </div>
              <div className="upload-job-szoveg">{j.progressSzoveg}</div>

              <div className="upload-job-actions">
                {j.status === 'failed' && (
                  <>
                    <button onClick={() => retry(j.id)} className="upload-job-btn upload-job-btn-retry">
                      <RefreshCw size={11} /> Újra
                    </button>
                    <button onClick={() => ujraFelvenni(j)} className="upload-job-btn upload-job-btn-felvesz">
                      <Camera size={11} /> Újrafelvenni
                    </button>
                    <button onClick={() => torlesMegerositessel(j)} className="upload-job-btn upload-job-btn-torles">
                      <Trash2 size={11} /> Törlés
                    </button>
                  </>
                )}

                {j.status === 'retrying' && (
                  <>
                    <button onClick={() => retry(j.id)} className="upload-job-btn upload-job-btn-retry">
                      <RefreshCw size={11} /> Most
                    </button>
                    <button onClick={() => ujraFelvenni(j)} className="upload-job-btn upload-job-btn-felvesz">
                      <Camera size={11} /> Újrafelv.
                    </button>
                    <button onClick={() => torlesMegerositessel(j)} className="upload-job-btn upload-job-btn-torles">
                      <Trash2 size={11} /> Törlés
                    </button>
                  </>
                )}

                {(j.status === 'queued' || j.status === 'uploading') && (
                  <button onClick={() => torlesMegerositessel(j)} className="upload-job-btn upload-job-btn-torles">
                    <Trash2 size={11} /> Megszakítás
                  </button>
                )}

                {j.status === 'success' && (
                  <button onClick={() => removeJob(j.id)} className="upload-job-btn">
                    <X size={11} /> Eltüntetés
                  </button>
                )}
              </div>
            </div>
          ))}

          {sikeresek > 0 && (
            <button onClick={dismissCompleted} className="upload-job-btn upload-elvet-mind">
              Sikeresek eltüntetése
            </button>
          )}
        </div>
      )}
    </div>
  );
}

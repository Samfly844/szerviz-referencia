'use client'

import { useEffect } from 'react'

// Felületek közti session-szinkron.
// Probléma: ha a felhasználó az egyik fülön/telepített PWA-ban más fiókra vált
// (ki/bejelentkezés), egy másik nyitott fül még a régi fiók adatait mutathatja,
// mert a szerver-komponensek csak betöltéskor olvassák a session-cookie-t.
//
// Megoldás: minden felület a `localStorage`-ba írja az aktív fiók azonosítóját.
// A `storage` esemény CSAK a TÖBBI fülön sül el (nem azon, amelyik írt), így ha
// máshol fiókváltás történik, ez a felület újratölt és a (böngészőn belül megosztott)
// cookie alapján már a helyes fiókot tölti be. Azonos fiók esetén néma (idempotens).
const KEY = 'vc_active_session'

export default function SessionSync({ email }: { email: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(KEY, email)
    } catch {
      // privát mód / letiltott storage — szinkron nélkül is működik az app
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue && e.newValue !== email) {
        window.location.reload()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [email])

  return null
}

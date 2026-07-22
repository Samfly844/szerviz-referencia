// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://da570060947fac9be767fa35c68da3d2@o4511499763712000.ingest.us.sentry.io/4511499763974144",

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // Enable logs to be sent to Sentry
  enableLogs: true,

  // Enable sending user PII (Personally Identifiable Information)
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#sendDefaultPii
  sendDefaultPii: true,
});

// Node http szervere "Error: aborted" kivétellel jelez, ha egy kliens (pl. videó-feltöltés
// közben bezárt fül/gyenge net) megszakítja a TCP-kapcsolatot, mielőtt a kérés törzse
// beérkezne. Ez Node belső http-rétegében történik, a mi route-handlerünk try/catch-e soha
// nem éri el — uncaughtException-ként landol. A Sentry SDK onUncaughtExceptionIntegration-je
// alapból (nincs más regisztrált uncaughtException listener a projektben) process.exit(1)-et
// hív az ELSŐ ilyen eseményre, vagyis EGYETLEN kliens megszakított kérése az EGÉSZ szervert
// leállítaná minden felhasználó alól (Sentry CRIMSON-WAVE-323-8, fatal/onuncaughtexception).
// Az onFatalError opcióval NEM lehet ezt tartósan megoldani: a Sentry-integráció csak az
// első uncaughtException-nél kérdezi meg onFatalError-t, utána egy belső "calledFatalError"
// zárral MINDEN további uncaughtException-t (akár megint csak "aborted") azonnal
// process.exit-re kényszerít, függetlenül attól, mit csinált onFatalError korábban.
// Ehelyett egy saját listenert veszünk fel: ettől a Sentry onUncaughtExceptionIntegration-je
// úgy látja, van "más" regisztrált handler is, és sosem lép ki magától — a kilépés
// felelősségét nekünk adja át, minden egyes uncaughtException-nél újra lefut ez a kód:
// az "aborted"-et véglegesen elnyeljük, minden más valódi fatal hibánál pedig mi magunk
// hívjuk a process.exit(1)-et, hogy a Fly.io supervisor tiszta állapotból újraindíthassa.
process.on("uncaughtException", (error) => {
  if (error instanceof Error && error.message === "aborted") {
    console.warn("[server] Kliens által megszakított kérés (aborted) — folyamat életben marad");
    return;
  }
  console.error("[server] Uncaught exception — process leáll a tiszta újraindításért:", error);
  process.exit(1);
});

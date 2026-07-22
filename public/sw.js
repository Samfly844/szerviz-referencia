// Szerviz VideoCheck Service Worker
// Stale-while-revalidate cache strategy a statikus eszkozokre,
// network-first a Next.js dinamikus oldalakra es API-ra.

const VERSION = 'v1.0.0'
const STATIC_CACHE = `static-${VERSION}`
const PAGES_CACHE = `pages-${VERSION}`

const PRECACHE_URLS = [
  '/manifest.json',
  '/icon.svg',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== STATIC_CACHE && k !== PAGES_CACHE).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // API hivasok: csak network, nem cache-eljuk
  if (url.pathname.startsWith('/api/')) return

  // Auth, dashboard: network-first
  if (url.pathname.startsWith('/dashboard') ||
      url.pathname.startsWith('/login') ||
      url.pathname.startsWith('/register')) {
    event.respondWith(networkFirst(request))
    return
  }

  // Static assets / Next.js _next: stale-while-revalidate
  if (url.pathname.startsWith('/_next/') ||
      url.pathname.startsWith('/manifest.json') ||
      url.pathname.match(/\.(svg|png|jpg|jpeg|webp|ico|woff2?|css|js)$/)) {
    event.respondWith(staleWhileRevalidate(request))
    return
  }

  // Default: network with cache fallback
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  )
})

async function networkFirst(request) {
  try {
    const res = await fetch(request)
    if (res.ok) {
      const cache = await caches.open(PAGES_CACHE)
      cache.put(request, res.clone())
    }
    return res
  } catch {
    const cached = await caches.match(request)
    if (cached) return cached
    return new Response('Offline', { status: 503, statusText: 'Offline' })
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE)
  const cached = await cache.match(request)
  const fetchPromise = fetch(request).then(res => {
    if (res.ok) cache.put(request, res.clone())
    return res
  }).catch(() => cached)
  return cached || fetchPromise
}

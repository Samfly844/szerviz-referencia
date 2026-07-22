import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
import PWARegister from './_components/PWARegister'

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://videocheck.example'
const siteTitle = 'VideoCheck – Videós szerviz átláthatóan'
const siteDescription = 'Professzionális autószerviz menedzsment rendszer. Videós felvételek, munkafelvétel, ügyfél nyilvántartás.'

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: siteTitle, template: '%s | VideoCheck' },
  description: siteDescription,
  keywords: ['autószerviz szoftver', 'videós szerviz átvizsgálás', 'szerviz ügyfélkezelés', 'autószerviz CRM', 'VideoCheck'],
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'VideoCheck',
  },
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'hu_HU',
    url: appUrl,
    siteName: 'VideoCheck',
    title: siteTitle,
    description: siteDescription,
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
  },
  robots: {
    index: true,
    follow: true,
  },
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
    : {}),
}

export const viewport: Viewport = {
  themeColor: '#0f172a',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="hu">
      <body>
        {children}
        <PWARegister />
      </body>
    </html>
  )
}

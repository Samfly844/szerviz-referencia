import type { MetadataRoute } from 'next'

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://videocheck.example'

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  return [
    { url: appUrl, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${appUrl}/register`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${appUrl}/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${appUrl}/app-letoltes`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${appUrl}/aszf`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${appUrl}/adatvedelmi-nyilatkozat`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ]
}

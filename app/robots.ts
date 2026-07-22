import type { MetadataRoute } from 'next'

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://videocheck.example'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard',
        '/admin',
        '/api',
        '/portal',
        '/ajanlat',
        '/foglalas',
        '/idopont',
        '/felvetel',
        '/kep',
        '/sentry-example-page',
      ],
    },
    sitemap: `${appUrl}/sitemap.xml`,
  }
}

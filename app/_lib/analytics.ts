export async function trackEvent(event: string, props: Record<string, any> = {}) {
  try {
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, props }),
    })
  } catch (e) {
    // swallow errors to avoid breaking UX
    console.debug('trackEvent error', e)
  }
}

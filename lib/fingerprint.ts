export async function generateFingerprint(): Promise<string> {
  const parts: string[] = []

  // Screen
  parts.push(`${screen.width}x${screen.height}x${screen.colorDepth}`)

  // Timezone + language + platform
  parts.push(Intl.DateTimeFormat().resolvedOptions().timeZone)
  parts.push(navigator.language)
  parts.push(navigator.platform)
  parts.push(String(navigator.hardwareConcurrency ?? 0))
  parts.push(String(navigator.maxTouchPoints ?? 0))

  // Canvas fingerprint (GPU rendering differences per device)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 60
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = '#f60'
      ctx.fillRect(100, 1, 62, 20)
      ctx.fillStyle = '#069'
      ctx.font = '15px Arial'
      ctx.fillText('VideoCheck ✓', 2, 18)
      ctx.fillStyle = 'rgba(102,204,0,0.8)'
      ctx.font = '13px Georgia'
      ctx.fillText('VideoCheck ✓', 4, 38)
      parts.push(canvas.toDataURL())
    }
  } catch { /* sandboxed environment */ }

  // WebGL renderer (unique per GPU driver)
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      if (ext) {
        parts.push(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) as string ?? '')
        parts.push(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string ?? '')
      }
    }
  } catch { /* no WebGL */ }

  const raw = parts.join('||')
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

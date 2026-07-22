import { ImageResponse } from 'next/og'

export const alt = 'VideoCheck – Videós szerviz átláthatóan'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0f172a',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 84, fontWeight: 700, color: '#ffffff', letterSpacing: -2 }}>
          VideoCheck
        </div>
        <div style={{ fontSize: 30, color: '#94a3b8', marginTop: 20 }}>
          Videós szerviz átláthatóan
        </div>
        <div style={{ fontSize: 20, color: '#3b82f6', marginTop: 32, fontWeight: 600 }}>
          videocheck.example
        </div>
      </div>
    ),
    { ...size }
  )
}

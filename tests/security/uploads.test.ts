import { describe, test, expect } from 'vitest'
import { isMimeSpoofed, mimeCategory, sniffMediaCategory } from '../../lib/uploads'

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
// ISO-BMFF (mp4/mov): 'ftyp' a 4. bájttól
const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0, 0, 0, 0])
const UNKNOWN = new Uint8Array([0x00, 0x01, 0x02, 0x03, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])

describe('Input — magic-byte feltöltés-védelem', () => {
  test('sniff: JPEG→image, PNG→image, MP4(ftyp)→video, ismeretlen→null', () => {
    expect(sniffMediaCategory(JPEG)).toBe('image')
    expect(sniffMediaCategory(PNG)).toBe('image')
    expect(sniffMediaCategory(MP4)).toBe('video')
    expect(sniffMediaCategory(UNKNOWN)).toBeNull()
  })

  test('mimeCategory', () => {
    expect(mimeCategory('image/jpeg')).toBe('image')
    expect(mimeCategory('video/mp4')).toBe('video')
    expect(mimeCategory('application/pdf')).toBeNull()
  })

  test('INP-07: image tartalom video MIME-nek hazudva → spoof', () => {
    expect(isMimeSpoofed('video/mp4', JPEG)).toBe(true)
  })

  test('egyező tartalom/MIME → nem spoof', () => {
    expect(isMimeSpoofed('image/jpeg', JPEG)).toBe(false)
    expect(isMimeSpoofed('video/mp4', MP4)).toBe(false)
  })

  test('ismeretlen aláírás → nem utasítunk el (false), hogy ritka valid konténer ne törjön', () => {
    expect(isMimeSpoofed('video/mp4', UNKNOWN)).toBe(false)
  })
})

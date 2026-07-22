import { describe, it, expect } from 'vitest'
import { nextIndex, prevIndex, extractR2Key } from '@/lib/mediaLightbox'

describe('nextIndex', () => {
  it('lép előre', () => { expect(nextIndex(0, 3)).toBe(1) })
  it('körbefordul a végén', () => { expect(nextIndex(2, 3)).toBe(0) })
  it('egyelemű listán helyben marad', () => { expect(nextIndex(0, 1)).toBe(0) })
})

describe('prevIndex', () => {
  it('lép vissza', () => { expect(prevIndex(2, 3)).toBe(1) })
  it('körbefordul az elején', () => { expect(prevIndex(0, 3)).toBe(2) })
  it('egyelemű listán helyben marad', () => { expect(prevIndex(0, 1)).toBe(0) })
})

describe('extractR2Key', () => {
  it('a public_id-t részesíti előnyben', () => {
    expect(extractR2Key({ url: 'https://x.r2.dev/abc/def.jpg', public_id: 'uploads/1.jpg' })).toBe('uploads/1.jpg')
  })
  it('R2 URL-ből nyeri ki a kulcsot, ha nincs public_id', () => {
    expect(extractR2Key({ url: 'https://x.r2.dev/uploads/2.mp4' })).toBe('uploads/2.mp4')
  })
  it('null, ha nem R2 URL és nincs public_id', () => {
    expect(extractR2Key({ url: 'https://cdn.example.com/3.jpg' })).toBeNull()
  })
})

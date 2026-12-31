import { describe, expect, it } from 'vitest'
import { createGenericSectionProfile, createSectionContours, validateSectionProfile } from './sectionProfiles'

describe('generic parametric section profiles', () => {
  it('creates a closed C-channel contour with explicit illustrative provenance', () => {
    const profile = createGenericSectionProfile({ shape: 'c-channel', widthMm: 90, depthMm: 70, thicknessMm: 2, lipMm: 12 })
    expect(profile.provenance).toBe('generic-illustrative')
    expect(profile.manufacturer).toBeNull()
    const [contour] = createSectionContours(profile)
    expect(contour[0]).toEqual(contour[contour.length - 1])
    expect(contour.length).toBe(13)
  })

  it('creates outer and inner contours for a rectangular hollow section', () => {
    const contours = createSectionContours({ shape: 'rectangular-hollow', widthMm: 80, depthMm: 60, thicknessMm: 3 })
    expect(contours).toHaveLength(2)
    expect(contours.every(contour => contour[0].x === contour[contour.length - 1].x && contour[0].y === contour[contour.length - 1].y)).toBe(true)
  })

  it('creates a single closed angle contour', () => {
    const [contour] = createSectionContours({ shape: 'angle', widthMm: 60, depthMm: 60, thicknessMm: 5 })
    expect(contour).toHaveLength(7)
    expect(contour[0]).toEqual(contour[contour.length - 1])
  })

  it('rejects invalid dimensions and lips', () => {
    expect(validateSectionProfile({ shape: 'angle', widthMm: 0, depthMm: 60, thicknessMm: 5 })).not.toHaveLength(0)
    expect(validateSectionProfile({ shape: 'c-channel', widthMm: 90, depthMm: 70, thicknessMm: 2, lipMm: 40 })).not.toHaveLength(0)
    expect(() => createSectionContours({ shape: 'rectangular-hollow', widthMm: 80, depthMm: 60, thicknessMm: 30 })).toThrow()
  })
})

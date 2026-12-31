import type { Vec3 } from '../domain/model'

export type SectionProfileDefinition =
  | { shape: 'c-channel'; widthMm: number; depthMm: number; thicknessMm: number; lipMm: number }
  | { shape: 'rectangular-hollow'; widthMm: number; depthMm: number; thicknessMm: number }
  | { shape: 'angle'; widthMm: number; depthMm: number; thicknessMm: number }

export type SectionProfile = SectionProfileDefinition & {
  provenance: 'generic-illustrative'
  manufacturer: null
}

export type SectionContour = Vec3[]

export function validateSectionProfile(profile: SectionProfileDefinition): string[] {
  const values = [profile.widthMm, profile.depthMm, profile.thicknessMm]
  if (!values.every(Number.isFinite)) return ['Las dimensiones del perfil deben ser finitas.']
  if (profile.widthMm <= 0 || profile.depthMm <= 0 || profile.thicknessMm <= 0) return ['Las dimensiones del perfil deben ser positivas.']
  if (profile.thicknessMm * 2 >= Math.min(profile.widthMm, profile.depthMm)) return ['El espesor debe ser menor que la mitad de la dimensión menor.']
  if (profile.shape === 'c-channel' && (!Number.isFinite(profile.lipMm) || profile.lipMm <= 0 || profile.lipMm >= profile.depthMm / 2)) return ['El labio debe ser positivo y menor que la mitad del fondo.']
  return []
}

/** Returns closed 2D contours in the section plane (x=width, y=depth, z=0). */
export function createSectionContours(profile: SectionProfileDefinition): SectionContour[] {
  const issues = validateSectionProfile(profile)
  if (issues.length) throw new Error(issues.join(' '))
  const w = profile.widthMm, d = profile.depthMm, t = profile.thicknessMm
  const point = (x: number, y: number): Vec3 => ({ x, y, z: 0 })
  if (profile.shape === 'rectangular-hollow') {
    return [
      [point(0,0),point(w,0),point(w,d),point(0,d),point(0,0)],
      [point(t,t),point(t,d-t),point(w-t,d-t),point(w-t,t),point(t,t)],
    ]
  }
  if (profile.shape === 'angle') {
    return [[point(0,0),point(w,0),point(w,t),point(t,t),point(t,d),point(0,d),point(0,0)]]
  }
  const lip = profile.lipMm
  return [[
    point(0,0),point(w,0),point(w,t),point(t,t),point(t,lip),
    point(w-t,lip),point(w-t,d-lip),point(t,d-lip),point(t,d-t),
    point(w,d-t),point(w,d),point(0,d),point(0,0),
  ]]
}

export function createGenericSectionProfile(definition: SectionProfileDefinition): SectionProfile {
  const issues = validateSectionProfile(definition)
  if (issues.length) throw new Error(issues.join(' '))
  return { ...definition, provenance: 'generic-illustrative', manufacturer: null }
}

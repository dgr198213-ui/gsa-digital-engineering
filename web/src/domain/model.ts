export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; width: number; height: number }
export type Base = { id: string; name: string; layerId: string }
export type Wall = Base & { type: 'wall'; start: Point; end: Point; thickness: number }
export type Dimension = Base & { type: 'dimension'; start: Point; end: Point; offsetMm: number; label?: string }
export type AngularDimension = Base & { type: 'angularDimension'; vertex: Point; start: Point; end: Point; radiusMm: number; label?: string }
export type DimensionChain = Base & { type: 'dimensionChain'; points: Point[]; offsetMm: number }
export type Column = Base & { type: 'column'; bounds: Rect }
export type Door = Base & { type: 'door'; bounds: Rect & { width: number; height: number }; opening: 'single' | 'double' | 'rolling' }
export type Zone = Base & { type: 'zone'; bounds: Rect & { width: number; height: number }; purpose: string }
export type RackBay = Base & { type: 'rackBay'; bounds: Rect & { width: number; height: number }; levels: number; palletsPerLevel: number; palletWidthMm: number; palletDepthMm: number }
export type RackFrame = Base & { type: 'rackFrame'; bounds: Rect & { width: number; height: number }; levels: number; uprightWidthMm: number; bracePanels: number }
export type RackComponentKind = 'beam' | 'diagonal' | 'horizontal' | 'basePlate' | 'anchor' | 'protector'
export type RackComponent = Base & { type: 'rackComponent'; componentKind: RackComponentKind; bounds: Rect & { width: number; height: number }; thicknessMm: number }
export type RackPartKind = 'upright' | 'beam' | 'diagonal' | 'horizontal' | 'basePlate' | 'anchor' | 'protector' | 'pallet' | 'connector' | 'connectorHook' | 'lockingPin' | 'cantileverArm' | 'cantileverColumn'
export type Vec3 = { x: number; y: number; z: number }
export type RackPartSectionProfile = ({ shape: 'c-channel'; widthMm: number; depthMm: number; thicknessMm: number; lipMm: number } | { shape: 'rectangular-hollow' | 'angle'; widthMm: number; depthMm: number; thicknessMm: number }) & { provenance: 'generic-illustrative'; manufacturer: null }
export type RackPartConnection = { targetPartId: string; role: 'beam-end-left' | 'beam-end-right' | 'connector-to-beam' | 'connector-to-upright' | 'locking-pin-to-connector' | 'hook-to-connector'; family: 'generic-beam-to-upright' | 'generic-beam-connector' | 'generic-connector-to-upright' | 'generic-locking-pin' | 'generic-hook-to-connector'; manufacturerDetail: 'unspecified' }
export type RackPart = {
  id: string
  semanticKey?: string
  name: string
  kind: RackPartKind
  x: number
  y: number
  z: number
  width: number
  depth: number
  height: number
  axis?: { start: Vec3; end: Vec3 }
  sectionProfile?: RackPartSectionProfile
  connections?: RackPartConnection[]
}
export type RackPartOverride = {
  semanticKey: string
  patch: Partial<Pick<RackPart, 'name' | 'x' | 'y' | 'z' | 'width' | 'depth' | 'height'>> & { sectionProfile?: RackPartSectionProfile | null }
}
/**
 * Fase 3 (gemelo vivo): observación REAL de daño registrada por un inspector
 * sobre una pieza concreta. No es la simulación del panel de normativa:
 * solo existe si alguien la registra y persiste con el proyecto.
 * El nivel (verde/ámbar/rojo) se deriva al pintar con `assessDamageEN15635`.
 */
export type DamageObservationStatus = 'abierto' | 'en-reparacion' | 'reparado'
export type DamageObservation = {
  id: string
  /** Pieza observada; se guarda también la clave semántica para sobrevivir a regeneraciones. */
  partId: string
  partSemanticKey?: string
  partKind: RackPartKind
  /** Código EN 15635 (DB, DF, FV, …) introducido por el inspector. */
  damageCode: string
  /** Medición de la deformación en mm. */
  measurementMm: number
  description: string
  inspectorName: string
  detectedDate: string
  status: DamageObservationStatus
  repairedDate?: string
  repairDescription?: string
}
export type InspectionRecordLite = {
  id: string
  systemId: string
  inspectionType: 'visual' | 'experto'
  inspectorName: string
  inspectionDate: string
  nextInspectionDate: string
  findings: string[]
  status: 'completada' | 'pendiente'
}
export type RackSystem = Base & {
  type: 'rackSystem'
  typology?: 'conventional' | 'cantilever' | 'drive-in' | 'push-back' | 'pallet-live' | 'mezzanine'
  parts: RackPart[]
  partOverrides?: RackPartOverride[]
  suppressedPartKeys?: string[]
  /** Fase 3: observaciones reales de daño e inspecciones del gemelo vivo. */
  damageObservations?: DamageObservation[]
  inspections?: InspectionRecordLite[]
  bounds: Rect & { width: number; height: number }
  bayCount: number
  bayWidthMm: number
  depthMm: number
  heightMm: number
  levels: number
  palletsPerLevel: number
  palletWidthMm: number
  palletDepthMm: number
  uprightWidthMm: number
  bracePanels: number
  includeAnchors: boolean
  includeProtectors: boolean
  // Cantilever-specific parameters (optional, used when typology === 'cantilever').
  armCount?: number
  armLengthMm?: number
  columnCount?: number
  columnSpacingMm?: number
  // Mezzanine-specific geometry parameters (all illustrative until validated against a project).
  platformHeightMm?: number
  mainBeamWidthMm?: number
  mainBeamDepthMm?: number
  joistWidthMm?: number
  joistDepthMm?: number
  joistSpacingMm?: number
  deckThicknessMm?: number
  railingHeightMm?: number
  includeStair?: boolean
  stairWidthMm?: number
  stairRunMm?: number
}
export type Entity = Wall | Dimension | AngularDimension | DimensionChain | Column | Door | Zone | RackBay | RackFrame | RackComponent | RackSystem
export type Layer = { id: string; name: string; visible: boolean; locked: boolean }
export type Project = {
  schemaVersion: 1
  id: string
  name: string
  units: 'mm'
  createdAt: string
  updatedAt: string
  layers: Layer[]
  entities: Entity[]
}

export function createProject(name = 'Nuevo proyecto'): Project {
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    name,
    units: 'mm',
    createdAt: now,
    updatedAt: now,
    layers: [
      { id: 'building', name: 'Edificio', visible: true, locked: false },
      { id: 'zones', name: 'Zonas', visible: true, locked: false },
      { id: 'annotations', name: 'Cotas', visible: true, locked: false },
      { id: 'equipment', name: 'Equipamiento', visible: true, locked: false },
    ],
    entities: [],
  }
}

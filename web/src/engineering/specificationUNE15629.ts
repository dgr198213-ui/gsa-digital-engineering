import type { RackSystem } from '../domain/model'

export type FloorType = 'hormigon' | 'bituminoso' | 'otro'

export type FloorSpecification = {
  type: FloorType
  compressiveStrengthMPa?: number
  thicknessMm?: number
  reinforcement?: string
  notes?: string
}

export type AnchoringSpecification = {
  anchorType: 'quimico' | 'mecanico' | 'empotrado'
  anchorDiameterMm: number
  anchorEmbedmentMm: number
  edgeDistanceMm: number
  spacingMm: number
}

export type LoadUnitSpecification = {
  type: 'paletizada' | 'no-paletizada' | 'contenedor'
  weightKg: number
  widthMm: number
  depthMm: number
  heightMm: number
  centerOfGravityHeightMm?: number
}

export type ClearanceSpecification = {
  horizontalClearanceMm: number
  verticalClearanceMm: number
  aisleWidthMm: number
}

export type SafetySpecification = {
  rearStops: boolean
  rearStopHeightMm?: number
  pedestrianTunnels: boolean
  vehicleTunnels: boolean
  emergencyExits: boolean
  perimeterProtectors: boolean
  safetyColors: boolean
}

export type EquipmentSpecification = {
  systemId: string
  floor: FloorSpecification
  anchoring: AnchoringSpecification
  loadUnits: LoadUnitSpecification[]
  clearances: ClearanceSpecification
  safety: SafetySpecification
  designLifeYears: number // Per EN 15512: 10 years
  manufacturer?: string
  standardReference: string
}

/**
 * Default specification per UNE-EN 15629:2009
 */
export function getDefaultSpecification(system: RackSystem): EquipmentSpecification {
  const palletWidth = system.palletWidthMm || 1200
  const palletDepth = system.palletDepthMm || 1000
  
  return {
    systemId: system.id,
    floor: {
      type: 'hormigon',
      compressiveStrengthMPa: 25,
      thicknessMm: 150,
      reinforcement: 'Mallazo 15x15',
    },
    anchoring: {
      anchorType: 'quimico',
      anchorDiameterMm: 12,
      anchorEmbedmentMm: 80,
      edgeDistanceMm: 50,
      spacingMm: 200,
    },
    loadUnits: Array.from({ length: system.palletsPerLevel }, () => ({
      type: 'paletizada' as const,
      weightKg: 500,
      widthMm: palletWidth,
      depthMm: palletDepth,
      heightMm: 1500,
      centerOfGravityHeightMm: 750,
    })),
    clearances: {
      horizontalClearanceMm: 75,
      verticalClearanceMm: 75,
      aisleWidthMm: 3000,
    },
    safety: {
      rearStops: true,
      rearStopHeightMm: 100,
      pedestrianTunnels: false,
      vehicleTunnels: false,
      emergencyExits: true,
      perimeterProtectors: system.includeProtectors,
      safetyColors: true,
    },
    designLifeYears: 10, // Per EN 15512
    standardReference: 'UNE-EN 15629:2009',
  }
}

/**
 * Validates specification per UNE-EN 15629 requirements.
 */
export function validateSpecification(spec: EquipmentSpecification): { valid: boolean; issues: string[] } {
  const issues: string[] = []
  
  // Floor requirements
  if (spec.floor.type === 'hormigon' && (!spec.floor.compressiveStrengthMPa || spec.floor.compressiveStrengthMPa < 20)) {
    issues.push('La resistencia del hormigón debe ser al menos 20 MPa')
  }
  if (spec.floor.thicknessMm && spec.floor.thicknessMm < 100) {
    issues.push('El espesor del suelo debe ser al menos 100 mm')
  }
  
  // Anchoring requirements
  if (spec.anchoring.anchorEmbedmentMm < 60) {
    issues.push('La profundidad de empotramiento del anclaje debe ser al menos 60 mm')
  }
  if (spec.anchoring.edgeDistanceMm < 40) {
    issues.push('La distancia al borde debe ser al menos 40 mm')
  }
  
  // Load unit requirements
  for (const unit of spec.loadUnits) {
    if (unit.weightKg <= 0) issues.push('El peso de la unidad de carga debe ser positivo')
    if (unit.widthMm <= 0 || unit.depthMm <= 0 || unit.heightMm <= 0) {
      issues.push('Las dimensiones de la unidad de carga deben ser positivas')
    }
  }
  
  // Clearance requirements (per EN 15629 section 8.3)
  if (spec.clearances.horizontalClearanceMm < 50) {
    issues.push('La holgura horizontal debe ser al menos 50 mm')
  }
  if (spec.clearances.verticalClearanceMm < 50) {
    issues.push('La holgura vertical debe ser al menos 50 mm')
  }
  
  // Design life per EN 15512
  if (spec.designLifeYears < 10) {
    issues.push('La vida útil de diseño debe ser al menos 10 años según EN 15512')
  }
  
  return { valid: issues.length === 0, issues }
}

/**
 * Generates specification report per UNE-EN 15629.
 */
export function generateSpecificationReport(spec: EquipmentSpecification, system: RackSystem): string {
  const lines = [
    'ESPECIFICACION DEL EQUIPO DE ALMACENAJE',
    '========================================',
    'Según UNE-EN 15629:2009',
    '',
    '1. IDENTIFICACION',
    `   Sistema: ${system.name} (ID: ${system.id})`,
    `   Tipología: ${system.typology ?? 'convencional'}`,
    `   Dimensiones: ${system.bayCount} vanos x ${system.levels} niveles`,
    `   Altura: ${system.heightMm} mm`,
    '',
    '2. SUELO',
    `   Tipo: ${spec.floor.type}`,
    `   Resistencia: ${spec.floor.compressiveStrengthMPa ?? 'N/D'} MPa`,
    `   Espesor: ${spec.floor.thicknessMm ?? 'N/D'} mm`,
    `   Refuerzo: ${spec.floor.reinforcement ?? 'N/D'}`,
    '',
    '3. ANCLAJE',
    `   Tipo: ${spec.anchoring.anchorType}`,
    `   Diametro: ${spec.anchoring.anchorDiameterMm} mm`,
    `   Empotramiento: ${spec.anchoring.anchorEmbedmentMm} mm`,
    `   Distancia al borde: ${spec.anchoring.edgeDistanceMm} mm`,
    '',
    '4. UNIDADES DE CARGA',
    ...spec.loadUnits.map((u, i) => [
      `   Unidad ${i + 1}:`,
      `     Tipo: ${u.type}`,
      `     Peso: ${u.weightKg} kg`,
      `     Dimensiones: ${u.widthMm} x ${u.depthMm} x ${u.heightMm} mm`,
    ].join('\n')),
    '',
    '5. HOLGURAS',
    `   Horizontal: ${spec.clearances.horizontalClearanceMm} mm`,
    `   Vertical: ${spec.clearances.verticalClearanceMm} mm`,
    `   Anchura de pasillo: ${spec.clearances.aisleWidthMm} mm`,
    '',
    '6. SEGURIDAD',
    `   Topes posteriores: ${spec.safety.rearStops ? 'Si' : 'No'}`,
    `   Túneles peatonales: ${spec.safety.pedestrianTunnels ? 'Si' : 'No'}`,
    `   Túneles para vehiculos: ${spec.safety.vehicleTunnels ? 'Si' : 'No'}`,
    `   Salidas de emergencia: ${spec.safety.emergencyExits ? 'Si' : 'No'}`,
    `   Protectores perimetrales: ${spec.safety.perimeterProtectors ? 'Si' : 'No'}`,
    '',
    '7. VIDA UTIL DE DISENO',
    `   ${spec.designLifeYears} años (segun EN 15512)`,
    '',
    '---',
    'Esta especificacion es orientativa. Debe ser validada por',
    'persona competente segun UNE 58014.',
  ]
  return lines.join('\n')
}

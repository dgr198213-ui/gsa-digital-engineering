import type { RackPart, RackSystem, RackPartOverride } from './model'
import { createFrameBracing, createHorizontalBracing } from '../geometry/rackFrame'

export type RackInput = Omit<RackSystem, 'id' | 'name' | 'layerId' | 'type' | 'bounds' | 'parts' | 'partOverrides' | 'suppressedPartKeys'> & { x: number; y: number }

/**
 * Alturas (z, mm) de los niveles de larguero. Si el sistema trae cotas reales
 * importadas de app/ (`beamLevelHeightsMm`), se usan tal cual —nunca se
 * sustituyen por un reparto uniforme en silencio—; en caso contrario se
 * mantiene el reparto uniforme histórico.
 */
export function beamLevelZ(input: RackInput, level: number): number {
  const heights = input.beamLevelHeightsMm
  if (heights && level < heights.length) return heights[level]
  return (level + 1) * input.heightMm / (input.levels + 1)
}

/**
 * Gira las piezas de un sistema ya generado en múltiplos de 90° alrededor del
 * centro de sus bounds SIN girar. Las piezas de entrada son locales (origen en
 * `bounds.x/y`); la rotación se calcula en coordenadas de mundo y el resultado
 * se renormaliza como local respecto a los bounds girados, de modo que
 * `bounds.x + part.x` sigue siendo la posición en planta. Solo se usa al
 * importar racks girados desde app/ y en la regeneración (idempotente).
 */
export function rotateRackParts(parts: RackPart[], rotationDeg: number, bounds: RackSystem['bounds']): RackPart[] {
  const rot = ((rotationDeg % 360) + 360) % 360
  if (!rot) return parts
  const cx = bounds.x + bounds.width / 2
  const cy = bounds.y + bounds.height / 2
  const swap = rot === 90 || rot === 270
  const newBounds = rotatedBounds(bounds, rot)
  const rotatePoint = (px: number, py: number) => {
    if (rot === 90) return { x: cx + (py - cy), y: cy - (px - cx) }
    if (rot === 180) return { x: 2 * cx - px, y: 2 * cy - py }
    return { x: cx - (py - cy), y: cy + (px - cx) }
  }
  return parts.map(part => {
    // Centro de la pieza en mundo -> giro -> local respecto a bounds girados.
    const wc = rotatePoint(bounds.x + part.x + part.width / 2, bounds.y + part.y + part.depth / 2)
    const width = swap ? part.depth : part.width
    const depth = swap ? part.width : part.depth
    const next: RackPart = { ...part, x: wc.x - newBounds.x - width / 2, y: wc.y - newBounds.y - depth / 2, width, depth }
    if (part.axis) {
      const mapPoint = (p: { x: number; y: number; z: number }) => {
        const w = rotatePoint(bounds.x + p.x, bounds.y + p.y)
        return { x: w.x - newBounds.x, y: w.y - newBounds.y, z: p.z }
      }
      next.axis = { start: mapPoint(part.axis.start), end: mapPoint(part.axis.end) }
    }
    return next
  })
}

export function rotatedBounds(bounds: RackSystem['bounds'], rotationDeg: number): RackSystem['bounds'] {
  const rot = ((rotationDeg % 360) + 360) % 360
  if (rot === 90 || rot === 270) {
    const cx = bounds.x + bounds.width / 2
    const cy = bounds.y + bounds.height / 2
    return { x: cx - bounds.height / 2, y: cy - bounds.width / 2, width: bounds.height, height: bounds.width }
  }
  return bounds
}

function makeParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (semanticKey: string, kind: RackPart['kind'], name: string, x: number, y: number, z: number, width: number, depth: number, height: number, sectionProfile?: RackPart['sectionProfile']) => {
    parts.push({ id: `part:${semanticKey}`, semanticKey, kind, name, x, y, z, width, depth, height, ...(sectionProfile ? { sectionProfile } : {}) })
  }
  const { bayCount, bayWidthMm, depthMm, heightMm, levels, uprightWidthMm, palletsPerLevel, palletWidthMm, palletDepthMm } = input
  const post = Math.max(70, uprightWidthMm), frontY = depthMm - post, beamDepth = 100, beamHeight = 120, base = 160
  const braceSegments = createFrameBracing(depthMm, heightMm, post, input.bracePanels)
  const planBraceSegments = createHorizontalBracing(bayCount * bayWidthMm, depthMm, bayCount)
  const uprightSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: post, depthMm: Math.max(50, post * 0.78), thicknessMm: 2.5, lipMm: 12, provenance: 'generic-illustrative', manufacturer: null }
  const braceSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: 40, depthMm: 28, thicknessMm: 2, lipMm: 8, provenance: 'generic-illustrative', manufacturer: null }
  const beamSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: beamHeight, depthMm: beamDepth * 0.5, thicknessMm: 2.5, provenance: 'generic-illustrative', manufacturer: null }

  for (let frame = 0; frame <= bayCount; frame++) {
    const x = frame * bayWidthMm
    for (const [side, y] of [['front', frontY], ['rear', 0]] as const) {
      add(`frame:${frame + 1}:upright:${side}`, 'upright', `Montante ${frame + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y, 0, post, post, heightMm, uprightSection)
      add(`frame:${frame + 1}:base-plate:${side}`, 'basePlate', `Placa base ${frame + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y - post / 2, 0, base, base, 12)
      if (input.includeAnchors) {
        for (const [anchorIndex, ax] of [x - post / 2 + 25, x + post / 2 - 25].entries()) {
          add(`frame:${frame + 1}:anchor:${side}:${anchorIndex + 1}`, 'anchor', `Anclaje ${frame + 1} ${side} ${anchorIndex + 1}`, ax - 12, y + post / 2 - 12, 0, 24, 24, 45)
        }
      }
    }
    if (input.includeProtectors && frame > 0) {
      add(`frame:${frame + 1}:protector:front`, 'protector', `Protector ${frame + 1}`, x - post / 2, frontY - post / 2, 0, post + 180, post + 100, 450)
    }

    // Frame bracing lies in the vertical Y-Z plane, between the two uprights.
    // The diagonals alternate direction from node to node to form one continuous zigzag.
    const braceThickness = Math.max(20, post / 4)
    for (let panel = 0; panel < braceSegments.length; panel++) {
      const segment = braceSegments[panel]
      const start = { x, y: segment.start.x, z: segment.start.y }
      const end = { x, y: segment.end.x, z: segment.end.y }
      const key = `frame:${frame + 1}:panel:${panel + 1}`
      add(`${key}:diagonal`, 'diagonal', `Diagonal bastidor ${frame + 1} ${panel + 1}`,
        x - braceThickness / 2, Math.min(start.y, end.y), Math.min(start.z, end.z),
        braceThickness, Math.abs(end.y - start.y), Math.abs(end.z - start.z), braceSection)
      parts[parts.length - 1].axis = { start, end }
    }

    // Top and bottom horizontal ties complete the frame lattice.
    for (const [position, z] of [['inferior', braceThickness], ['superior', heightMm - 2 * braceThickness]] as const) {
      const start = { x, y: post / 2, z: z + braceThickness / 2 }
      const end = { x, y: depthMm - post / 2, z: z + braceThickness / 2 }
      add(`frame:${frame + 1}:tie:${position}`, 'horizontal', `Travesaño bastidor ${frame + 1} ${position}`,
        x - braceThickness / 2, post / 2, z, braceThickness, depthMm - post, braceThickness, braceSection)
      parts[parts.length - 1].axis = { start, end }
    }
  }

  // Separate longitudinal stability system in the horizontal plan plane.
  // This is schematic geometry and remains distinct from each frame's vertical lattice.
  const planBraceZ = heightMm - post / 2
  for (let panel = 0; panel < planBraceSegments.length; panel++) {
    const segment = planBraceSegments[panel]
    const start = { x: segment.start.x, y: segment.start.y, z: planBraceZ }
    const end = { x: segment.end.x, y: segment.end.y, z: planBraceZ }
    const thickness = Math.max(20, post / 4)
    add(`plan-bracing:panel:${panel + 1}`, 'diagonal', `Diagonal horizontal planta ${panel + 1}`,
      Math.min(start.x, end.x), Math.min(start.y, end.y), planBraceZ - thickness / 2,
      Math.abs(end.x - start.x), Math.abs(end.y - start.y), thickness, braceSection)
    parts[parts.length - 1].axis = { start, end }
  }

  for (let bay = 0; bay < bayCount; bay++) {
    const x = bay * bayWidthMm + post / 2, width = bayWidthMm - post
    for (let level = 0; level < levels; level++) {
      const z = beamLevelZ(input, level)
      for (const side of ['front', 'rear'] as const) {
        add(`bay:${bay + 1}:level:${level + 1}:beam:${side}`, 'beam', `Larguero vano ${bay + 1} nivel ${level + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x, side === 'front' ? frontY + (post - beamDepth) / 2 : (post - beamDepth) / 2, z, width, beamDepth, beamHeight, beamSection)
      }
      const slot = width / palletsPerLevel, pw = Math.min(palletWidthMm, slot * .88), pd = Math.min(palletDepthMm, depthMm * .82)
      for (let pallet = 0; pallet < palletsPerLevel; pallet++) {
        add(`bay:${bay + 1}:level:${level + 1}:pallet:${pallet + 1}`, 'pallet', `Palet vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`, x + slot * pallet + (slot - pw) / 2, (depthMm - pd) / 2, z + beamHeight, pw, pd, 120)
      }
    }
  }

  for (const beam of parts.filter(part => part.kind === 'beam')) {
    const match = beam.semanticKey?.match(/^bay:(\d+):level:(\d+):beam:(front|rear)$/)
    if (!match) continue
    const bay = Number(match[1]), level = Number(match[2]), side = match[3]
    const left = parts.find(part => part.semanticKey === `frame:${bay}:upright:${side}`)
    const right = parts.find(part => part.semanticKey === `frame:${bay + 1}:upright:${side}`)
    if (!left || !right) continue
    const connectorIds: string[] = []
    for (const [end, frameNumber, upright] of [['left', bay, left], ['right', bay + 1, right]] as const) {
      const connectorKey = `bay:${bay}:level:${level}:beam:${side}:connector:${end}`
      const connectorX = end === 'left' ? beam.x - 10 : beam.x + beam.width - 2
      const connectorY = upright.y + (post - 70) / 2
      const connectorZ = beam.z + beam.height / 2 - 70
      add(connectorKey, 'connector', `Conector bastidor ${frameNumber} vano ${bay} nivel ${level} ${side === 'front' ? 'frente' : 'fondo'}`, connectorX, connectorY, connectorZ, 12, 70, 140)
      const connector = parts[parts.length - 1]
      connectorIds.push(connector.id)
      connector.connections = [
        { targetPartId: beam.id, role: 'connector-to-beam', family: 'generic-beam-connector', manufacturerDetail: 'unspecified' },
        { targetPartId: upright.id, role: 'connector-to-upright', family: 'generic-connector-to-upright', manufacturerDetail: 'unspecified' },
      ]
      // Three generic hook tabs represent engagement into upright slots.
      // Their shape and pitch remain illustrative until a manufacturer detail is selected.
      for (let hook = 0; hook < 3; hook++) {
        const hookX = end === 'left' ? connectorX - 18 : connectorX + 12
        const hookKey = `${connectorKey}:hook:${hook + 1}`
        add(hookKey, 'connectorHook', `Garra conector bastidor ${frameNumber} vano ${bay} nivel ${level} ${hook + 1}`,
          hookX, connectorY + 29, connectorZ + 18 + hook * 42, 18, 12, 14)
        parts[parts.length - 1].connections = [
          { targetPartId: connector.id, role: 'hook-to-connector', family: 'generic-hook-to-connector', manufacturerDetail: 'unspecified' },
        ]
      }
      const pinKey = `${connectorKey}:locking-pin`
      add(pinKey, 'lockingPin', `Seguro larguero bastidor ${frameNumber} vano ${bay} nivel ${level}`, connectorX + 2, connectorY + 29, connectorZ + 116, 8, 12, 24)
      parts[parts.length - 1].connections = [
        { targetPartId: connector.id, role: 'locking-pin-to-connector', family: 'generic-locking-pin', manufacturerDetail: 'unspecified' },
      ]
    }
    beam.connections = [
      { targetPartId: connectorIds[0], role: 'beam-end-left', family: 'generic-beam-connector', manufacturerDetail: 'unspecified' },
      { targetPartId: connectorIds[1], role: 'beam-end-right', family: 'generic-beam-connector', manufacturerDetail: 'unspecified' },
    ]
  }
  return parts
}

function makeCantileverParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (semanticKey: string, kind: RackPart['kind'], name: string, x: number, y: number, z: number, width: number, depth: number, height: number, sectionProfile?: RackPart['sectionProfile']) => {
    parts.push({ id: `part:${semanticKey}`, semanticKey, kind, name, x, y, z, width, depth, height, ...(sectionProfile ? { sectionProfile } : {}) })
  }
  const { depthMm, heightMm, levels, uprightWidthMm } = input
  const armCount = input.armCount ?? 2
  const armLengthMm = input.armLengthMm ?? 1200
  const columnCount = input.columnCount ?? 3
  const columnSpacingMm = input.columnSpacingMm ?? 2000
  const post = Math.max(70, uprightWidthMm)
  const base = 200
  
  const columnSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: post, depthMm: post, thicknessMm: 3, provenance: 'generic-illustrative', manufacturer: null }
  const armSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: 80, depthMm: 60, thicknessMm: 2.5, lipMm: 10, provenance: 'generic-illustrative', manufacturer: null }
  
  // Columns along the row
  for (let col = 0; col < columnCount; col++) {
    const x = col * columnSpacingMm
    for (const [side, y] of [['front', depthMm - post], ['rear', 0]] as const) {
      add(`column:${col + 1}:${side}`, 'cantileverColumn', `Columna ${col + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y, 0, post, post, heightMm, columnSection)
      add(`column:${col + 1}:base:${side}`, 'basePlate', `Placa base columna ${col + 1} ${side}`, x - post / 2, y - post / 2, 0, base, base, 15)
      if (input.includeAnchors) {
        for (const [anchorIndex, ax] of [x - post / 2 + 30, x + post / 2 - 30].entries()) {
          add(`column:${col + 1}:anchor:${side}:${anchorIndex + 1}`, 'anchor', `Anclaje columna ${col + 1} ${side} ${anchorIndex + 1}`, ax - 12, y + post / 2 - 12, 0, 24, 24, 45)
        }
      }
    }
  }
  
  // Arms at each level, on both sides of each column
  for (let col = 0; col < columnCount; col++) {
    const x = col * columnSpacingMm
    for (let level = 0; level < levels; level++) {
      const z = beamLevelZ(input, level)
      for (const [side, y] of [['front', depthMm - post], ['rear', 0]] as const) {
        for (let arm = 0; arm < armCount; arm++) {
          const armY = side === 'front' ? y + post + arm * (armLengthMm / armCount) : y - post - (arm + 1) * (armLengthMm / armCount)
          const armX = x - 40
          add(`column:${col + 1}:level:${level + 1}:arm:${side}:${arm + 1}`, 'cantileverArm', `Brazó cantiléver columna ${col + 1} nivel ${level + 1} ${side} ${arm + 1}`,
            armX, armY, z, 80, armLengthMm / armCount - 20, 100, armSection)
        }
      }
    }
  }
  
  return parts
}

function makeDriveInParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (semanticKey: string, kind: RackPart['kind'], name: string, x: number, y: number, z: number, width: number, depth: number, height: number, sectionProfile?: RackPart['sectionProfile']) => {
    parts.push({ id: `part:${semanticKey}`, semanticKey, kind, name, x, y, z, width, depth, height, ...(sectionProfile ? { sectionProfile } : {}) })
  }
  const { bayCount, bayWidthMm, depthMm, heightMm, levels, uprightWidthMm, palletsPerLevel, palletWidthMm, palletDepthMm } = input
  const post = Math.max(70, uprightWidthMm)
  const beamDepth = 100, beamHeight = 120, base = 160
  const uprightSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: post, depthMm: Math.max(50, post * 0.78), thicknessMm: 2.5, lipMm: 12, provenance: 'generic-illustrative', manufacturer: null }
  const beamSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: beamHeight, depthMm: beamDepth * 0.5, thicknessMm: 2.5, provenance: 'generic-illustrative', manufacturer: null }
  const railSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: 60, depthMm: 40, thicknessMm: 2, provenance: 'generic-illustrative', manufacturer: null }

  // Uprights and base plates (similar to conventional)
  for (let frame = 0; frame <= bayCount; frame++) {
    const x = frame * bayWidthMm
    for (const [side, y] of [['front', depthMm - post], ['rear', 0]] as const) {
      add(`frame:${frame + 1}:upright:${side}`, 'upright', `Montante ${frame + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y, 0, post, post, heightMm, uprightSection)
      add(`frame:${frame + 1}:base-plate:${side}`, 'basePlate', `Placa base ${frame + 1} ${side}`, x - post / 2, y - post / 2, 0, base, base, 12)
      if (input.includeAnchors) {
        for (const [anchorIndex, ax] of [x - post / 2 + 25, x + post / 2 - 25].entries()) {
          add(`frame:${frame + 1}:anchor:${side}:${anchorIndex + 1}`, 'anchor', `Anclaje ${frame + 1} ${side} ${anchorIndex + 1}`, ax - 12, y + post / 2 - 12, 0, 24, 24, 45)
        }
      }
    }
  }

  // Drive-in: rails on the floor for forklift guidance, beams only at rear
  for (let bay = 0; bay < bayCount; bay++) {
    const x = bay * bayWidthMm + post / 2, width = bayWidthMm - post
    // Floor guide rails
    for (const railY of [post, depthMm - post - 40]) {
      add(`bay:${bay + 1}:guide-rail:${railY}`, 'horizontal', `Guía drive-in vano ${bay + 1}`, x, railY, 0, width, 40, 20, railSection)
    }
    for (let level = 0; level < levels; level++) {
      const z = beamLevelZ(input, level)
      // Only rear beam (drive-in has no front beam for forklift access)
      add(`bay:${bay + 1}:level:${level + 1}:beam:rear`, 'beam', `Larguero vano ${bay + 1} nivel ${level + 1} fondo`, x, (post - beamDepth) / 2, z, width, beamDepth, beamHeight, beamSection)
      // Pallets stored deeper in the bay
      const slot = width / palletsPerLevel, pw = Math.min(palletWidthMm, slot * .88), pd = Math.min(palletDepthMm, depthMm * .82)
      for (let pallet = 0; pallet < palletsPerLevel; pallet++) {
        add(`bay:${bay + 1}:level:${level + 1}:pallet:${pallet + 1}`, 'pallet', `Palet vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`, x + slot * pallet + (slot - pw) / 2, (depthMm - pd) / 2 + post, z + beamHeight, pw, pd, 120)
      }
    }
  }
  return parts
}

function makePushBackParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (semanticKey: string, kind: RackPart['kind'], name: string, x: number, y: number, z: number, width: number, depth: number, height: number, sectionProfile?: RackPart['sectionProfile']) => {
    parts.push({ id: `part:${semanticKey}`, semanticKey, kind, name, x, y, z, width, depth, height, ...(sectionProfile ? { sectionProfile } : {}) })
  }
  const { bayCount, bayWidthMm, depthMm, heightMm, levels, uprightWidthMm, palletsPerLevel, palletDepthMm } = input
  const post = Math.max(70, uprightWidthMm)
  const beamDepth = 100, beamHeight = 120, base = 160
  const uprightSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: post, depthMm: Math.max(50, post * 0.78), thicknessMm: 2.5, lipMm: 12, provenance: 'generic-illustrative', manufacturer: null }
  const beamSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: beamHeight, depthMm: beamDepth * 0.5, thicknessMm: 2.5, provenance: 'generic-illustrative', manufacturer: null }
  const railSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: 50, depthMm: 30, thicknessMm: 2, provenance: 'generic-illustrative', manufacturer: null }

  // Standard uprights and frames
  for (let frame = 0; frame <= bayCount; frame++) {
    const x = frame * bayWidthMm
    for (const [side, y] of [['front', depthMm - post], ['rear', 0]] as const) {
      add(`frame:${frame + 1}:upright:${side}`, 'upright', `Montante ${frame + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y, 0, post, post, heightMm, uprightSection)
      add(`frame:${frame + 1}:base-plate:${side}`, 'basePlate', `Placa base ${frame + 1} ${side}`, x - post / 2, y - post / 2, 0, base, base, 12)
      if (input.includeAnchors) {
        for (const [anchorIndex, ax] of [x - post / 2 + 25, x + post / 2 - 25].entries()) {
          add(`frame:${frame + 1}:anchor:${side}:${anchorIndex + 1}`, 'anchor', `Anclaje ${frame + 1} ${side} ${anchorIndex + 1}`, ax - 12, y + post / 2 - 12, 0, 24, 24, 45)
        }
      }
    }
  }

  // Push-back: inclined rails with carts
  for (let bay = 0; bay < bayCount; bay++) {
    const x = bay * bayWidthMm + post / 2, width = bayWidthMm - post
    for (let level = 0; level < levels; level++) {
      const z = beamLevelZ(input, level)
      // Front and rear beams
      for (const side of ['front', 'rear'] as const) {
        add(`bay:${bay + 1}:level:${level + 1}:beam:${side}`, 'beam', `Larguero vano ${bay + 1} nivel ${level + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x, side === 'front' ? depthMm - post + (post - beamDepth) / 2 : (post - beamDepth) / 2, z, width, beamDepth, beamHeight, beamSection)
      }
      // Inclined push-back rails (one per pallet position)
      const slot = width / palletsPerLevel
      for (let pallet = 0; pallet < palletsPerLevel; pallet++) {
        const railX = x + slot * pallet + slot / 2 - 30
        const railLength = depthMm - post * 2
        const railZ = z + beamHeight + 50
        add(`bay:${bay + 1}:level:${level + 1}:pushback-rail:${pallet + 1}`, 'horizontal', `Carril push-back vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`,
          railX, post, railZ, 60, railLength, 30, railSection)
        // Cart on the rail
        add(`bay:${bay + 1}:level:${level + 1}:cart:${pallet + 1}`, 'pallet', `Carro push-back vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`,
          railX - 10, post + railLength / 2 - palletDepthMm / 2, railZ + 30, 80, palletDepthMm, 100)
      }
    }
  }
  return parts
}

function makePalletLiveParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (semanticKey: string, kind: RackPart['kind'], name: string, x: number, y: number, z: number, width: number, depth: number, height: number, sectionProfile?: RackPart['sectionProfile']) => {
    parts.push({ id: `part:${semanticKey}`, semanticKey, kind, name, x, y, z, width, depth, height, ...(sectionProfile ? { sectionProfile } : {}) })
  }
  const { bayCount, bayWidthMm, depthMm, heightMm, levels, uprightWidthMm, palletsPerLevel, palletWidthMm, palletDepthMm } = input
  const post = Math.max(70, uprightWidthMm)
  const beamDepth = 100, beamHeight = 120, base = 160
  const uprightSection: NonNullable<RackPart['sectionProfile']> = { shape: 'c-channel', widthMm: post, depthMm: Math.max(50, post * 0.78), thicknessMm: 2.5, lipMm: 12, provenance: 'generic-illustrative', manufacturer: null }
  const beamSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: beamHeight, depthMm: beamDepth * 0.5, thicknessMm: 2.5, provenance: 'generic-illustrative', manufacturer: null }
  const rollerSection: NonNullable<RackPart['sectionProfile']> = { shape: 'rectangular-hollow', widthMm: 40, depthMm: 40, thicknessMm: 1.5, provenance: 'generic-illustrative', manufacturer: null }

  // Standard uprights and frames
  for (let frame = 0; frame <= bayCount; frame++) {
    const x = frame * bayWidthMm
    for (const [side, y] of [['front', depthMm - post], ['rear', 0]] as const) {
      add(`frame:${frame + 1}:upright:${side}`, 'upright', `Montante ${frame + 1} ${side === 'front' ? 'frente' : 'fondo'}`, x - post / 2, y, 0, post, post, heightMm, uprightSection)
      add(`frame:${frame + 1}:base-plate:${side}`, 'basePlate', `Placa base ${frame + 1} ${side}`, x - post / 2, y - post / 2, 0, base, base, 12)
      if (input.includeAnchors) {
        for (const [anchorIndex, ax] of [x - post / 2 + 25, x + post / 2 - 25].entries()) {
          add(`frame:${frame + 1}:anchor:${side}:${anchorIndex + 1}`, 'anchor', `Anclaje ${frame + 1} ${side} ${anchorIndex + 1}`, ax - 12, y + post / 2 - 12, 0, 24, 24, 45)
        }
      }
    }
  }

  // Pallet live: inclined roller channels for gravity flow
  const slopeDrop = depthMm * 0.05 // 5% slope
  for (let bay = 0; bay < bayCount; bay++) {
    const x = bay * bayWidthMm + post / 2, width = bayWidthMm - post
    for (let level = 0; level < levels; level++) {
      const zFront = beamLevelZ(input, level) + slopeDrop
      const zRear = beamLevelZ(input, level)
      // Front and rear beams at different heights (inclined)
      add(`bay:${bay + 1}:level:${level + 1}:beam:front`, 'beam', `Larguero vano ${bay + 1} nivel ${level + 1} frente`, x, depthMm - post + (post - beamDepth) / 2, zFront, width, beamDepth, beamHeight, beamSection)
      add(`bay:${bay + 1}:level:${level + 1}:beam:rear`, 'beam', `Larguero vano ${bay + 1} nivel ${level + 1} fondo`, x, (post - beamDepth) / 2, zRear, width, beamDepth, beamHeight, beamSection)
      // Roller channels
      const slot = width / palletsPerLevel
      for (let pallet = 0; pallet < palletsPerLevel; pallet++) {
        const channelX = x + slot * pallet + slot / 2 - 50
        const channelLength = depthMm - post * 2
        add(`bay:${bay + 1}:level:${level + 1}:roller-channel:${pallet + 1}`, 'horizontal', `Canal de rodillos vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`,
          channelX, post, zRear + beamHeight, 100, channelLength, 40, rollerSection)
        // Pallet on the channel
        add(`bay:${bay + 1}:level:${level + 1}:pallet:${pallet + 1}`, 'pallet', `Palet vano ${bay + 1} nivel ${level + 1} posición ${pallet + 1}`,
          channelX - 50, post + channelLength / 2 - palletDepthMm / 2, zRear + beamHeight + 40, palletWidthMm, palletDepthMm, 120)
      }
    }
  }
  return parts
}

function makeMezzanineParts(input: RackInput): RackPart[] {
  const parts: RackPart[] = []
  const add = (
    semanticKey: string,
    kind: RackPart['kind'],
    name: string,
    x: number, y: number, z: number,
    width: number, depth: number, height: number,
    sectionProfile?: RackPart['sectionProfile'],
    axis?: RackPart['axis'],
  ) => {
    parts.push({
      id: `part:${semanticKey}`, semanticKey, kind, name,
      x, y, z, width, depth, height,
      ...(sectionProfile ? { sectionProfile } : {}),
      ...(axis ? { axis } : {}),
    })
  }

  const bayCount = Math.max(1, input.bayCount)
  const bayWidth = input.bayWidthMm
  const length = bayCount * bayWidth
  const depth = input.depthMm
  const platformHeight = input.platformHeightMm ?? input.heightMm
  const column = Math.max(80, input.uprightWidthMm)
  const deckThickness = input.deckThicknessMm ?? 50
  const mainBeamWidth = input.mainBeamWidthMm ?? 160
  const mainBeamDepth = input.mainBeamDepthMm ?? 300
  const joistWidth = input.joistWidthMm ?? 80
  const joistDepth = input.joistDepthMm ?? 200
  const joistSpacing = input.joistSpacingMm ?? 1000
  const railingHeight = input.railingHeightMm ?? 1100
  const postSize = 50
  const railSize = 40
  const toeBoardHeight = 150
  const deckZ = platformHeight - deckThickness
  const beamZ = deckZ - mainBeamDepth
  const genericRhs: NonNullable<RackPart['sectionProfile']> = {
    shape: 'rectangular-hollow', widthMm: column, depthMm: column,
    thicknessMm: 3, provenance: 'generic-illustrative', manufacturer: null,
  }
  const mainBeamSection: NonNullable<RackPart['sectionProfile']> = {
    shape: 'rectangular-hollow', widthMm: mainBeamDepth, depthMm: mainBeamWidth,
    thicknessMm: 4, provenance: 'generic-illustrative', manufacturer: null,
  }
  const joistSection: NonNullable<RackPart['sectionProfile']> = {
    shape: 'c-channel', widthMm: joistDepth, depthMm: joistWidth,
    thicknessMm: 3, lipMm: 15, provenance: 'generic-illustrative', manufacturer: null,
  }
  const railSection: NonNullable<RackPart['sectionProfile']> = {
    shape: 'rectangular-hollow', widthMm: railSize, depthMm: railSize,
    thicknessMm: 2, provenance: 'generic-illustrative', manufacturer: null,
  }

  // Independent mezzanine support grid: columns at every bay line, on both depth edges.
  for (let grid = 0; grid <= bayCount; grid++) {
    const x = grid * bayWidth
    for (const [side, y] of [['front', depth - column], ['rear', 0]] as const) {
      add(`mezzanine:column:${grid + 1}:${side}`, 'upright',
        `Pilar entreplanta ${grid + 1} ${side}`,
        x - column / 2, y, 0, column, column, beamZ, genericRhs,
        { start: { x, y: y + column / 2, z: 0 }, end: { x, y: y + column / 2, z: beamZ } })
      add(`mezzanine:base:${grid + 1}:${side}`, 'basePlate',
        `Placa base pilar ${grid + 1} ${side}`,
        x - 150, y + column / 2 - 150, 0, 300, 300, 20)
      if (input.includeAnchors) {
        for (const [index, [dx, dy]] of [[-100, -100], [100, -100], [-100, 100], [100, 100]].entries()) {
          add(`mezzanine:anchor:${grid + 1}:${side}:${index + 1}`, 'anchor',
            `Anclaje pilar ${grid + 1} ${side} ${index + 1}`,
            x + dx - 12, y + column / 2 + dy - 12, 0, 24, 24, 60)
        }
      }
    }
  }

  // Illustrative vertical X-bracing between column lines on both long elevations.
  const braceSection: NonNullable<RackPart['sectionProfile']> = {
    shape: 'c-channel', widthMm: 60, depthMm: 40,
    thicknessMm: 3, lipMm: 12, provenance: 'generic-illustrative', manufacturer: null,
  }
  for (let bay = 0; bay < bayCount; bay++) {
    const x0 = bay * bayWidth
    const x1 = (bay + 1) * bayWidth
    for (const [side, y] of [['front', depth - column / 2], ['rear', column / 2]] as const) {
      const axes = [
        { start: { x: x0, y, z: 0 }, end: { x: x1, y, z: beamZ } },
        { start: { x: x0, y, z: beamZ }, end: { x: x1, y, z: 0 } },
      ]
      axes.forEach((axis, index) => add(
        `mezzanine:brace:${bay + 1}:${side}:${index + 1}`, 'diagonal',
        `Arriostramiento entreplanta ${side} vano ${bay + 1} ${index + 1}`,
        x0, y - 20, 0, bayWidth, 40, beamZ, braceSection, axis,
      ))
    }
  }

  // End-frame X-bracing across the platform depth.
  for (const [end, x] of [['start', 0], ['end', length]] as const) {
    const axes = [
      { start: { x, y: column / 2, z: 0 }, end: { x, y: depth - column / 2, z: beamZ } },
      { start: { x, y: column / 2, z: beamZ }, end: { x, y: depth - column / 2, z: 0 } },
    ]
    axes.forEach((axis, index) => add(
      `mezzanine:end-brace:${end}:${index + 1}`, 'diagonal',
      `Arriostramiento testero ${end} ${index + 1}`,
      x - 20, column / 2, 0, 40, depth - column, beamZ, braceSection, axis,
    ))
  }

  // Primary girders run along the long edges; secondary joists span the depth.
  for (const [side, y] of [['front', depth - mainBeamWidth], ['rear', 0]] as const) {
    add(`mezzanine:main-beam:${side}`, 'beam', `Viga principal ${side}`,
      0, y, beamZ, length, mainBeamWidth, mainBeamDepth, mainBeamSection,
      { start: { x: 0, y: y + mainBeamWidth / 2, z: beamZ + mainBeamDepth / 2 }, end: { x: length, y: y + mainBeamWidth / 2, z: beamZ + mainBeamDepth / 2 } })
  }
  const joistCount = Math.max(1, Math.ceil(length / joistSpacing))
  for (let index = 0; index <= joistCount; index++) {
    const x = Math.min(index * joistSpacing, length)
    add(`mezzanine:joist:${index + 1}`, 'horizontal', `Vigueta secundaria ${index + 1}`,
      x - joistWidth / 2, 0, deckZ - joistDepth, joistWidth, depth, joistDepth, joistSection,
      { start: { x, y: 0, z: deckZ - joistDepth / 2 }, end: { x, y: depth, z: deckZ - joistDepth / 2 } })
  }

  // Deck is a generic envelope, not a specified floor build-up.
  add('mezzanine:deck', 'horizontal', 'Pavimento de entreplanta',
    0, 0, deckZ, length, depth, deckThickness)

  // Guardrail posts, top/mid rails and toe boards on the open perimeter.
  const addRailPosts = (edge: string, from: number, to: number, fixed: number, alongX: boolean) => {
    const span = to - from
    const count = Math.max(1, Math.ceil(span / 1500))
    const firstPost = alongX ? 0 : 1
    const lastPost = alongX ? count : count - 1
    for (let i = firstPost; i <= lastPost; i++) {
      const along = from + span * i / count
      const x = alongX ? along : fixed - postSize / 2
      const y = alongX ? fixed - postSize / 2 : along
      add(`mezzanine:guard-post:${edge}:${i + 1}`, 'upright',
        `Poste barandilla ${edge} ${i + 1}`,
        x, y, platformHeight, postSize, postSize, railingHeight)
    }
    const railZs = [platformHeight + railingHeight - railSize, platformHeight + railingHeight * 0.5]
    for (const [railIndex, z] of railZs.entries()) {
      const horizontal = alongX
      add(`mezzanine:guard-rail:${edge}:${railIndex + 1}`, 'horizontal',
        `Barandilla ${edge} ${railIndex === 0 ? 'superior' : 'intermedia'}`,
        horizontal ? from : fixed - railSize / 2,
        horizontal ? fixed - railSize / 2 : from,
        z,
        horizontal ? span : railSize,
        horizontal ? railSize : span,
        railSize,
        railSection,
        horizontal
          ? { start: { x: from, y: fixed, z: z + railSize / 2 }, end: { x: to, y: fixed, z: z + railSize / 2 } }
          : { start: { x: fixed, y: from, z: z + railSize / 2 }, end: { x: fixed, y: to, z: z + railSize / 2 } })
    }
    add(`mezzanine:toe-board:${edge}`, 'horizontal', `Rodapié ${edge}`,
      alongX ? from : fixed - 50,
      alongX ? fixed - 50 : from,
      platformHeight,
      alongX ? span : 100,
      alongX ? 100 : span,
      toeBoardHeight)
  }

  const includeStair = input.includeStair ?? true
  const stairWidth = includeStair ? (input.stairWidthMm ?? 1000) : 0
  const stairRun = includeStair ? (input.stairRunMm ?? 3000) : 0
  const stairStart = (length - stairWidth) / 2
  addRailPosts('front', 0, length, depth, true)
  addRailPosts('left', 0, depth, 0, false)
  addRailPosts('right', 0, depth, length, false)
  // Rear guardrail is interrupted only by the stair opening.
  if (includeStair && stairWidth > 0) {
    addRailPosts('rear-left', 0, stairStart, 0, true)
    addRailPosts('rear-right', stairStart + stairWidth, length, 0, true)
  } else {
    addRailPosts('rear', 0, length, 0, true)
  }

  if (includeStair && stairWidth > 0 && stairRun > 0) {
    const steps = Math.max(4, Math.ceil(platformHeight / 180))
    const treadDepth = stairRun / steps
    const rise = platformHeight / steps
    for (let step = 0; step < steps; step++) {
      add(`mezzanine:stair:tread:${step + 1}`, 'horizontal', `Peldaño escalera ${step + 1}`,
        stairStart, -stairRun + step * treadDepth, step * rise,
        stairWidth, treadDepth, 40)
    }
    const stringerSection: NonNullable<RackPart['sectionProfile']> = {
      shape: 'rectangular-hollow', widthMm: 120, depthMm: 60,
      thicknessMm: 4, provenance: 'generic-illustrative', manufacturer: null,
    }
    const stairRailSection: NonNullable<RackPart['sectionProfile']> = {
      shape: 'rectangular-hollow', widthMm: 40, depthMm: 40,
      thicknessMm: 2, provenance: 'generic-illustrative', manufacturer: null,
    }
    for (const [side, x] of [['left', stairStart - 160], ['right', stairStart + stairWidth + 120]] as const) {
      const axis = {
        start: { x: x + 20, y: -stairRun, z: 900 },
        end: { x: x + 20, y: 0, z: platformHeight + 900 },
      }
      add(`mezzanine:stair:handrail:${side}`, 'beam', `Pasamanos escalera ${side}`,
        x, -stairRun, 900, 40, stairRun, platformHeight, stairRailSection, axis)
    }
    for (const [side, x] of [['left', stairStart - 100], ['right', stairStart + stairWidth]] as const) {
      const axis = {
        start: { x: x + 60, y: -stairRun, z: 0 },
        end: { x: x + 60, y: 0, z: platformHeight },
      }
      add(`mezzanine:stair:stringer:${side}`, 'beam', `Zanca escalera ${side}`,
        x, -stairRun, 0, 120, stairRun, platformHeight, stringerSection, axis)
    }
  }

  // Shift all generated members into the expanded entity bounds so the stair remains selectable in 2D.
  if (stairRun > 0) {
    for (const part of parts) {
      part.y += stairRun
      if (part.axis) {
        part.axis = {
          start: { ...part.axis.start, y: part.axis.start.y + stairRun },
          end: { ...part.axis.end, y: part.axis.end.y + stairRun },
        }
      }
    }
  }

  return parts
}

function inferLegacyOverrides(previousParts: readonly RackPart[], generatedParts: readonly RackPart[]): RackPartOverride[] {
  const generatedByName = new Map(generatedParts.map(part => [`${part.kind}|${part.name}`, part]))
  const fields = ['name', 'x', 'y', 'z', 'width', 'depth', 'height', 'sectionProfile'] as const
  const inferred: RackPartOverride[] = []
  for (const oldPart of previousParts) {
    if (oldPart.semanticKey) continue
    const base = generatedByName.get(`${oldPart.kind}|${oldPart.name}`)
    if (!base?.semanticKey) continue
    const patch: RackPartOverride['patch'] = {}
    for (const field of fields) {
      const oldValue = oldPart[field], baseValue = base[field]
      if (JSON.stringify(oldValue) !== JSON.stringify(baseValue)) {
        if (field === 'sectionProfile') patch.sectionProfile = (oldValue as RackPart['sectionProfile']) ?? null
        else Object.assign(patch, { [field]: oldValue })
      }
    }
    if (Object.keys(patch).length) inferred.push({ semanticKey: base.semanticKey, patch })
  }
  return inferred
}

function applyPartOverrides(parts: RackPart[], overrides: readonly RackPartOverride[]): RackPart[] {
  const byKey = new Map(overrides.map(override => [override.semanticKey, override.patch]))
  return parts.map(part => {
    if (!part.semanticKey) return part
    const patch = byKey.get(part.semanticKey)
    if (!patch) return part
    const { sectionProfile, ...otherPatch } = patch
    const next: RackPart = { ...part, ...otherPatch }
    if (sectionProfile === null) delete next.sectionProfile
    else if (sectionProfile !== undefined) next.sectionProfile = sectionProfile
    return next
  })
}

export function getOrphanedRackOverrideKeys(system: Pick<RackSystem, 'parts' | 'partOverrides'>): string[] {
  const available = new Set(system.parts.map(part => part.semanticKey).filter((key): key is string => Boolean(key)))
  return (system.partOverrides ?? []).filter(override => !available.has(override.semanticKey)).map(override => override.semanticKey)
}

export function createConventionalRack(input: RackInput, id: string): RackSystem {
  const post = Math.max(70, input.uprightWidthMm)
  return {
    id, name: 'Sistema convencional', layerId: 'equipment', type: 'rackSystem', typology: 'conventional',
    bounds: { x: input.x - post / 2, y: input.y - post / 2, width: input.bayCount * input.bayWidthMm + post, height: input.depthMm + post },
    bayCount: input.bayCount, bayWidthMm: input.bayWidthMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: input.levels, palletsPerLevel: input.palletsPerLevel, palletWidthMm: input.palletWidthMm, palletDepthMm: input.palletDepthMm,
    uprightWidthMm: input.uprightWidthMm, bracePanels: input.bracePanels, includeAnchors: input.includeAnchors, includeProtectors: input.includeProtectors,
    partOverrides: [], suppressedPartKeys: [], parts: makeParts(input),
    ...( input.appOrigin ? { appOrigin: input.appOrigin } : {} ), ...( input.beamLevelHeightsMm ? { beamLevelHeightsMm: [...input.beamLevelHeightsMm] } : {} ), ...( input.rotationDeg ? { rotationDeg: input.rotationDeg } : {} ),
  }
}

export function createCantileverRack(input: RackInput, id: string): RackSystem {
  const post = Math.max(70, input.uprightWidthMm)
  const columnCount = input.columnCount ?? 3
  const columnSpacingMm = input.columnSpacingMm ?? 2000
  const armLengthMm = input.armLengthMm ?? 1200
  const totalWidth = (columnCount - 1) * columnSpacingMm + post
  return {
    id, name: 'Sistema cantiléver', layerId: 'equipment', type: 'rackSystem', typology: 'cantilever',
    // Arms extend along depth (Y), never along the row length (X).
    bounds: { x: input.x - post / 2, y: input.y - post - armLengthMm, width: totalWidth, height: input.depthMm + post + armLengthMm * 2 },
    bayCount: columnCount - 1, bayWidthMm: columnSpacingMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: input.levels, palletsPerLevel: 0, palletWidthMm: 0, palletDepthMm: 0,
    uprightWidthMm: input.uprightWidthMm, bracePanels: 0, includeAnchors: input.includeAnchors, includeProtectors: false,
    armCount: input.armCount ?? 2, armLengthMm, columnCount, columnSpacingMm,
    partOverrides: [], suppressedPartKeys: [], parts: makeCantileverParts(input),
    ...( input.appOrigin ? { appOrigin: input.appOrigin } : {} ), ...( input.beamLevelHeightsMm ? { beamLevelHeightsMm: [...input.beamLevelHeightsMm] } : {} ), ...( input.rotationDeg ? { rotationDeg: input.rotationDeg } : {} ),
  }
}

export function createDriveInRack(input: RackInput, id: string): RackSystem {
  const post = Math.max(70, input.uprightWidthMm)
  return {
    id, name: 'Sistema drive-in', layerId: 'equipment', type: 'rackSystem', typology: 'drive-in',
    bounds: { x: input.x - post / 2, y: input.y - post / 2, width: input.bayCount * input.bayWidthMm + post, height: input.depthMm + post },
    bayCount: input.bayCount, bayWidthMm: input.bayWidthMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: input.levels, palletsPerLevel: input.palletsPerLevel, palletWidthMm: input.palletWidthMm, palletDepthMm: input.palletDepthMm,
    uprightWidthMm: input.uprightWidthMm, bracePanels: input.bracePanels, includeAnchors: input.includeAnchors, includeProtectors: input.includeProtectors,
    partOverrides: [], suppressedPartKeys: [], parts: makeDriveInParts(input),
    ...( input.appOrigin ? { appOrigin: input.appOrigin } : {} ), ...( input.beamLevelHeightsMm ? { beamLevelHeightsMm: [...input.beamLevelHeightsMm] } : {} ), ...( input.rotationDeg ? { rotationDeg: input.rotationDeg } : {} ),
  }
}

export function createPushBackRack(input: RackInput, id: string): RackSystem {
  const post = Math.max(70, input.uprightWidthMm)
  return {
    id, name: 'Sistema push-back', layerId: 'equipment', type: 'rackSystem', typology: 'push-back',
    bounds: { x: input.x - post / 2, y: input.y - post / 2, width: input.bayCount * input.bayWidthMm + post, height: input.depthMm + post },
    bayCount: input.bayCount, bayWidthMm: input.bayWidthMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: input.levels, palletsPerLevel: input.palletsPerLevel, palletWidthMm: input.palletWidthMm, palletDepthMm: input.palletDepthMm,
    uprightWidthMm: input.uprightWidthMm, bracePanels: input.bracePanels, includeAnchors: input.includeAnchors, includeProtectors: input.includeProtectors,
    partOverrides: [], suppressedPartKeys: [], parts: makePushBackParts(input),
    ...( input.appOrigin ? { appOrigin: input.appOrigin } : {} ), ...( input.beamLevelHeightsMm ? { beamLevelHeightsMm: [...input.beamLevelHeightsMm] } : {} ), ...( input.rotationDeg ? { rotationDeg: input.rotationDeg } : {} ),
  }
}

export function createPalletLiveRack(input: RackInput, id: string): RackSystem {
  const post = Math.max(70, input.uprightWidthMm)
  return {
    id, name: 'Sistema pallet live', layerId: 'equipment', type: 'rackSystem', typology: 'pallet-live',
    bounds: { x: input.x - post / 2, y: input.y - post / 2, width: input.bayCount * input.bayWidthMm + post, height: input.depthMm + post },
    bayCount: input.bayCount, bayWidthMm: input.bayWidthMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: input.levels, palletsPerLevel: input.palletsPerLevel, palletWidthMm: input.palletWidthMm, palletDepthMm: input.palletDepthMm,
    uprightWidthMm: input.uprightWidthMm, bracePanels: input.bracePanels, includeAnchors: input.includeAnchors, includeProtectors: input.includeProtectors,
    partOverrides: [], suppressedPartKeys: [], parts: makePalletLiveParts(input),
    ...( input.appOrigin ? { appOrigin: input.appOrigin } : {} ), ...( input.beamLevelHeightsMm ? { beamLevelHeightsMm: [...input.beamLevelHeightsMm] } : {} ), ...( input.rotationDeg ? { rotationDeg: input.rotationDeg } : {} ),
  }
}

export function createMezzanineRack(input: RackInput, id: string): RackSystem {
  const normalized: RackInput = {
    ...input,
    platformHeightMm: input.platformHeightMm ?? input.heightMm,
    mainBeamWidthMm: input.mainBeamWidthMm ?? 160,
    mainBeamDepthMm: input.mainBeamDepthMm ?? 300,
    joistWidthMm: input.joistWidthMm ?? 80,
    joistDepthMm: input.joistDepthMm ?? 200,
    joistSpacingMm: input.joistSpacingMm ?? 1000,
    deckThicknessMm: input.deckThicknessMm ?? 50,
    railingHeightMm: input.railingHeightMm ?? 1100,
    includeStair: input.includeStair ?? true,
    stairWidthMm: input.stairWidthMm ?? 1000,
    stairRunMm: input.stairRunMm ?? 3000,
  }
  const post = Math.max(80, normalized.uprightWidthMm)
  const stairRun = normalized.includeStair ? (normalized.stairRunMm ?? 3000) : 0
  return {
    id, name: 'Entreplanta', layerId: 'equipment', type: 'rackSystem', typology: 'mezzanine',
    bounds: { x: input.x - post / 2, y: input.y - post / 2 - stairRun, width: input.bayCount * input.bayWidthMm + post, height: input.depthMm + post + stairRun },
    bayCount: input.bayCount, bayWidthMm: input.bayWidthMm, depthMm: input.depthMm, heightMm: input.heightMm,
    levels: 1, palletsPerLevel: 0, palletWidthMm: 0, palletDepthMm: 0,
    uprightWidthMm: normalized.uprightWidthMm, bracePanels: 0, includeAnchors: normalized.includeAnchors, includeProtectors: false,
    platformHeightMm: normalized.platformHeightMm,
    mainBeamWidthMm: normalized.mainBeamWidthMm, mainBeamDepthMm: normalized.mainBeamDepthMm,
    joistWidthMm: normalized.joistWidthMm, joistDepthMm: normalized.joistDepthMm,
    joistSpacingMm: normalized.joistSpacingMm, deckThicknessMm: normalized.deckThicknessMm,
    railingHeightMm: normalized.railingHeightMm, includeStair: normalized.includeStair,
    stairWidthMm: normalized.stairWidthMm, stairRunMm: normalized.stairRunMm,
    partOverrides: [], suppressedPartKeys: [], parts: makeMezzanineParts(normalized),
    ...( normalized.appOrigin ? { appOrigin: normalized.appOrigin } : {} ), ...( normalized.beamLevelHeightsMm ? { beamLevelHeightsMm: [...normalized.beamLevelHeightsMm] } : {} ), ...( normalized.rotationDeg ? { rotationDeg: normalized.rotationDeg } : {} ),
  }
}

export function regenerateRackSystem(system: RackSystem): RackSystem {
  const post = Math.max(70, system.uprightWidthMm)
  // En sistemas girados (rotationDeg) bounds ya está girado: se recupera la
  // envolvente sin girar (mismo centro) antes de derivar el origen de la
  // fábrica, para que regenerar no desplace el sistema.
  const rotationDeg = system.rotationDeg ?? 0
  const unrotatedBounds = rotationDeg ? rotatedBounds(system.bounds, rotationDeg) : system.bounds
  // bounds stores the outer extent (origin minus half an upright), not the generator origin.
  const input = {
    ...system,
    x: unrotatedBounds.x + post / 2,
    y: system.typology === 'cantilever'
      ? unrotatedBounds.y + post + (system.armLengthMm ?? 1200)
      : unrotatedBounds.y + post / 2,
  }
  const typology = system.typology ?? 'conventional'
  let generated: RackPart[]
  switch (typology) {
    case 'cantilever': generated = makeCantileverParts(input); break
    case 'drive-in': generated = makeDriveInParts(input); break
    case 'push-back': generated = makePushBackParts(input); break
    case 'pallet-live': generated = makePalletLiveParts(input); break
    case 'mezzanine': generated = makeMezzanineParts(input); break
    default: generated = makeParts(input)
  }
  const inferred = inferLegacyOverrides(system.parts, generated)
  const overrides = [...(system.partOverrides ?? [])]
  for (const candidate of inferred) {
    if (!overrides.some(item => item.semanticKey === candidate.semanticKey)) overrides.push(candidate)
  }
  const suppressed = new Set(system.suppressedPartKeys ?? [])
  const baseParts = applyPartOverrides(generated.filter(part => !part.semanticKey || !suppressed.has(part.semanticKey)), overrides)
  // Sistemas importados girados (app/): las piezas se guardan ya giradas y la
  // regeneración reaplica el mismo giro sobre la geometría sin girar.
  const rotation = rotationDeg
  const parts = rotation ? rotateRackParts(baseParts, rotation, unrotatedBounds) : baseParts
  if (typology === 'cantilever') {
    const columnCount = system.columnCount ?? 3
    const columnSpacingMm = system.columnSpacingMm ?? 2000
    const armLengthMm = system.armLengthMm ?? 1200
    const totalWidth = (columnCount - 1) * columnSpacingMm + post
    return {
      ...system,
      bounds: rotatedBounds({ ...unrotatedBounds, width: totalWidth, height: system.depthMm + post + armLengthMm * 2 }, rotation),
      partOverrides: overrides,
      suppressedPartKeys: [...suppressed],
      parts,
    }
  }
  if (typology === 'mezzanine') {
    const mezzaninePost = Math.max(80, system.uprightWidthMm)
    const stairRun = system.includeStair ? (system.stairRunMm ?? 3000) : 0
    return {
      ...system,
      bounds: rotatedBounds({ ...unrotatedBounds, width: system.bayCount * system.bayWidthMm + mezzaninePost, height: system.depthMm + post + stairRun }, rotation),
      partOverrides: overrides,
      suppressedPartKeys: [...suppressed],
      parts,
    }
  }
  return {
    ...system,
    bounds: rotatedBounds({ ...unrotatedBounds, width: system.bayCount * system.bayWidthMm + post, height: system.depthMm + post }, rotation),
    partOverrides: overrides,
    suppressedPartKeys: [...suppressed],
    parts,
  }
}

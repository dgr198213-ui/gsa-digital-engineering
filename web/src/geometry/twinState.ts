import type { DamageObservation, Project, RackPart, RackSystem } from '../domain/model'
import { assessDamageEN15635, type DamageAssessment, type DamageCode, type DamageLevel } from '../engineering/damageAssessmentEN15635'

/**
 * Fase 3 — Gemelo vivo.
 *
 * Deriva el ESTADO visible de cada pieza/sistema únicamente desde datos
 * reales guardados en el proyecto (observaciones de daño e inspecciones).
 * Si no hay observaciones, el estado es `sin-datos`: nunca se inventa un
 * daño ni una ocupación. La ocupación se calcula desde las piezas `pallet`
 * realmente generadas por el sistema paramétrico.
 */

export type TwinPartState = {
  partId: string
  systemId: string
  kind: RackPart['kind']
  /** Nivel EN 15635 derivado de la observación abierta más grave, o null sin datos. */
  level: DamageLevel | null
  assessment: DamageAssessment | null
  observation: DamageObservation | null
  /** Nº de observaciones (abiertas o en reparación) sobre esta pieza. */
  openObservations: number
}

export type TwinSystemState = {
  systemId: string
  name: string
  /** Nivel global: el peor nivel entre sus piezas con daño abierto. */
  worstLevel: DamageLevel | null
  openDamageCount: number
  repairedCount: number
  /** Piezas con observación abierta/en reparación. */
  damagedPartIds: string[]
  lastInspectionDate: string | null
  nextInspectionDate: string | null
  inspectionOverdue: boolean
  /** Ocupación derivada de las piezas palé generadas. */
  palletPositions: number
  occupiedPositions: number
  occupancyRatio: number | null
}

export type TwinState = {
  /** Clave `${systemId}:${partId}` -> estado de la pieza. */
  byPartKey: Map<string, TwinPartState>
  /** Clave `${systemId}:${semanticKey}` -> estado (sobrevive a regeneraciones). */
  bySemanticKey: Map<string, TwinPartState>
  bySystem: Map<string, TwinSystemState>
  totals: {
    systems: number
    systemsWithData: number
    systemsWithoutData: number
    openObservations: number
    redParts: number
    amberParts: number
    greenParts: number
    palletPositions: number
    occupiedPositions: number
    occupancyRatio: number | null
    overdueInspections: number
  }
}

const LEVEL_RANK: Record<DamageLevel, number> = { verde: 0, ambar: 1, rojo: 2 }
const VALID_CODES = new Set<string>(['DB', 'DF', 'FV', 'DC', 'DR', 'DS', 'DU', 'DP', 'FH'])

function assessObservation(part: RackPart, observation: DamageObservation): DamageAssessment | null {
  const code = (VALID_CODES.has(observation.damageCode) ? observation.damageCode : 'DF') as DamageCode
  const beamLength = part.kind === 'beam' || part.kind === 'cantileverArm' ? part.width : undefined
  try {
    return assessDamageEN15635(part, observation.measurementMm, code, beamLength)
  } catch {
    return null
  }
}

/** Estado vivo de un único sistema a partir de sus observaciones reales. */
export function computeSystemTwinState(
  system: RackSystem,
  now: Date = new Date(),
): { system: TwinSystemState; parts: TwinPartState[] } {
  const observations = system.damageObservations ?? []
  const open = observations.filter(o => o.status !== 'reparado')

  const byPartId = new Map<string, DamageObservation[]>()
  const bySemantic = new Map<string, DamageObservation[]>()
  for (const obs of open) {
    const list = byPartId.get(obs.partId) ?? []
    list.push(obs)
    byPartId.set(obs.partId, list)
    if (obs.partSemanticKey) {
      const sList = bySemantic.get(obs.partSemanticKey) ?? []
      sList.push(obs)
      bySemantic.set(obs.partSemanticKey, sList)
    }
  }

  const parts: TwinPartState[] = []
  const damagedPartIds: string[] = []
  let worstLevel: DamageLevel | null = null
  for (const part of system.parts) {
    const candidates = byPartId.get(part.id)
      ?? (part.semanticKey ? bySemantic.get(part.semanticKey) : undefined)
    if (!candidates?.length) continue
    let best: TwinPartState | null = null
    for (const obs of candidates) {
      const assessment = assessObservation(part, obs)
      if (!assessment) continue
      const state: TwinPartState = {
        partId: part.id,
        systemId: system.id,
        kind: part.kind,
        level: assessment.level,
        assessment,
        observation: obs,
        openObservations: candidates.length,
      }
      if (!best || LEVEL_RANK[state.level!] > LEVEL_RANK[best.level!]) best = state
    }
    if (best) {
      parts.push(best)
      damagedPartIds.push(part.id)
      if (!worstLevel || LEVEL_RANK[best.level!] > LEVEL_RANK[worstLevel]) worstLevel = best.level
    }
  }

  const inspections = [...(system.inspections ?? [])]
    .filter(r => r.status === 'completada')
    .sort((a, b) => b.inspectionDate.localeCompare(a.inspectionDate))
  const last = inspections[0] ?? null
  const nextInspectionDate = last?.nextInspectionDate ?? null
  const inspectionOverdue = nextInspectionDate ? new Date(nextInspectionDate).getTime() < now.getTime() : false

  const palletParts = system.parts.filter(p => p.kind === 'pallet')
  // Cada pieza palé generada representa una posición ocupada; las posiciones
  // totales son vanos × niveles × palets/nivel del sistema paramétrico.
  const palletPositions = Math.max(0, system.bayCount * system.levels * system.palletsPerLevel)
  const occupiedPositions = palletParts.length
  const occupancyRatio = palletPositions > 0 ? Math.min(1, occupiedPositions / palletPositions) : null

  return {
    system: {
      systemId: system.id,
      name: system.name,
      worstLevel,
      openDamageCount: open.length,
      repairedCount: observations.length - open.length,
      damagedPartIds,
      lastInspectionDate: last?.inspectionDate ?? null,
      nextInspectionDate,
      inspectionOverdue,
      palletPositions,
      occupiedPositions,
      occupancyRatio,
    },
    parts,
  }
}

/** Estado vivo de todo el proyecto. */
export function computeTwinState(project: Project, now: Date = new Date()): TwinState {
  const byPartKey = new Map<string, TwinPartState>()
  const bySemanticKey = new Map<string, TwinPartState>()
  const bySystem = new Map<string, TwinSystemState>()
  let red = 0
  let amber = 0
  let green = 0
  let openObservations = 0
  let palletPositions = 0
  let occupiedPositions = 0
  let overdue = 0
  let systemsWithData = 0

  for (const entity of project.entities) {
    if (entity.type !== 'rackSystem') continue
    const { system, parts } = computeSystemTwinState(entity, now)
    bySystem.set(system.systemId, system)
    if (system.worstLevel || system.openDamageCount > 0 || system.lastInspectionDate) systemsWithData += 1
    openObservations += system.openDamageCount
    palletPositions += system.palletPositions
    occupiedPositions += system.occupiedPositions
    if (system.inspectionOverdue) overdue += 1
    const partById = new Map(entity.parts.map(p => [p.id, p]))
    for (const part of parts) {
      byPartKey.set(`${system.systemId}:${part.partId}`, part)
      const semanticKey = partById.get(part.partId)?.semanticKey
      if (semanticKey) bySemanticKey.set(`${system.systemId}:${semanticKey}`, part)
      if (part.level === 'rojo') red += 1
      else if (part.level === 'ambar') amber += 1
      else if (part.level === 'verde') green += 1
    }
  }

  return {
    byPartKey,
    bySemanticKey,
    bySystem,
    totals: {
      systems: bySystem.size,
      systemsWithData,
      systemsWithoutData: bySystem.size - systemsWithData,
      openObservations,
      redParts: red,
      amberParts: amber,
      greenParts: green,
      palletPositions,
      occupiedPositions,
      occupancyRatio: palletPositions > 0 ? Math.min(1, occupiedPositions / palletPositions) : null,
      overdueInspections: overdue,
    },
  }
}

export type TwinComparison = {
  systemsOnlyInA: string[]
  systemsOnlyInB: string[]
  common: Array<{
    systemId: string
    name: string
    damageDelta: number
    worstLevelA: DamageLevel | null
    worstLevelB: DamageLevel | null
    occupancyDelta: number | null
  }>
  totalsA: TwinState['totals']
  totalsB: TwinState['totals']
}

/**
 * Comparación de escenarios (Fase 3): dos estados vivos cualesquiera
 * (p. ej. el proyecto actual frente a una variante guardada en JSON).
 */
export function compareTwinStates(a: TwinState, b: TwinState): TwinComparison {
  const idsA = new Set(a.bySystem.keys())
  const idsB = new Set(b.bySystem.keys())
  const common: TwinComparison['common'] = []
  for (const id of idsA) {
    if (!idsB.has(id)) continue
    const sa = a.bySystem.get(id)!
    const sb = b.bySystem.get(id)!
    common.push({
      systemId: id,
      name: sb.name,
      damageDelta: sb.openDamageCount - sa.openDamageCount,
      worstLevelA: sa.worstLevel,
      worstLevelB: sb.worstLevel,
      occupancyDelta: sa.occupancyRatio !== null && sb.occupancyRatio !== null
        ? sb.occupancyRatio - sa.occupancyRatio
        : null,
    })
  }
  return {
    systemsOnlyInA: [...idsA].filter(id => !idsB.has(id)),
    systemsOnlyInB: [...idsB].filter(id => !idsA.has(id)),
    common,
    totalsA: a.totals,
    totalsB: b.totals,
  }
}

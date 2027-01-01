import type { Entity, Layer, Project, RackSystem, Vec3 } from '../domain/model'
import { buildRackAssembly3D } from './assembly3D'
import type { PartGeometry3D } from './rackPart3D'
import { computeTwinState, type TwinState } from './twinState'
import type { DamageLevel } from '../engineering/damageAssessmentEN15635'

/**
 * Renderer-neutral model for the Phase 2 digital-twin scene.
 *
 * It reuses the per-rack assemblies from `assembly3D.ts` and places every
 * visible rack system at its plan position (`bounds.x` / `bounds.y`, mm).
 * Building and non-rack entities (walls, columns, doors, zones) are
 * projected into simple extruded solids so the twin shows the building
 * shell around the racks. All coordinates stay in millimetres; the Three.js
 * view converts them to metres for rendering.
 *
 * Fase 3: cada sólido de rack lleva además su estado vivo (nivel de daño
 * EN 15635 derivado de observaciones reales, u ocupación si es un palé).
 * Sin observaciones el nivel es null («sin datos»): nunca se inventa.
 */
export type InstallationSolid = {
  /** Stable key: `${entityId}` or `${entityId}:${partId}` for rack parts. */
  key: string
  entityId: string
  entityName: string
  entityType: Entity['type']
  partId?: string
  kind: string
  /** World-space vertices (mm), ready to triangulate. */
  vertices: Vec3[]
  triangles: Array<[number, number, number]>
  /** World-space axis-aligned envelope (mm). */
  bounds: { min: Vec3; max: Vec3 }
  /** True when this solid belongs to the currently selected entity. */
  selected: boolean
  /** Fase 3: nivel de daño abierto de esta pieza (null = sin datos). */
  damageLevel?: DamageLevel | null
  /** Fase 3: true si la pieza es un palé en una posición ocupada. */
  occupied?: boolean
}

export type InstallationScene = {
  units: 'mm'
  solids: InstallationSolid[]
  rackSystems: Array<{ id: string; name: string; bounds: InstallationSolid['bounds'] }>
  bounds: { min: Vec3; max: Vec3; size: Vec3 }
  /** Fase 3: estado vivo agregado (daño, ocupación, inspecciones). */
  twin: TwinState
  stats: {
    entityCount: number
    rackSystemCount: number
    partCount: number
    solidCount: number
    triangleCount: number
  }
}

const BUILDING_HEIGHT_MM = 8000
const WALL_HEIGHT_MM = 3500
const DOOR_HEIGHT_MM = 3000

function boxSolid(
  origin: Vec3,
  size: Vec3,
): { vertices: Vec3[]; triangles: Array<[number, number, number]> } {
  const { x, y, z } = origin
  const dx = size.x
  const dy = size.y
  const dz = size.z
  const vertices: Vec3[] = [
    { x, y, z }, { x: x + dx, y, z }, { x: x + dx, y: y + dy, z }, { x, y: y + dy, z },
    { x, y, z: z + dz }, { x: x + dx, y, z: z + dz }, { x: x + dx, y: y + dy, z: z + dz }, { x, y: y + dy, z: z + dz },
  ]
  const triangles: Array<[number, number, number]> = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
  ]
  return { vertices, triangles }
}

function translateMesh(
  vertices: Vec3[],
  offset: Vec3,
): Vec3[] {
  return vertices.map(v => ({ x: v.x + offset.x, y: v.y + offset.y, z: v.z + offset.z }))
}

function meshBounds(vertices: Vec3[]): InstallationSolid['bounds'] {
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }
  for (const v of vertices) {
    min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z)
    max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z)
  }
  return { min, max }
}

function partSolid(
  part: PartGeometry3D,
  offset: Vec3,
  entity: RackSystem,
  selected: boolean,
  twin: TwinState,
): InstallationSolid | null {
  if (!part.solidMesh || part.solidMesh.vertices.length === 0) return null
  const vertices = translateMesh(part.solidMesh.vertices, offset)
  const partState = twin.byPartKey.get(`${entity.id}:${part.partId}`)
  return {
    key: `${entity.id}:${part.partId}`,
    entityId: entity.id,
    entityName: entity.name,
    entityType: 'rackSystem',
    partId: part.partId,
    kind: part.kind,
    vertices,
    triangles: part.solidMesh.triangles,
    bounds: meshBounds(vertices),
    selected,
    damageLevel: partState?.level ?? null,
    occupied: part.kind === 'pallet' ? true : undefined,
  }
}

function buildingSolid(entity: Entity, selected: boolean): InstallationSolid | null {
  let solid: ReturnType<typeof boxSolid> | undefined
  let kind: string = entity.type
  if (entity.type === 'wall') {
    const dx = entity.end.x - entity.start.x
    const dy = entity.end.y - entity.start.y
    const length = Math.hypot(dx, dy)
    if (length <= 0) return null
    // Axis-aligned envelope of the rotated wall segment: keep it simple and
    // honest for the twin (a thin box along the dominant axis).
    const horizontal = Math.abs(dx) >= Math.abs(dy)
    const thickness = Math.max(50, entity.thickness || 150)
    solid = horizontal
      ? boxSolid(
          { x: Math.min(entity.start.x, entity.end.x), y: entity.start.y - thickness / 2, z: 0 },
          { x: length, y: thickness, z: WALL_HEIGHT_MM },
        )
      : boxSolid(
          { x: entity.start.x - thickness / 2, y: Math.min(entity.start.y, entity.end.y), z: 0 },
          { x: thickness, y: length, z: WALL_HEIGHT_MM },
        )
  } else if (entity.type === 'column') {
    kind = 'column'
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: BUILDING_HEIGHT_MM },
    )
  } else if (entity.type === 'door') {
    kind = 'door'
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: DOOR_HEIGHT_MM },
    )
  } else if (entity.type === 'zone') {
    kind = 'zone'
    // Flat slab at floor level marking the zone footprint.
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: 20 },
    )
  } else if (entity.type === 'rackBay') {
    kind = 'rackBay'
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: 1500 },
    )
  } else if (entity.type === 'rackFrame') {
    kind = 'rackFrame'
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: Math.max(1000, entity.bounds.height) },
    )
  } else if (entity.type === 'rackComponent') {
    kind = entity.componentKind
    solid = boxSolid(
      { x: entity.bounds.x, y: entity.bounds.y, z: 0 },
      { x: entity.bounds.width, y: entity.bounds.height, z: Math.max(50, entity.thicknessMm) },
    )
  }
  if (!solid) return null
  return {
    key: entity.id,
    entityId: entity.id,
    entityName: entity.name,
    entityType: entity.type,
    kind,
    vertices: solid.vertices,
    triangles: solid.triangles,
    bounds: meshBounds(solid.vertices),
    selected,
  }
}

/**
 * Build the whole-installation scene from a project.
 *
 * - Only entities on visible layers are included.
 * - Rack parts are placed at `system.bounds.x/y` (their local geometry is
 *   already in system-local millimetres).
 * - A rack system whose parts fail to assemble is skipped instead of
 *   breaking the whole scene; the count is reflected in `stats`.
 */
export function buildInstallationScene(
  project: Project,
  options: { selectedEntityId?: string | null } = {},
): InstallationScene {
  const layerVisible = new Map<string, boolean>(
    project.layers.map((layer: Layer) => [layer.id, layer.visible !== false]),
  )
  const solids: InstallationSolid[] = []
  const rackSystems: InstallationScene['rackSystems'] = []
  let partCount = 0
  const twin = computeTwinState(project)

  for (const entity of project.entities) {
    if (layerVisible.get(entity.layerId) === false) continue
    const selected = options.selectedEntityId === entity.id
    if (entity.type === 'rackSystem') {
      let assembly: ReturnType<typeof buildRackAssembly3D>
      try {
        assembly = buildRackAssembly3D(entity)
      } catch {
        continue
      }
      const offset: Vec3 = { x: entity.bounds.x, y: entity.bounds.y, z: 0 }
      const before = solids.length
      for (const part of assembly.components) {
        const solid = partSolid(part, offset, entity, selected, twin)
        if (solid) {
          solids.push(solid)
          partCount += 1
        }
      }
      if (solids.length > before) {
        rackSystems.push({
          id: entity.id,
          name: entity.name,
          bounds: {
            min: {
              x: assembly.bounds.min.x + offset.x,
              y: assembly.bounds.min.y + offset.y,
              z: assembly.bounds.min.z,
            },
            max: {
              x: assembly.bounds.max.x + offset.x,
              y: assembly.bounds.max.y + offset.y,
              z: assembly.bounds.max.z,
            },
          },
        })
      }
    } else {
      const solid = buildingSolid(entity, selected)
      if (solid) solids.push(solid)
    }
  }

  const all = solids.flatMap(s => s.vertices)
  const bounds = all.length
    ? (() => {
        const b = meshBounds(all)
        return {
          min: b.min,
          max: b.max,
          size: { x: b.max.x - b.min.x, y: b.max.y - b.min.y, z: b.max.z - b.min.z },
        }
      })()
    : { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 } }

  return {
    units: 'mm',
    solids,
    rackSystems,
    bounds,
    twin,
    stats: {
      entityCount: project.entities.length,
      rackSystemCount: rackSystems.length,
      partCount,
      solidCount: solids.length,
      triangleCount: solids.reduce((acc, s) => acc + s.triangles.length, 0),
    },
  }
}

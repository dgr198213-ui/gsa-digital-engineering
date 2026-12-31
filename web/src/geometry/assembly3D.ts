import type { RackSystem, Vec3 } from '../domain/model'
import { rackPartsToGeometry3D, type PartGeometry3D } from './rackPart3D'

export type Bounds3D = { min: Vec3; max: Vec3; size: Vec3 }

/** A renderer-neutral assembly derived from one parametric rack-system aggregate. */
export type RackAssembly3D = {
  systemId: string
  units: 'mm'
  components: PartGeometry3D[]
  connectionCount: number
  bounds: Bounds3D
}

export function buildRackAssembly3D(system: RackSystem): RackAssembly3D {
  if (system.parts.length === 0) throw new Error(`Rack system ${system.id} has no parts`)
  const ids = new Set<string>()
  for (const part of system.parts) {
    if (ids.has(part.id)) throw new Error(`Duplicate rack part id: ${part.id}`)
    ids.add(part.id)
  }

  const partById = new Map(system.parts.map(part => [part.id, part]))
  let connectionCount = 0
  for (const part of system.parts) {
    const roles = new Set<string>()
    for (const connection of part.connections ?? []) {
      if (roles.has(connection.role)) throw new Error('Part ' + part.id + ' has duplicate connection role: ' + connection.role)
      roles.add(connection.role)
      const target = partById.get(connection.targetPartId)
      if (!target) throw new Error('Part ' + part.id + ' references missing connection target: ' + connection.targetPartId)
      if (target.id === part.id) throw new Error('Part ' + part.id + ' cannot connect to itself')
      if (connection.role === 'beam-end-left' || connection.role === 'beam-end-right') {
        if (part.kind !== 'beam') throw new Error('Beam end connection from ' + part.id + ' must originate from a beam')
        if (connection.family === 'generic-beam-connector' && target.kind !== 'connector') throw new Error('Beam end connection from ' + part.id + ' must target a connector')
        if (connection.family === 'generic-beam-to-upright' && target.kind !== 'upright') throw new Error('Legacy beam end connection from ' + part.id + ' must target an upright')
      }
      if (connection.role === 'connector-to-beam' && (part.kind !== 'connector' || target.kind !== 'beam')) throw new Error('Connector from ' + part.id + ' must target a beam')
      if (connection.role === 'connector-to-upright' && (part.kind !== 'connector' || target.kind !== 'upright')) throw new Error('Connector from ' + part.id + ' must target an upright')
      if (connection.role === 'locking-pin-to-connector' && (part.kind !== 'lockingPin' || target.kind !== 'connector')) throw new Error('Locking pin from ' + part.id + ' must target a connector')
      if (connection.role === 'hook-to-connector' && (part.kind !== 'connectorHook' || target.kind !== 'connector')) throw new Error('Connector hook from ' + part.id + ' must target a connector')
      if (connection.family === 'generic-beam-to-upright' && target.kind !== 'upright') throw new Error('Legacy beam connection from ' + part.id + ' must target an upright')
      connectionCount += 1
    }
  }

  const components = rackPartsToGeometry3D(system.parts)
  const min = { x: Infinity, y: Infinity, z: Infinity }
  const max = { x: -Infinity, y: -Infinity, z: -Infinity }

  for (const component of components) {
    // The part's origin/size is its current axis-aligned envelope; an optional
    // member axis is added as an explicit geometric reference, not a section.
    const points = [
      component.origin,
      {
        x: component.origin.x + component.size.x,
        y: component.origin.y + component.size.y,
        z: component.origin.z + component.size.z,
      },
      ...(component.axis ? [component.axis.start, component.axis.end] : []),
      ...(component.profileEdges ?? []).flatMap(edge => [edge.start, edge.end]),
      ...(component.solidMesh?.vertices ?? []),
    ]
    for (const point of points) {
      min.x = Math.min(min.x, point.x)
      min.y = Math.min(min.y, point.y)
      min.z = Math.min(min.z, point.z)
      max.x = Math.max(max.x, point.x)
      max.y = Math.max(max.y, point.y)
      max.z = Math.max(max.z, point.z)
    }
  }

  return {
    systemId: system.id,
    units: 'mm',
    components,
    connectionCount,
    bounds: {
      min,
      max,
      size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
    },
  }
}

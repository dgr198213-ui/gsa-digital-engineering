import type { RackSystem, Vec3 } from '../domain/model'
import { buildRackAssembly3D } from './assembly3D'
import type { SolidMesh3D } from './rackPart3D'

function computeNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }
  const nx = ab.y * ac.z - ab.z * ac.y
  const ny = ab.z * ac.x - ab.x * ac.z
  const nz = ab.x * ac.y - ab.y * ac.x
  const len = Math.hypot(nx, ny, nz) || 1
  return { x: nx / len, y: ny / len, z: nz / len }
}

function meshToASCII_STL(mesh: SolidMesh3D, solidName: string): string {
  const lines: string[] = [`solid ${solidName}`]
  for (const [ia, ib, ic] of mesh.triangles) {
    const a = mesh.vertices[ia]
    const b = mesh.vertices[ib]
    const c = mesh.vertices[ic]
    const n = computeNormal(a, b, c)
    lines.push(`  facet normal ${n.x} ${n.y} ${n.z}`)
    lines.push('    outer loop')
    lines.push(`      vertex ${a.x} ${a.y} ${a.z}`)
    lines.push(`      vertex ${b.x} ${b.y} ${b.z}`)
    lines.push(`      vertex ${c.x} ${c.y} ${c.z}`)
    lines.push('    endloop')
    lines.push('  endfacet')
  }
  lines.push(`endsolid ${solidName}`)
  return lines.join('\n')
}

function meshesToBinarySTL(meshes: SolidMesh3D[]): Uint8Array {
  const totalTriangles = meshes.reduce((sum, m) => sum + m.triangles.length, 0)
  const buffer = new ArrayBuffer(84 + totalTriangles * 50)
  const view = new DataView(buffer)
  
  // Header (80 bytes)
  const header = 'RES Rack Engineering Studio - Binary STL'
  for (let i = 0; i < Math.min(header.length, 80); i++) {
    view.setUint8(i, header.charCodeAt(i))
  }
  
  // Triangle count (4 bytes)
  view.setUint32(80, totalTriangles, true)
  
  let offset = 84
  for (const mesh of meshes) {
    for (const [ia, ib, ic] of mesh.triangles) {
      const a = mesh.vertices[ia]
      const b = mesh.vertices[ib]
      const c = mesh.vertices[ic]
      const n = computeNormal(a, b, c)
      
      // Normal (12 bytes)
      view.setFloat32(offset, n.x, true); offset += 4
      view.setFloat32(offset, n.y, true); offset += 4
      view.setFloat32(offset, n.z, true); offset += 4
      
      // Vertex A (12 bytes)
      view.setFloat32(offset, a.x, true); offset += 4
      view.setFloat32(offset, a.y, true); offset += 4
      view.setFloat32(offset, a.z, true); offset += 4
      
      // Vertex B (12 bytes)
      view.setFloat32(offset, b.x, true); offset += 4
      view.setFloat32(offset, b.y, true); offset += 4
      view.setFloat32(offset, b.z, true); offset += 4
      
      // Vertex C (12 bytes)
      view.setFloat32(offset, c.x, true); offset += 4
      view.setFloat32(offset, c.y, true); offset += 4
      view.setFloat32(offset, c.z, true); offset += 4
      
      // Attribute byte count (2 bytes)
      view.setUint16(offset, 0, true); offset += 2
    }
  }
  
  return new Uint8Array(buffer)
}

/**
 * Exports a rack system as an ASCII STL file containing all triangulated
 * solid meshes. Coordinates are in millimetres.
 * Note: STL has no units; consumers must interpret coordinates as mm.
 */
export function rackSystemToSTL(system: RackSystem): string {
  const assembly = buildRackAssembly3D(system)
  const lines: string[] = ['solid rack_assembly']
  for (const component of assembly.components) {
    if (!component.solidMesh) continue
    const mesh = component.solidMesh
    for (const [ia, ib, ic] of mesh.triangles) {
      const a = mesh.vertices[ia]
      const b = mesh.vertices[ib]
      const c = mesh.vertices[ic]
      const n = computeNormal(a, b, c)
      lines.push(`  facet normal ${n.x} ${n.y} ${n.z}`)
      lines.push('    outer loop')
      lines.push(`      vertex ${a.x} ${a.y} ${a.z}`)
      lines.push(`      vertex ${b.x} ${b.y} ${b.z}`)
      lines.push(`      vertex ${c.x} ${c.y} ${c.z}`)
      lines.push('    endloop')
      lines.push('  endfacet')
    }
  }
  lines.push('endsolid rack_assembly')
  return lines.join('\n')
}

/**
 * Exports a rack system as a binary STL file (more compact than ASCII).
 * Returns a Uint8Array suitable for Blob creation.
 */
export function rackSystemToBinarySTL(system: RackSystem): Uint8Array {
  const assembly = buildRackAssembly3D(system)
  const meshes = assembly.components
    .filter(c => c.solidMesh)
    .map(c => c.solidMesh!)
  return meshesToBinarySTL(meshes)
}

/**
 * Exports a single part geometry as an ASCII STL file.
 */
export function partGeometryToSTL(part: { solidMesh?: SolidMesh3D; partId?: string }): string | null {
  if (!part.solidMesh) return null
  const name = part.partId?.replace(/[^a-zA-Z0-9_]/g, '_') || 'rack_part'
  return meshToASCII_STL(part.solidMesh, name)
}

/**
 * Exports a single part geometry as a binary STL file.
 */
export function partGeometryToBinarySTL(part: { solidMesh?: SolidMesh3D }): Uint8Array | null {
  if (!part.solidMesh) return null
  return meshesToBinarySTL([part.solidMesh])
}

/**
 * Exports all parts of a rack system as individual ASCII STL files.
 * Returns a map of partId -> STL content.
 */
export function rackSystemToPartSTLs(system: RackSystem): Map<string, string> {
  const assembly = buildRackAssembly3D(system)
  const result = new Map<string, string>()
  for (const component of assembly.components) {
    if (!component.solidMesh) continue
    const name = component.partId.replace(/[^a-zA-Z0-9_]/g, '_')
    result.set(component.partId, meshToASCII_STL(component.solidMesh, name))
  }
  return result
}

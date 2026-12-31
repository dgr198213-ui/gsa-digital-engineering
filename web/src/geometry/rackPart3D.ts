import type { RackPart, Vec3 } from '../domain/model'
import { createSectionContours } from './sectionProfiles'

/**
 * Renderer-independent display geometry. All coordinates and dimensions are mm.
 * This is not a section model and carries no resistance or connection stiffness.
 */
export type Quaternion = { x: number; y: number; z: number; w: number }

export type SolidMesh3D = {
  vertices: Vec3[]
  triangles: Array<[number, number, number]>
  closed: true
  representation: 'triangulated-boundary-mesh'
}

export type PartGeometry3D = {
  partId: string
  kind: RackPart['kind']
  origin: Vec3
  size: Vec3
  axis?: { start: Vec3; end: Vec3 }
  axisFrame?: { length: number; direction: Vec3; midpoint: Vec3; orientation: Quaternion }
  sectionContours?: Vec3[][]
  profileEdges?: Array<{ start: Vec3; end: Vec3 }>
  solidMesh?: SolidMesh3D
  solidSource?: 'profile-extrusion' | 'box-envelope' | 'cylinder-envelope'
}

function deriveAxisFrame(partId: string, axis: { start: Vec3; end: Vec3 }) {
  const dx = axis.end.x - axis.start.x
  const dy = axis.end.y - axis.start.y
  const dz = axis.end.z - axis.start.z
  const length = Math.hypot(dx, dy, dz)
  if (length <= Number.EPSILON) throw new Error(`Part ${partId} axis must have non-zero length`)
  const direction = { x: dx / length, y: dy / length, z: dz / length }
  // Quaternion rotating the local +Z axis onto the member axis.
  const cross = { x: -direction.y, y: direction.x, z: 0 }
  const w = 1 + direction.z
  const quaternionLength = Math.hypot(cross.x, cross.y, cross.z, w)
  const orientation = direction.z < -1 + 1e-10
    ? { x: 1, y: 0, z: 0, w: 0 }
    : { x: cross.x / quaternionLength, y: cross.y / quaternionLength, z: cross.z / quaternionLength, w: w / quaternionLength }
  return {
    length,
    direction,
    orientation,
    midpoint: {
      x: (axis.start.x + axis.end.x) / 2,
      y: (axis.start.y + axis.end.y) / 2,
      z: (axis.start.z + axis.end.z) / 2,
    },
  }
}


function defaultMemberAxis(part: RackPart): { start: Vec3; end: Vec3 } | undefined {
  if (part.axis) return part.axis
  if (part.kind === 'upright') return {
    start: { x: part.x + part.width / 2, y: part.y + part.depth / 2, z: part.z },
    end: { x: part.x + part.width / 2, y: part.y + part.depth / 2, z: part.z + part.height },
  }
  if (part.kind === 'beam' || part.kind === 'horizontal') return {
    start: { x: part.x, y: part.y + part.depth / 2, z: part.z + part.height / 2 },
    end: { x: part.x + part.width, y: part.y + part.depth / 2, z: part.z + part.height / 2 },
  }
  return undefined
}

function rotateByQuaternion(point: Vec3, q: Quaternion): Vec3 {
  const ix = q.w * point.x + q.y * point.z - q.z * point.y
  const iy = q.w * point.y + q.z * point.x - q.x * point.z
  const iz = q.w * point.z + q.x * point.y - q.y * point.x
  const iw = -q.x * point.x - q.y * point.y - q.z * point.z
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  }
}

function buildProfileWireframe(part: RackPart, axisFrame: NonNullable<PartGeometry3D['axisFrame']>, contours: Vec3[][]) {
  const edges: Array<{ start: Vec3; end: Vec3 }> = []
  const halfLength = axisFrame.length / 2
  const { orientation, midpoint } = axisFrame
  for (const contour of contours) {
    const local = contour.slice(0, -1).map(point => ({ x: point.x - (part.sectionProfile!.widthMm / 2), y: point.y - (part.sectionProfile!.depthMm / 2), z: 0 }))
    const startRing = local.map(point => {
      const rotated = rotateByQuaternion({ ...point, z: -halfLength }, orientation)
      return { x: midpoint.x + rotated.x, y: midpoint.y + rotated.y, z: midpoint.z + rotated.z }
    })
    const endRing = local.map(point => {
      const rotated = rotateByQuaternion({ ...point, z: halfLength }, orientation)
      return { x: midpoint.x + rotated.x, y: midpoint.y + rotated.y, z: midpoint.z + rotated.z }
    })
    for (let i = 0; i < local.length; i++) {
      const next = (i + 1) % local.length
      edges.push({ start: startRing[i], end: startRing[next] })
      edges.push({ start: endRing[i], end: endRing[next] })
      edges.push({ start: startRing[i], end: endRing[i] })
    }
  }
  return edges
}


function signedArea(points: Vec3[]): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return area / 2
}

function cross2(a: Vec3, b: Vec3, c: Vec3): number {
  return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
}

function pointInTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): boolean {
  const ab = cross2(a,b,p), bc = cross2(b,c,p), ca = cross2(c,a,p)
  return ab >= -1e-9 && bc >= -1e-9 && ca >= -1e-9
}

/** Ear-clips a simple, non-self-intersecting polygon in the section plane. */
function triangulatePolygon(input: Vec3[]): Array<[number,number,number]> {
  if (input.length < 3) throw new Error('A section cap needs at least three vertices')
  const points = signedArea(input) >= 0 ? input : [...input].reverse()
  const originalIndices = signedArea(input) >= 0
    ? input.map((_,i)=>i)
    : input.map((_,i)=>input.length-1-i)
  const remaining = points.map((_,i)=>i)
  const result: Array<[number,number,number]> = []
  let guard = points.length * points.length
  while (remaining.length > 3 && guard-- > 0) {
    let clipped = false
    for (let i=0;i<remaining.length;i++) {
      const prev=remaining[(i+remaining.length-1)%remaining.length]
      const current=remaining[i]
      const next=remaining[(i+1)%remaining.length]
      if (cross2(points[prev],points[current],points[next]) <= 1e-9) continue
      if (remaining.some(index => index!==prev && index!==current && index!==next && pointInTriangle(points[index],points[prev],points[current],points[next]))) continue
      result.push([originalIndices[prev],originalIndices[current],originalIndices[next]])
      remaining.splice(i,1)
      clipped=true
      break
    }
    if (!clipped) throw new Error('Section contour cannot be triangulated; check for self-intersections or degeneracy')
  }
  if (remaining.length !== 3) throw new Error('Section cap triangulation did not converge')
  result.push([originalIndices[remaining[0]],originalIndices[remaining[1]],originalIndices[remaining[2]]])
  return result
}

function makeExtrudedMesh(
  part: RackPart,
  axisFrame: NonNullable<PartGeometry3D['axisFrame']>,
  contours: Vec3[][],
): SolidMesh3D {
  const profile = part.sectionProfile
  if (!profile) throw new Error('An extruded solid requires a section profile')
  const rings: number[][] = []
  const vertices: Vec3[] = []
  const halfLength=axisFrame.length/2
  const transform=(point:Vec3, longitudinal:number):Vec3=>{
    const local={x:point.x-profile.widthMm/2,y:point.y-profile.depthMm/2,z:longitudinal}
    const rotated=rotateByQuaternion(local,axisFrame.orientation)
    return {x:axisFrame.midpoint.x+rotated.x,y:axisFrame.midpoint.y+rotated.y,z:axisFrame.midpoint.z+rotated.z}
  }
  for(const contour of contours){
    const points=contour.slice(0,-1)
    const start:number[]=[],end:number[]=[]
    for(const point of points){start.push(vertices.length);vertices.push(transform(point,-halfLength))}
    for(const point of points){end.push(vertices.length);vertices.push(transform(point,halfLength))}
    rings.push(start,end)
  }
  const triangles:Array<[number,number,number]>=[]
  const addQuad=(a:number,b:number,c:number,d:number)=>{
    triangles.push([a,b,c],[a,c,d])
  }
  for(let contourIndex=0;contourIndex<contours.length;contourIndex++){
    const points=contours[contourIndex].slice(0,-1)
    const start=rings[contourIndex*2],end=rings[contourIndex*2+1]
    for(let i=0;i<points.length;i++){
      const n=(i+1)%points.length
      addQuad(start[i],start[n],end[n],end[i])
    }
  }
  if(contours.length===1){
    const capTriangles=triangulatePolygon(contours[0].slice(0,-1))
    const start=rings[0],end=rings[1]
    for(const [a,b,d] of capTriangles){triangles.push([start[d],start[b],start[a]],[end[a],end[b],end[d]])}
  }else if(profile.shape==='rectangular-hollow' && contours.length===2){
    // Pair each inner corner with its nearest outer corner; the inner contour is
    // deliberately wound in the opposite direction for a valid hollow section.
    const outer=contours[0].slice(0,-1),inner=contours[1].slice(0,-1)
    const map=outer.map(point=>{
      let nearest=0,best=Infinity
      inner.forEach((candidate,index)=>{
        const distance=(candidate.x-point.x)**2+(candidate.y-point.y)**2
        if(distance<best){best=distance;nearest=index}
      })
      return nearest
    })
    if(new Set(map).size!==outer.length) throw new Error('Hollow section inner contour cannot be paired with its outer contour')
    const outerStart=rings[0],outerEnd=rings[1],innerStart=rings[2],innerEnd=rings[3]
    for(let i=0;i<outer.length;i++){
      const n=(i+1)%outer.length
      const ia=map[i],ib=map[n]
      addQuad(outerStart[i],outerStart[n],innerStart[ib],innerStart[ia])
      addQuad(outerEnd[i],innerEnd[ia],innerEnd[ib],outerEnd[n])
    }
  }else{
    throw new Error('Unsupported multi-contour extrusion topology')
  }
  const mesh:SolidMesh3D={vertices,triangles,closed:true,representation:'triangulated-boundary-mesh'}
  const issues=validateSolidMesh(mesh)
  if(issues.length) throw new Error('Generated solid mesh is invalid: '+issues.join('; '))
  return mesh
}

/** Checks finite vertices, non-degenerate triangles and exactly two faces per undirected edge. */
export function validateSolidMesh(mesh: Pick<SolidMesh3D,'vertices'|'triangles'>): string[] {
  const issues:string[]=[]
  if(mesh.vertices.some(v=>![v.x,v.y,v.z].every(Number.isFinite))) issues.push('non-finite vertex')
  const edgeUse=new Map<string,number>()
  for(const triangle of mesh.triangles){
    const [a,b,c]=triangle
    if([a,b,c].some(i=>!Number.isInteger(i)||i<0||i>=mesh.vertices.length)||new Set(triangle).size!==3){issues.push('invalid triangle indices');continue}
    const va=mesh.vertices[a],vb=mesh.vertices[b],vc=mesh.vertices[c]
    const ab={x:vb.x-va.x,y:vb.y-va.y,z:vb.z-va.z},ac={x:vc.x-va.x,y:vc.y-va.y,z:vc.z-va.z}
    const area2=Math.hypot(ab.y*ac.z-ab.z*ac.y,ab.z*ac.x-ab.x*ac.z,ab.x*ac.y-ab.y*ac.x)
    if(!Number.isFinite(area2)||area2<=1e-8) issues.push('degenerate triangle')
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const key=u<v?`${u}:${v}`:`${v}:${u}`
      edgeUse.set(key,(edgeUse.get(key)??0)+1)
    }
  }
  if([...edgeUse.values()].some(count=>count!==2)) issues.push('mesh is not a closed two-manifold')
  return [...new Set(issues)]
}


function makeBoxMesh(origin: Vec3, size: Vec3): SolidMesh3D {
  const x=origin.x,y=origin.y,z=origin.z,dx=size.x,dy=size.y,dz=size.z
  const vertices:Vec3[]=[
    {x,y,z},{x:x+dx,y,z},{x:x+dx,y:y+dy,z},{x,y:y+dy,z},
    {x,y,z:z+dz},{x:x+dx,y,z:z+dz},{x:x+dx,y:y+dy,z:z+dz},{x,y:y+dy,z:z+dz},
  ]
  const triangles:Array<[number,number,number]>=[
    [0,2,1],[0,3,2],[4,5,6],[4,6,7],
    [0,1,5],[0,5,4],[1,2,6],[1,6,5],
    [2,3,7],[2,7,6],[3,0,4],[3,4,7],
  ]
  const mesh:SolidMesh3D={vertices,triangles,closed:true,representation:'triangulated-boundary-mesh'}
  const issues=validateSolidMesh(mesh)
  if(issues.length) throw new Error('Box mesh is invalid: '+issues.join('; '))
  return mesh
}

/** Generic cylindrical envelope only; it is not an anchor-bolt or thread model. */
function makeCylinderMesh(center: Vec3, radius: number, height: number, segments=16): SolidMesh3D {
  if(![center.x,center.y,center.z,radius,height].every(Number.isFinite)||radius<=0||height<=0||!Number.isInteger(segments)||segments<8) {
    throw new Error('Cylinder dimensions or tessellation are invalid')
  }
  const vertices:Vec3[]=[]
  for(const z of [center.z,center.z+height]){
    for(let i=0;i<segments;i++){
      const angle=2*Math.PI*i/segments
      vertices.push({x:center.x+radius*Math.cos(angle),y:center.y+radius*Math.sin(angle),z})
    }
  }
  const bottomCenter=vertices.length
  vertices.push({x:center.x,y:center.y,z:center.z})
  const topCenter=vertices.length
  vertices.push({x:center.x,y:center.y,z:center.z+height})
  const triangles:Array<[number,number,number]>=[]
  for(let i=0;i<segments;i++){
    const next=(i+1)%segments,top=i+segments,topNext=next+segments
    triangles.push([i,next,topNext],[i,topNext,top])
    triangles.push([bottomCenter,next,i],[topCenter,top,topNext])
  }
  const mesh:SolidMesh3D={vertices,triangles,closed:true,representation:'triangulated-boundary-mesh'}
  const issues=validateSolidMesh(mesh)
  if(issues.length) throw new Error('Cylinder mesh is invalid: '+issues.join('; '))
  return mesh
}

function makeEnvelopeMesh(part: RackPart): {mesh:SolidMesh3D;source:'box-envelope'|'cylinder-envelope'} | undefined {
  if(part.kind==='basePlate'||part.kind==='protector'||part.kind==='pallet'||part.kind==='connector'||part.kind==='connectorHook'){
    return {mesh:makeBoxMesh({x:part.x,y:part.y,z:part.z},{x:part.width,y:part.depth,z:part.height}),source:'box-envelope'}
  }
  if(part.kind==='anchor'||part.kind==='lockingPin'){
    return {mesh:makeCylinderMesh(
      {x:part.x+part.width/2,y:part.y+part.depth/2,z:part.z},
      Math.min(part.width,part.depth)/2,
      part.height,
    ),source:'cylinder-envelope'}
  }
  return undefined
}

export function rackPartToGeometry3D(part: RackPart): PartGeometry3D {
  const values = [part.x, part.y, part.z, part.width, part.depth, part.height]
  if (!values.every(Number.isFinite)) throw new Error(`Part ${part.id} contains non-finite geometry`)
  if (part.width <= 0 || part.depth <= 0 || part.height <= 0) {
    throw new Error(`Part ${part.id} must have positive dimensions`)
  }
  const axis = defaultMemberAxis(part)
  if (axis) {
    const axisValues = [axis.start.x, axis.start.y, axis.start.z, axis.end.x, axis.end.y, axis.end.z]
    if (!axisValues.every(Number.isFinite)) throw new Error(`Part ${part.id} contains a non-finite axis`)
  }
  const sectionContours = part.sectionProfile ? createSectionContours(part.sectionProfile) : undefined
  const axisFrame = axis ? deriveAxisFrame(part.id, axis) : undefined
  const envelope = !sectionContours ? makeEnvelopeMesh(part) : undefined
  return {
    partId: part.id,
    kind: part.kind,
    origin: { x: part.x, y: part.y, z: part.z },
    size: { x: part.width, y: part.depth, z: part.height },
    ...(sectionContours ? { sectionContours } : {}),
    ...(axis ? {
      axis: { start: { ...axis.start }, end: { ...axis.end } },
      axisFrame,
    } : {}),
    ...(sectionContours && axisFrame ? { profileEdges: buildProfileWireframe(part, axisFrame, sectionContours), solidMesh: makeExtrudedMesh(part, axisFrame, sectionContours), solidSource: 'profile-extrusion' as const } : {}),
    ...(envelope ? { solidMesh: envelope.mesh, solidSource: envelope.source } : {}),
  }
}

export function rackPartsToGeometry3D(parts: readonly RackPart[]): PartGeometry3D[] {
  return parts.map(rackPartToGeometry3D)
}

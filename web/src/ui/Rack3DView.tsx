import { useMemo, useRef, useState, type PointerEvent } from 'react'
import type { RackSystem, Vec3 } from '../domain/model'
import { buildRackAssembly3D } from '../geometry/assembly3D'

type Props = { system: RackSystem; selectedPartId: string | null; onSelectPart: (id: string | null) => void }
type Projected = { x: number; y: number; depth: number }
const colors: Record<string, string> = {
  upright: '#475569', beam: '#1d4ed8', diagonal: '#64748b', horizontal: '#94a3b8',
  basePlate: '#78716c', anchor: '#d97706', protector: '#f59e0b', pallet: '#cbd5e1', connector: '#ea580c', connectorHook: '#c2410c', lockingPin: '#0f766e',
}
const renderOrder: Record<string, number> = { beam: 1, connector: 2, connectorHook: 3, lockingPin: 4 }
const edges: [number, number][] = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]

export default function Rack3DView({ system, selectedPartId, onSelectPart }: Props) {
  const [yaw, setYaw] = useState(-0.68)
  const [zoom, setZoom] = useState(1)
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const assembly = useMemo(() => buildRackAssembly3D(system), [system])
  const points = useMemo(() => {
    const raw: { partId: string; kind: string; points: Projected[]; axis?: [Projected, Projected]; profileEdges?: Array<[Projected, Projected]>; solidFaces?: Array<[Projected,Projected,Projected]> }[] = []
    const project = (p: Vec3): Projected => {
      const x = p.x - (assembly.bounds.min.x + assembly.bounds.max.x) / 2
      const y = p.y - (assembly.bounds.min.y + assembly.bounds.max.y) / 2
      const z = p.z - assembly.bounds.min.z
      const rx = x * Math.cos(yaw) - y * Math.sin(yaw)
      const ry = x * Math.sin(yaw) + y * Math.cos(yaw)
      return { x: rx - ry, y: (rx + ry) * 0.42 - z, depth: rx + ry + z * 0.15 }
    }
    for (const part of assembly.components) {
      const o = part.origin, s = part.size
      const corners: Vec3[] = [
        o, {x:o.x+s.x,y:o.y,z:o.z}, {x:o.x+s.x,y:o.y+s.y,z:o.z}, {x:o.x,y:o.y+s.y,z:o.z},
        {x:o.x,y:o.y,z:o.z+s.z}, {x:o.x+s.x,y:o.y,z:o.z+s.z},
        {x:o.x+s.x,y:o.y+s.y,z:o.z+s.z}, {x:o.x,y:o.y+s.y,z:o.z+s.z},
      ]
      raw.push({ partId: part.partId, kind: part.kind, points: corners.map(project),
        ...(part.axis ? { axis: [project(part.axis.start), project(part.axis.end)] as [Projected, Projected] } : {}),
        ...(part.profileEdges ? { profileEdges: part.profileEdges.map(edge => [project(edge.start), project(edge.end)] as [Projected, Projected]) } : {}),
        ...(part.solidMesh ? { solidFaces: part.solidMesh.triangles.map(triangle => triangle.map(index => project(part.solidMesh!.vertices[index])) as [Projected,Projected,Projected]).sort((a,b)=>(a[0].depth+a[1].depth+a[2].depth)-(b[0].depth+b[1].depth+b[2].depth)) } : {}) })
    }
    const all = raw.flatMap(p => [...p.points, ...(p.axis ?? []), ...(p.profileEdges ?? []).flat(), ...(p.solidFaces ?? []).flat()])
    const minX = Math.min(...all.map(p=>p.x)), maxX = Math.max(...all.map(p=>p.x))
    const minY = Math.min(...all.map(p=>p.y)), maxY = Math.max(...all.map(p=>p.y))
    const scale = Math.min(820 / Math.max(1,maxX-minX), 490 / Math.max(1,maxY-minY)) * zoom
    const screen = (p: Projected) => ({x:450+(p.x-(minX+maxX)/2)*scale,y:285+(p.y-(minY+maxY)/2)*scale,depth:p.depth})
    return raw.map(part => ({ ...part, points: part.points.map(screen), axis: part.axis?.map(screen) as [Projected,Projected] | undefined, profileEdges: part.profileEdges?.map(edge => edge.map(screen) as [Projected,Projected]), solidFaces: part.solidFaces?.map(face => face.map(screen) as [Projected,Projected,Projected]) }))
  }, [assembly, yaw, zoom])
  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    drag.current = { x: event.clientX, yaw }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    if (drag.current) setYaw(drag.current.yaw + (event.clientX - drag.current.x) * 0.008)
  }
  function pointerUp() { drag.current = null }
  return <section className="rack-3d-panel">
    <div className="rack-3d-toolbar">
      <span><b>VISTA 3D</b> · {assembly.components.length} componentes · {assembly.connectionCount} conexiones · mm</span>
      <div><button type="button" onClick={()=>setYaw(v=>v-0.18)}>↶</button><button type="button" onClick={()=>setYaw(v=>v+0.18)}>↷</button><button type="button" onClick={()=>setZoom(v=>Math.max(.5,v/1.2))}>−</button><button type="button" onClick={()=>setZoom(v=>Math.min(3,v*1.2))}>＋</button><button type="button" onClick={()=>{setYaw(-0.68);setZoom(1)}}>Restablecer</button></div>
    </div>
    <svg className="rack-3d-svg" viewBox="0 0 900 570" role="img" aria-label="Vista tridimensional isométrica del sistema de estantería" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
      <defs><pattern id="rack-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="#e2e8f0" strokeWidth="1"/></pattern></defs>
      <rect width="900" height="570" fill="url(#rack-grid)"/>
      {points.slice().sort((a,b) => (renderOrder[a.kind] ?? 0) - (renderOrder[b.kind] ?? 0)).map(part => {
        const picked = part.partId === selectedPartId
        const fill = colors[part.kind] ?? '#64748b'
        return <g key={part.partId} onClick={()=>onSelectPart(part.partId)} style={{cursor:'pointer'}}>
          {part.solidFaces?.map((face,i)=><polygon key={`solid-face-${i}`} points={face.map(point=>`${point.x},${point.y}`).join(' ')} fill={fill} fillOpacity={picked ? 0.72 : 0.48} stroke="none"/>)}
          {part.profileEdges?.length ? part.profileEdges.map((edge,i)=><line key={`profile-${i}`} x1={edge[0].x} y1={edge[0].y} x2={edge[1].x} y2={edge[1].y} stroke={picked?'#db2777':fill} strokeWidth={picked?3:1.6}/>) : (part.kind==='diagonal' && part.axis ? [] : edges.map(([a,b],i)=><line key={i} x1={part.points[a].x} y1={part.points[a].y} x2={part.points[b].x} y2={part.points[b].y} stroke={picked?'#db2777':fill} strokeWidth={picked?3:1.15} opacity={part.kind==='pallet'?.38:.86}/>))}
          {part.axis && !part.profileEdges?.length && <line x1={part.axis[0].x} y1={part.axis[0].y} x2={part.axis[1].x} y2={part.axis[1].y} stroke={picked?'#db2777':'#0f172a'} strokeWidth={picked?4:2.5} />}
        </g>
      })}
    </svg>
    <div className="rack-3d-legend">{Object.entries(colors).map(([kind,color])=><span key={kind}><i style={{background:color}}/>{({upright:'Montante',beam:'Larguero',diagonal:'Diagonal',horizontal:'Travesaño',basePlate:'Placa base',anchor:'Anclaje',protector:'Protector',pallet:'Palé'} as Record<string,string>)[kind]}</span>)}</div>
    <small>Arrastra horizontalmente para girar · Selecciona una pieza para abrir sus propiedades. Sólido triangulado para perfiles parametrizados; no es B-Rep y no incluye detalle certificado de fabricante.</small>
  </section>
}

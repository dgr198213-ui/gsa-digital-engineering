import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { AngularDimension, Dimension, DimensionChain, Entity, Layer, Point, RackSystem, Rect } from '../domain/model'
import { worldToScreen, screenToWorld } from '../geometry/transform'
import { angularDimensionArcPoints, angularDimensionBounds, angularDimensionLabel, dimensionBounds, dimensionChainBounds, dimensionChainSegments, dimensionLabel, dimensionLength, dimensionOffsetPoints } from '../domain/dimensions'
import { measureDistance, formatMeasurement, findSnapPoint, type SnapMode, type MeasurementResult } from '../domain/measurement'

export type Tool = 'select' | 'column' | 'wall' | 'door' | 'zone' | 'rackBay' | 'rackFrame' | 'rackBeam' | 'rackDiagonal' | 'rackHorizontal' | 'rackBasePlate' | 'rackAnchor' | 'rackProtector' | 'dimension' | 'angularDimension' | 'dimensionChain' | 'measure'
export type View = 'plan' | 'elevation' | 'profile'
type Props = {
  entities: Entity[]; layers: Layer[]; scale: number; origin: Point; tool: Tool; selectedId: string | null; view: View
  selectedPartId: string | null; onSelectPart: (id: string | null) => void; profileFrameIndex: number
  selectedIds: string[]; onSelectMany: (ids: string[]) => void
  onContextMenu?: (event: React.MouseEvent) => void
  onPan: (delta: Point) => void; onZoom: (factor: number, anchor: Point) => void
  onPlace: (point: Point) => void; onCreateDimension: (start: Point, end: Point) => void; onCreateAngularDimension: (vertex: Point, start: Point, end: Point) => void; onCreateDimensionChain: (points: Point[]) => void; onSelect: (id: string | null) => void
  onMoveMany: (ids: string[], delta: Point) => void; onMoveStart: () => void; onMoveEnd: () => void
}

function systemViewHeight(system: RackSystem) {
  return system.typology === 'mezzanine'
    ? system.heightMm + (system.railingHeightMm ?? 1100)
    : system.heightMm
}
function systemProfileDepth(system: RackSystem) {
  // The entity bounds already include overhangs, stair run and upright offsets.
  return system.bounds.height
}
function cantileverPlanOffset(system: RackSystem) {
  if (system.typology !== 'cantilever') return { x: 0, y: 0 }
  return { x: Math.max(70, system.uprightWidthMm) / 2, y: Math.max(70, system.uprightWidthMm) + (system.armLengthMm ?? 1200) }
}
function projectedBounds(entity: Entity, view: View): Rect | null {
  if (entity.type === 'dimension') return view === 'plan' ? dimensionBounds(entity) : null
  if (entity.type === 'angularDimension') return view === 'plan' ? angularDimensionBounds(entity) : null
  if (entity.type === 'dimensionChain') return view === 'plan' ? dimensionChainBounds(entity) : null
  if (entity.type !== 'rackSystem') return view === 'plan' && entity.type !== 'wall' ? entity.bounds : null
  if (view === 'plan') return entity.bounds
  if (view === 'elevation') return { x: entity.bounds.x, y: 0, width: entity.bayCount * entity.bayWidthMm, height: systemViewHeight(entity) }
  return { x: entity.bounds.y, y: 0, width: systemProfileDepth(entity), height: systemViewHeight(entity) }
}
function belongsToProfileFrame(system: RackSystem, part: RackSystem['parts'][number], frameIndex: number) {
  const frame = frameIndex + 1
  const key = part.semanticKey ?? ''
  if (system.typology === 'mezzanine') {
    // Transverse section: end-frame bracing belongs here; longitudinal X-bracing belongs in elevation.
    return part.kind !== 'diagonal' || key.startsWith('mezzanine:end-brace:')
  }
  if (system.typology === 'cantilever') {
    // A cantilever profile is a section through one column station and its arms.
    return key.startsWith(`column:${frame}:`)
  }
  // Include the selected upright frame and equipment in the adjacent bay.
  return key.startsWith(`frame:${frame}:`) || key.startsWith(`bay:${frame}:`)
}
function drawSystem(ctx: CanvasRenderingContext2D, system: RackSystem, point: (p: Point) => Point, selected: boolean, view: View, selectedPartId: string | null, profileFrameIndex: number) {
 const drawOrder = (kind: RackSystem['parts'][number]['kind']) => kind === 'beam' ? 1 : kind === 'connector' ? 2 : kind === 'connectorHook' ? 3 : kind === 'lockingPin' ? 4 : 0
 const color=selected?'#0d9488':'#334155'
 const rect=(x:number,y:number,w:number,h:number,fill=true)=>{const a=point({x,y:y+h}),b=point({x:x+w,y});const left=Math.min(a.x,b.x),top=Math.min(a.y,b.y),width=Math.abs(b.x-a.x),height=Math.abs(b.y-a.y);if(fill){ctx.fillStyle=color;ctx.fillRect(left,top,width,height)}else ctx.strokeRect(left,top,width,height)}
 const line=(x1:number,y1:number,x2:number,y2:number)=>{const a=point({x:x1,y:y1}),b=point({x:x2,y:y2});ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
 const isMezzanine=system.typology==='mezzanine'
 const overallHeight=systemViewHeight(system)
 ctx.save();ctx.strokeStyle=selected?'#0d9488':'#1d4ed8';ctx.lineWidth=1.5;ctx.fillStyle=selected?'rgba(13,148,136,.08)':'rgba(29,78,216,.05)'
 if(view==='plan'){
  const b=system.bounds;const a=point({x:b.x,y:b.y+b.height}),z=point({x:b.x+b.width,y:b.y});ctx.fillRect(a.x,a.y,z.x-a.x,z.y-a.y);ctx.strokeRect(a.x,a.y,z.x-a.x,z.y-a.y)
  for(const p of [...system.parts].sort((a,b)=>drawOrder(a.kind)-drawOrder(b.kind))){
   const offset=cantileverPlanOffset(system);const x=b.x+offset.x+p.x,y=b.y+offset.y+p.y
   if(isMezzanine){
    if(p.kind==='diagonal') continue
    if(p.kind==='horizontal'){
      if(p.semanticKey==='mezzanine:deck'){
       const pa=point({x,y:y+p.depth}),pb=point({x:x+p.width,y})
       ctx.fillStyle='rgba(148,163,184,.10)';ctx.fillRect(pa.x,pa.y,pb.x-pa.x,pb.y-pa.y);ctx.strokeRect(pa.x,pa.y,pb.x-pa.x,pb.y-pa.y)
      } else if(p.semanticKey?.startsWith('mezzanine:joist:')||p.semanticKey?.startsWith('mezzanine:stair:tread:')) rect(x,y,p.width,p.depth,true)
      else rect(x,y,p.width,p.depth,false)
      continue
    }
    if(p.kind==='upright'||p.kind==='basePlate'||p.kind==='anchor'||p.kind==='beam') rect(x,y,p.width,p.depth,p.kind!=='anchor')
    continue
   }
   if(p.kind==='diagonal'&&p.name.startsWith('Diagonal horizontal planta')&&p.axis){ctx.strokeStyle='#64748b';line(b.x+p.axis.start.x,b.y+p.axis.start.y,b.x+p.axis.end.x,b.y+p.axis.end.y);continue}
   if(['upright','cantileverColumn','cantileverArm','basePlate','anchor','protector','beam','horizontal','pallet','connector','connectorHook','lockingPin'].includes(p.kind)){
    if(p.kind==='cantileverArm'){
     const a=point({x,y:y+p.depth}),b=point({x:x+p.width,y})
     ctx.fillStyle=selected?'#0f766e':'#d97706';ctx.strokeStyle=selected?'#115e59':'#92400e';ctx.lineWidth=1.6
     ctx.fillRect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(b.x-a.x),Math.abs(b.y-a.y))
     ctx.strokeRect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(b.x-a.x),Math.abs(b.y-a.y))
     ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()
    }else{
     ctx.fillStyle=p.kind==='pallet'?'rgba(100,116,139,.10)':p.kind==='protector'?'#f59e0b':p.kind==='beam'?'#1d4ed8':p.kind==='horizontal'?'#64748b':color
     rect(x,y,p.width,p.depth,p.kind!=='pallet');if(p.kind==='pallet')rect(x,y,p.width,p.depth,false)
    }
   }
  }
 }else if(view==='elevation'){
  const offset=cantileverPlanOffset(system);const x0=system.bounds.x+offset.x;const top=point({x:x0,y:overallHeight}),bottom=point({x:x0+system.bounds.width,y:0});ctx.fillStyle='rgba(29,78,216,.04)';ctx.fillRect(top.x,top.y,bottom.x-top.x,bottom.y-top.y);ctx.strokeRect(top.x,top.y,bottom.x-top.x,bottom.y-top.y)
  for(const p of [...system.parts].sort((a,b)=>drawOrder(a.kind)-drawOrder(b.kind))){
   const x=x0+p.x
   if(isMezzanine){
    if(p.semanticKey?.startsWith('mezzanine:stair:')) continue
    if(p.kind==='diagonal'&&p.axis){
     if(Math.abs(p.axis.end.x-p.axis.start.x)>1e-6) {ctx.strokeStyle='#64748b';line(x0+p.axis.start.x,p.axis.start.z,x0+p.axis.end.x,p.axis.end.z)}
     continue
    }
    if(p.kind==='upright'||p.kind==='beam'||p.kind==='horizontal'||p.kind==='basePlate'||p.kind==='anchor') rect(x,p.z,p.width,p.height,p.kind!=='horizontal')
    continue
   }
   if(['upright','cantileverColumn','cantileverArm','beam','horizontal','pallet','protector','connector','connectorHook','lockingPin'].includes(p.kind)){ctx.fillStyle=p.kind==='pallet'?'rgba(100,116,139,.22)':p.kind==='protector'?'#f59e0b':p.kind==='horizontal'?'#64748b':color;rect(x,p.z,p.width,p.height,p.kind!=='pallet');if(p.kind==='pallet')rect(x,p.z,p.width,p.height,false)}
  }
 }else{
  const offset=cantileverPlanOffset(system);const x0=system.bounds.y+offset.y;const profileDepth=systemProfileDepth(system);const top=point({x:system.bounds.y,y:overallHeight}),bottom=point({x:system.bounds.y+profileDepth,y:0});ctx.fillStyle='rgba(29,78,216,.04)';ctx.fillRect(top.x,top.y,bottom.x-top.x,bottom.y-top.y);ctx.strokeRect(top.x,top.y,bottom.x-top.x,bottom.y-top.y)
  for(const p of system.parts){
   if(!belongsToProfileFrame(system,p,profileFrameIndex))continue
   const x=x0+p.y
   if(isMezzanine&&p.kind==='beam'&&p.semanticKey?.startsWith('mezzanine:stair:')){
    const a=p.axis?.start,b=p.axis?.end
    if(a&&b){ctx.strokeStyle='#64748b';line(system.bounds.y+a.y,a.z,system.bounds.y+b.y,b.z)}
   } else if(p.kind==='diagonal'){
    const a=p.axis?.start,b=p.axis?.end
    if(a&&b){ctx.strokeStyle='#64748b';line(system.bounds.y+a.y,a.z,system.bounds.y+b.y,b.z)}
   } else if(['upright','cantileverColumn','cantileverArm','basePlate','anchor','horizontal','beam','pallet','connector','connectorHook','lockingPin'].includes(p.kind)){
    ctx.strokeStyle=p.kind==='horizontal'?'#64748b':color
    rect(x,p.z,p.depth,p.height,p.kind!=='horizontal')
   }
  }
 }
 const picked = system.parts.find(p => p.id === selectedPartId)
 if (picked) {
  ctx.save(); ctx.strokeStyle = '#db2777'; ctx.lineWidth = 3; ctx.setLineDash([5,3])
  if (view === 'plan') {
   const offset=cantileverPlanOffset(system)
   if(isMezzanine&&(picked.kind==='horizontal'||picked.kind==='beam'||picked.kind==='upright'||picked.kind==='basePlate'||picked.kind==='anchor')) rect(system.bounds.x+picked.x,system.bounds.y+picked.y,picked.width,picked.depth,false)
   else if(picked.kind==='diagonal'&&picked.name.startsWith('Diagonal horizontal planta')&&picked.axis) line(system.bounds.x+picked.axis.start.x,system.bounds.y+picked.axis.start.y,system.bounds.x+picked.axis.end.x,system.bounds.y+picked.axis.end.y)
   else if(picked.kind!=='diagonal') rect(system.bounds.x+offset.x+picked.x,system.bounds.y+offset.y+picked.y,picked.width,picked.depth,false)
  } else if (view === 'elevation') {
   if(isMezzanine&&picked.kind==='diagonal'&&picked.axis&&Math.abs(picked.axis.end.x-picked.axis.start.x)>1e-6) line(system.bounds.x+picked.axis.start.x,picked.axis.start.z,system.bounds.x+picked.axis.end.x,picked.axis.end.z)
   else if(!picked.semanticKey?.startsWith('mezzanine:stair:')) { const offset=cantileverPlanOffset(system); rect(system.bounds.x+offset.x+picked.x,picked.z,picked.width,picked.height,false) }
  } else if (belongsToProfileFrame(system,picked,profileFrameIndex)) {
   if((picked.kind==='diagonal'||(isMezzanine&&picked.kind==='beam'&&picked.semanticKey?.startsWith('mezzanine:stair:')))&&picked.axis){line(system.bounds.y+picked.axis.start.y,picked.axis.start.z,system.bounds.y+picked.axis.end.y,picked.axis.end.z)}
   else { const offset=cantileverPlanOffset(system); rect(system.bounds.y+offset.y+picked.y,picked.z,picked.depth,picked.height,false) }
  }
  ctx.restore()
 }
 ctx.restore()
}
function hitRackPart(entities:Entity[],point:Point,tolerance:number,view:View,profileFrameIndex:number):{system:RackSystem;partId:string}|undefined {
 for(const entity of [...entities].reverse()) {
  if(entity.type!=='rackSystem') continue
  const isMezzanine=entity.typology==='mezzanine'
  for(const part of [...entity.parts].reverse()) {
   let x=0,y=0,w=0,h=0
   if(view==='plan'){
    if(isMezzanine){
     if(part.kind==='diagonal') continue
     if(!['upright','basePlate','anchor','beam','horizontal'].includes(part.kind))continue
     const offset=cantileverPlanOffset(entity);x=entity.bounds.x+offset.x+part.x;y=entity.bounds.y+offset.y+part.y;w=part.width;h=part.depth
    } else {
     if(part.kind==='diagonal'&&part.name.startsWith('Diagonal horizontal planta')&&part.axis){const start={x:entity.bounds.x+part.axis.start.x,y:entity.bounds.y+part.axis.start.y};const end={x:entity.bounds.x+part.axis.end.x,y:entity.bounds.y+part.axis.end.y};if(distanceToSegment(point,start,end)<=tolerance)return {system:entity,partId:part.id};continue}
     if(part.kind==='diagonal')continue
     const offset=cantileverPlanOffset(entity);x=entity.bounds.x+offset.x+part.x;y=entity.bounds.y+offset.y+part.y;w=part.width;h=part.depth
    }
   } else if(view==='elevation'){
    if(isMezzanine){
     if(part.semanticKey?.startsWith('mezzanine:stair:'))continue
     if(part.kind==='diagonal'&&part.axis){if(Math.abs(part.axis.end.x-part.axis.start.x)>1e-6){const start={x:entity.bounds.x+part.axis.start.x,y:part.axis.start.z};const end={x:entity.bounds.x+part.axis.end.x,y:part.axis.end.z};if(distanceToSegment(point,start,end)<=tolerance)return {system:entity,partId:part.id}}continue}
     if(!['upright','beam','horizontal','basePlate','anchor'].includes(part.kind))continue
    } else if(!['upright','cantileverColumn','cantileverArm','beam','horizontal','pallet','protector','connector','connectorHook','lockingPin'].includes(part.kind))continue
    const offset=cantileverPlanOffset(entity);x=entity.bounds.x+offset.x+part.x;y=part.z;w=part.width;h=part.height
   } else {
    if(!belongsToProfileFrame(entity,part,profileFrameIndex))continue
    if(part.kind==='diagonal'||(isMezzanine&&part.kind==='beam'&&part.semanticKey?.startsWith('mezzanine:stair:'))){
     const a=part.axis?.start,b=part.axis?.end
     if(a&&b){const start={x:entity.bounds.y+a.y,y:a.z};const end={x:entity.bounds.y+b.y,y:b.z};if(distanceToSegment(point,start,end)<=tolerance)return {system:entity,partId:part.id}}
     continue
    }
    if(!['upright','cantileverColumn','cantileverArm','basePlate','anchor','horizontal','beam','pallet','connector','connectorHook','lockingPin'].includes(part.kind))continue
    const offset=cantileverPlanOffset(entity);x=entity.bounds.y+offset.y+part.y;y=part.z;w=part.depth;h=part.height
   }
   if(point.x>=x-tolerance&&point.x<=x+w+tolerance&&point.y>=y-tolerance&&point.y<=y+h+tolerance) return {system:entity,partId:part.id}
  }
 }
 return undefined
}
function drawDimension(ctx: CanvasRenderingContext2D, dimension: Dimension, point: (p: Point) => Point, selected: boolean) {
  const length = dimensionLength(dimension)
  if (length < 0.001) return
  const a = point(dimension.start), b = point(dimension.end)
  const offsetPoints = dimensionOffsetPoints(dimension)
  const da = point(offsetPoints.start), db = point(offsetPoints.end)
  ctx.save()
  ctx.strokeStyle = selected ? '#0d9488' : '#b45309'
  ctx.fillStyle = selected ? '#0d9488' : '#92400e'
  ctx.lineWidth = 1.3
  ctx.setLineDash([])
  const line = (p: Point, q: Point) => { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke() }
  line(a, da); line(b, db); line(da, db)
  const arrow = (tip: Point, toward: Point) => {
    const vx = toward.x - tip.x, vy = toward.y - tip.y, size = 7
    const n = Math.hypot(vx, vy) || 1, ux = vx / n, uy = vy / n
    const px = -uy, py = ux
    line(tip, { x: tip.x + ux * size + px * size * .45, y: tip.y + uy * size + py * size * .45 })
    line(tip, { x: tip.x + ux * size - px * size * .45, y: tip.y + uy * size - py * size * .45 })
  }
  arrow(da, db); arrow(db, da)
  const label = dimensionLabel(dimension)
  ctx.font = '11px sans-serif'
  const mid = { x: (da.x + db.x) / 2, y: (da.y + db.y) / 2 }
  const width = ctx.measureText(label).width
  ctx.fillStyle = '#fff'
  ctx.fillRect(mid.x - width / 2 - 3, mid.y - 15, width + 6, 14)
  ctx.fillStyle = selected ? '#0d9488' : '#92400e'
  ctx.textAlign = 'center'
  ctx.fillText(label, mid.x, mid.y - 4)
  ctx.restore()
}

function drawAngularDimension(ctx: CanvasRenderingContext2D, dimension: AngularDimension, point: (p: Point) => Point, selected: boolean) {
  const arc = angularDimensionArcPoints(dimension, 32).map(point)
  const vertex = point(dimension.vertex), start = point(dimension.start), end = point(dimension.end)
  ctx.save()
  ctx.strokeStyle = selected ? '#0d9488' : '#b45309'
  ctx.fillStyle = selected ? '#0d9488' : '#92400e'
  ctx.lineWidth = 1.3
  const line = (a: Point, b: Point) => { ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke() }
  line(vertex,start); line(vertex,end)
  ctx.beginPath(); arc.forEach((p,index)=>index===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.stroke()
  const middle = arc[Math.floor(arc.length/2)]
  const label = angularDimensionLabel(dimension)
  ctx.font = '11px sans-serif'; ctx.textAlign = 'center'
  const width = ctx.measureText(label).width
  ctx.fillStyle = '#fff'; ctx.fillRect(middle.x-width/2-3,middle.y-15,width+6,14)
  ctx.fillStyle = selected ? '#0d9488' : '#92400e'; ctx.fillText(label,middle.x,middle.y-4)
  ctx.restore()
}

function drawDimensionChain(ctx: CanvasRenderingContext2D, chain: DimensionChain, point: (p: Point) => Point, selected: boolean) {
  for (const segment of dimensionChainSegments(chain)) drawDimension(ctx, segment, point, selected)
}

function distanceToSegment(p:Point,a:Point,b:Point) {
 const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy
 const t=len?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)):0
 return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy))
}
function hitTest(entities: Entity[], point: Point, tolerance: number, view: View): Entity | undefined {
  return [...entities].reverse().find(entity => {
    if (entity.type === 'wall') {
      const dx = entity.end.x - entity.start.x, dy = entity.end.y - entity.start.y
      const length2 = dx * dx + dy * dy
      const t = length2 ? Math.max(0, Math.min(1, ((point.x - entity.start.x) * dx + (point.y - entity.start.y) * dy) / length2)) : 0
      return Math.hypot(point.x - (entity.start.x + t * dx), point.y - (entity.start.y + t * dy)) <= Math.max(tolerance, entity.thickness / 2)
    }
    const b = projectedBounds(entity, view)
    return !!b && point.x >= b.x - tolerance && point.x <= b.x + b.width + tolerance && point.y >= b.y - tolerance && point.y <= b.y + b.height + tolerance
  })
}

export default function Canvas({ entities, layers, scale, origin, tool, selectedId, selectedPartId, view, profileFrameIndex, selectedIds, onSelectMany, onPlace, onCreateDimension, onCreateAngularDimension, onCreateDimensionChain, onSelect, onSelectPart, onMoveMany, onMoveStart, onMoveEnd, onPan, onZoom, onContextMenu, underlay }: Props & { underlay?: { img: HTMLCanvasElement; width: number; height: number } | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ ids: string[]; last: Point } | null>(null)
  const pan = useRef<{ last: Point } | null>(null)
  const touches = useRef(new Map<number, Point>())
  const pinch = useRef(0)
  const [dimensionStart, setDimensionStart] = useState<Point | null>(null)
  const [angularPoints, setAngularPoints] = useState<Point[]>([])
  const [chainPoints, setChainPoints] = useState<Point[]>([])
  const [measureStart, setMeasureStart] = useState<Point | null>(null)
  const [measureEnd, setMeasureEnd] = useState<Point | null>(null)
  const [measureResult, setMeasureResult] = useState<MeasurementResult | null>(null)
  const [snapMode] = useState<SnapMode>('grid')
  const visibleEntities = entities.filter(entity => layers.find(layer => layer.id === entity.layerId)?.visible !== false).sort((a,b) => layers.findIndex(layer => layer.id === b.layerId) - layers.findIndex(layer => layer.id === a.layerId))
  const isLayerLocked = (entity: Entity) => layers.find(layer => layer.id === entity.layerId)?.locked === true

  useEffect(() => { setDimensionStart(null); setAngularPoints([]); setChainPoints([]); setMeasureStart(null); setMeasureEnd(null); setMeasureResult(null) }, [tool, view])

  useEffect(() => {
    const finish = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setChainPoints([]); setAngularPoints([]); setDimensionStart(null) }
      if (tool === 'dimensionChain' && event.key === 'Enter' && chainPoints.length >= 2) { event.preventDefault(); onCreateDimensionChain(chainPoints); setChainPoints([]) }
    }
    window.addEventListener('keydown', finish)
    return () => window.removeEventListener('keydown', finish)
  }, [tool, chainPoints, onCreateDimensionChain])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(rect.width * ratio))
      canvas.height = Math.max(1, Math.round(rect.height * ratio))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, rect.width, rect.height)
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, rect.width, rect.height)
      const drawUnderlay = () => { if (underlay && view === 'plan') { ctx.globalAlpha = .45; ctx.drawImage(underlay.img, -origin.x * scale, rect.height - (underlay.height - origin.y) * scale, underlay.width * scale, underlay.height * scale); ctx.globalAlpha = 1 } }
      const step = 1000 * scale
      if (step > 5) {
        const ox = ((-origin.x * scale) % step + step) % step
        const oy = ((origin.y * scale) % step + step) % step
        ctx.strokeStyle = '#edf1f5'; ctx.lineWidth = 1
        for (let x = ox; x < rect.width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, rect.height); ctx.stroke() }
        for (let y = rect.height - oy; y > 0; y -= step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(rect.width, y); ctx.stroke() }
      }
      const point = (p: Point) => worldToScreen(p, { origin, scale }, rect.height)
      drawUnderlay()
      for (const entity of visibleEntities) {
        const selected = entity.id === selectedId || selectedIds.includes(entity.id)
        if (entity.type === 'dimension') { if (view === 'plan') drawDimension(ctx, entity, point, selected); continue }
        if (entity.type === 'angularDimension') { if (view === 'plan') drawAngularDimension(ctx, entity, point, selected); continue }
        if (entity.type === 'dimensionChain') { if (view === 'plan') drawDimensionChain(ctx, entity, point, selected); continue }
        if (entity.type === 'rackSystem') { const b=projectedBounds(entity,view); if(b){drawSystem(ctx,entity,point,selected,view,selectedPartId,profileFrameIndex);const p=point({x:b.x,y:b.y+b.height});ctx.fillStyle='#334155';ctx.font='11px sans-serif';ctx.fillText(entity.name,p.x+4,p.y-5)} continue }
        if (view !== 'plan') continue
        if (entity.type === 'wall') {
          const a = point(entity.start), b = point(entity.end)
          ctx.strokeStyle = selected ? '#0d9488' : '#334155'; ctx.lineWidth = Math.max(2, entity.thickness * scale)
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
          if (selected) { ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.strokeStyle = '#0d9488'; ctx.stroke(); ctx.setLineDash([]) }
        } else {
          const topLeft = point({ x: entity.bounds.x, y: entity.bounds.y + entity.bounds.height })
          const width = entity.bounds.width * scale, height = entity.bounds.height * scale
          if (entity.type === 'column') { ctx.fillStyle = selected ? '#0d9488' : '#475569'; ctx.fillRect(topLeft.x, topLeft.y, width, height) }
          if (entity.type === 'rackFrame') {
            ctx.strokeStyle = selected ? '#0d9488' : '#1e40af'; ctx.lineWidth = 2; ctx.strokeRect(topLeft.x, topLeft.y, width, height)
            const post = Math.max(5, entity.uprightWidthMm * scale)
            ctx.fillStyle = selected ? '#0d9488' : '#334155'; ctx.fillRect(topLeft.x, topLeft.y, post, height); ctx.fillRect(topLeft.x + width - post, topLeft.y, post, height)
            const clear = width - 2 * post; const panels = Math.max(1, Math.floor(entity.bracePanels))
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = Math.max(1, 35 * scale)
            for (let i = 0; i < panels; i++) { const x1 = topLeft.x + post + clear * i / panels; const x2 = topLeft.x + post + clear * (i + 1) / panels; ctx.beginPath(); ctx.moveTo(x1, i % 2 === 0 ? topLeft.y + height : topLeft.y); ctx.lineTo(x2, i % 2 === 0 ? topLeft.y : topLeft.y + height); ctx.stroke() }
            for (let level = 1; level < entity.levels; level++) { const y = topLeft.y + height * level / entity.levels; ctx.strokeStyle = '#0f766e'; ctx.lineWidth = Math.max(2, 45 * scale); ctx.beginPath(); ctx.moveTo(topLeft.x + post, y); ctx.lineTo(topLeft.x + width - post, y); ctx.stroke() }
          }
          if (entity.type === 'rackComponent') {
            ctx.save()
            ctx.strokeStyle = selected ? '#0d9488' : '#475569'
            ctx.fillStyle = selected ? 'rgba(13,148,136,.24)' : 'rgba(71,85,105,.18)'
            ctx.lineWidth = Math.max(1, entity.thicknessMm * scale)
            if (entity.componentKind === 'diagonal') {
              ctx.beginPath(); ctx.moveTo(topLeft.x, topLeft.y + height); ctx.lineTo(topLeft.x + width, topLeft.y); ctx.stroke()
            } else if (entity.componentKind === 'anchor') {
              const radius = Math.max(3, Math.min(width, height) / 2)
              ctx.beginPath(); ctx.arc(topLeft.x + width / 2, topLeft.y + height / 2, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
            } else {
              ctx.fillRect(topLeft.x, topLeft.y, width, height)
              ctx.strokeRect(topLeft.x, topLeft.y, width, height)
              if (entity.componentKind === 'basePlate') {
                ctx.beginPath(); ctx.moveTo(topLeft.x + width * .25, topLeft.y + height * .25); ctx.lineTo(topLeft.x + width * .75, topLeft.y + height * .75); ctx.moveTo(topLeft.x + width * .75, topLeft.y + height * .25); ctx.lineTo(topLeft.x + width * .25, topLeft.y + height * .75); ctx.stroke()
              }
            }
            ctx.restore()
          }
          if (entity.type === 'rackBay') {
            ctx.strokeStyle = selected ? '#0d9488' : '#1d4ed8'; ctx.lineWidth = 2; ctx.strokeRect(topLeft.x, topLeft.y, width, height)
            const post = Math.max(5, 70 * scale)
            ctx.fillStyle = selected ? '#0d9488' : '#1e40af'
            for (const px of [topLeft.x, topLeft.x + width - post]) for (const py of [topLeft.y, topLeft.y + height - post]) ctx.fillRect(px, py, post, post)
            const palletW = Math.min(1200, entity.bounds.width / Math.max(1, entity.palletsPerLevel)) * scale
            const palletD = Math.min(entity.palletDepthMm, entity.bounds.height - 100) * scale
            const gap = Math.max(0, (width - palletW * entity.palletsPerLevel) / (entity.palletsPerLevel + 1))
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1
            for (let i = 0; i < entity.palletsPerLevel; i++) { const px = topLeft.x + gap * (i + 1) + palletW * i; ctx.strokeRect(px, topLeft.y + (height - palletD) / 2, palletW, palletD) }
          }
          if (entity.type === 'door') { ctx.strokeStyle = selected ? '#0d9488' : '#0f766e'; ctx.lineWidth = 3; ctx.strokeRect(topLeft.x, topLeft.y, width, height); ctx.beginPath(); ctx.moveTo(topLeft.x, topLeft.y + height); ctx.lineTo(topLeft.x + width, topLeft.y); ctx.stroke() }
          if (entity.type === 'zone') { ctx.fillStyle = selected ? 'rgba(13,148,136,.18)' : 'rgba(14,165,233,.12)'; ctx.fillRect(topLeft.x, topLeft.y, width, height); ctx.strokeStyle = selected ? '#0d9488' : '#0284c7'; ctx.setLineDash([6, 4]); ctx.strokeRect(topLeft.x, topLeft.y, width, height); ctx.setLineDash([]); ctx.fillStyle = '#075985'; ctx.font = '12px sans-serif'; ctx.fillText(entity.purpose, topLeft.x + 5, topLeft.y + 16) }
          if (selected) { ctx.strokeStyle = '#0d9488'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.strokeRect(topLeft.x - 4, topLeft.y - 4, width + 8, height + 8); ctx.setLineDash([]) }
          ctx.fillStyle = '#334155'; ctx.font = '10px sans-serif'; ctx.fillText(entity.name, topLeft.x + 3, topLeft.y + height + 12)
        }
      }
      if (chainPoints.length > 1) { ctx.save(); ctx.strokeStyle = '#b45309'; ctx.setLineDash([5,4]); ctx.beginPath(); chainPoints.map(point).forEach((p,index)=>index===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.stroke(); ctx.restore() }
      for (const pending of [...angularPoints, ...chainPoints, ...(dimensionStart ? [dimensionStart] : [])]) { const marker = point(pending); ctx.strokeStyle = '#b45309'; ctx.fillStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(marker.x, marker.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke() }
      // Draw measurement
      if (measureStart) {
        const startScreen = point(measureStart)
        ctx.save()
        ctx.strokeStyle = '#7c3aed'
        ctx.fillStyle = '#7c3aed'
        ctx.lineWidth = 2
        ctx.setLineDash([8, 4])
        ctx.beginPath()
        ctx.arc(startScreen.x, startScreen.y, 6, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        if (measureEnd && measureResult) {
          const endScreen = point(measureEnd)
          ctx.beginPath()
          ctx.moveTo(startScreen.x, startScreen.y)
          ctx.lineTo(endScreen.x, endScreen.y)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.arc(endScreen.x, endScreen.y, 6, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          // Draw measurement label
          const midX = (startScreen.x + endScreen.x) / 2
          const midY = (startScreen.y + endScreen.y) / 2
          const label = formatMeasurement(measureResult)
          ctx.font = 'bold 12px sans-serif'
          const textWidth = ctx.measureText(label).width
          ctx.fillStyle = '#fff'
          ctx.fillRect(midX - textWidth / 2 - 4, midY - 20, textWidth + 8, 18)
          ctx.fillStyle = '#7c3aed'
          ctx.textAlign = 'center'
          ctx.fillText(label, midX, midY - 7)
        }
        ctx.restore()
      }
      const zero = point({ x: 0, y: 0 }); ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(zero.x - 8, zero.y); ctx.lineTo(zero.x + 8, zero.y); ctx.moveTo(zero.x, zero.y - 8); ctx.lineTo(zero.x, zero.y + 8); ctx.stroke()
    }
    draw()
    const observer = new ResizeObserver(draw); observer.observe(canvas)
    return () => observer.disconnect()
  }, [underlay, visibleEntities, scale, origin, selectedId, selectedIds, selectedPartId, view, profileFrameIndex, dimensionStart, angularPoints, chainPoints, measureStart, measureEnd, measureResult])

  function worldPoint(event: MouseEvent<HTMLCanvasElement> | PointerEvent<HTMLCanvasElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect()
    return screenToWorld({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, { origin, scale }, bounds.height)
  }
  function place(event: MouseEvent<HTMLCanvasElement>) {
    if (tool !== 'select' && tool !== 'dimension' && tool !== 'angularDimension' && tool !== 'dimensionChain' && view === 'plan') onPlace(worldPoint(event))
  }
  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === 'touch') {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (touches.current.size > 1) { if (drag.current) onMoveEnd(); drag.current = null; pan.current = null; pinch.current = 0; return }
    }
    if (event.button === 1 || event.button === 2 || (event.button === 0 && event.shiftKey)) { pan.current = { last: { x: event.clientX, y: event.clientY } }; event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault(); return }
    if (tool === 'measure' && view === 'plan') {
      let point = worldPoint(event)
      // Apply snap
      const snapResult = findSnapPoint(point, visibleEntities.map(e => e.type === 'wall' ? { type: e.type, start: e.start, end: e.end } : { type: e.type, bounds: 'bounds' in e ? e.bounds : undefined }), snapMode, 100 / scale)
      point = snapResult.point
      if (!measureStart) { setMeasureStart(point); setMeasureEnd(null); setMeasureResult(null) }
      else {
        const result = measureDistance(measureStart, point)
        setMeasureEnd(point)
        setMeasureResult(result)
        setMeasureStart(null)
      }
      return
    }
    if ((tool === 'dimension' || tool === 'angularDimension' || tool === 'dimensionChain') && view === 'plan') {
      if (layers.find(layer => layer.id === 'annotations')?.locked || layers.find(layer => layer.id === 'annotations')?.visible === false) return
      const point = worldPoint(event)
      if (tool === 'dimension') {
        if (!dimensionStart) setDimensionStart(point)
        else { onCreateDimension(dimensionStart, point); setDimensionStart(null) }
      } else if (tool === 'angularDimension') {
        const next = [...angularPoints, point]
        if (next.length === 3) { onCreateAngularDimension(next[1], next[0], next[2]); setAngularPoints([]) }
        else setAngularPoints(next)
      } else setChainPoints(current => [...current, point])
      return
    }
    if (tool !== 'select') return
    const point = worldPoint(event)
    const part = hitRackPart(visibleEntities, point, Math.max(80, 8 / scale), view, profileFrameIndex)
    const found = hitTest(visibleEntities, point, 120 / scale, view)
    if (event.ctrlKey || event.metaKey) {
      const targetId = part?.system.id ?? found?.id
      if (targetId) onSelectMany(selectedIds.includes(targetId) ? selectedIds.filter(id => id !== targetId) : [...selectedIds, targetId])
      return
    }
    if (part) { onSelect(part.system.id); onSelectPart(part.partId); drag.current = null; return }
    onSelectPart(null)
    onSelect(found?.id ?? null)
    if (found && view === 'plan' && !isLayerLocked(found)) { onMoveStart(); drag.current = { ids: selectedIds.includes(found.id) && selectedIds.length > 1 ? selectedIds.filter(id => visibleEntities.some(entity => entity.id === id && !isLayerLocked(entity))) : [found.id], last: point }; event.currentTarget.setPointerCapture(event.pointerId) }
  }
  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerType === 'touch' && touches.current.has(event.pointerId)) {
      const previous = touches.current.get(event.pointerId)!
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()], distance = Math.hypot(a.x - b.x, a.y - b.y), box = event.currentTarget.getBoundingClientRect()
        if (pinch.current && distance) onZoom(distance / pinch.current, { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top })
        pinch.current = distance
        return
      }
      if (tool === 'select' && !drag.current && !pan.current) pan.current = { last: previous }
    }
    if (pan.current) { const next={x:event.clientX,y:event.clientY}; onPan({x:next.x-pan.current.last.x,y:next.y-pan.current.last.y}); pan.current.last=next; return }
    if (!drag.current) return
    const point = worldPoint(event)
    const delta = { x: point.x - drag.current.last.x, y: point.y - drag.current.last.y }
    if (Math.abs(delta.x) + Math.abs(delta.y) > 0) { onMoveMany(drag.current.ids, delta); drag.current.last = point }
  }
  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    touches.current.delete(event.pointerId)
    pinch.current = 0
    if (drag.current) onMoveEnd()
    drag.current = null
    pan.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return <canvas ref={ref} className={`drawing-canvas ${tool === 'select' ? 'cursor-default' : ''}`} onContextMenu={onContextMenu ?? (event=>event.preventDefault())} onWheel={event=>{event.preventDefault();const b=event.currentTarget.getBoundingClientRect();onZoom(event.deltaY<0?1.12:1/1.12,{x:event.clientX-b.left,y:event.clientY-b.top})}} onDoubleClick={place} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} aria-label="Lienzo CAD; doble clic para insertar y arrastrar para mover elementos" />
}

import { useMemo, useState } from 'react'
import type { AngularDimension, Dimension, DimensionChain, Entity, RackSystem } from '../domain/model'
import { angularDimensionArcPoints, angularDimensionBounds, angularDimensionLabel, dimensionBounds, dimensionChainBounds, dimensionChainSegments, dimensionLabel, dimensionOffsetPoints } from '../domain/dimensions'

type View = 'plan' | 'elevation' | 'profile'
type Props = { entities: Entity[]; projectName: string }
type Box = { x: number; y: number; width: number; height: number }
const paper: Record<string,{w:number;h:number}> = { A1:{w:841,h:594}, A2:{w:594,h:420}, A3:{w:420,h:297}, A4:{w:297,h:210} }

function entityBox(entity: Entity, view: View): Box | null {
  if (entity.type === 'dimension') return view === 'plan' ? dimensionBounds(entity) : null
  if (entity.type === 'angularDimension') return view === 'plan' ? angularDimensionBounds(entity) : null
  if (entity.type === 'dimensionChain') return view === 'plan' ? dimensionChainBounds(entity) : null
  if (entity.type === 'wall') return view === 'plan' ? {x:Math.min(entity.start.x,entity.end.x),y:Math.min(entity.start.y,entity.end.y),width:Math.max(1,Math.abs(entity.end.x-entity.start.x)),height:Math.max(1,Math.abs(entity.end.y-entity.start.y))} : null
  if (entity.type === 'rackSystem') {
    if(view==='plan') return entity.bounds
    if(view==='elevation') return {x:entity.bounds.x,y:0,width:entity.bayCount*entity.bayWidthMm,height:entity.heightMm}
    return {x:entity.bounds.y,y:0,width:entity.depthMm,height:entity.heightMm}
  }
  return view==='plan' ? entity.bounds : null
}
function Viewport({entities,view,scaleDenominator,title}:{entities:Entity[];view:View;scaleDenominator:number;title:string}) {
  const bounds = useMemo(() => {
    const boxes=entities.map(e=>entityBox(e,view)).filter((b):b is Box=>!!b)
    if(!boxes.length) return {x:0,y:0,width:5000,height:3000}
    const minX=Math.min(...boxes.map(b=>b.x)),minY=Math.min(...boxes.map(b=>b.y))
    const maxX=Math.max(...boxes.map(b=>b.x+b.width)),maxY=Math.max(...boxes.map(b=>b.y+b.height))
    return {x:minX-300,y:minY-300,width:Math.max(1000,maxX-minX+600),height:Math.max(1000,maxY-minY+600)}
  },[entities,view])
  const width=150, height=82
  const worldW=width*scaleDenominator, worldH=height*scaleDenominator
  const centerX=bounds.x+bounds.width/2, centerY=bounds.y+bounds.height/2
  const vbX=centerX-worldW/2, vbY=-(centerY+worldH/2)
  const rect=(x:number,y:number,w:number,h:number,key:string,fill='none')=><rect key={key} x={x} y={y} width={Math.max(1,w)} height={Math.max(1,h)} fill={fill} stroke="#263445" strokeWidth={Math.max(8,scaleDenominator*0.012)}/>
  const dimension=(item:Dimension) => {
    const offset=dimensionOffsetPoints(item)
    const mid={x:(offset.start.x+offset.end.x)/2,y:(offset.start.y+offset.end.y)/2}
    return <g key={item.id} stroke="#b45309" fill="none" strokeWidth={Math.max(8,scaleDenominator*0.012)}>
      <line x1={item.start.x} y1={item.start.y} x2={offset.start.x} y2={offset.start.y}/>
      <line x1={item.end.x} y1={item.end.y} x2={offset.end.x} y2={offset.end.y}/>
      <line x1={offset.start.x} y1={offset.start.y} x2={offset.end.x} y2={offset.end.y}/>
      <g transform={`translate(${mid.x} ${mid.y}) scale(1,-1)`} stroke="none" fill="#92400e">
        <text textAnchor="middle" fontSize={Math.max(90,scaleDenominator*0.13)} y="-20">{dimensionLabel(item)}</text>
      </g>
    </g>
  }
  const angular=(item:AngularDimension) => {
    const arc=angularDimensionArcPoints(item,32)
    const middle=arc[Math.floor(arc.length/2)]
    const label=angularDimensionLabel(item)
    return <g key={item.id} stroke="#b45309" fill="none" strokeWidth={Math.max(8,scaleDenominator*0.012)}>
      <line x1={item.vertex.x} y1={item.vertex.y} x2={item.start.x} y2={item.start.y}/>
      <line x1={item.vertex.x} y1={item.vertex.y} x2={item.end.x} y2={item.end.y}/>
      <polyline points={arc.map(point=>`${point.x},${point.y}`).join(' ')}/>
      <g transform={`translate(${middle.x} ${middle.y}) scale(1,-1)`} stroke="none" fill="#92400e">
        <text textAnchor="middle" fontSize={Math.max(90,scaleDenominator*0.13)} y="-20">{label}</text>
      </g>
    </g>
  }
  const chain=(item:DimensionChain) => <g key={item.id}>{dimensionChainSegments(item).map(segment=>dimension(segment))}</g>
  const rack=(system:RackSystem) => {
    const x0=view==='profile'?system.bounds.y:system.bounds.x
      const frame=view==='plan'
      ? rect(system.bounds.x,system.bounds.y,system.bounds.width,system.bounds.height,system.id,'#f8fafc')
      : rect(x0,0,view==='elevation'?system.bayCount*system.bayWidthMm:system.depthMm,system.heightMm,system.id,'#f8fafc')
    const parts=system.parts.map(p=>{
      if(view==='plan'){
        if(!['upright','basePlate','anchor','protector','beam','pallet','horizontal'].includes(p.kind)) return null
        return rect(system.bounds.x+p.x,system.bounds.y+p.y,p.width,p.depth,p.id,p.kind==='pallet'?'#e2e8f0':p.kind==='protector'?'#fef3c7':'#64748b')
      }
      if(view==='elevation'){
        if(!['upright','beam','pallet','protector'].includes(p.kind)) return null
        return rect(system.bounds.x+p.x,p.z,p.width,p.height,p.id,p.kind==='pallet'?'#e2e8f0':'#64748b')
      }
      if(p.x>0||!['upright','basePlate','anchor','diagonal','horizontal'].includes(p.kind)) return null
      if(p.kind==='diagonal') { const a=p.axis?.start,b=p.axis?.end; return <line key={p.id} x1={system.bounds.y+(a?.y??p.y)} y1={a?.z??p.z} x2={system.bounds.y+(b?.y??p.y+p.depth)} y2={b?.z??p.z+p.height} stroke="#64748b" strokeWidth={Math.max(8,scaleDenominator*0.012)}/> }
      return rect(system.bounds.y+p.y,p.z,p.depth,p.height,p.id,'#64748b')
    })
    return <g key={system.id}>{frame}{parts}</g>
  }
  return <section className="sheet-viewport">
    <div className="sheet-viewport-heading">{title}<span>ESC. 1:{scaleDenominator}</span></div>
    <svg viewBox={`${vbX} ${vbY} ${worldW} ${worldH}`} role="img" aria-label={title} preserveAspectRatio="xMidYMid meet">
      <g transform="scale(1,-1)">
        {entities.map(entity=>{
          if(entity.type==='dimension') return view==='plan' ? dimension(entity) : null
          if(entity.type==='angularDimension') return view==='plan' ? angular(entity) : null
          if(entity.type==='dimensionChain') return view==='plan' ? chain(entity) : null
          if(entity.type==='rackSystem') return rack(entity)
          if(view!=='plan') return null
          if(entity.type==='wall') return <line key={entity.id} x1={entity.start.x} y1={entity.start.y} x2={entity.end.x} y2={entity.end.y} stroke="#263445" strokeWidth={Math.max(80,entity.thickness)}/>
          if(entity.type==='zone') return <g key={entity.id}>{rect(entity.bounds.x,entity.bounds.y,entity.bounds.width,entity.bounds.height,entity.id,'#e0f2fe')}</g>
          return rect(entity.bounds.x,entity.bounds.y,entity.bounds.width,entity.bounds.height,entity.id,entity.type==='column'?'#475569':'#cbd5e1')
        })}
      </g>
    </svg>
  </section>
}

export default function SheetLayout({entities,projectName}:Props) {
  const [size,setSize]=useState<keyof typeof paper>('A3')
  const [orientation,setOrientation]=useState<'landscape'|'portrait'>('landscape')
  const [title,setTitle]=useState('Plano de distribución')
  const [client,setClient]=useState('')
  const [number,setNumber]=useState('RES-001')
  const [revision,setRevision]=useState('00')
  const [planScale,setPlanScale]=useState(100)
  const [elevationScale,setElevationScale]=useState(100)
  const [profileScale,setProfileScale]=useState(50)
  const dims=paper[size]
  const pageW=orientation==='landscape'?dims.w:dims.h
  const pageH=orientation==='landscape'?dims.h:dims.w
  const format=(value:number)=>value.toLocaleString('es-ES')
  return <section className="layout-workspace"><style>{`@page { size: ${size} ${orientation}; margin: 0; }`}</style>
    <div className="layout-toolbar">
      <div><b>ESPACIO DE PRESENTACIÓN</b><small>La lámina es independiente del zoom y del encuadre del modelo.</small></div>
      <label>Formato<select value={size} onChange={e=>setSize(e.target.value as keyof typeof paper)}>{Object.keys(paper).map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Orientación<select value={orientation} onChange={e=>setOrientation(e.target.value as typeof orientation)}><option value="landscape">Horizontal</option><option value="portrait">Vertical</option></select></label>
      <button className="btn" onClick={()=>window.print()}>Imprimir / Guardar PDF</button>
    </div>
    <div className="layout-scale-controls">
      <label>Escala planta<select value={planScale} onChange={e=>setPlanScale(Number(e.target.value))}>{[20,25,50,100,200].map(v=><option key={v} value={v}>1:{v}</option>)}</select></label>
      <label>Escala alzado<select value={elevationScale} onChange={e=>setElevationScale(Number(e.target.value))}>{[20,25,50,100,200].map(v=><option key={v} value={v}>1:{v}</option>)}</select></label>
      <label>Escala perfil<select value={profileScale} onChange={e=>setProfileScale(Number(e.target.value))}>{[20,25,50,100,200].map(v=><option key={v} value={v}>1:{v}</option>)}</select></label>
      <span>Escalas nominales sobre papel · unidades del modelo: mm</span>
    </div>
    <div className="sheet-scroll">
      <article className={`technical-sheet ${orientation}`} style={{width:`${pageW}mm`,minHeight:`${pageH}mm`,aspectRatio:`${pageW}/${pageH}`}}>
        <div className="sheet-border">
          <div className="sheet-caption"><b>RACK ENGINEERING STUDIO</b><span>{projectName}</span></div>
          <div className="sheet-view-grid">
            <Viewport entities={entities} view="plan" scaleDenominator={planScale} title="01 · PLANTA"/>
            <Viewport entities={entities} view="elevation" scaleDenominator={elevationScale} title="02 · ALZADO FRONTAL"/>
            <Viewport entities={entities} view="profile" scaleDenominator={profileScale} title="03 · PERFIL LATERAL"/>
          </div>
          <footer className="sheet-titleblock">
            <div className="sheet-brand">RES <small>RACK ENGINEERING STUDIO</small></div>
            <div className="sheet-main-title"><small>TÍTULO DEL PLANO</small><strong>{title || '—'}</strong></div>
            <div><small>CLIENTE</small><b>{client || '—'}</b></div>
            <div><small>PROYECTO</small><b>{projectName}</b></div>
            <div><small>N.º PLANO</small><b>{number}</b></div>
            <div><small>REVISIÓN</small><b>{revision}</b></div>
            <div><small>FECHA</small><b>{new Date().toLocaleDateString('es-ES')}</b></div>
            <div><small>UNIDADES</small><b>mm</b></div>
            <div><small>ESTADO</small><b>DISEÑO PRELIMINAR</b></div>
          </footer>
          <div className="sheet-disclaimer">Representación geométrica preliminar. No constituye cálculo estructural, validación normativa ni plano de fabricación.</div>
        </div>
      </article>
    </div>
    <div className="layout-metadata">
      <label>Título del plano<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Cliente<input value={client} onChange={e=>setClient(e.target.value)}/></label>
      <label>Número de plano<input value={number} onChange={e=>setNumber(e.target.value)}/></label>
      <label>Revisión<input value={revision} onChange={e=>setRevision(e.target.value)}/></label>
      <span>{format(pageW)} × {format(pageH)} mm · {size} · {orientation==='landscape'?'Horizontal':'Vertical'}</span>
    </div>
  </section>
}

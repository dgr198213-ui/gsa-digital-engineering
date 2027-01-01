import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Canvas, { type Tool, type View } from '../cad2d/Canvas'
import SheetLayout from './SheetLayout'
import Rack3DView from './Rack3DView'
// Three.js is heavy: load the full-installation twin scene on demand so it
// stays out of the initial bundle and only downloads when the user opens it.
const Installation3DView = lazy(() => import('./Installation3DView'))
import { createProject, type AngularDimension, type DimensionChain, type Entity, type Point, type Project, type RackSystem, type RackPartSectionProfile, type RackPartOverride, type Layer } from '../domain/model'
import { getOrphanedRackOverrideKeys, regenerateRackSystem } from '../domain/rackSystem'
import { screenToWorld } from '../geometry/transform'
import { createSectionContours } from '../geometry/sectionProfiles'
import { angularDimensionBounds, angularDimensionSweep, dimensionBounds, dimensionChainBounds, dimensionLength } from '../domain/dimensions'
import { projectToDxf } from '../domain/dxfExport'
import { importDxf } from '../domain/dxfImport'
import { loadPdfUnderlay, type Underlay } from './pdfUnderlay'
import { emptyProjectHistory, recordProjectChange, redoProjectChange, undoProjectChange } from '../domain/projectHistory'
import { buildPartSchedule, partScheduleToCsv } from '../domain/partSchedule'
import { parseProject, serializeProject } from '../persistence/projectJson'
import { convertAppProject, carryOverTwinRecords, countTwinRecords, isAppProject } from '../persistence/appProjectImport'
import CatalogImportPanel from './CatalogImportPanel'
import RackGeneratorPanel from './RackGeneratorPanel'
import DistributionPanel from './DistributionPanel'
import StlExportPanel from './StlExportPanel'
import NormativaPanel from './NormativaPanel'
import TwinStatePanel from './TwinStatePanel'
import QuickActionsToolbar from './QuickActionsToolbar'
import StatusBar from './StatusBar'
import { useKeyboardShortcuts, getDefaultShortcuts } from './useKeyboardShortcuts'
import { useAutoSave, loadAutoSavedProject } from './useAutoSave'
import ContextMenu, { type ContextMenuItem } from './ContextMenu'

const toolNames: Record<Tool, string> = { select: 'Seleccionar / mover', column: 'Pilar', wall: 'Muro', door: 'Puerta', zone: 'Zona', rackBay: 'Vano convencional', rackFrame: 'Bastidor (alzado)', rackBeam: 'Larguero', rackDiagonal: 'Diagonal', rackHorizontal: 'Horizontal', rackBasePlate: 'Placa base', rackAnchor: 'Anclaje (símbolo)', rackProtector: 'Protector', dimension: 'Cota lineal', angularDimension: 'Cota angular', dimensionChain: 'Cadena de cotas', measure: 'Medir' }
const snap = (value: number) => Math.round(value / 100) * 100
function sectionPreviewPath(profile: RackPartSectionProfile): string {
  try {
    return createSectionContours(profile).map(contour => contour.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ') + ' Z').join(' ')
  } catch {
    return ''
  }
}

export default function App() {
  const [project, setProject] = useState<Project>(() => loadAutoSavedProject() ?? createProject('Almacén nuevo'))
  const [history, setHistory] = useState(emptyProjectHistory)
  const [tool, setTool] = useState<Tool>('select')
  const [view, setView] = useState<View>('plan')
  const [show3D, setShow3D] = useState(false)
  const [showInstallation3D, setShowInstallation3D] = useState(false)
  const [scale, setScale] = useState(0.055)
  const [origin, setOrigin] = useState<Point>({ x: -1000, y: -1000 })
  const [workspaceMode, setWorkspaceMode] = useState<'model'|'layout'>('model')
  const [status, setStatus] = useState('Proyecto nuevo · sin guardar')
  const [projectName, setProjectName] = useState(project.name)
  const [underlay, setUnderlay] = useState<Underlay | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null)
  const [profileFrameIndex, setProfileFrameIndex] = useState(0)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const moveTransactionRef = useRef<{ before: Project; moved: boolean } | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; entityId: string | null } | null>(null)
  
  useAutoSave(project, true)

  const selected = project.entities.find(entity => entity.id === selectedId) ?? null
  const selectedPart = selected?.type === 'rackSystem' ? selected.parts.find(part => part.id === selectedPartId) ?? null : null
  const visibleEntities = project.entities.filter(entity => project.layers.find(layer => layer.id === entity.layerId)?.visible !== false).sort((a,b) => project.layers.findIndex(layer => layer.id === b.layerId) - project.layers.findIndex(layer => layer.id === a.layerId))
  const activeRack = selected?.type === 'rackSystem' && visibleEntities.some(entity => entity.id === selected.id) ? selected : visibleEntities.find((entity): entity is RackSystem => entity.type === 'rackSystem')
  const isLayerLocked = (layerId: string) => project.layers.find(layer => layer.id === layerId)?.locked === true

  function moveLayer(id: string, direction: -1 | 1) {
    update(current => {
      const index = current.layers.findIndex(layer => layer.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= current.layers.length) return current
      const layers = [...current.layers]
      const [moved] = layers.splice(index, 1)
      layers.splice(target, 0, moved)
      return { ...current, layers }
    })
  }

  function patchLayer(id: string, patch: Partial<Layer>) {
    update(current => ({ ...current, layers: current.layers.map(layer => layer.id === id ? { ...layer, ...patch } : layer) }))
    if (patch.visible === false && selected?.layerId === id) {
      setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
    }
  }

  function addLayer() {
    const index = project.layers.length + 1
    const layer: Layer = { id: `layer-${crypto.randomUUID()}`, name: `Capa ${index}`, visible: true, locked: false }
    update(current => ({ ...current, layers: [...current.layers, layer] }))
    setStatus(`Capa ${layer.name} creada`)
  }

  function panCanvas(delta: Point) { setOrigin(current => ({ x: current.x - delta.x / scale, y: current.y + delta.y / scale })) }
  function zoomCanvas(factor: number, anchor: Point) { const canvas=document.querySelector('.drawing-canvas') as HTMLCanvasElement|null; if(!canvas)return; const h=canvas.getBoundingClientRect().height; const world={x:anchor.x/scale+origin.x,y:(h-anchor.y)/scale+origin.y}; const next=Math.max(.005,Math.min(.5,scale*factor)); setOrigin({x:world.x-anchor.x/next,y:world.y-(h-anchor.y)/next}); setScale(next) }
  function update(mutator: (current: Project) => Project, recordHistory = true) {
    const next = mutator({ ...project, updatedAt: new Date().toISOString() })
    if (recordHistory) setHistory(current => recordProjectChange(current, project))
    setProject(next)
    setStatus('Cambios sin exportar')
  }

  function beginMoveTransaction() {
    moveTransactionRef.current = { before: project, moved: false }
  }

  function endMoveTransaction() {
    const transaction = moveTransactionRef.current
    moveTransactionRef.current = null
    if (transaction?.moved) setHistory(current => recordProjectChange(current, transaction.before))
  }

  function undo() {
    const result = undoProjectChange(history, project)
    if (!result) return
    const restored = { ...result.project, updatedAt: new Date().toISOString() }
    setHistory(result.history)
    setProject(restored); setProjectName(restored.name)
    setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
    setStatus('Último cambio deshecho')
  }

  function redo() {
    const result = redoProjectChange(history, project)
    if (!result) return
    const restored = { ...result.project, updatedAt: new Date().toISOString() }
    setHistory(result.history)
    setProject(restored); setProjectName(restored.name)
    setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
    setStatus('Cambio rehecho')
  }

  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (!(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      if (key === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo() }
      else if (key === 'y') { event.preventDefault(); redo() }
    }
    window.addEventListener('keydown', handleHistoryShortcut)
    return () => window.removeEventListener('keydown', handleHistoryShortcut)
  }, [history, project])


  function fitView(target: View = view) {
    const canvas = document.querySelector('.drawing-canvas') as HTMLCanvasElement | null
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const boxes = visibleEntities.flatMap(entity => {
      if (entity.type === 'wall') return target === 'plan' ? [{ x: Math.min(entity.start.x, entity.end.x), y: Math.min(entity.start.y, entity.end.y), width: Math.abs(entity.end.x - entity.start.x), height: Math.abs(entity.end.y - entity.start.y) }] : []
      if (entity.type === 'dimension') return target === 'plan' ? [dimensionBounds(entity)] : []
      if (entity.type === 'angularDimension') return target === 'plan' ? [angularDimensionBounds(entity)] : []
      if (entity.type === 'dimensionChain') return target === 'plan' ? [dimensionChainBounds(entity)] : []
      if (entity.type === 'rackSystem') {
        if (target === 'plan') return [entity.bounds]
        if (target === 'elevation') return [{
          x: entity.bounds.x,
          y: 0,
          width: entity.bounds.width,
          height: entity.typology === 'mezzanine' ? entity.heightMm + (entity.railingHeightMm ?? 1100) : entity.heightMm,
        }]
        return [{ x: entity.bounds.y, y: 0, width: entity.bounds.height, height: entity.typology === 'mezzanine' ? entity.heightMm + (entity.railingHeightMm ?? 1100) : entity.heightMm }]
      }
      return target === 'plan' ? [entity.bounds] : []
    })
    if (!boxes.length) { setScale(0.055); setOrigin({ x: -1000, y: -1000 }); return }
    const minX = Math.min(...boxes.map(box => box.x)), minY = Math.min(...boxes.map(box => box.y))
    const maxX = Math.max(...boxes.map(box => box.x + box.width)), maxY = Math.max(...boxes.map(box => box.y + box.height))
    const padding = 70
    const next = Math.max(0.005, Math.min(0.5, Math.min((rect.width - padding * 2) / Math.max(1, maxX - minX), (rect.height - padding * 2) / Math.max(1, maxY - minY))))
    setScale(next)
    setOrigin({ x: minX - padding / next, y: minY - padding / next })
  }

  function createDimension(start: Point, end: Point) {
    if (isLayerLocked('annotations') || project.layers.find(layer => layer.id === 'annotations')?.visible === false) { setStatus('La capa Cotas está bloqueada u oculta. Actívala y desbloquéala para crear cotas.'); return }
    const first = snapEnabled ? { x: snap(start.x), y: snap(start.y) } : start
    const second = snapEnabled ? { x: snap(end.x), y: snap(end.y) } : end
    const length = dimensionLength({ id: 'preview', name: 'Cota', layerId: 'annotations', type: 'dimension', start: first, end: second, offsetMm: 300 })
    if (length < 1) { setStatus('La cota necesita dos puntos distintos.'); return }
    const id = crypto.randomUUID()
    const dimension: Entity = { id, name: `Cota ${Math.round(length)} mm`, layerId: 'annotations', type: 'dimension', start: first, end: second, offsetMm: 300 }
    update(current => ({ ...current, entities: [...current.entities, dimension] }))
    setSelectedId(id); setSelectedIds([id]); setSelectedPartId(null)
    setStatus(`Cota creada: ${Math.round(length).toLocaleString('es-ES')} mm`)
  }

  function createAngularDimension(vertex: Point, start: Point, end: Point) {
    if (isLayerLocked('annotations') || project.layers.find(layer => layer.id === 'annotations')?.visible === false) { setStatus('La capa Cotas está bloqueada u oculta.'); return }
    const snapPoint = (point: Point) => snapEnabled ? { x: snap(point.x), y: snap(point.y) } : point
    const v = snapPoint(vertex), a = snapPoint(start), b = snapPoint(end)
    const lenA = Math.hypot(a.x-v.x,a.y-v.y), lenB = Math.hypot(b.x-v.x,b.y-v.y)
    if (lenA < 1 || lenB < 1) { setStatus('La cota angular necesita dos brazos no nulos.'); return }
    const angle = Math.abs(Math.atan2((a.x-v.x)*(b.y-v.y)-(a.y-v.y)*(b.x-v.x),(a.x-v.x)*(b.x-v.x)+(a.y-v.y)*(b.y-v.y)))
    if (angle < 0.01 || Math.abs(Math.PI-angle) < 0.01) { setStatus('Los brazos de la cota angular no pueden ser colineales.'); return }
    const id = crypto.randomUUID()
    const entity: AngularDimension = { id, name:'Cota angular', layerId:'annotations', type:'angularDimension', vertex:v, start:a, end:b, radiusMm:Math.max(100,Math.min(500,Math.min(lenA,lenB)*0.5)) }
    const degrees = angularDimensionSweep(entity).degrees
    update(current => ({ ...current, entities:[...current.entities,entity] }))
    setSelectedId(id); setSelectedIds([id]); setSelectedPartId(null)
    setStatus(`Cota angular creada: ${degrees.toFixed(1)}°`)
  }

  function createDimensionChain(points: Point[]) {
    if (isLayerLocked('annotations') || project.layers.find(layer => layer.id === 'annotations')?.visible === false) { setStatus('La capa Cotas está bloqueada u oculta.'); return }
    const vertices = points.map(point => snapEnabled ? { x:snap(point.x), y:snap(point.y) } : point)
    const distinct = vertices.filter((point,index) => index === 0 || Math.hypot(point.x-vertices[index-1].x,point.y-vertices[index-1].y) >= 1)
    if (distinct.length < 2) { setStatus('La cadena necesita al menos dos puntos distintos.'); return }
    const id = crypto.randomUUID()
    const entity: DimensionChain = { id, name:`Cadena ${distinct.length-1} tramos`, layerId:'annotations', type:'dimensionChain', points:distinct, offsetMm:300 }
    update(current => ({ ...current, entities:[...current.entities,entity] }))
    setSelectedId(id); setSelectedIds([id]); setSelectedPartId(null)
    setStatus(`Cadena de cotas creada: ${distinct.length-1} tramos`)
  }

  function patchPart(patch: Partial<NonNullable<typeof selectedPart>>) {
    if (!selected || selected.type !== 'rackSystem' || !selectedPart) return
    if (isLayerLocked(selected.layerId)) { setStatus('La capa del sistema está bloqueada. Desbloquéala para editar sus componentes.'); return }
    const semanticKey = selectedPart.semanticKey
    const overridePatch: RackPartOverride['patch'] = {
      ...patch,
      ...(Object.prototype.hasOwnProperty.call(patch, 'sectionProfile') ? { sectionProfile: patch.sectionProfile ?? null } : {}),
    }
    update(current => ({
      ...current,
      entities: current.entities.map(entity => {
        if (entity.id !== selected.id || entity.type !== 'rackSystem') return entity
        const previous = (entity.partOverrides ?? []).find(item => item.semanticKey === semanticKey)
        const partOverrides = semanticKey
          ? [...(entity.partOverrides ?? []).filter(item => item.semanticKey !== semanticKey), { semanticKey, patch: { ...previous?.patch, ...overridePatch } }]
          : entity.partOverrides
        return { ...entity, partOverrides, parts: entity.parts.map(part => part.id === selectedPart.id ? { ...part, ...patch } : part) }
      }),
    }))
    if (!semanticKey) setStatus('Pieza editada, pero sin identidad paramétrica estable: el cambio no puede conservarse al regenerar.')
  }

  function duplicateRackSystem(system: RackSystem) {
    if (isLayerLocked(system.layerId)) { setStatus('No se puede duplicar: la capa del sistema está bloqueada.'); return }
    const id = crypto.randomUUID()
    const copy = regenerateRackSystem({
      ...system,
      id,
      name: `${system.name} · copia`,
      bounds: { ...system.bounds, x: system.bounds.x + system.bounds.width + 1000 },
    })
    update(current => ({ ...current, entities: [...current.entities, copy] }))
    setSelectedId(id)
    setSelectedIds([id])
    setSelectedPartId(null)
    setShow3D(false)
    setView('plan')
    setStatus('Sistema completo duplicado a 1.000 mm del original')
  }

  function patchSectionProfile(shape: string) {
    if (!selectedPart) return
    if (shape === 'none') { patchPart({ sectionProfile: undefined }); return }
    const isLongitudinal = selectedPart.kind === 'beam' || selectedPart.kind === 'horizontal'
    const base = { widthMm: isLongitudinal ? selectedPart.depth : selectedPart.width, depthMm: isLongitudinal ? selectedPart.height : selectedPart.depth, thicknessMm: 2, provenance: 'generic-illustrative' as const, manufacturer: null }
    if (shape === 'c-channel') patchPart({ sectionProfile: { ...base, shape: 'c-channel', lipMm: 12 } })
    else if (shape === 'rectangular-hollow') patchPart({ sectionProfile: { ...base, shape: 'rectangular-hollow' } })
    else if (shape === 'angle') patchPart({ sectionProfile: { ...base, shape: 'angle' } })
  }

  function patchSectionDimension(key: 'widthMm' | 'depthMm' | 'thicknessMm' | 'lipMm', value: number) {
    if (!selectedPart?.sectionProfile || !Number.isFinite(value)) return
    const profile = selectedPart.sectionProfile
    if (profile.shape === 'c-channel') patchPart({ sectionProfile: { ...profile, [key]: value } as RackPartSectionProfile })
    else if (key !== 'lipMm') patchPart({ sectionProfile: { ...profile, [key]: value } as RackPartSectionProfile })
  }

  function patchRack<K extends keyof RackSystem>(key: K, value: RackSystem[K]) {
    if (!selected || selected.type !== 'rackSystem') return
    const next = regenerateRackSystem({ ...selected, [key]: value })
    patchSelected(next)
    if (selectedPart?.semanticKey) setSelectedPartId(`part:${selectedPart.semanticKey}`)
    const orphaned = getOrphanedRackOverrideKeys(next)
    if (orphaned.length) setStatus(`Regeneración completada: ${orphaned.length} personalización(es) quedan pendientes porque su pieza ya no existe. No se han descartado.`)
  }

  function place(rawPoint: Point) {
    const targetLayerId = tool === 'zone' ? 'zones' : tool === 'wall' || tool === 'door' ? 'building' : 'equipment'
    if (isLayerLocked(targetLayerId)) { setStatus(`La capa ${project.layers.find(layer => layer.id === targetLayerId)?.name ?? targetLayerId} está bloqueada.`); return }
    const point = snapEnabled ? { x: snap(rawPoint.x), y: snap(rawPoint.y) } : rawPoint
    const id = crypto.randomUUID()
    const base = { id, name: '', layerId: targetLayerId }
    let entity: Entity
    if (tool === 'column') entity = { ...base, name: `Pilar ${project.entities.filter(e => e.type === 'column').length + 1}`, type: 'column', bounds: { x: point.x - 100, y: point.y - 100, width: 200, height: 200 } }
    else if (tool === 'wall') entity = { ...base, name: `Muro ${project.entities.filter(e => e.type === 'wall').length + 1}`, type: 'wall', start: point, end: { x: point.x + 5000, y: point.y }, thickness: 150 }
    else if (tool === 'door') entity = { ...base, name: `Puerta ${project.entities.filter(e => e.type === 'door').length + 1}`, type: 'door', bounds: { x: point.x - 1000, y: point.y - 100, width: 2000, height: 200 }, opening: 'rolling' }
    else if (tool === 'zone') entity = { ...base, name: `Zona ${project.entities.filter(e => e.type === 'zone').length + 1}`, type: 'zone', bounds: { x: point.x, y: point.y, width: 5000, height: 3000 }, purpose: 'Almacenamiento' }
    else if (tool === 'rackBay') entity = { ...base, name: `Vano convencional ${project.entities.filter(e => e.type === 'rackBay').length + 1}`, type: 'rackBay', bounds: { x: point.x, y: point.y, width: 2700, height: 1100 }, levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000 }
    else if (tool === 'rackFrame') entity = { ...base, name: `Bastidor ${project.entities.filter(e => e.type === 'rackFrame').length + 1}`, type: 'rackFrame', bounds: { x: point.x, y: point.y, width: 1100, height: 6000 }, levels: 4, uprightWidthMm: 90, bracePanels: 4 }
    else if (tool.startsWith('rack')) {
      const componentKind = ({ rackBeam: 'beam', rackDiagonal: 'diagonal', rackHorizontal: 'horizontal', rackBasePlate: 'basePlate', rackAnchor: 'anchor', rackProtector: 'protector' } as const)[tool as 'rackBeam' | 'rackDiagonal' | 'rackHorizontal' | 'rackBasePlate' | 'rackAnchor' | 'rackProtector']
      const defaults = { beam: { width: 2700, height: 100, thickness: 80 }, diagonal: { width: 900, height: 900, thickness: 45 }, horizontal: { width: 900, height: 80, thickness: 50 }, basePlate: { width: 160, height: 160, thickness: 12 }, anchor: { width: 40, height: 40, thickness: 20 }, protector: { width: 400, height: 120, thickness: 60 } }
      const dimensions = defaults[componentKind]
      entity = { ...base, name: `${toolNames[tool]} ${project.entities.filter(e => e.type === 'rackComponent' && e.componentKind === componentKind).length + 1}`, type: 'rackComponent', componentKind, bounds: { x: point.x, y: point.y, width: dimensions.width, height: dimensions.height }, thicknessMm: dimensions.thickness }
    }
    else return
    update(current => ({ ...current, entities: [...current.entities, entity] }))
    setSelectedId(id)
    setSelectedIds([id])
    setStatus(`${entity.name} añadido`)
  }

  function moveEntities(ids: string[], delta: Point) {
    if (!ids.length) return
    if (moveTransactionRef.current) moveTransactionRef.current.moved = true
    const selected = new Set(ids)
    update(current => ({ ...current, entities: current.entities.map(entity => {
      if (!selected.has(entity.id) || current.layers.find(layer => layer.id === entity.layerId)?.locked) return entity
      if (entity.type === 'wall' || entity.type === 'dimension') return { ...entity, start: { x: entity.start.x + delta.x, y: entity.start.y + delta.y }, end: { x: entity.end.x + delta.x, y: entity.end.y + delta.y } }
      if (entity.type === 'angularDimension') return { ...entity, vertex:{x:entity.vertex.x+delta.x,y:entity.vertex.y+delta.y}, start:{x:entity.start.x+delta.x,y:entity.start.y+delta.y}, end:{x:entity.end.x+delta.x,y:entity.end.y+delta.y} }
      if (entity.type === 'dimensionChain') return { ...entity, points:entity.points.map(point=>({x:point.x+delta.x,y:point.y+delta.y})) }
      return { ...entity, bounds: { ...entity.bounds, x: entity.bounds.x + delta.x, y: entity.bounds.y + delta.y } }
    }) }), !moveTransactionRef.current)
  }

  function patchSelected(patch: Partial<Entity>) {
    if (!selected) return
    if (isLayerLocked(selected.layerId)) { setStatus('La capa del elemento está bloqueada. Desbloquéala para editarlo.'); return }
    update(current => ({ ...current, entities: current.entities.map(entity => entity.id === selected.id ? { ...entity, ...patch } as Entity : entity) }))
  }

  function exportPartSchedule(system: RackSystem) {
    const csv = partScheduleToCsv(buildPartSchedule(system.parts))
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${system.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-despiece.csv`
    anchor.click()
    URL.revokeObjectURL(url)
    setStatus('Despiece CSV exportado')
  }

  function exportDxf() {
    const data = { ...project, name: projectName.trim() || 'Proyecto sin nombre' }
    const dxf = projectToDxf(data)
    const blob = new Blob([dxf], { type:'application/dxf;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.dxf`
    anchor.click()
    URL.revokeObjectURL(url)
    setStatus('Plano DXF 2000 exportado en milímetros')
  }

  function exportProject() {
    const data = { ...project, name: projectName.trim() || 'Proyecto sin nombre' }
    const blob = new Blob([serializeProject(data)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.res.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setProject(data)
    setStatus('Proyecto JSON exportado')
  }

  const askNumber = (message: string) => Number((window.prompt(message) ?? '').replace(',', '.'))

  async function importDxfFile(file?: File) {
    if (!file) return
    try {
      const text = await file.text()
      const width = askNumber('Ancho real del dibujo en metros. Sustituirá los elementos actuales (puedes deshacer).')
      if (!(width > 0)) return
      const { entities, skipped } = importDxf(text, width)
      update(current => ({ ...current, entities }))
      setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
      setStatus(`DXF importado: ${entities.length} elementos. Revisa alturas y niveles.${skipped ? ` Sin importar: ${skipped} grupos.` : ''}`)
    } catch (error) { window.alert(`No se pudo importar: ${(error as Error).message}`) }
  }

  async function importPdf(file?: File) {
    if (!file) return
    const denominator = askNumber('Escala del plano: 1/…  (por ejemplo, 75)')
    if (!(denominator > 0)) return
    try { setUnderlay(await loadPdfUnderlay(file, denominator)); setStatus('PDF de fondo cargado (vista Planta).') }
    catch (error) { window.alert(`No se pudo abrir el PDF: ${(error as Error).message}`) }
  }

  async function importProject(file?: File) {
    if (!file) return
    try {
      const text = await file.text()
      let raw: unknown = null
      try { raw = JSON.parse(text) } catch { raw = null }
      const existingRecords = countTwinRecords(project)
      if (raw && isAppProject(raw)) {
        // Proyecto de app/ (warehouse-cad): se lee sin modificar app/.
        const result = convertAppProject(raw)
        const carried = existingRecords ? carryOverTwinRecords(result.project, project) : null
        const orphanNote = carried && carried.orphanedSystems.length
          ? ` Ojo: ${carried.orphanedSystems.length} sistema(s) del proyecto actual no están en este plano y sus registros NO se han trasladado (${carried.orphanedSystems.map(o => o.name).join(', ')}).`
          : ''
        const orphanObsNote = carried && carried.orphanedObservations
          ? ` ${carried.orphanedObservations} observación(es) quedan en el historial sin pieza en el plano nuevo (ya no se pintan en 3D, pero no se borran).`
          : ''
        if (existingRecords && !window.confirm(`El proyecto actual tiene ${existingRecords} registro(s) del gemelo (observaciones e inspecciones). Al importar el plano de app/ se intentarán trasladar a los sistemas emparejados; los que no tengan correspondencia se perderán al reemplazar.${orphanNote}${orphanObsNote} ¿Continuar?`)) {
          if (fileRef.current) fileRef.current.value = ''
          return
        }
        const imported = carried ? carried.project : result.project
        setProject(imported); setHistory(emptyProjectHistory()); setProjectName(imported.name); setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
        const warnNote = result.warnings.length ? ` Avisos: ${result.warnings.map(w => w.message).join(' ')}` : ''
        setStatus(`Proyecto de app/ importado: ${imported.name} (${result.converted} convertido(s), ${result.skipped} omitido(s)).${carried ? ' Registros del gemelo trasladados a los sistemas emparejados.' : ''}${orphanNote}${orphanObsNote}${warnNote}`)
        if (result.warnings.length > 2) {
          window.alert(`Proyecto de app/ importado con ${result.warnings.length} avisos:\n\n${result.warnings.map(w => '• ' + w.message).join('\n')}`)
        }
      } else {
        if (existingRecords && !window.confirm(`El proyecto actual tiene ${existingRecords} registro(s) del gemelo (observaciones e inspecciones). Importar este archivo reemplazará el proyecto y esos registros se perderán. ¿Continuar?`)) {
          if (fileRef.current) fileRef.current.value = ''
          return
        }
        const imported = parseProject(text)
        setProject(imported); setHistory(emptyProjectHistory()); setProjectName(imported.name); setSelectedId(null); setSelectedIds([]); setSelectedPartId(null)
        setStatus(`Proyecto importado: ${imported.name}`)
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo importar el archivo')
    }
    if (fileRef.current) fileRef.current.value = ''
  }

  function duplicateSelection() {
    const ids = selectedIds.length ? selectedIds : selectedId ? [selectedId] : []
    if (!ids.length) return
    const originals = project.entities.filter(entity => ids.includes(entity.id) && !isLayerLocked(entity.layerId))
    if (!originals.length) { setStatus('No hay elementos editables en la selección: sus capas están bloqueadas.'); return }
    const copies = originals.map(entity => {
      const id = crypto.randomUUID()
      if (entity.type === 'wall' || entity.type === 'dimension') return { ...entity, id, name: entity.name + ' · copia', start: { x: entity.start.x + 1000, y: entity.start.y + 1000 }, end: { x: entity.end.x + 1000, y: entity.end.y + 1000 } }
      if (entity.type === 'angularDimension') return { ...entity, id, name:entity.name+' · copia', vertex:{x:entity.vertex.x+1000,y:entity.vertex.y+1000}, start:{x:entity.start.x+1000,y:entity.start.y+1000}, end:{x:entity.end.x+1000,y:entity.end.y+1000} }
      if (entity.type === 'dimensionChain') return { ...entity, id, name:entity.name+' · copia', points:entity.points.map(point=>({x:point.x+1000,y:point.y+1000})) }
      if (entity.type === 'rackSystem') return regenerateRackSystem({ ...entity, id, name: entity.name + ' · copia', bounds: { ...entity.bounds, x: entity.bounds.x + 1000, y: entity.bounds.y + 1000 } })
      return { ...entity, id, name: entity.name + ' · copia', bounds: { ...entity.bounds, x: entity.bounds.x + 1000, y: entity.bounds.y + 1000 } }
    })
    update(current => ({ ...current, entities: [...current.entities, ...copies] }))
    setSelectedIds(copies.map(entity => entity.id))
    setSelectedId(copies[copies.length - 1].id)
    setSelectedPartId(null)
    setStatus(`${copies.length} elemento(s) duplicado(s) con desplazamiento de 1.000 mm`)
  }

  function removeSelection() {
    const ids = selectedIds.length ? selectedIds : selectedId ? [selectedId] : []
    const deletable = project.entities.filter(entity => ids.includes(entity.id) && !isLayerLocked(entity.layerId))
    const lockedCount = ids.length - deletable.length
    if (!deletable.length) { setStatus('No se puede eliminar: todos los elementos seleccionados pertenecen a capas bloqueadas.'); return }
    if (!window.confirm(`¿Eliminar ${deletable.length} elemento(s)? ${lockedCount ? `${lockedCount} elemento(s) bloqueado(s) se conservarán.` : ''}`)) return
    const deletableIds = new Set(deletable.map(entity => entity.id))
    update(current => ({ ...current, entities: current.entities.filter(entity => !deletableIds.has(entity.id)) }))
    setSelectedIds([])
    setSelectedId(null)
    setSelectedPartId(null)
    setStatus(`${ids.length} elemento(s) eliminado(s)`)
  }

  function removeEntity(id: string) {
    const entity = project.entities.find(item => item.id === id)
    if (entity && isLayerLocked(entity.layerId)) { setStatus('No se puede eliminar: la capa del elemento está bloqueada.'); return }
    update(current => ({ ...current, entities: current.entities.filter(entity => entity.id !== id) }))
    setSelectedId(null); setSelectedIds([]); setSelectedPartId(null); setStatus('Elemento eliminado')
  }

  function newProject() {
    if (project.entities.length && !window.confirm('¿Crear un proyecto nuevo? Los cambios no exportados se perderán.')) return
    const next = createProject()
    setProject(next); setHistory(emptyProjectHistory()); setProjectName(next.name); setSelectedId(null); setSelectedIds([]); setSelectedPartId(null); setStatus('Proyecto nuevo')
  }

  function updateBounds(key: 'x' | 'y' | 'width' | 'height', value: number) {
    if (!selected || selected.type === 'wall' || selected.type === 'dimension' || selected.type === 'angularDimension' || selected.type === 'dimensionChain' || !Number.isFinite(value)) return
    patchSelected({ bounds: { ...selected.bounds, [key]: value } } as Partial<Entity>)
  }

  function getContextMenuItems(entityId: string | null): ContextMenuItem[] {
    const entity = entityId ? project.entities.find(e => e.id === entityId) : null
    const items: ContextMenuItem[] = []
    
    if (entity) {
      items.push(
        { label: 'Duplicar', icon: '⧉', onClick: () => { setSelectedId(entity.id); duplicateSelection() } },
        { label: 'Eliminar', icon: '🗑', onClick: () => { setSelectedId(entity.id); removeSelection() }, danger: true },
        { separator: true, label: '', onClick: () => {} },
      )
      if (entity.type === 'rackSystem') {
        items.push(
          { label: 'Ver en 3D', icon: '3D', onClick: () => { setSelectedId(entity.id); setShow3D(true) } },
          { label: 'Descargar informe', icon: '📄', onClick: () => import('../engineering/technicalReport').then(m => m.downloadTechnicalReport(entity, project)) },
          { separator: true, label: '', onClick: () => {} },
        )
      }
      items.push(
        { label: 'Propiedades', icon: '⚙', onClick: () => setSelectedId(entity.id) },
      )
    } else {
      items.push(
        { label: 'Nuevo proyecto', icon: '📄', onClick: newProject },
        { label: 'Abrir JSON', icon: '📂', onClick: () => fileRef.current?.click() },
        { separator: true, label: '', onClick: () => {} },
        { label: 'Exportar DXF', icon: 'DXF', onClick: exportDxf },
        { label: 'Exportar proyecto', icon: 'JSON', onClick: exportProject },
      )
    }
    
    return items
  }

  function handleContextMenu(event: React.MouseEvent) {
    event.preventDefault()
    const target = event.target as HTMLElement
    const canvas = target.closest('canvas')
    if (!canvas) return
    
    // Find entity at click position
    const rect = canvas.getBoundingClientRect()
    const worldPoint = screenToWorld(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      { origin, scale },
      rect.height,
    )
    
    // Simple hit test
    const hitEntity = visibleEntities.find(entity => {
      if (entity.type === 'wall') return false
      if (!('bounds' in entity)) return false
      const b = entity.bounds
      return worldPoint.x >= b.x && worldPoint.x <= b.x + b.width && worldPoint.y >= b.y && worldPoint.y <= b.y + b.height
    })
    
    setContextMenu({ x: event.clientX, y: event.clientY, entityId: hitEntity?.id ?? null })
  }

  useKeyboardShortcuts(getDefaultShortcuts({
    undo,
    redo,
    delete: removeSelection,
    duplicate: duplicateSelection,
    exportDxf,
    exportProject,
    toggle3D: () => setShow3D(v => !v),
    fitView: () => fitView(),
    newProject,
  }))

  return <main className="shell">
    <header>
      <div className="brand"><b>RES</b><div><small>RACK ENGINEERING STUDIO</small><p>Diseño geométrico de instalaciones de almacenamiento</p></div></div>
      <div className="actions">
        <button className="btn muted" onClick={undo} disabled={!history.past.length} title="Deshacer último cambio">↶ Deshacer</button>
        <button className="btn muted" onClick={redo} disabled={!history.future.length} title="Rehacer cambio">↷ Rehacer</button>
        <button className="btn muted" onClick={newProject}>Nuevo</button>
        <button className="btn muted" onClick={() => fileRef.current?.click()}>Abrir JSON</button>
        <label className="btn muted">Importar DXF<input hidden type="file" accept=".dxf" onChange={event => { void importDxfFile(event.target.files?.[0]); event.target.value = '' }}/></label>
        {underlay ? <button className="btn muted" onClick={() => setUnderlay(null)}>Quitar PDF</button> : <label className="btn muted">PDF de fondo<input hidden type="file" accept=".pdf" onChange={event => { void importPdf(event.target.files?.[0]); event.target.value = '' }}/></label>}
        <input ref={fileRef} hidden type="file" accept=".json,application/json" onChange={event => void importProject(event.target.files?.[0])}/>
        <button className="btn muted" onClick={exportDxf}>Exportar DXF</button><button className="btn" onClick={exportProject}>Exportar proyecto</button>
      </div>
    </header>
    <section className="workspace">
      <aside>
        <QuickActionsToolbar
          selectedEntity={selected?.type === 'rackSystem' ? selected : null}
          onAddRack={() => {
            const rackGen = document.querySelector('.rack-generator-compact')
            if (rackGen) rackGen.scrollIntoView({ behavior: 'smooth' })
          }}
          onExportDxf={exportDxf}
          onExportProject={exportProject}
          onDownloadReport={() => {
            if (selected?.type === 'rackSystem') {
              import('../engineering/technicalReport').then(m => m.downloadTechnicalReport(selected, project))
            }
          }}
          onToggle3D={() => setShow3D(!show3D)}
          show3D={show3D}
        />
        <h3>Proyecto</h3>
        <CatalogImportPanel />
        <label className="field-label" htmlFor="project-name">Nombre</label>
        <input id="project-name" className="text-input" value={projectName} onChange={event => setProjectName(event.target.value)} onBlur={() => update(current => ({ ...current, name: projectName.trim() || 'Proyecto sin nombre' }))}/>
        <div className="meta">Unidades: mm · {project.entities.length} elementos</div><section className="layer-manager"><div className="layer-manager-heading"><b>Capas</b><button type="button" onClick={addLayer}>＋ Capa</button></div>{project.layers.map((layer,index) => <div className="layer-row" key={layer.id}><input className="layer-name-input" aria-label="Nombre de capa" value={layer.name} onChange={event => patchLayer(layer.id,{name:event.target.value})}/><label><input type="checkbox" checked={layer.visible} onChange={event => patchLayer(layer.id,{visible:event.target.checked})}/> Visible</label><label><input type="checkbox" checked={layer.locked} onChange={event => patchLayer(layer.id,{locked:event.target.checked})}/> Bloqueada</label><div className="layer-order"><button type="button" aria-label={`Subir capa ${layer.name}`} disabled={index===0} onClick={()=>moveLayer(layer.id,-1)}>↑</button><button type="button" aria-label={`Bajar capa ${layer.name}`} disabled={index===project.layers.length-1} onClick={()=>moveLayer(layer.id,1)}>↓</button></div></div>)}</section><section className="selection-tools"><div><b>Selección</b><span>{selectedIds.length || (selectedId ? 1 : 0)} elemento(s)</span></div><div className="selection-actions"><button type="button" className="btn muted" disabled={!selectedIds.length && !selectedId} onClick={duplicateSelection}>Duplicar</button><button type="button" className="delete-wide" disabled={!selectedIds.length && !selectedId} onClick={removeSelection}>Eliminar</button></div><small>Ctrl/Cmd + clic para añadir o quitar elementos de la selección.</small></section>
        <DistributionPanel
          entities={project.entities}
          selectedIds={selectedIds.length ? selectedIds : selectedId ? [selectedId] : []}
          onEntitiesChange={entities => update(current => ({ ...current, entities }))}
          setStatus={setStatus}
        />
        <RackGeneratorPanel
          onAddSystem={system => {
            update(current => ({ ...current, entities: [...current.entities, system] }))
            setSelectedId(system.id)
            setSelectedIds([system.id])
            setSelectedPartId(null)
            setTool('select')
            setView('plan')
            requestAnimationFrame(() => fitView('plan'))
          }}
          isLayerLocked={isLayerLocked}
          setStatus={setStatus}
        />
        <h3>Herramientas</h3>
        {([['Navegación', ['select', 'measure']], ['Anotación', ['dimension','angularDimension','dimensionChain']], ['Edificio', ['column','wall','door','zone']], ['Estantería', ['rackBay','rackFrame']], ['Componentes', ['rackBeam','rackDiagonal','rackHorizontal','rackBasePlate','rackAnchor','rackProtector']]] as const).map(([group, keys]) => <details className="tool-group" key={group} open={group === 'Navegación' || group === 'Estantería'}><summary>{group}</summary><div className="tool-group-items">{keys.map(key => <button key={key} className={`tool ${tool === key ? 'selected' : ''}`} onClick={() => setTool(key)}>{toolNames[key]}</button>)}</div></details>)}
        <p className="hint">{tool === 'dimension' ? 'Cota lineal: marca dos puntos. Esc cancela el punto inicial.' : tool === 'angularDimension' ? 'Cota angular: marca el primer brazo, el vértice y el segundo brazo.' : tool === 'dimensionChain' ? 'Cadena: marca los puntos consecutivos y pulsa Enter para terminar; Esc cancela.' : 'Selecciona y arrastra para mover. Para insertar, elige una herramienta y haz doble clic en el plano.'} Las posiciones se ajustan a una retícula de 100 mm.</p>
        <label className="check"><input type="checkbox" checked={snapEnabled} onChange={event => setSnapEnabled(event.target.checked)}/> Ajustar a retícula (100 mm)</label>
        <h3>Vista</h3>
        <label className="field-label">Zoom · {Math.round(scale * 1000) / 10}%</label>
        <input className="zoom" type="range" min=".02" max=".14" step=".005" value={scale} onChange={event => setScale(Number(event.target.value))}/>
        {selected && <>
          <h3>Propiedades · {selected.name}</h3>
          <label className="field-label">Nombre</label>
          <input className="text-input" value={selected.name} onChange={event => patchSelected({ name: event.target.value } as Partial<Entity>)}/>
          <label className="field-label">Capa del elemento</label><select className="text-input" value={selected.layerId} onChange={event => patchSelected({layerId:event.target.value} as Partial<Entity>)}>{project.layers.map(layer => <option key={layer.id} value={layer.id}>{layer.name}{layer.locked ? ' · bloqueada' : ''}</option>)}</select>
          {selected.type !== 'wall' && selected.type !== 'dimension' && selected.type !== 'angularDimension' && selected.type !== 'dimensionChain' && selected.type !== 'rackSystem' && <div className="property-grid">{(['x', 'y', 'width', 'height'] as const).map(key => <label key={key}><span>{key.toUpperCase()} (mm)</span><input type="number" step="100" value={Math.round(selected.bounds[key])} onChange={event => updateBounds(key, Number(event.target.value))}/></label>)}</div>}
          {selected.type === 'rackSystem' && <><div className="meta">Conjunto paramétrico · {selected.parts.length} componentes generados</div>{getOrphanedRackOverrideKeys(selected).length > 0 && <p className="hint">Aviso: {getOrphanedRackOverrideKeys(selected).length} personalización(es) pertenecen a piezas que ya no están generadas. Se conservan y podrán reaplicarse si la pieza vuelve a existir.</p>}<section className="module-controls"><h4>Módulos de estantería</h4><div className="module-summary"><b>{selected.bayCount}</b><span>vanos · {selected.levels} niveles</span></div><div className="module-actions"><button type="button" className="btn muted" onClick={() => patchRack('bayCount', selected.bayCount + 1)}>＋ Añadir vano</button><button type="button" className="btn muted" disabled={selected.bayCount <= 1} onClick={() => patchRack('bayCount', Math.max(1, selected.bayCount - 1))}>− Quitar último</button></div><button type="button" className="tool module-duplicate" onClick={() => duplicateRackSystem(selected)}>Duplicar sistema completo</button><p className="hint">Añadir o quitar vanos regenera la geometría paramétrica del conjunto. La copia se coloca a 1.000 mm del sistema original.</p></section><details className="parts-list" open><summary>Despiece geométrico · {selected.parts.length} piezas</summary><button className="btn muted" type="button" onClick={() => exportPartSchedule(selected)}>Exportar despiece CSV</button><div className="parts-toolbar">{Object.entries(selected.parts.reduce<Record<string, number>>((acc, part) => { acc[part.kind] = (acc[part.kind] ?? 0) + 1; return acc }, {})).map(([kind,count]) => <span key={kind}>{({upright:'Montantes',beam:'Largueros',diagonal:'Diagonales',horizontal:'Travesaños',basePlate:'Placas',anchor:'Anclajes',protector:'Protectores',pallet:'Palets',connector:'Conectores',connectorHook:'Garras',lockingPin:'Seguros'} as Record<string,string>)[kind] ?? kind}: <b>{count}</b></span>)}</div><div className="part-selector">{selected.parts.map(part => <button type="button" key={part.id} className={`part-row ${selectedPartId === part.id ? 'active' : ''}`} onClick={() => setSelectedPartId(part.id)}><span>{part.name}</span><small>{part.kind}</small></button>)}</div></details>{selectedPart && <><div className="meta">Pieza seleccionada · {selectedPart.kind} · {selectedPart.id}</div><label className="field-label">Nombre de pieza</label><input className="text-input" value={selectedPart.name} onChange={event => patchPart({name:event.target.value})}/><div className="property-grid">{(['x','y','z','width','depth','height'] as const).map(key => <label key={key}><span>{key.toUpperCase()} (mm)</span><input type="number" step="10" min={key==='width'||key==='depth'||key==='height'?1:undefined} value={Math.round(selectedPart[key])} onChange={event => patchPart({[key]:Number(event.target.value)})}/></label>)}</div><div className="section-profile-editor"><h4>Sección paramétrica</h4><label className="field-label">Geometría de sección</label><select className="text-input" value={selectedPart.sectionProfile?.shape ?? 'none'} onChange={event => patchSectionProfile(event.target.value)}><option value="none">Sin sección definida</option><option value="c-channel">Canal C</option><option value="rectangular-hollow">Tubo rectangular</option><option value="angle">Angular L</option></select>{selectedPart.sectionProfile && <><div className="property-grid">{(['widthMm','depthMm','thicknessMm'] as const).map(key => <label key={key}><span>{({widthMm:'Ancho',depthMm:'Fondo',thicknessMm:'Espesor'} as const)[key]} (mm)</span><input type="number" min="0.1" step="0.5" value={selectedPart.sectionProfile?.[key] ?? 0} onChange={event => patchSectionDimension(key,Number(event.target.value))}/></label>)}</div>{selectedPart.sectionProfile.shape === 'c-channel' && <label className="field-label">Labio (mm)<input className="text-input" type="number" min="0.1" step="0.5" value={selectedPart.sectionProfile.lipMm} onChange={event => patchSectionDimension('lipMm',Number(event.target.value))}/></label>}<div className="section-profile-preview-wrap"><span>Vista 2D de sección</span><svg className="section-profile-preview" viewBox={`-5 -5 ${selectedPart.sectionProfile.widthMm + 10} ${selectedPart.sectionProfile.depthMm + 10}`} role="img" aria-label={`Sección ${selectedPart.sectionProfile.shape}`}><path d={sectionPreviewPath(selectedPart.sectionProfile)} fill="#94a3b8" fillRule="evenodd" stroke="#334155" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg></div><p className="hint">Perfil genérico ilustrativo. No representa una sección de fabricante ni incorpora propiedades resistentes. Procedencia: {selectedPart.sectionProfile.provenance}.</p></>}</div><button className="delete-wide" onClick={() => { if (isLayerLocked(selected.layerId)) { setStatus('No se puede eliminar la pieza: la capa está bloqueada.'); return } update(current => ({...current,entities:current.entities.map(entity => entity.id===selected.id && entity.type==='rackSystem' ? {...entity,parts:entity.parts.filter(part=>part.id!==selectedPart.id),partOverrides:(entity.partOverrides ?? []).filter(item=>item.semanticKey!==selectedPart.semanticKey),suppressedPartKeys:selectedPart.semanticKey ? [...new Set([...(entity.suppressedPartKeys ?? []),selectedPart.semanticKey])] : entity.suppressedPartKeys} : entity)})); setSelectedPartId(null) }}>Eliminar pieza del ensamblaje</button></>}<div className="property-grid">{([['bayCount','N.º vanos'],['bayWidthMm','Ancho vano'],['depthMm','Profundidad'],['heightMm','Altura'],['levels','N.º niveles'],['palletsPerLevel','Palets / nivel']] as const).map(([key,label]) => <label key={key}><span>{label}</span><input type="number" min="1" value={selected[key]} onChange={event => patchRack(key, Math.max(1, Number(event.target.value)) as RackSystem[typeof key])}/></label>)}</div><label className="check"><input type="checkbox" checked={selected.includeAnchors} onChange={event => patchRack('includeAnchors',event.target.checked)}/> Símbolos de anclaje</label><label className="check"><input type="checkbox" checked={selected.includeProtectors} onChange={event => patchRack('includeProtectors',event.target.checked)}/> Protectores</label></>}
          {selected.type === 'rackSystem' && <NormativaPanel system={selected} project={project} setStatus={setStatus} />}
          {selected.type === 'rackSystem' && <TwinStatePanel system={selected} selectedPartId={selectedPartId} setStatus={setStatus} onChange={next => update(current => ({ ...current, entities: current.entities.map(entity => entity.id === next.id ? next : entity) }))} />}
          {selected.type === 'angularDimension' && <section className="dimension-editor"><h4>Propiedades de cota angular</h4><label className="field-label">Radio del arco (mm)<input className="text-input" type="number" min="1" step="50" value={selected.radiusMm} onChange={event=>patchSelected({radiusMm:Math.max(1,Number(event.target.value))} as Partial<Entity>)}/></label><label className="field-label">Texto personalizado (opcional)<input className="text-input" value={selected.label ?? ''} onChange={event=>patchSelected({label:event.target.value} as Partial<Entity>)}/></label><p className="hint">Ángulo calculado entre los dos brazos. Se representa con arco y se exporta como entidad ARC en DXF.</p></section>}
          {selected.type === 'dimensionChain' && <section className="dimension-editor"><h4>Propiedades de cadena de cotas</h4><label className="field-label">Desfase de cotas (mm)<input className="text-input" type="number" step="50" value={selected.offsetMm} onChange={event=>patchSelected({offsetMm:Number(event.target.value)} as Partial<Entity>)}/></label><p className="hint">{selected.points.length-1} tramos consecutivos. Pulsa Enter al terminar de marcar los puntos.</p></section>}
          {selected.type === 'dimension' && <section className="dimension-editor"><h4>Propiedades de cota</h4><label className="field-label">Desfase de línea (mm)<input className="text-input" type="number" step="50" value={selected.offsetMm} onChange={event => patchSelected({offsetMm:Number(event.target.value)} as Partial<Entity>)}/></label><label className="field-label">Texto personalizado (opcional)<input className="text-input" value={selected.label ?? ''} onChange={event => patchSelected({label:event.target.value} as Partial<Entity>)}/></label><p className="hint">Medición geométrica en planta. El texto automático se calcula a partir de la distancia entre los dos puntos.</p></section>}
          {selected.type === 'zone' && <><label className="field-label">Uso de la zona</label><input className="text-input" value={selected.purpose} onChange={event => patchSelected({ purpose: event.target.value } as Partial<Entity>)}/></>}
          {selected.type === 'rackComponent' && <><div className="meta">Componente: {({ beam: 'Larguero', diagonal: 'Diagonal', horizontal: 'Horizontal', basePlate: 'Placa base', anchor: 'Anclaje simbólico', protector: 'Protector' })[selected.componentKind]}</div><label className="field-label">Espesor gráfico (mm)</label><input className="text-input" type="number" min="1" value={selected.thicknessMm} onChange={event => patchSelected({ thicknessMm: Math.max(1, Number(event.target.value)) } as Partial<Entity>)}/></>}
          <button className="delete-wide" onClick={() => removeEntity(selected.id)}>Eliminar elemento seleccionado</button>
        </>}
        <h3>Elementos ({project.entities.length})</h3>
        <div className="entity-list">
          {project.entities.length === 0 && <p className="empty">Todavía no hay elementos.</p>}
          {[...project.entities].reverse().map(entity => <button className={`entity-row ${entity.id === selectedId ? 'active' : ''}`} key={entity.id} onClick={() => { setSelectedId(entity.id); setSelectedPartId(null); setTool('select') }}><span><b>{entity.name || 'Sin nombre'}</b><small>{entity.type} · {entity.layerId}</small></span><span className="entity-arrow">›</span></button>)}
        </div>
        <div className="status">{status}</div>
      </aside>
      <section className="drawing">
        <div className="workspace-mode-tabs"><button className={workspaceMode === 'model' ? 'active' : ''} onClick={() => setWorkspaceMode('model')}>Modelo</button><button className={workspaceMode === 'layout' ? 'active' : ''} onClick={() => setWorkspaceMode('layout')}>Presentación / Lámina</button></div>
        {workspaceMode === 'model' ? <div className={(show3D || showInstallation3D) ? "model-workspace model-workspace-3d" : "model-workspace"}>
        <div className="view-tabs">{([['plan','Planta'],['elevation','Alzado'],['profile','Perfil']] as const).map(([key,label]) => <button key={key} className={!show3D && !showInstallation3D && view === key ? 'active' : ''} onClick={() => { setView(key); setShow3D(false); setShowInstallation3D(false); setTool('select'); requestAnimationFrame(() => fitView(key)) }}>{label}</button>)}<button className={show3D && !showInstallation3D ? 'active' : ''} onClick={() => { setShowInstallation3D(false); setShow3D(true); setTool('select'); const rack = selected?.type === 'rackSystem' && visibleEntities.some(entity => entity.id === selected.id) ? selected : visibleEntities.find((entity): entity is RackSystem => entity.type === 'rackSystem'); if (rack) { setSelectedId(rack.id); setSelectedPartId(null) } }}>3D rack</button><button className={showInstallation3D ? 'active' : ''} onClick={() => { setShowInstallation3D(true); setShow3D(false); setTool('select') }}>Instalación</button></div>
        <div className="bar"><span>{showInstallation3D ? 'GEMELO DIGITAL · INSTALACIÓN COMPLETA' : show3D ? 'VISTA TRIDIMENSIONAL' : ({plan:'PLANTA',elevation:'ALZADO FRONTAL',profile:'PERFIL LATERAL'})[view]} · ESPACIO DE MODELO</span><span>{(show3D || showInstallation3D) ? 'Girar · zoom · seleccionar' : 'Herramienta: ' + toolNames[tool]}</span></div><div className="viewport-tools"><button onClick={()=>fitView()}>Encuadrar vista</button><button onClick={()=>setScale(v=>Math.min(.5,v*1.2))}>＋</button><button onClick={()=>setScale(v=>Math.max(.005,v/1.2))}>−</button>{!show3D && !showInstallation3D && view === 'profile' && activeRack && <label className="profile-frame-picker">Bastidor transversal<select value={Math.min(profileFrameIndex,activeRack.bayCount)} onChange={event=>{setProfileFrameIndex(Number(event.target.value));setSelectedId(activeRack.id);setSelectedPartId(null)}}>{Array.from({length:activeRack.bayCount+1},(_,index)=><option key={index} value={index}>Bastidor {index+1}</option>)}</select></label>}<span>Pan: botón central o Mayús + arrastrar · Zoom: rueda</span></div>
        {showInstallation3D ? <Suspense fallback={<div className="empty-3d">Cargando escena 3D de la instalación…</div>}><Installation3DView project={project} selectedEntityId={selectedId} onSelectEntity={id => { setSelectedId(id); setSelectedIds(id ? [id] : []); setSelectedPartId(null) }}/></Suspense> : show3D ? (() => { const rack = selected?.type === 'rackSystem' && visibleEntities.some(entity => entity.id === selected.id) ? selected : visibleEntities.find((entity): entity is RackSystem => entity.type === 'rackSystem'); return rack ? <><Rack3DView system={rack} selectedPartId={selectedPartId} onSelectPart={id => { setSelectedId(rack.id); setSelectedPartId(id) }}/><StlExportPanel system={rack} setStatus={setStatus}/></> : <div className="empty-3d">Añade o selecciona un sistema para visualizarlo en 3D.</div> })() : <Canvas underlay={underlay} entities={project.entities} layers={project.layers} scale={scale} origin={origin} tool={tool} selectedId={selectedId} selectedPartId={selectedPart?.id ?? null} view={view} profileFrameIndex={Math.min(profileFrameIndex, activeRack?.bayCount ?? 0)} selectedIds={selectedIds} onSelectMany={ids => { setSelectedIds(ids); setSelectedId(ids.length ? ids[ids.length - 1] : null); setSelectedPartId(null) }} onPlace={place} onCreateDimension={createDimension} onCreateAngularDimension={createAngularDimension} onCreateDimensionChain={createDimensionChain} onSelect={id => { setSelectedId(id); setSelectedIds(id ? [id] : []); setSelectedPartId(null) }} onSelectPart={id => setSelectedPartId(id)} onMoveMany={moveEntities} onMoveStart={beginMoveTransaction} onMoveEnd={endMoveTransaction} onPan={panCanvas} onZoom={zoomCanvas} onContextMenu={handleContextMenu}/ >}
        <div className="bar foot">Modelo geométrico preliminar · No realiza cálculo estructural ni certificación normativa.</div>

        </div> : <SheetLayout entities={visibleEntities} projectName={projectName}/> }
      </section>
    </section>
    <StatusBar
      project={project}
      selectedCount={selectedIds.length || (selectedId ? 1 : 0)}
      status={status}
      scale={scale}
      view={view}
      show3D={show3D}
    />
    {contextMenu && (
      <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        items={getContextMenuItems(contextMenu.entityId)}
        onClose={() => setContextMenu(null)}
      />
    )}
  </main>
}

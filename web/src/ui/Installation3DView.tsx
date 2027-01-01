import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Project } from '../domain/model'
import { buildInstallationScene, type InstallationSolid } from '../geometry/installationScene'
import { compareTwinStates, computeTwinState, type TwinState } from '../geometry/twinState'
import { parseProject } from '../persistence/projectJson'

type Props = {
  project: Project
  selectedEntityId: string | null
  onSelectEntity: (id: string | null) => void
}

export type TwinColorMode = 'estructura' | 'dano' | 'ocupacion' | 'comparacion'

const KIND_COLORS: Record<string, number> = {
  upright: 0x475569,
  beam: 0x1d4ed8,
  diagonal: 0x64748b,
  horizontal: 0x94a3b8,
  basePlate: 0x78716c,
  anchor: 0xd97706,
  protector: 0xf59e0b,
  pallet: 0xcbd5e1,
  connector: 0xea580c,
  connectorHook: 0xc2410c,
  lockingPin: 0x0f766e,
  cantileverArm: 0x475569,
  cantileverColumn: 0x475569,
  wall: 0x9aa4b2,
  column: 0x6b7280,
  door: 0x0ea5e9,
  zone: 0x22c55e,
  rackBay: 0x94a3b8,
  rackFrame: 0x64748b,
}
const SELECTED_COLOR = 0xdb2777
const DAMAGE_COLORS: Record<string, number> = { verde: 0x22c55e, ambar: 0xf59e0b, rojo: 0xef4444 }
const NO_DATA_COLOR = 0xe2e8f0
const OCCUPIED_COLOR = 0x0f766e
const EMPTY_COLOR = 0xe2e8f0
const MM_TO_M = 0.001

function colorFor(solid: InstallationSolid, mode: TwinColorMode, compareState: TwinState | null, baseState: TwinState): number {
  if (solid.selected) return SELECTED_COLOR
  if (mode === 'dano') {
    if (solid.entityType !== 'rackSystem') return KIND_COLORS[solid.kind] ?? 0x64748b
    return solid.damageLevel ? DAMAGE_COLORS[solid.damageLevel] : NO_DATA_COLOR
  }
  if (mode === 'ocupacion') {
    if (solid.kind !== 'pallet') return KIND_COLORS[solid.kind] ?? 0x64748b
    return solid.occupied ? OCCUPIED_COLOR : EMPTY_COLOR
  }
  if (mode === 'comparacion' && compareState) {
    if (solid.entityType !== 'rackSystem' || !solid.partId) return KIND_COLORS[solid.kind] ?? 0x64748b
    const other = compareState.byPartKey.get(`${solid.entityId}:${solid.partId}`)
    const current = baseState.byPartKey.get(`${solid.entityId}:${solid.partId}`)
    // Magenta: daño nuevo o agravado en el escenario comparado.
    // Azul: presente antes y ausente/reparado después. Gris: sin cambio.
    const rank = (level: string | null | undefined) => level === 'rojo' ? 2 : level === 'ambar' ? 1 : level === 'verde' ? 0 : -1
    if (rank(other?.level) > rank(current?.level)) return 0xd946ef
    if (rank(other?.level) < rank(current?.level)) return 0x3b82f6
    return solid.damageLevel ? DAMAGE_COLORS[solid.damageLevel] : NO_DATA_COLOR
  }
  if (solid.entityType === 'rackComponent') {
    return solid.kind === 'beam' ? 0x1d4ed8 : 0x64748b
  }
  return KIND_COLORS[solid.kind] ?? 0x64748b
}

/**
 * Convert one solid's triangles into a flat-shaded BufferGeometry in metres.
 * Coordinates: domain (x east, y north, z up) -> three (x east, z up, y -north)
 * so that the plan seen from above matches the 2D drawing.
 */
function solidGeometry(solid: InstallationSolid): THREE.BufferGeometry {
  const positions: number[] = []
  for (const [a, b, c] of solid.triangles) {
    for (const index of [a, b, c]) {
      const v = solid.vertices[index]
      positions.push(v.x * MM_TO_M, v.z * MM_TO_M, -v.y * MM_TO_M)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

export default function Installation3DView({ project, selectedEntityId, onSelectEntity }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const [frameKey, setFrameKey] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<TwinColorMode>('estructura')
  const [compareState, setCompareState] = useState<TwinState | null>(null)
  const [compareName, setCompareName] = useState<string | null>(null)
  const [compareError, setCompareError] = useState<string | null>(null)
  const scene = useMemo(
    () => buildInstallationScene(project, { selectedEntityId }),
    [project, selectedEntityId],
  )
  const sceneRef = useRef(scene)
  sceneRef.current = scene
  const modeRef = useRef(mode)
  modeRef.current = mode
  const compareRef = useRef(compareState)
  compareRef.current = compareState
  const onSelectRef = useRef(onSelectEntity)
  onSelectRef.current = onSelectEntity

  const comparison = useMemo(
    () => (compareState ? compareTwinStates(scene.twin, compareState) : null),
    [scene.twin, compareState],
  )

  async function loadScenario(file: File | undefined) {
    if (!file) return
    setCompareError(null)
    try {
      const scenario = parseProject(await file.text())
      setCompareState(computeTwinState(scenario))
      setCompareName(scenario.name)
      setMode('comparacion')
    } catch (e) {
      setCompareError(e instanceof Error ? e.message : 'No se pudo cargar el escenario comparado.')
    }
  }

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      setError('WebGL no está disponible en este navegador; la escena 3D no puede mostrarse.')
      return
    }
    setError(null)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    mount.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'

    const threeScene = new THREE.Scene()
    threeScene.background = new THREE.Color(0xf1f5f9)

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.12

    threeScene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 2.2))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(40, 60, 30)
    threeScene.add(sun)

    // Group solids by colour and merge each group into one mesh: a full
    // installation typically yields a few thousand parts but only a handful
    // of draw calls. Each mesh keeps a back-reference to its solids so
    // picking can report the entity under the cursor.
    const current = sceneRef.current
    const currentMode = modeRef.current
    const currentCompare = compareRef.current
    const byColor = new Map<number, InstallationSolid[]>()
    for (const solid of current.solids) {
      const color = colorFor(solid, currentMode, currentCompare, current.twin)
      const group = byColor.get(color) ?? []
      group.push(solid)
      byColor.set(color, group)
    }
    const pickMeshes: THREE.Mesh[] = []
    for (const [color, solids] of byColor) {
      const geometries = solids.map(solidGeometry)
      const merged = mergeGeometries(geometries)
      geometries.forEach(g => g.dispose())
      const material = new THREE.MeshLambertMaterial({ color })
      const mesh = new THREE.Mesh(merged, material)
      mesh.userData.solids = solids
      threeScene.add(mesh)
      pickMeshes.push(mesh)
    }
    // Keep individual solids reachable for picking via centroid fallback:
    // attach the flat list to the scene for the click handler.
    ;(threeScene.userData as { solids: InstallationSolid[] }).solids = current.solids

    // Floor slab under the whole installation.
    const size = current.bounds.size
    const center = {
      x: (current.bounds.min.x + current.bounds.max.x) / 2 * MM_TO_M,
      z: -(current.bounds.min.y + current.bounds.max.y) / 2 * MM_TO_M,
    }
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(10, size.x * MM_TO_M + 4), 0.1, Math.max(10, size.y * MM_TO_M + 4)),
      new THREE.MeshLambertMaterial({ color: 0xdbe3ec }),
    )
    floor.position.set(center.x, -0.06, center.z)
    threeScene.add(floor)

    const grid = new THREE.GridHelper(
      Math.max(size.x, size.y) * MM_TO_M * 1.2 || 100,
      50,
      0x94a3b8,
      0xcbd5e1,
    )
    grid.position.set(center.x, 0, center.z)
    threeScene.add(grid)

    function frameCamera() {
      const width = mount!.clientWidth || 900
      const height = mount!.clientHeight || 520
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
      const radius = Math.max(size.x, size.y, size.z * 1.5) * MM_TO_M
      const distance = Math.max(12, radius * 1.35)
      camera.position.set(
        center.x + distance * 0.72,
        Math.max(8, distance * 0.62),
        center.z + distance * 0.72,
      )
      controls.target.set(center.x, Math.max(1.5, size.z * MM_TO_M * 0.35), center.z)
      controls.update()
    }
    frameCamera()

    const resizeObserver = new ResizeObserver(() => {
      const width = mount.clientWidth
      const height = mount.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    })
    resizeObserver.observe(mount)

    // Picking: on a clean click (not a drag), find the nearest solid whose
    // bounds contain the ray intersection point.
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downAt: { x: number; y: number } | null = null
    const dom = renderer.domElement
    const onPointerDown = (event: PointerEvent) => { downAt = { x: event.clientX, y: event.clientY } }
    const onPointerUp = (event: PointerEvent) => {
      if (!downAt) return
      const moved = Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y)
      downAt = null
      if (moved > 5) return
      const rect = dom.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickMeshes, false)
      if (!hits.length) { onSelectRef.current(null); return }
      const point = hits[0].point
      // Convert back to domain mm: x east, y north, z up.
      const px = point.x / MM_TO_M
      const py = -point.z / MM_TO_M
      const pz = point.y / MM_TO_M
      const solids = (threeScene.userData as { solids: InstallationSolid[] }).solids
      let best: InstallationSolid | null = null
      let bestDistance = Infinity
      for (const solid of solids) {
        const b = solid.bounds
        if (px < b.min.x - 1 || px > b.max.x + 1 || py < b.min.y - 1 || py > b.max.y + 1 || pz < b.min.z - 1 || pz > b.max.z + 1) continue
        const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2
        const distance = (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2
        if (distance < bestDistance) { bestDistance = distance; best = solid }
      }
      onSelectRef.current(best ? best.entityId : null)
    }
    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointerup', onPointerUp)

    let animationFrame = 0
    const renderLoop = () => {
      controls.update()
      renderer.render(threeScene, camera)
      animationFrame = requestAnimationFrame(renderLoop)
    }
    renderLoop()

    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
      threeScene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          const material = object.material as THREE.Material | THREE.Material[]
          if (Array.isArray(material)) material.forEach(m => m.dispose())
          else material.dispose()
        }
      })
      renderer.dispose()
      dom.remove()
    }
    // Rebuild when the project, the colour mode, the compared scenario or
    // the selection colouring changes, or when the user asks to reframe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, frameKey, mode, compareState])

  const hasRacks = scene.stats.rackSystemCount > 0
  const totals = scene.twin.totals
  const modeLabel: Record<TwinColorMode, string> = {
    estructura: 'Estructura', dano: 'Daño EN 15635', ocupacion: 'Ocupación', comparacion: 'Comparación',
  }
  return (
    <section className="rack-3d-panel installation-3d-panel">
      <div className="rack-3d-toolbar">
        <span>
          <b>INSTALACIÓN 3D</b> · {scene.stats.rackSystemCount} sistema(s) · {scene.stats.partCount} piezas ·{' '}
          {scene.stats.triangleCount.toLocaleString('es-ES')} triángulos · mm
        </span>
        <div>
          <button type="button" onClick={() => setFrameKey(v => v + 1)}>Encuadrar</button>
        </div>
      </div>
      <div className="twin-mode-tabs" role="tablist" aria-label="Modo de visualización del gemelo">
        {(Object.keys(modeLabel) as TwinColorMode[]).map(key => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            className={mode === key ? 'active' : ''}
            disabled={key === 'comparacion' && !compareState}
            onClick={() => setMode(key)}
          >
            {modeLabel[key]}
          </button>
        ))}
        <label className="btn muted twin-compare-load">
          Comparar con JSON…
          <input
            hidden
            type="file"
            accept=".json,application/json"
            onChange={event => { void loadScenario(event.target.files?.[0]); event.target.value = '' }}
          />
        </label>
        {compareState && (
          <button type="button" onClick={() => { setCompareState(null); setCompareName(null); if (mode === 'comparacion') setMode('estructura') }}>
            Quitar comparación
          </button>
        )}
      </div>
      {mode === 'dano' && (
        <div className="twin-status-strip">
          <span><i style={{ background: '#ef4444' }} />Rojo: {totals.redParts} pieza(s)</span>
          <span><i style={{ background: '#f59e0b' }} />Ámbar: {totals.amberParts}</span>
          <span><i style={{ background: '#22c55e' }} />Verde: {totals.greenParts}</span>
          <span><i style={{ background: '#e2e8f0' }} />Sin datos: {scene.stats.partCount - totals.redParts - totals.amberParts - totals.greenParts}</span>
          {totals.overdueInspections > 0 && <span className="twin-overdue">⚠ {totals.overdueInspections} inspección(es) vencida(s)</span>}
        </div>
      )}
      {mode === 'ocupacion' && (
        <div className="twin-status-strip">
          <span>Ocupación: <b>{totals.occupiedPositions} / {totals.palletPositions} posiciones</b>
            {totals.occupancyRatio !== null && <> ({Math.round(totals.occupancyRatio * 100)} %)</>}</span>
          <span><i style={{ background: '#0f766e' }} />Ocupada</span>
          <span><i style={{ background: '#e2e8f0' }} />Estructura</span>
        </div>
      )}
      {mode === 'comparacion' && comparison && (
        <div className="twin-status-strip">
          <span>Escenario comparado: <b>{compareName ?? 'JSON cargado'}</b></span>
          <span>Daño abierto: {comparison.totalsA.openObservations} → {comparison.totalsB.openObservations}</span>
          <span><i style={{ background: '#d946ef' }} />Empeora</span>
          <span><i style={{ background: '#3b82f6' }} />Mejora / reparado</span>
          {comparison.systemsOnlyInB.length > 0 && <span>Sistemas nuevos: {comparison.systemsOnlyInB.length}</span>}
        </div>
      )}
      {compareError && <p className="hint twin-compare-error">No se pudo cargar el escenario: {compareError}</p>}
      {error
        ? <div className="empty-3d">{error}</div>
        : hasRacks || scene.solids.length > 0
          ? <div ref={mountRef} className="installation-3d-canvas" aria-label="Escena tridimensional de la instalación completa" />
          : <div className="empty-3d">Añade o selecciona un sistema para visualizar la instalación en 3D.</div>}
      <div className="rack-3d-legend">
        {mode === 'dano' || mode === 'comparacion' ? <>
          <span><i style={{ background: '#ef4444' }} />Rojo</span>
          <span><i style={{ background: '#f59e0b' }} />Ámbar</span>
          <span><i style={{ background: '#22c55e' }} />Verde</span>
          <span><i style={{ background: '#e2e8f0' }} />Sin datos</span>
        </> : mode === 'ocupacion' ? <>
          <span><i style={{ background: '#0f766e' }} />Palé</span>
          <span><i style={{ background: '#475569' }} />Montante</span>
          <span><i style={{ background: '#1d4ed8' }} />Larguero</span>
        </> : <>
          <span><i style={{ background: '#475569' }} />Montante</span>
          <span><i style={{ background: '#1d4ed8' }} />Larguero</span>
          <span><i style={{ background: '#64748b' }} />Diagonal</span>
          <span><i style={{ background: '#cbd5e1' }} />Palé</span>
          <span><i style={{ background: '#9aa4b2' }} />Edificio</span>
        </>}
        <span><i style={{ background: '#db2777' }} />Seleccionado</span>
      </div>
      <small>
        Gemelo digital (fase 3): el color refleja SOLO datos reales registrados en el proyecto
        (observaciones de daño e inspecciones). Gris = sin datos, nunca «sin daño».
        Arrastra para girar, rueda para zoom, clic para seleccionar.
      </small>
    </section>
  )
}

/** Minimal non-indexed merge of position-only BufferGeometries. */
function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const total = geometries.reduce((acc, g) => acc + (g.getAttribute('position')?.count ?? 0), 0)
  const positions = new Float32Array(total * 3)
  const normals = new Float32Array(total * 3)
  let offset = 0
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    if (!position) continue
    positions.set(position.array as Float32Array, offset * 3)
    if (normal) normals.set(normal.array as Float32Array, offset * 3)
    offset += position.count
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return merged
}

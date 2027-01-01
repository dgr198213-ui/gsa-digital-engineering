import type { AppOriginData, Dimension, Door, Entity, Layer, Project, RackSystem } from '../domain/model'
import { createProject } from '../domain/model'
import {
  createCantileverRack,
  createConventionalRack,
  createDriveInRack,
  createMezzanineRack,
  createPalletLiveRack,
  createPushBackRack,
  rotateRackParts,
  type RackInput,
} from '../domain/rackSystem'

/**
 * Importador de proyectos de app/ (warehouse-cad) a web/ ("Pro").
 *
 * Solo LEE el JSON de app/; nunca lo modifica. Convierte lo convertible y
 * devuelve un aviso por cada objeto que no se convierte (o se convierte con
 * pérdida), sin inventar datos: sin observaciones no hay daños, sin cotas no
 * hay alturas inventadas más allá del reparto que app/ ya aplicaba.
 *
 * Convenciones verificadas:
 * - app/: x,y de un rack/zone/column/door es su CENTRO; Y crece hacia abajo.
 * - web/: bounds.x/y es la esquina (bounds = input.x/y - post/2 en las
 *   fábricas); el lienzo dibuja Y hacia arriba (worldToScreen invierte), así
 *   que al importar se refleja Y: yWeb = -yApp para puntos, y para rectángulos
 *   yWeb = -(yApp + h) para que el rectángulo quede en la misma posición
 *   visual respecto al origen. Los racks girados 90/180/270 se generan sin
 *   girar y se rotan con `rotateRackParts` alrededor de su centro.
 * - "levels" en app/ incluye el suelo: niveles de largueros = nº de cotas o,
 *   si no hay, levels - 1. "montante" (>0) es la altura del bastidor.
 * - rows = 2 son dos filas separadas por "flue" (hueco entre fondos).
 * - En drive-in/push-back/flow, "depth" es el fondo total.
 */

export type AppImportWarning = {
  /** Id del objeto en app/ (si lo tiene). */
  objectId?: string
  type: string
  message: string
}

/**
 * Al reimportar un plano de app/ actualizado sobre un proyecto que ya tiene
 * registros del gemelo, traslada observaciones e inspecciones a los sistemas
 * nuevos emparejados por id de sistema (el importador conserva el id de
 * app/) y reempareja cada observación por clave semántica de pieza. Nada se
 * borra: lo que no encuentra pieza queda en el historial del sistema con
 * aviso, y los sistemas sin correspondencia se devuelven como no
 * emparejados para que la UI avise antes de reemplazar.
 */
export function carryOverTwinRecords(
  next: Project,
  previous: Project,
): { project: Project; orphanedSystems: RackSystem[]; orphanedObservations: number } {
  const previousById = new Map(
    previous.entities.filter((e): e is RackSystem => e.type === 'rackSystem').map(e => [e.id, e]),
  )
  const orphanedSystems: RackSystem[] = []
  let orphanedObservations = 0
  const entities = next.entities.map(entity => {
    if (entity.type !== 'rackSystem') return entity
    const prev = previousById.get(entity.id)
    if (!prev) return entity
    previousById.delete(entity.id)
    const observations = (prev.damageObservations ?? []).map(obs => {
      const part = entity.parts.find(p => p.id === obs.partId)
        ?? (obs.partSemanticKey ? entity.parts.find(p => p.semanticKey === obs.partSemanticKey) : undefined)
      if (part) return { ...obs, partId: part.id, partSemanticKey: part.semanticKey ?? obs.partSemanticKey }
      orphanedObservations += 1
      return obs
    })
    const inspections = (prev.inspections ?? []).map(rec => ({ ...rec, systemId: entity.id }))
    return {
      ...entity,
      damageObservations: observations.length ? observations : entity.damageObservations,
      inspections: inspections.length ? inspections : entity.inspections,
    }
  })
  orphanedSystems.push(...previousById.values())
  return { project: { ...next, entities }, orphanedSystems, orphanedObservations }
}

/** Nº de registros del gemelo (observaciones + inspecciones) de un proyecto. */
export function countTwinRecords(project: Project): number {
  return project.entities.reduce((total, e) => e.type === 'rackSystem'
    ? total + (e.damageObservations?.length ?? 0) + (e.inspections?.length ?? 0)
    : total, 0)
}

export type AppImportResult = {
  project: Project
  warnings: AppImportWarning[]
  /** Nº de objetos de app/ que sí se convirtieron. */
  converted: number
  /** Nº de objetos de app/ que no se convirtieron. */
  skipped: number
}

const MAX_OBJECTS = 50000
const KNOWN_LAYERS: Layer[] = [
  { id: 'building', name: 'Edificio', visible: true, locked: false },
  { id: 'zones', name: 'Zonas', visible: true, locked: false },
  { id: 'annotations', name: 'Cotas', visible: true, locked: false },
  { id: 'equipment', name: 'Equipamiento', visible: true, locked: false },
]

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}
function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}
/** Reflexión Y de un punto: app/ (Y hacia abajo) -> web/ (Y hacia arriba). */
const flipY = (y: number) => -y

function parseCotas(raw: unknown): number[] {
  return String(raw ?? '')
    .split(/[^0-9]+/)
    .map(Number)
    .filter(n => Number.isFinite(n) && n > 0)
}

function normalizeRot(rot: number): number {
  return ((Math.round(rot) % 360) + 360) % 360
}

function appOriginData(o: Record<string, unknown>): AppOriginData | undefined {
  const data: AppOriginData = {}
  const codigo = str(o.codigo).trim()
  const fabricante = str(o.fabricante).trim()
  const modelo = str(o.modelo).trim()
  if (codigo) data.codigo = codigo
  if (fabricante) data.fabricante = fabricante
  if (modelo) data.modelo = modelo
  if (o.material === 'nuevo' || o.material === 'usado') data.material = o.material
  if (o.obra === 'nueva' || o.obra === 'existente' || o.obra === 'sustituir') data.obra = o.obra
  return Object.keys(data).length ? data : undefined
}

type RackConversion =
  | { systems: RackSystem[] }
  | { warning: AppImportWarning }

function convertRack(o: Record<string, unknown>, warnings: AppImportWarning[]): RackConversion {
  const objectId = str(o.id) || undefined
  const kind = str(o.kind) || 'selective'
  const name = str(o.codigo).trim() || str(o.name).trim() || 'R'
  const rot = normalizeRot(num(o.rot))

  // mobile y shelving no tienen equivalente: NO se convierten a otro tipo.
  if (kind === 'mobile' || kind === 'shelving') {
    return {
      warning: {
        objectId, type: 'rack',
        message: `Estantería «${name}» (${kind === 'mobile' ? 'bases móviles' : 'picking manual'}): sin equivalente en web/; no se ha convertido a otro tipo.`,
      },
    }
  }
  if (rot % 90 !== 0) {
    return {
      warning: {
        objectId, type: 'rack',
        message: `Estantería «${name}»: rotación de ${rot}° no múltiplo de 90°; web/ solo admite racks axis-aligned (0/90/180/270), no se ha convertido.`,
      },
    }
  }

  const bays = Math.max(1, Math.round(num(o.bays, 1)))
  const bayW = Math.max(300, num(o.bayW, 2700))
  const depth = Math.max(200, num(o.depth, 1100))
  const rows = num(o.rows, 1) >= 2 ? 2 : 1
  const flue = Math.max(0, num(o.flue, 0))
  const appLevels = Math.max(1, Math.round(num(o.levels, 1)))
  const levelH = Math.max(300, num(o.levelH, 1500))
  const cotas = parseCotas(o.cotas)
  const montante = num(o.montante, 0)
  const perBay = Math.max(1, Math.round(num(o.perBay, 2)))
  const palletD = Math.max(300, num(o.palletD, 1200))

  // Niveles de larguero: nº de cotas o, si no hay, levels - 1 (levels incluye suelo).
  const beamLevels = cotas.length ? cotas.length : Math.max(0, appLevels - 1)
  // Altura del bastidor: montante si existe; si no, la de app/ (piezas.js).
  const heightMm = montante > 0 ? montante : cotas.length ? Math.max(...cotas) + 700 : appLevels * levelH

  const origin = appOriginData(o)
  const cx = num(o.x)
  const cy = flipY(num(o.y)) // centro en web/ (Y reflejada)

  const baseInput = (): Omit<RackInput, 'x' | 'y'> => ({
    typology: 'conventional',
    bayCount: bays,
    bayWidthMm: bayW,
    depthMm: depth,
    heightMm,
    levels: Math.max(1, beamLevels),
    palletsPerLevel: perBay,
    palletWidthMm: Math.min(1200, Math.max(300, palletD)),
    palletDepthMm: palletD,
    uprightWidthMm: 90,
    bracePanels: 0,
    includeAnchors: false,
    includeProtectors: false,
    ...(beamLevels > 0 && cotas.length ? { beamLevelHeightsMm: [...cotas].sort((a, b) => a - b) } : {}),
    ...(origin ? { appOrigin: origin } : {}),
  })

  const applyMeta = (system: RackSystem): RackSystem => {
    system.name = name
    if (beamLevels === 0) {
      warnings.push({
        objectId, type: 'rack',
        message: `Estantería «${name}»: sin niveles de larguero (levels=${appLevels} en app/ incluye solo el suelo); se importa como sistema sin largueros.`,
      })
    }
    if (cotas.length && beamLevels !== cotas.length) {
      warnings.push({
        objectId, type: 'rack',
        message: `Estantería «${name}»: ${cotas.length} cota(s) en app/; se conservan como alturas reales de larguero.`,
      })
    }
    if (origin) system.appOrigin = origin
    if (rot) system.rotationDeg = rot
    return system
  }

  const finish = (system: RackSystem, centerX = cx, centerY = cy): RackSystem => {
    // El centro de app/ es el centro del rectángulo total del rack. Las
    // piezas de web/ son LOCALES (origen en bounds.x/y) y el mundo se obtiene
    // sumando bounds: solo se desplaza bounds, nunca las piezas.
    const totalW = system.bounds.width
    const totalH = system.bounds.height
    system.bounds = { ...system.bounds, x: centerX - totalW / 2, y: centerY - totalH / 2 }
    if (rot) {
      system.parts = rotateRackParts(system.parts, rot, system.bounds)
      const swap = rot === 90 || rot === 270
      system.bounds = {
        x: centerX - (swap ? totalH : totalW) / 2,
        y: centerY - (swap ? totalW : totalH) / 2,
        width: swap ? totalH : totalW,
        height: swap ? totalW : totalH,
      }
    }
    return applyMeta(system)
  }

  switch (kind) {
    case 'selective': {
      if (rows === 2) {
        // Dos filas de depth separadas por flue: web/ modela una fila por
        // sistema, así que se importan DOS sistemas desplazados
        // ±(depth+flue)/2 desde el centro, cada uno con su nombre de fila.
        // El desplazamiento se define en el espacio SIN girar (a lo largo de
        // Y, la profundidad) y se ROTA con el rack: con rot=90/270 las filas
        // se separan en X, no en Y. Rotar solo las piezas (finish) sin rotar
        // el desplazamiento dejaba ambas filas solapadas a distinta Y.
        const half = (depth + flue) / 2
        // Mismo sentido que rotateRackParts: rot=90 lleva +Y a -X, así que
        // la fila de offset -half queda a la izquierda (x menor) del centro.
        const rotateOffset = (dx: number, dy: number) => {
          if (rot === 90) return { x: -dy, y: dx }
          if (rot === 180) return { x: -dx, y: -dy }
          if (rot === 270) return { x: dy, y: -dx }
          return { x: dx, y: dy }
        }
        const rowCenters = [-half, half].map(offset => {
          const rotated = rotateOffset(0, offset)
          return { x: cx + rotated.x, y: cy + rotated.y }
        })
        const systems = rowCenters.map((center, i) => {
          const input = { ...baseInput(), x: cx, y: cy }
          const sys = createConventionalRack(input, `${str(o.id) || 'rack'}:row${i + 1}`)
          const finished = finish(sys, center.x, center.y)
          finished.name = `${name} · fila ${i + 1}`
          return finished
        })
        return { systems }
      }
      const input = { ...baseInput(), x: cx, y: cy }
      return { systems: [finish(createConventionalRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    case 'drivein': {
      const input = { ...baseInput(), typology: 'drive-in' as const, x: cx, y: cy }
      return { systems: [finish(createDriveInRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    case 'pushback': {
      const input = { ...baseInput(), typology: 'push-back' as const, x: cx, y: cy }
      return { systems: [finish(createPushBackRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    case 'flow': {
      // flow (dinámica por rodillos) -> pallet-live; depth es el fondo total.
      warnings.push({
        objectId, type: 'rack',
        message: `Estantería «${name}» (flow/dinámica): convertida a pallet-live con el fondo total de app/ (${depth} mm); revisa la inclinación de canales.`,
      })
      const input = { ...baseInput(), typology: 'pallet-live' as const, x: cx, y: cy }
      return { systems: [finish(createPalletLiveRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    case 'cantilever': {
      const input = {
        ...baseInput(), typology: 'cantilever' as const, x: cx, y: cy,
        armCount: 2, armLengthMm: Math.max(300, depth),
        columnCount: bays + 1, columnSpacingMm: bayW,
      }
      return { systems: [finish(createCantileverRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    case 'mezzanine': {
      const input = { ...baseInput(), typology: 'mezzanine' as const, x: cx, y: cy, platformHeightMm: heightMm }
      return { systems: [finish(createMezzanineRack(input, str(o.id) || crypto.randomUUID()))] }
    }
    default:
      return {
        warning: {
          objectId, type: 'rack',
          message: `Estantería «${name}»: tipo «${kind}» desconocido en app/; no se ha convertido.`,
        },
      }
  }
}

/**
 * Convierte un proyecto de app/ ya parseado (JSON) a un Project de web/.
 * Devuelve el proyecto nuevo y los avisos; nunca lanza por un objeto suelto.
 */
export function convertAppProject(raw: unknown): AppImportResult {
  if (!isRecord(raw) || !Array.isArray(raw.objects)) {
    throw new Error('El archivo no es un proyecto de app/ (warehouse-cad): falta el array "objects".')
  }
  const warnings: AppImportWarning[] = []
  const entities: Entity[] = []
  let converted = 0
  let skipped = 0

  const objects = (raw.objects as unknown[]).slice(0, MAX_OBJECTS)
  if ((raw.objects as unknown[]).length > MAX_OBJECTS) {
    warnings.push({ type: 'project', message: `Proyecto con más de ${MAX_OBJECTS} objetos: solo se han procesado los primeros ${MAX_OBJECTS}.` })
  }

  for (const entry of objects) {
    if (!isRecord(entry) || typeof entry.type !== 'string') { skipped += 1; continue }
    const o = entry
    const objectId = str(o.id) || undefined
    try {
      switch (o.type) {
        case 'wall': {
          entities.push({
            id: str(o.id) || crypto.randomUUID(), name: 'Muro', layerId: 'building', type: 'wall',
            start: { x: num(o.x1), y: flipY(num(o.y1)) },
            end: { x: num(o.x2), y: flipY(num(o.y2)) },
            thickness: Math.max(50, num(o.thick, 200)),
          })
          converted += 1
          break
        }
        case 'column': {
          const size = Math.max(100, num(o.size, 400))
          entities.push({
            id: str(o.id) || crypto.randomUUID(), name: 'Pilar', layerId: 'building', type: 'column',
            bounds: { x: num(o.x) - size / 2, y: flipY(num(o.y)) - size / 2, width: size, height: size },
          })
          converted += 1
          break
        }
        case 'zone': {
          const w = Math.max(100, num(o.w, 10000))
          const h = Math.max(100, num(o.h, 8000))
          const purpose = str(o.kind) || 'storage'
          entities.push({
            id: str(o.id) || crypto.randomUUID(),
            name: str(o.name) || purpose,
            layerId: 'zones', type: 'zone',
            bounds: { x: num(o.x) - w / 2, y: flipY(num(o.y)) - h / 2, width: w, height: h },
            purpose,
          })
          converted += 1
          break
        }
        case 'door': {
          const w = Math.max(300, num(o.w, 900))
          const kind = str(o.kind)
          const opening: Door['opening'] = kind === 'overhead' ? 'rolling' : kind === 'dock' ? 'double' : 'single'
          // app/ door: centro (x,y) + rotación; la huella axis-aligned se
          // aproxima con el rectángulo de ancho w × wallT centrado, y si rot
          // no es múltiplo de 90° se avisa (se conserva el centro y el ancho).
          const rot = normalizeRot(num(o.rot))
          if (rot % 90 !== 0) {
            warnings.push({ objectId, type: 'door', message: `Puerta «${str(o.label) || objectId || ''}»: rotación de ${rot}° no múltiplo de 90°; se importa axis-aligned con su centro y ancho, sin el giro fino.` })
          }
          const depthMm = Math.max(50, num(o.wallT, 220))
          const swap = rot === 90 || rot === 270
          entities.push({
            id: str(o.id) || crypto.randomUUID(),
            name: str(o.label) || 'Puerta',
            layerId: 'building', type: 'door',
            bounds: {
              x: num(o.x) - (swap ? depthMm : w) / 2,
              y: flipY(num(o.y)) - (swap ? w : depthMm) / 2,
              width: swap ? depthMm : w,
              height: swap ? w : depthMm,
            },
            opening,
          })
          converted += 1
          break
        }
        case 'rack': {
          const result = convertRack(o, warnings)
          if ('warning' in result) {
            warnings.push(result.warning)
            skipped += 1
          } else {
            entities.push(...result.systems)
            converted += 1
          }
          break
        }
        case 'dim': {
          entities.push({
            id: str(o.id) || crypto.randomUUID(), name: 'Cota', layerId: 'annotations', type: 'dimension' as const,
            start: { x: num(o.x1), y: flipY(num(o.y1)) },
            end: { x: num(o.x2), y: flipY(num(o.y2)) },
            offsetMm: num(o.off, 800),
          } satisfies Dimension)
          converted += 1
          break
        }
        case 'arrow': {
          warnings.push({ objectId, type: 'arrow', message: 'Flecha de flujo: web/ no tiene entidad de flecha; no se ha convertido (el flujo no afecta al gemelo).' })
          skipped += 1
          break
        }
        case 'text': {
          warnings.push({ objectId, type: 'text', message: `Texto «${str(o.text).slice(0, 40)}»: web/ no tiene entidad de texto libre; no se ha convertido.` })
          skipped += 1
          break
        }
        default: {
          warnings.push({ objectId, type: String(o.type), message: `Objeto de tipo «${String(o.type)}» desconocido; no se ha convertido.` })
          skipped += 1
          break
        }
      }
    } catch (error) {
      warnings.push({ objectId, type: String(o.type), message: `No se pudo convertir un objeto de tipo «${String(o.type)}»: ${(error as Error).message}` })
      skipped += 1
    }
  }

  const now = new Date().toISOString()
  const base = createProject(str(raw.name) || 'Proyecto importado de app/')
  const project: Project = {
    ...base,
    id: crypto.randomUUID(),
    name: str(raw.name) || 'Proyecto importado de app/',
    createdAt: now,
    updatedAt: now,
    layers: KNOWN_LAYERS.map(l => ({ ...l })),
    entities,
  }
  return { project, warnings, converted, skipped }
}

/** ¿Es este JSON un proyecto de app/ (warehouse-cad)? */
export function isAppProject(raw: unknown): boolean {
  return isRecord(raw) && raw.app === 'warehouse-cad' && Array.isArray(raw.objects)
}

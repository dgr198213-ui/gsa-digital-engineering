import { createConventionalRack } from './rackSystem'
import type { Entity } from './model'

// Capas NAVE/MURO -> muros; ESTRUCTURA/RACK/ESTANT -> estanterías. Solo LINE.
type Seg = { layer: string; x1: number; y1: number; x2: number; y2: number }

export function parseDxfLines(text: string): Seg[] {
  const lines = text.split(/\r?\n/), found: Array<Record<string, string>> = []
  let current: Record<string, string> | null = null
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), value = lines[i + 1].trim()
    if (code === '0') { current = value === 'LINE' ? {} : null; if (current) found.push(current) }
    else if (current) current[code] = value
  }
  return found.map(e => ({ layer: (e['8'] ?? '').toUpperCase(), x1: Number(e['10']), y1: Number(e['20']), x2: Number(e['11']), y2: Number(e['21']) }))
    .filter(s => [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite))
}

export function importDxf(text: string, widthMeters: number): { entities: Entity[]; skipped: number } {
  const all = parseDxfLines(text)
  const walls = all.filter(s => /NAVE|MUR|WALL/.test(s.layer)), racks = all.filter(s => /ESTRUCT|RACK|ESTANT/.test(s.layer))
  const used = [...walls, ...racks]
  if (!used.length) throw new Error('No hay líneas en capas de nave o estanterías.')
  const xs = used.flatMap(s => [s.x1, s.x2]), x0 = Math.min(...xs), y0 = Math.min(...used.flatMap(s => [s.y1, s.y2]))
  const k = widthMeters * 1000 / (Math.max(...xs) - x0 || 1)
  const X = (v: number) => Math.round((v - x0) * k), Y = (v: number) => Math.round((v - y0) * k)
  const entities: Entity[] = walls.map((s, i) => ({ id: crypto.randomUUID(), name: `Muro ${i + 1}`, layerId: 'building', type: 'wall', start: { x: X(s.x1), y: Y(s.y1) }, end: { x: X(s.x2), y: Y(s.y2) }, thickness: 200 }))

  let groups: Array<{ x0: number; x1: number; y0: number; y1: number; segs: Seg[] }> = []
  for (const s of racks) {
    const g = { x0: Math.min(s.x1, s.x2), x1: Math.max(s.x1, s.x2), y0: Math.min(s.y1, s.y2), y1: Math.max(s.y1, s.y2), segs: [s] }
    for (let hit; (hit = groups.find(h => h.x0 <= g.x1 && g.x0 <= h.x1 && h.y0 <= g.y1 && g.y0 <= h.y1));) {
      g.x0 = Math.min(g.x0, hit.x0); g.x1 = Math.max(g.x1, hit.x1); g.y0 = Math.min(g.y0, hit.y0); g.y1 = Math.max(g.y1, hit.y1)
      g.segs.push(...hit.segs); const merged = hit; groups = groups.filter(h => h !== merged)
    }
    groups.push(g)
  }
  let skipped = 0, count = 0
  for (const g of groups) {
    const length = (g.x1 - g.x0) * k, depth = (g.y1 - g.y0) * k
    // El modelo actual solo admite estanterías horizontales.
    if (length < depth || depth < 200) { skipped++; continue }
    const cross = new Set(g.segs.filter(s => s.x1 === s.x2).map(s => s.x1))
    const bayCount = cross.size > 1 ? cross.size - 1 : Math.max(1, Math.round(length / 2700))
    const rows = depth > 1700 ? 2 : 1, depthMm = Math.round(rows === 2 ? (depth - 100) / 2 : depth)
    for (let row = 0; row < rows; row++) {
      const rack = createConventionalRack({ x: X(g.x0), y: Y(g.y0) + row * (depthMm + 100), bayCount, bayWidthMm: Math.round(length / bayCount), depthMm, heightMm: 6000, levels: 4, palletsPerLevel: 3, palletWidthMm: 800, palletDepthMm: 1200, uprightWidthMm: 90, bracePanels: 6, includeAnchors: true, includeProtectors: false }, crypto.randomUUID())
      entities.push({ ...rack, name: `Estantería ${++count}` })
    }
  }
  return { entities, skipped }
}

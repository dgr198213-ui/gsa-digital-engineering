/* Importador DXF: capas NAVE/MURO -> muros; ESTRUCTURA/RACK/ESTANT -> estanterías. Solo LINE y LWPOLYLINE. */
(() => {
  function parse(text) {
    const L = text.split(/\r?\n/), ents = []; let e = null, sec = '', prev = '';
    for (let i = 0; i + 1 < L.length; i += 2) {
      const k = L[i].trim(), v = L[i + 1].trim();
      if (k === '2' && prev === 'SECTION') sec = v;
      if (k === '0') { prev = v; e = sec === 'ENTITIES' ? { type: v, layer: '', p: {}, pts: [], closed: false } : null; if (e) ents.push(e); continue; }
      if (!e) continue;
      if (k === '8') e.layer = v.toUpperCase();
      else if (e.type === 'LWPOLYLINE') { if (k === '10') e.pts.push([+v, 0]); else if (k === '20' && e.pts.length) e.pts[e.pts.length - 1][1] = +v; else if (k === '70') e.closed = (+v & 1) === 1; }
      else e.p[k] = +v;
    }
    const seg = [];
    for (const x of ents) {
      if (x.type === 'LINE') seg.push([x.layer, x.p[10], x.p[20], x.p[11], x.p[21]]);
      if (x.type === 'LWPOLYLINE') x.pts.forEach((a, i) => { const b = x.pts[i + 1] || (x.closed && x.pts[0]); if (b) seg.push([x.layer, ...a, ...b]); });
    }
    return seg.filter(s => s.slice(1).every(Number.isFinite));
  }
  function build(seg, widthM) {
    const walls = seg.filter(s => /NAVE|MUR|WALL/.test(s[0])), racks = seg.filter(s => /ESTRUCT|RACK|ESTANT/.test(s[0]));
    const all = walls.concat(racks);
    if (!all.length) throw new Error('No hay líneas en capas de nave o estanterías.');
    const xs = all.flatMap(s => [s[1], s[3]]), ys = all.flatMap(s => [s[2], s[4]]);
    const x0 = Math.min(...xs), y1 = Math.max(...ys), k = widthM * 1000 / (Math.max(...xs) - x0 || 1);
    const X = v => Math.round((v - x0) * k), Y = v => Math.round((y1 - v) * k);
    const objects = walls.map(s => ({ type: 'wall', x1: X(s[1]), y1: Y(s[2]), x2: X(s[3]), y2: Y(s[4]) }));
    let groups = [];
    for (const s of racks) {
      const g = { x0: Math.min(s[1], s[3]), x1: Math.max(s[1], s[3]), y0: Math.min(s[2], s[4]), y1: Math.max(s[2], s[4]), seg: [s] };
      for (let hit; (hit = groups.find(h => h.x0 <= g.x1 && g.x0 <= h.x1 && h.y0 <= g.y1 && g.y0 <= h.y1));) {
        g.x0 = Math.min(g.x0, hit.x0); g.x1 = Math.max(g.x1, hit.x1); g.y0 = Math.min(g.y0, hit.y0); g.y1 = Math.max(g.y1, hit.y1);
        g.seg.push(...hit.seg); groups = groups.filter(h => h !== hit);
      }
      groups.push(g);
    }
    groups.forEach((g, i) => {
      const horiz = g.x1 - g.x0 >= g.y1 - g.y0, len = (horiz ? g.x1 - g.x0 : g.y1 - g.y0) * k, dep = (horiz ? g.y1 - g.y0 : g.x1 - g.x0) * k;
      if (dep < 200) return;
      const cross = new Set(g.seg.filter(s => (horiz ? s[1] === s[3] : s[2] === s[4])).map(s => (horiz ? s[1] : s[2])));
      const bays = cross.size > 1 ? cross.size - 1 : Math.max(1, Math.round(len / 2700)), rows = dep > 1700 ? 2 : 1;
      objects.push({ type: 'rack', name: 'R' + (i + 1), x: X((g.x0 + g.x1) / 2), y: Y((g.y0 + g.y1) / 2), rot: horiz ? 0 : 90,
        bays, bayW: Math.round(len / bays), rows, depth: Math.round(rows === 2 ? (dep - 100) / 2 : dep), flue: 100 });
    });
    return objects;
  }
  const input = document.getElementById('dxfFile');
  document.getElementById('btnDxf').addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const f = input.files[0]; input.value = ''; if (!f) return;
    try {
      const seg = parse(await f.text());
      const w = parseFloat((prompt('Ancho real del dibujo en metros (de lado a lado). Sustituirá el plano actual.') || '').replace(',', '.'));
      if (!(w > 0)) return;
      const objects = build(seg, w);
      window.dxfImport({ app: 'warehouse-cad', version: 1, name: f.name.replace(/\.dxf$/i, ''), units: 'metric', objects });
    } catch (e) { alert('No se pudo importar: ' + e.message); }
  });
})();

// Al volver con «atrás», recargar para no pisar datos añadidos en otra página.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

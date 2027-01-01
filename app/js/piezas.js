/* Lista de piezas orientativa. Solo paletización convencional. */
(() => {
  window.calcPiezas = (objects) => {
    const parts = new Map(); let skipped = 0;
    const clean = (t) => String(t || '').replace(/[;\r\n]/g, ' ').replace(/^[=+\-@\t]+/, '').trim();
    const add = (o, name, measure, qty) => { const k = [name, measure, clean(o.fabricante) || 'Sin indicar', clean(o.modelo) || '-', o.material === 'usado' ? 'Segunda mano' : 'Nuevo'].join(';'); parts.set(k, (parts.get(k) || 0) + qty); };
    for (const o of objects) {
      if (o.type !== 'rack' || o.obra === 'existente') continue;
      if (o.kind !== 'selective') { skipped++; continue; }
      const cotas = String(o.cotas || '').split(/[^0-9]+/).map(Number).filter(n => n > 0);
      const beamLevels = cotas.length || o.levels - 1;
      const height = o.montante > 0 ? o.montante : cotas.length ? Math.max(...cotas) + 700 : o.levels * (o.levelH || 1500);
      const rows = o.rows === 2 ? 2 : 1, frames = (o.bays + 1) * rows;
      add(o, 'Bastidor', height + ' x ' + o.depth, frames);
      add(o, 'Placa base', '-', frames * 2);
      if (beamLevels > 0) add(o, 'Larguero', String(o.bayW), o.bays * beamLevels * 2 * rows);
    }
    return { parts, skipped };
  };
  const btn = document.getElementById('btnPiezas');
  if (btn) btn.addEventListener('click', () => {
    const { parts, skipped } = window.calcPiezas(window.getProject().objects);
    if (!parts.size) return alert('No hay estanterías de paletización convencional en el plano.');
    const csv = ['Pieza;Medida (mm);Fabricante;Modelo;Material;Cantidad', ...[...parts].map(([k, q]) => k + ';' + q),
      'AVISO: lista orientativa sin validación estructural. No incluye anclajes ni accesorios.',
      ...(skipped ? ['Estanterías de otro tipo no contadas: ' + skipped] : [])].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'lista-piezas.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
})();

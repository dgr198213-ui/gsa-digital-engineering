/* Lista de piezas orientativa. Solo paletización convencional. */
(() => {
  document.getElementById('btnPiezas').addEventListener('click', () => {
    const parts = new Map(); let skipped = 0;
    const add = (name, measure, qty) => { const k = name + ';' + measure; parts.set(k, (parts.get(k) || 0) + qty); };
    for (const o of window.getProject().objects) {
      if (o.type !== 'rack') continue;
      if (o.kind !== 'selective') { skipped++; continue; }
      const cotas = String(o.cotas || '').split(/[^0-9]+/).map(Number).filter(n => n > 0);
      const beamLevels = cotas.length || o.levels - 1;
      const height = o.montante > 0 ? o.montante : cotas.length ? Math.max(...cotas) + 700 : o.levels * (o.levelH || 1500);
      const rows = o.rows === 2 ? 2 : 1, frames = (o.bays + 1) * rows;
      add('Bastidor', height + ' x ' + o.depth, frames);
      add('Placa base', '-', frames * 2);
      if (beamLevels > 0) add('Larguero', String(o.bayW), o.bays * beamLevels * 2 * rows);
    }
    if (!parts.size) return alert('No hay estanterías de paletización convencional en el plano.');
    const csv = ['Pieza;Medida (mm);Cantidad', ...[...parts].map(([k, q]) => k + ';' + q),
      'AVISO: lista orientativa sin validación estructural. No incluye anclajes ni accesorios.',
      ...(skipped ? ['Estanterías de otro tipo no contadas: ' + skipped] : [])].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'lista-piezas.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
})();

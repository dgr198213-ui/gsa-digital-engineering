/* PDF de fondo para calcar. No se guarda ni se envía a ningún sitio. */
(() => {
  const input = document.getElementById('pdfFile'), btn = document.getElementById('btnPdf');
  btn.addEventListener('click', () => {
    if (window.underlay) { window.underlay = null; btn.textContent = 'PDF de fondo'; dispatchEvent(new Event('resize')); } else input.click();
  });
  input.addEventListener('change', async () => {
    const f = input.files[0]; input.value = ''; if (!f) return;
    const n = parseFloat((prompt('Escala del plano: 1/…  (por ejemplo, 75)') || '').replace(',', '.'));
    if (!(n > 0)) return;
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
      const page = await pdf.getPage(1), base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(4, 4000 / Math.max(base.width, base.height)) });
      const img = document.createElement('canvas'); img.width = viewport.width; img.height = viewport.height;
      await page.render({ canvasContext: img.getContext('2d'), viewport }).promise;
      const mm = 25.4 / 72 * n;
      window.underlay = { img, w: base.width * mm, h: base.height * mm };
      btn.textContent = 'Quitar PDF'; dispatchEvent(new Event('resize'));
    } catch (e) { alert('No se pudo abrir el PDF: ' + e.message); }
  });
})();

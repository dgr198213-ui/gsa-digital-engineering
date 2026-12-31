import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type Underlay = { img: HTMLCanvasElement; width: number; height: number }

// Primera página, a escala 1:n. Solo en memoria: no se guarda ni se envía.
export async function loadPdfUnderlay(file: File, scaleDenominator: number): Promise<Underlay> {
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise
  const page = await pdf.getPage(1), base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, 4000 / Math.max(base.width, base.height)) })
  const img = document.createElement('canvas'); img.width = viewport.width; img.height = viewport.height
  await page.render({ canvasContext: img.getContext('2d')!, viewport }).promise
  const mm = 25.4 / 72 * scaleDenominator
  return { img, width: base.width * mm, height: base.height * mm }
}

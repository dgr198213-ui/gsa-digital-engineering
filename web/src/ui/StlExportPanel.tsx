import type { RackSystem } from '../domain/model'
import { rackSystemToSTL, rackSystemToBinarySTL, rackSystemToPartSTLs } from '../geometry/stlExport'

type Props = {
  system: RackSystem
  setStatus: (status: string) => void
}

function downloadBlob(content: BlobPart | Uint8Array, filename: string, type: string) {
  const blob = content instanceof Uint8Array
    ? new Blob([content.buffer as ArrayBuffer], { type })
    : new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function StlExportPanel({ system, setStatus }: Props) {
  const safeName = system.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  function exportAsciiSTL() {
    const stl = rackSystemToSTL(system)
    downloadBlob(stl, `${safeName}.stl`, 'model/stl')
    setStatus('STL ASCII exportado')
  }

  function exportBinarySTL() {
    const binary = rackSystemToBinarySTL(system)
    downloadBlob(binary, `${safeName}_binary.stl`, 'model/stl')
    setStatus('STL binario exportado')
  }

  function exportPartSTLs() {
    const partStls = rackSystemToPartSTLs(system)
    let count = 0
    for (const [partId, stl] of partStls) {
      const safePartId = partId.replace(/[^a-zA-Z0-9_]/g, '_')
      downloadBlob(stl, `${safeName}_${safePartId}.stl`, 'model/stl')
      count++
    }
    setStatus(`${count} STL de piezas exportados`)
  }

  return (
    <div className="stl-export-panel">
      <h4>Exportar 3D</h4>
      <div className="stl-export-actions">
        <button className="btn muted" onClick={exportAsciiSTL}>
          STL ASCII
        </button>
        <button className="btn muted" onClick={exportBinarySTL}>
          STL Binario
        </button>
        <button className="btn muted" onClick={exportPartSTLs}>
          STL por pieza
        </button>
      </div>
      <p className="hint">El STL no incluye unidades. Los coordenadas son en milímetros.</p>
    </div>
  )
}

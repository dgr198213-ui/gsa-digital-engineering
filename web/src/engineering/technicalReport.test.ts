import { describe, expect, it } from 'vitest'
import { generateTechnicalReport, reportToText } from './technicalReport'
import { createProject } from '../domain/model'
import { createConventionalRack } from '../domain/rackSystem'

describe('technicalReport', () => {
  function makeProjectAndSystem() {
    const project = createProject('Test Project')
    const system = createConventionalRack({
      x: 0, y: 0, bayCount: 2, bayWidthMm: 2700, depthMm: 1100, heightMm: 6000,
      levels: 3, palletsPerLevel: 2, palletWidthMm: 1200, palletDepthMm: 1000,
      uprightWidthMm: 90, bracePanels: 4, includeAnchors: true, includeProtectors: true,
    }, 'test-rack')
    project.entities.push(system)
    return { project, system }
  }

  it('generates a technical report with all sections', () => {
    const { project, system } = makeProjectAndSystem()
    const report = generateTechnicalReport(system, project)
    
    expect(report.reportId).toContain('REP-')
    expect(report.projectName).toBe('Test Project')
    expect(report.systemName).toBe('Sistema convencional')
    expect(report.sections.length).toBeGreaterThanOrEqual(8)
    
    const sectionTitles = report.sections.map(s => s.title)
    expect(sectionTitles).toContain('1. INFORMACION DEL PROYECTO')
    expect(sectionTitles).toContain('2. ESPECIFICACION DEL EQUIPO (UNE-EN 15629:2009)')
    expect(sectionTitles).toContain('3. ANALISIS ESTRUCTURAL (UNE-EN 15512:2021+A1:2024)')
    expect(sectionTitles).toContain('4. VALIDACION DEL EQUIPO (UNE 58014:2025)')
    expect(sectionTitles).toContain('5. PLACA DE CARACTERISTICAS (UNE-EN 15635:2010)')
    expect(sectionTitles).toContain('6. REQUISITOS DE SEGURIDAD (NTP 852)')
  })

  it('includes disclaimer', () => {
    const { project, system } = makeProjectAndSystem()
    const report = generateTechnicalReport(system, project)
    
    expect(report.disclaimer).toContain('AVISO LEGAL')
    expect(report.disclaimer).toContain('No constituye certificado')
    expect(report.disclaimer).toContain('persona competente')
  })

  it('converts report to text', () => {
    const { project, system } = makeProjectAndSystem()
    const report = generateTechnicalReport(system, project)
    const text = reportToText(report)
    
    expect(text).toContain('INFORME TECNICO')
    expect(text).toContain('Test Project')
    expect(text).toContain('UNE-EN 15629')
    expect(text).toContain('UNE-EN 15512')
    expect(text).toContain('UNE 58014')
    expect(text).toContain('UNE-EN 15635')
    expect(text).toContain('NTP 852')
    expect(text).toContain('AVISO LEGAL')
  })

  it('includes structural analysis results', () => {
    const { project, system } = makeProjectAndSystem()
    const report = generateTechnicalReport(system, project)
    const analysisSection = report.sections.find(s => s.title.includes('ANALISIS ESTRUCTURAL'))
    
    expect(analysisSection).toBeDefined()
    expect(analysisSection!.content).toContain('verificaciones')
    expect(analysisSection!.content).toContain('γG = 1.35')
    expect(analysisSection!.content).toContain('γQ = 1.50')
  })

  it('includes specification validation', () => {
    const { project, system } = makeProjectAndSystem()
    const report = generateTechnicalReport(system, project)
    const specSection = report.sections.find(s => s.title.includes('ESPECIFICACION'))
    
    expect(specSection).toBeDefined()
    expect(specSection!.standardReference).toBe('UNE-EN 15629:2009')
    expect(specSection!.content).toContain('Validacion de especificacion')
  })
})

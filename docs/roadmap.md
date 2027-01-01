# Roadmap

## Hito 0 — Base de repositorio
- [x] Estructura inicial Python/FastAPI.
- [x] Configuración local de PostGIS mediante Compose.
- [x] Endpoint de salud y prueba.
- [x] Documentación conceptual inicial.
- [ ] CI operativa en GitHub Actions (pytest, Ruff, typecheck, vitest y build); pendiente: cobertura y auditoría continua de dependencias.
- [ ] Decisión de alojamiento y política de acceso del repositorio.

## Hito 1 — Fundaciones
- [ ] Configuración tipada y gestión de entornos.
- [ ] SQLAlchemy 2 y Alembic.
- [ ] IAM, roles y auditoría.
- [ ] Core: clientes, instalaciones, zonas y activos.
- [ ] Integridad multi-instalación y pruebas.

## Hito 2 — Catálogo y gemelo digital
- [ ] Taxonomía de familias de almacenamiento.
- [ ] Catálogo mixto global/local.
- [ ] Sistemas, componentes y relaciones.
- [ ] Revisiones técnicas y procedencia.
- [ ] Geometría 2D y transformaciones.

## Hito 3 — CAD y documentos
- [ ] Importación DXF con conservación del original.
- [ ] Normalización y validación geométrica.
- [x] Exportación DXF (backend `POST /cad/dxf/export`, inicial).
- [ ] Trabajos asíncronos y artefactos.
- [ ] Evaluación de opciones de escritura DWG por adaptador.

## Hito 4 — Inspección y mantenimiento
- [ ] Inspecciones, mediciones y evidencias.
- [ ] Incidencias y estados auditables.
- [ ] Reparación con verificación separada.
- [ ] Informes básicos.

## Hito 5 — Ingeniería controlada
- [ ] Registro de fuentes normativas y ediciones.
- [ ] Criterios candidatos y flujo de aprobación.
- [ ] Materiales, acciones y combinaciones.
- [ ] Análisis reproducible y aprobación competente.
- [ ] Placas de carga con snapshot inmutable.

## Hito 6 — IA y analítica
- [ ] AI Gateway y panel de proveedores.
- [ ] Políticas de datos, límites y presupuestos.
- [ ] Evaluación de extracción documental.
- [ ] Indicadores y mapas de incidencias.

## Criterios de salida MVP
- Pruebas automatizadas.
- Autorización e aislamiento por instalación.
- Historial reconstruible.
- Importación DXF probada con archivos de referencia autorizados.
- Flujo de inspección y reparación verificable.
- Restauración de backup demostrada.
- Validación funcional con una instalación real autorizada.

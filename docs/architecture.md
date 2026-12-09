# Arquitectura técnica

## Decisión
Adoptar un monolito modular. Los módulos comparten despliegue y base de datos, pero mantienen límites de dominio, contratos y dependencias explícitas. No introducir microservicios en el MVP.

## Despliegue objetivo
- Servidor local de oficina, siempre encendido (hardware pendiente de seleccionar).
- Acceso de usuarios mediante navegador en LAN autorizada.
- FastAPI como backend.
- PostgreSQL + PostGIS como persistencia.
- Almacenamiento local para planos, fotografías, informes y evidencias.
- Trabajadores separados del proceso HTTP para exportaciones CAD y generación documental.
- Copias de seguridad locales e independientes; probar restauración periódicamente.

## Módulos
1. IAM: usuarios, roles, permisos y sesiones.
2. Core/Facility: clientes, instalaciones, zonas y activos.
3. Catalog: familias, fabricantes, modelos, variantes y revisiones.
4. Racking: sistemas y componentes instalados.
5. Geometry: marcos de coordenadas, parámetros, colocación y revisiones.
6. Structural: materiales, acciones, combinaciones y ejecuciones de análisis.
7. Rules: fuentes, criterios, aplicabilidad, validación y aprobación.
8. CAD: dibujos, revisiones, importación/exportación y trabajos asíncronos.
9. Inspection: inspecciones, mediciones, incidencias y evidencias.
10. Maintenance: órdenes, acciones, evidencias y verificaciones.
11. Documents: documentos, revisiones y objetos almacenados.
12. Signs: placas de carga y sus snapshots técnicos.
13. Analytics: indicadores y mapas de incidencias.
14. AI Gateway: proveedores, modelos, políticas, presupuesto y uso.
15. Audit: eventos y registro de operaciones.

## Principios
- El gemelo digital y los datos técnicos versionados son la fuente de verdad.
- DXF/DWG/PDF son representaciones derivadas y trazables.
- Geometría canónica en milímetros; convenciones de ejes y transformaciones documentadas.
- PostGIS sirve para consultas espaciales; no sustituye un kernel CAD.
- Procesos CAD y PDF se ejecutan como trabajos asíncronos.
- Los adaptadores desacoplan el dominio de motores CAD concretos.
- Los cálculos y reglas de ingeniería deben ser deterministas, reproducibles y aprobados.

## Límites
El scaffold no implementa todavía autenticación, persistencia de dominio, migraciones, motor estructural ni escritura DWG. El servidor físico y el sistema operativo de despliegue están pendientes de confirmación.

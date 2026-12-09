# Architecture Decision Records

Registrar aquí decisiones arquitectónicas con estado (propuesta, aceptada, sustituida), contexto, decisión, alternativas y consecuencias.

## ADR-0001 — Monolito modular
- Estado: aceptada como dirección inicial.
- Contexto: volumen inicial bajo y necesidad de minimizar coste y complejidad operativa.
- Decisión: backend único con módulos de dominio separados y contratos explícitos.
- Consecuencia: despliegue simple; disciplina estricta para evitar dependencias cruzadas.

## ADR-0002 — Oficina local y acceso LAN
- Estado: objetivo acordado; hardware pendiente.
- Decisión: base de datos y ficheros locales en infraestructura de oficina, con acceso por LAN autorizada.
- Consecuencia: definir backups, recuperación, disponibilidad y seguridad antes de producción.

# ADR-0001: Monolito modular para el MVP

- **Estado:** Aceptado.
- **Fecha:** 2026-12-09.

## Contexto

La primera entrega será utilizada por personal interno y debe operar con infraestructura local de oficina y acceso LAN. El volumen inicial y el equipo de desarrollo no justifican la complejidad operativa de microservicios.

## Decisión

Implementar un monolito modular con FastAPI, PostgreSQL/PostGIS y workers para tareas de larga duración. Cada módulo mantiene límites de dominio, contratos y dependencias explícitas.

## Consecuencias

- Despliegue, observabilidad y copias más sencillos.
- Transacciones coherentes en una única base de datos.
- Se requiere disciplina para evitar dependencias cruzadas entre módulos.
- Los workers CAD/documentales podrán separarse como procesos sin convertir cada dominio en un microservicio.
- La extracción futura de un módulo será una decisión basada en necesidades reales.

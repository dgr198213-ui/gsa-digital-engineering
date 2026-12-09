# ADR-0002: Despliegue local-first

- **Estado:** Aceptado como objetivo inicial; hardware pendiente.
- **Fecha:** 2026-12-09.

## Contexto

La aplicación está destinada inicialmente al equipo interno de GSA. Se ha definido una base de datos local y acceso por LAN.

## Decisión

Diseñar para un servidor o equipo de oficina que aloje API, PostgreSQL/PostGIS, almacenamiento y workers. No depender de una base de datos cloud para el MVP.

## Consecuencias

- PostgreSQL no se expone a Internet.
- El host definitivo, sistema operativo, dominio interno y responsable de operación deben confirmarse.
- Se requieren copias diarias, una copia independiente y pruebas de restauración.
- El acceso remoto queda fuera del alcance inicial.

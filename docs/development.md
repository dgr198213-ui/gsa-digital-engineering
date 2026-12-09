# Desarrollo local

## Entorno Python

Se requiere Python 3.12 o posterior. En Windows PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
Copy-Item .env.example .env
```

## PostgreSQL/PostGIS

```powershell
docker compose up -d db
docker compose ps
```

La publicación de puerto está limitada a `127.0.0.1`. Las credenciales de ejemplo son solo para desarrollo local y deben sustituirse antes de cualquier despliegue.

## API y pruebas

```powershell
uvicorn gsa.api.main:app --reload
pytest
ruff check .
```

El endpoint `/health` confirma que el proceso HTTP responde; no realiza una consulta a PostgreSQL. La configuración de sesiones SQLAlchemy está preparada, pero todavía no existen modelos de dominio ni migraciones iniciales.

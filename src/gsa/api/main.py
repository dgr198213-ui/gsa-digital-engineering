from fastapi import FastAPI

from gsa.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="API inicial de la plataforma GSA Digital Engineering.",
)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    """Basic process health check; does not imply database readiness."""
    return {"status": "ok", "service": "gsa-digital-engineering"}

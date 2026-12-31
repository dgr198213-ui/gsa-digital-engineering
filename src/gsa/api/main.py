from fastapi import FastAPI

from gsa.api.cad import router as cad_router
from gsa.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.2.0",
    description="API de GSA Digital Engineering con servicios CAD 2D iniciales.",
)
app.include_router(cad_router)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    """Basic process health check; does not imply database readiness."""
    return {"status": "ok", "service": "gsa-digital-engineering"}

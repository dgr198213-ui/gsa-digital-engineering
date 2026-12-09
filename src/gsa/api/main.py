from fastapi import FastAPI

app = FastAPI(
    title="GSA Digital Engineering API",
    version="0.1.0",
    description="API inicial de la plataforma de ingeniería GSA.",
)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    """Basic process health check; does not imply database readiness."""
    return {"status": "ok", "service": "gsa-digital-engineering"}

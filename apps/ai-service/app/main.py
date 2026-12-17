from fastapi import FastAPI

from app.config import get_settings
from app.routers import health


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Slotwise AI Service",
        version="0.1.0",
        # Interactive docs are useful locally but not exposed in production.
        docs_url=None if settings.env == "production" else "/docs",
        redoc_url=None,
    )
    app.include_router(health.router)
    return app


app = create_app()

import uvicorn

from app.config import get_settings


def main() -> None:
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",  # noqa: S104 - must accept traffic from outside the container
        port=8000,
        log_level=settings.log_level,
        # Healthcheck probes would flood the access log.
        access_log=False,
    )


if __name__ == "__main__":
    main()

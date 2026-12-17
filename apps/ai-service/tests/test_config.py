import pytest
from pydantic import ValidationError

from app.config import Settings


def test_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("AI_ENV", "AI_LOG_LEVEL", "AI_PORT"):
        monkeypatch.delenv(name, raising=False)

    settings = Settings()

    assert settings.env == "development"
    assert settings.log_level == "info"
    assert settings.port == 8000


def test_reads_prefixed_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_ENV", "production")
    monkeypatch.setenv("AI_PORT", "9000")

    settings = Settings()

    assert settings.env == "production"
    assert settings.port == 9000


@pytest.mark.parametrize(("name", "value"), [("AI_PORT", "0"), ("AI_ENV", "staging")])
def test_rejects_invalid_values(monkeypatch: pytest.MonkeyPatch, name: str, value: str) -> None:
    monkeypatch.setenv(name, value)

    with pytest.raises(ValidationError):
        Settings()


def test_docs_hidden_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi.testclient import TestClient

    from app import config, main

    monkeypatch.setenv("AI_ENV", "production")
    config.get_settings.cache_clear()
    try:
        client = TestClient(main.create_app())
        assert client.get("/docs").status_code == 404
    finally:
        config.get_settings.cache_clear()

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_returns_ok() -> None:
    client = TestClient(create_app())

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "ai-service", "version": "0.1.0"}


def test_unknown_route_returns_404() -> None:
    client = TestClient(create_app())

    assert client.get("/does-not-exist").status_code == 404

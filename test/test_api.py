from fastapi.testclient import TestClient

from app.main import app


def test_health():
    res = TestClient(app).get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}

def test_model_status_bentuk():
    with TestClient(app) as client:
        res = client.get("/api/model/status")
    assert res.status_code == 200
    body = res.json()
    assert "state" in body
    assert "n_images" in body
    assert "n_subjects" in body
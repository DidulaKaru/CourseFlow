"""Vercel serves the backend project from its main.py; a rewrite would change the path FastAPI sees."""

import json
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_backend_vercel_config_has_no_rewrites() -> None:
    # Vercel routes backend-framework requests by the rewritten destination, so a catch-all rewrite to
    # /api/index.py makes every route (including /docs and /api/health) answer 404.
    config = json.loads((BACKEND_DIR / "vercel.json").read_text(encoding="utf-8"))
    assert "rewrites" not in config
    assert "routes" not in config


def test_backend_entrypoint_serves_the_api_at_the_requested_path() -> None:
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)
    assert client.get("/api/health").status_code == 200
    assert client.get("/docs").status_code == 200

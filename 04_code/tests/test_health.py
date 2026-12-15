"""P9 : route de santé publique — l'API et la base répondent ; 503 si la base tombe."""
from sqlalchemy.exc import OperationalError

import src.api.app as appmod
from tests.phase_d_fixtures import build, teardown


def test_health_ok_and_db_down():
    client, ids, s = build()
    try:
        r = client.get("/health")
        assert r.status_code == 200 and r.json()["db"] == "ok" and r.headers["cache-control"] == "no-store"

        class Broken:
            def execute(self, *a, **k):
                raise OperationalError("SELECT 1", {}, Exception("down"))

            def rollback(self):
                pass

            def close(self):
                pass

        appmod.app.dependency_overrides[appmod.get_db] = lambda: Broken()
        r = client.get("/health")
        assert r.status_code == 503 and r.json() == {"status": "degraded", "db": "down"}
    finally:
        teardown()

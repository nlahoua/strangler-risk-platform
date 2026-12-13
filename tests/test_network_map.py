"""'Netzwerk' page: the network map must match docker-compose.yml - new containers appear automatically."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

yaml = pytest.importorskip("yaml")

ROOT = Path(__file__).resolve().parent.parent
MAP = ROOT / "frontend" / "public" / "data" / "network.json"


def test_network_map_is_up_to_date(tmp_path):
    """Regenerates the map and compares: whoever adds a container must regenerate the map."""
    before = MAP.read_text(encoding="utf-8")
    try:
        subprocess.run([sys.executable, str(ROOT / "scripts" / "build_network_map.py")], check=True, capture_output=True)
        after = MAP.read_text(encoding="utf-8")
    finally:
        MAP.write_text(before, encoding="utf-8")
    assert after == before, "network.json ist veraltet – bitte `python scripts/build_network_map.py` ausführen"


def test_every_compose_service_and_network_is_on_the_map():
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    data = json.loads(MAP.read_text(encoding="utf-8"))
    assert {c["service"] for c in data["containers"]} == set(compose["services"])
    assert set(compose["networks"]) <= {n["name"] for n in data["networks"]}
    services = {c["service"] for c in data["containers"]} | {"host"}
    for link in data["links"]:
        assert link["from"] in services and link["to"] in services, link
    # Every database is connected to exactly its own product
    for c in data["containers"]:
        if c["group"] == "database":
            sql = [l for l in data["links"] if l["kind"] == "sql" and l["to"] == c["service"]]
            assert [l["from"] for l in sql] == [c["product"]], c["service"]

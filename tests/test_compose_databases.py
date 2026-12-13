"""Database per product (ADR-0006): static check of docker-compose.yml - ten databases 1:1, 5 vs. 5 hosting classes."""
from pathlib import Path

import pytest

yaml = pytest.importorskip("yaml")

ROOT = Path(__file__).resolve().parent.parent
COMPOSE = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
SERVICES = COMPOSE["services"]
PRODUCTS = ["trade-credit", "pos-credit", "loan-origination", "credit-underwriting", "surety-bonds",
            "integration-hub", "statement-analytics", "partner-compliance", "default-scoring", "syndicate-desk"]
CLOUD = {"credit-underwriting", "statement-analytics", "partner-compliance", "default-scoring", "syndicate-desk"}


def networks(service):
    n = service.get("networks", [])
    return sorted(n if isinstance(n, list) else n.keys())


def test_ten_databases_split_five_to_five():
    dbs = {name: s for name, s in SERVICES.items() if name.startswith("db-")}
    assert sorted(dbs) == sorted(f"db-{p}" for p in PRODUCTS)
    names = [s["container_name"] for s in dbs.values()]
    assert len(set(names)) == 10
    assert sum(n.startswith("OnPremises_") for n in names) == 5
    assert sum(n.startswith("CloudHosting_") for n in names) == 5


@pytest.mark.parametrize("product", PRODUCTS)
def test_each_database_belongs_to_exactly_one_product(product):
    db = SERVICES[f"db-{product}"]
    app = SERVICES[product]
    cloud = product in CLOUD
    expected_name = ("CloudHosting_" if cloud else "OnPremises_") + f"{product}-db"
    assert db["container_name"] == expected_name
    # Only in its own internal pair network, without published ports, with a memory limit
    assert networks(db) == [f"db-{product}"]
    assert COMPOSE["networks"][f"db-{product}"]["internal"] is True
    assert "ports" not in db
    assert db.get("mem_limit")
    # No other service is attached to the pair network
    members = [n for n, s in SERVICES.items() if f"db-{product}" in networks(s)]
    assert sorted(members) == sorted([product, f"db-{product}"])
    # The product container knows the container name and hosting class of its database
    env = app["environment"]
    assert env["PLATFORM_DB_CONTAINER"] == expected_name
    assert env["PLATFORM_DB_HOSTING"] == ("CLOUD_HOSTING" if cloud else "ON_PREMISES")
    assert f"//db-{product}:5432/" in env["SPRING_DATASOURCE_URL"]
    assert ("sslmode=require" if cloud else "sslmode=disable") in env["SPRING_DATASOURCE_URL"]
    assert db["environment"]["DB_TLS"] == ("required" if cloud else "off")
    assert app["depends_on"][f"db-{product}"]["condition"] == "service_healthy"


def test_monolith_and_gateway_have_no_database_access():
    for name in ("backend", "frontend", "ki-auditor"):
        assert not [n for n in networks(SERVICES[name]) if n.startswith("db-")], name

"""The remaining lifetime of a cached query result, `cache_expires_in` on `/api/query` (#843)."""

# Third Party
import pytest
from litestar.testing import create_test_client

# Project
from hyperglass.state import use_state
from hyperglass.settings import Settings
from hyperglass.models.api import Query
from hyperglass.state.redis import RedisManager
from hyperglass.models.config.params import Params
from hyperglass.models.config.devices import Devices

TIMEOUT = 120
QUERY_TYPE = "__hyperglass_frr_bgp_route__"


def body(target="192.0.2.0/24"):
    return {"queryLocation": "test", "queryType": QUERY_TYPE, "queryTarget": target}


def cache_key(target="192.0.2.0/24"):
    query = Query(queryLocation="test", queryType=QUERY_TYPE, queryTarget=target)
    return f"hyperglass.query.{query.digest()}"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(Settings, "disable_ui", True)
    # Project
    from hyperglass.api import routes

    state = use_state()
    state.redis.set("params", Params(cache={"timeout": TIMEOUT}))
    state.redis.set(
        "devices",
        Devices(
            {
                "name": "test",
                "address": "192.0.2.1",
                "platform": "frr",
                "structured_output": False,
                "credential": {"username": "test", "password": "test"},
                "attrs": {"source4": "192.0.2.1", "source6": "2001:db8::1"},
            }
        ),
    )

    async def execute(data):
        return "output"

    monkeypatch.setattr(routes, "_execute_query", execute)

    with create_test_client([routes.query]) as test_client:
        yield test_client


def test_ttl_follows_redis():
    redis = use_state().redis
    redis.set("expiring", "value")
    redis.expire("expiring", expire_in=30)
    redis.set("forever", "value")

    assert redis.ttl("expiring") == 30
    assert redis.ttl("forever") == -1
    assert redis.ttl("missing") == -2


def test_miss_returns_the_new_entry_lifetime(client):
    response = client.post("/api/query", json=body()).json()

    assert response["cached"] is False
    assert response["cache_expires_in"] == TIMEOUT


def test_hit_returns_the_lifetime_after_renewal(client):
    client.post("/api/query", json=body())
    redis = use_state().redis
    redis.expire(cache_key(), expire_in=50)

    response = client.post("/api/query", json=body()).json()

    # Read after the hit renewed the expiry, not before.
    assert response["cached"] is True
    assert response["cache_expires_in"] == TIMEOUT
    assert redis.ttl(cache_key()) == TIMEOUT


def test_hit_returns_the_key_ttl(client, monkeypatch):
    client.post("/api/query", json=body())
    seen = []

    def ttl(self, key):
        seen.append(key)
        return 37

    monkeypatch.setattr(RedisManager, "ttl", ttl)
    response = client.post("/api/query", json=body()).json()

    assert response["cached"] is True
    assert response["cache_expires_in"] == 37
    assert seen == [cache_key()]


@pytest.mark.parametrize("ttl", [-1, -2], ids=["no_expiry", "missing_key"])
def test_entry_without_lifetime_is_null(client, monkeypatch, ttl):
    monkeypatch.setattr(RedisManager, "ttl", lambda self, key: ttl)

    response = client.post("/api/query", json=body()).json()

    assert response["cache_expires_in"] is None
    assert "cache_expires_in" in response

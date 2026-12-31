"""A password file that cannot be read is not described to the visitor (#851)."""

# Standard Library
from unittest.mock import Mock

# Third Party
import pytest

# Project
from hyperglass.models.config.devices import Devices

# hyperglass.api reads state when it is imported, so import what needs it inside the tests,
# after the autouse fixture in conftest.py has seeded the isolated store.

DEVICE_USER = "device-user"
PROXY_USER = "jump-user"
PROXY_ADDRESS = "192.0.2.5"
QUERY = {
    "queryLocation": "test",
    "queryType": "__hyperglass_frr_bgp_route__",
    "queryTarget": "192.0.2.0/24",
}


@pytest.fixture
def query(client, state, tmp_path, monkeypatch):
    """Return a function that loses one password file, then sends a query to the API."""
    # Project
    from hyperglass.execution.drivers import ssh, ssh_netmiko

    connect = Mock()
    monkeypatch.setattr(ssh, "open_tunnel", connect)
    monkeypatch.setattr(ssh_netmiko, "open_session", connect)

    def send(broken: str, contents=None):
        files = {}
        for name in ("device", "proxy"):
            files[name] = tmp_path / f"{name}-secret"
            files[name].write_text("password\n")
        device = {
            "name": "test",
            "address": "192.0.2.1",
            "platform": "frr",
            "structured_output": False,
            "credential": {"username": DEVICE_USER, "password_file": files["device"]},
            "attrs": {"source4": "192.0.2.1", "source6": "2001:db8::1"},
        }
        if broken == "proxy":
            device["proxy"] = {
                "address": PROXY_ADDRESS,
                "platform": "linux_ssh",
                "credential": {"username": PROXY_USER, "password_file": files["proxy"]},
            }
        # Validated here, as at startup: the file must exist until the configuration is loaded.
        state.cache.set("devices", Devices(device))
        if contents is None:
            files[broken].unlink()
        else:
            files[broken].write_bytes(contents)
        response = client.post("/api/query", json=QUERY)
        connect.assert_not_called()
        return response

    return send


@pytest.mark.parametrize("broken", ("device", "proxy"))
@pytest.mark.parametrize(
    "contents,reason",
    (
        (None, "The device password could not be read"),
        (b"\n", "The device password is empty"),
        (b"\xff\xfe", "The device password could not be read"),
    ),
    ids=("missing", "empty", "binary"),
)
def test_response_names_neither_the_user_nor_the_file(query, tmp_path, broken, contents, reason):
    response = query(broken, contents)

    assert response.status_code == 500
    body = response.json()
    # The whole response: nothing else can hold a setting.
    assert set(body) == {"output", "level", "keywords"}
    assert body["level"] == "danger"
    assert sorted(body["keywords"]) == sorted((reason, "test"))
    for private in (DEVICE_USER, PROXY_USER, PROXY_ADDRESS, str(tmp_path), "-secret"):
        assert private not in response.text

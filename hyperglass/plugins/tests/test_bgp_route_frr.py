"""FRR BGP Route Parsing Tests."""

# flake8: noqa
# Standard Library
import json
from pathlib import Path

# Third Party
import pytest

# Project
from hyperglass.state import use_state
from hyperglass.models.config.devices import Device
from hyperglass.models.data.bgp_route import BGPRouteTable

# Local
from ._fixtures import MockDevice
from .._builtin.bgp_route_frr import BGPRoutePluginFrr

DEPENDS_KWARGS = {
    "depends": [
        "hyperglass/models/tests/test_util.py::test_check_legacy_fields",
        "hyperglass/external/tests/test_rpki.py::test_rpki",
    ],
    "scope": "session",
}

SAMPLE = Path(__file__).parent.parent.parent.parent / ".samples" / "frr_bgp_route.json"


def _tester(sample: str):
    plugin = BGPRoutePluginFrr()

    device = MockDevice(
        name="Test Device",
        address="127.0.0.1",
        group="Test Network",
        credential={"username": "", "password": ""},
        platform="frr",
        structured_output=True,
        directives=["__hyperglass_frr_bgp_route_table__"],
        attrs={"source4": "192.0.2.1", "source6": "2001:db8::1"},
    )

    query = type("Query", (), {"device": device})

    result = plugin.process(output=(sample,), query=query)
    assert isinstance(result, BGPRouteTable), "Invalid parsed result"
    assert hasattr(result, "count"), "BGP Table missing count"
    assert result.count > 0, "BGP Table count is 0"


@pytest.mark.dependency(**DEPENDS_KWARGS)
def test_frr_route_sample():
    with SAMPLE.open("r") as file:
        sample = file.read()
    return _tester(sample)


FIXTURES = Path(__file__).parent / "fixtures"


def _process(sample: str):
    plugin = BGPRoutePluginFrr()
    device = MockDevice(
        name="Test Device",
        address="127.0.0.1",
        group="Test Network",
        credential={"username": "", "password": ""},
        platform="frr",
        structured_output=True,
        directives=["__hyperglass_frr_bgp_route_table__"],
        attrs={"source4": "192.0.2.1", "source6": "2001:db8::1"},
    )
    query = type("Query", (), {"device": device})
    return plugin.process(output=(sample,), query=query)


def test_frr_route_not_in_table_is_empty():
    assert _process((FIXTURES / "frr_route_empty.json").read_text()) is None


def test_frr_local_prefix_has_empty_as_path():
    result = _process((FIXTURES / "frr_route_local.json").read_text())

    assert result.count == 1
    assert result.routes[0].as_path == []


def test_frr_inaccessible_next_hop_without_metric():
    result = _process((FIXTURES / "frr_route_inaccessible_nexthop.json").read_text())

    assert result.count == 1
    assert result.routes[0].next_hop == "10.99.99.99"


def _process_vrf(outputs, platform: str = "frr", vrf: str = "LAB"):
    plugin = BGPRoutePluginFrr()
    device = MockDevice(
        name="Test Device",
        address="127.0.0.1",
        group="Test Network",
        credential={"username": "", "password": ""},
        platform=platform,
        structured_output=True,
        vrf=vrf,
        directives=[f"__hyperglass_{platform}_bgp_route_table__"],
        attrs={"source4": "192.0.2.1", "source6": "2001:db8::1"},
    )
    query = type("Query", (), {"device": device})
    return plugin.process(output=tuple(outputs), query=query)


@pytest.mark.parametrize("platform", ("frr", "vyos", "sonic", "cumulus_linux"))
def test_frr_vrf_route_uses_device_vrf(platform):
    # `show bgp vrf LAB ipv4 unicast <prefix> json` carries no VRF name (#134).
    result = _process_vrf([(FIXTURES / "frr_vrf_route.json").read_text()], platform=platform)

    assert result.count == 1
    assert result.vrf == "LAB"


@pytest.mark.parametrize("platform", ("frr", "vyos", "sonic", "cumulus_linux"))
def test_frr_vrf_aspath_uses_vrf_name_from_output(platform):
    # Regexp and community output carries `vrfName`, which wins over the device setting.
    outputs = [(FIXTURES / f"frr_vrf_aspath{family}.json").read_text() for family in (4, 6)]
    result = _process_vrf(outputs, platform=platform, vrf="CONFIGURED")

    assert result.count == 2
    assert result.vrf == "LAB"


def test_frr_route_without_vrf_is_default():
    result = _process((FIXTURES / "frr_route_local.json").read_text())

    assert result.vrf == "default"


@pytest.mark.parametrize(
    ("segments", "as_path", "origin"),
    [
        (
            [{"type": "as-sequence", "list": [174]}, {"type": "as-set", "list": [13335, 64512]}],
            [174, 13335, 64512],
            0,
        ),
        (
            [
                {"type": "as-sequence", "list": [174]},
                {"type": "as-set", "list": [13335, 64512]},
                {"type": "as-sequence", "list": [64513]},
            ],
            [174, 13335, 64512, 64513],
            64513,
        ),
    ],
    ids=["trailing-set", "mid-path-set"],
)
def test_frr_as_set_origin(segments, as_path, origin):
    """A path that ends in an AS_SET has no single origin AS (RFC 6811 section 2, #701)."""
    sample = json.loads(SAMPLE.read_text())
    sample["paths"][0]["aspath"]["segments"] = segments
    route = next(r for r in _process(json.dumps(sample)).routes if r.as_path == as_path)
    assert route.as_set_origin is (origin == 0)
    assert route.source_as == origin


def _local_aspath(family: int, local_as=64512, aggregator=None, path: str = ""):
    """Parse a VRF AS path fixture whose route has an empty path (#840).

    `local_as` replaces the top-level `localAS`; `None` removes it.
    """
    data = json.loads((FIXTURES / f"frr_vrf_aspath{family}.json").read_text())
    if local_as is None:
        del data["localAS"]
    else:
        data["localAS"] = local_as
    route = next(iter(data["routes"].values()))[0]
    route["path"] = path
    if aggregator is not None:
        route["aggregatorAs"] = aggregator
        route["aggregatorId"] = "10.0.0.9"
    return _process_vrf([json.dumps(data)]).routes[0]


@pytest.mark.parametrize("family", (4, 6))
def test_frr_empty_path_origin_is_local_as(family):
    """A route with an empty AS path takes the origin from `localAS` (#840)."""
    route = _local_aspath(family)

    assert route.as_path == []
    assert route.source_as == 64512 != int(use_state("params").primary_asn)


@pytest.mark.parametrize("local_as", [None, 0, "", "bogus", True, 4294967296, {"as": 1}])
@pytest.mark.parametrize("family", (4, 6))
def test_frr_empty_path_without_valid_local_as(family, local_as):
    """A missing or unreadable `localAS` falls back to `primary_asn` and keeps the route."""
    route = _local_aspath(family, local_as=local_as)

    assert route.as_path == []
    assert route.source_as == int(use_state("params").primary_asn)


@pytest.mark.parametrize("family", (4, 6))
def test_frr_empty_path_aggregator_wins_over_local_as(family):
    """An AGGREGATOR on an empty-path route still names the origin, as before #840."""
    route = _local_aspath(family, aggregator=64700)

    assert route.source_as == 64700
    assert route.source_rid == "10.0.0.9"


@pytest.mark.parametrize(
    ("path", "as_path", "origin"),
    [("174 13335", [174, 13335], 13335), ("174 {13335 64513}", [174, 13335, 64513], 0)],
    ids=["nonempty", "trailing-set"],
)
@pytest.mark.parametrize("family", (4, 6))
def test_frr_nonempty_path_ignores_local_as(family, path, as_path, origin):
    route = _local_aspath(family, path=path)

    assert route.as_path == as_path
    assert route.source_as == origin


def test_frr_local_as_stays_with_its_response():
    """IPv4 and IPv6 replies each keep their own `localAS`."""
    replies = []
    for family, local_as in ((4, 64512), (6, 64513)):
        data = json.loads((FIXTURES / f"frr_vrf_aspath{family}.json").read_text())
        data["localAS"] = local_as
        replies.append(json.dumps(data))

    result = _process_vrf(replies)

    assert [route.source_as for route in result.routes] == [64512, 64513]


def test_frr_detail_route_without_local_as_uses_primary_asn():
    """A single-prefix reply carries no `localAS`, so a local route keeps `primary_asn`."""
    route = _process((FIXTURES / "frr_route_local.json").read_text()).routes[0]

    assert route.source_as == int(use_state("params").primary_asn)


@pytest.mark.parametrize("path", ("(65001 65002)", "[65001 65002]"))
@pytest.mark.parametrize("family", (4, 6))
def test_frr_confederation_only_path_is_local(family, path):
    """A path of only confederation segments is empty, so its origin is the local AS."""
    route = _local_aspath(family, path=path)

    assert route.as_path == []
    assert route.source_as == 64512


def _frr_fixture_with_nexthops(fixture: str, nexthops: list) -> str:
    sample = json.loads((FIXTURES / fixture).read_text())
    route = next(iter(sample["routes"].values()))
    route[0]["nexthops"] = nexthops
    return json.dumps(sample)


NEXTHOP_CASES = pytest.mark.parametrize(
    ("fixture", "first", "second", "afi"),
    [
        ("frr_vrf_aspath4.json", "192.0.2.2", "192.0.2.254", "ipv4"),
        ("frr_vrf_aspath6.json", "2001:db8::2", "2001:db8::254", "ipv6"),
    ],
    ids=["ipv4", "ipv6"],
)


@NEXTHOP_CASES
def test_frr_route_prefers_used_next_hop(fixture, first, second, afi):
    """A later nexthop marked used is returned instead of the first one (#839)."""
    baseline = _process_vrf([(FIXTURES / fixture).read_text()])
    sample = _frr_fixture_with_nexthops(
        fixture,
        [
            {"ip": first, "afi": afi, "metric": 0, "accessible": True, "used": False},
            {"ip": second, "afi": afi, "metric": 0, "accessible": True, "used": True},
        ],
    )

    result = _process_vrf([sample])

    assert result.count == baseline.count
    assert result.vrf == baseline.vrf
    route = result.routes[0]
    assert route.next_hop == second
    assert route.model_dump(exclude={"next_hop"}) == baseline.routes[0].model_dump(
        exclude={"next_hop"}
    )


@NEXTHOP_CASES
def test_frr_route_falls_back_to_first_next_hop_without_used(fixture, first, second, afi):
    """With no nexthop marked used, the first one remains the next hop (#839)."""
    baseline = _process_vrf([(FIXTURES / fixture).read_text()])
    sample = _frr_fixture_with_nexthops(
        fixture,
        [
            {"ip": first, "afi": afi, "metric": 0, "accessible": True, "used": False},
            {"ip": second, "afi": afi, "metric": 0, "accessible": True, "used": False},
        ],
    )

    route = _process_vrf([sample]).routes[0]

    assert route.next_hop == first
    assert route.model_dump(exclude={"next_hop"}) == baseline.routes[0].model_dump(
        exclude={"next_hop"}
    )


def test_frr_route_ignores_used_ipv6_link_local_next_hop():
    """FRR marks the link-local hop used; the global next hop is returned (#839)."""
    fixture = "frr_vrf_aspath6.json"
    baseline = _process_vrf([(FIXTURES / fixture).read_text()])
    sample = _frr_fixture_with_nexthops(
        fixture,
        [
            {
                "ip": "2001:db8::2",
                "afi": "ipv6",
                "metric": 0,
                "accessible": True,
                "scope": "global",
                "used": False,
            },
            {
                "ip": "fe80::2",
                "afi": "ipv6",
                "metric": 0,
                "accessible": True,
                "scope": "link-local",
                "used": True,
            },
        ],
    )

    route = _process_vrf([sample]).routes[0]

    assert route.next_hop == "2001:db8::2"
    assert route.model_dump(exclude={"next_hop"}) == baseline.routes[0].model_dump(
        exclude={"next_hop"}
    )

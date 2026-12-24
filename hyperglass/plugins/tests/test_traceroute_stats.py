"""Hop statistics on every parser, and MikroTik traceroute honouring structured_output."""

# Standard Library
import json
from types import SimpleNamespace
from pathlib import Path

# Project
from hyperglass.models.data.traceroute import TracerouteHop, TracerouteResult
from hyperglass.plugins._builtin.trace_route_frr import parse_frr_traceroute
from hyperglass.plugins._builtin.trace_route_mikrotik import TraceroutePluginMikrotik
from hyperglass.plugins._builtin.trace_route_standard import parse_standard_traceroute

FIXTURES = Path(__file__).parent / "fixtures"


def test_hop_derives_statistics_from_probes():
    hop = TracerouteHop(hop_number=1, rtt1=1.0, rtt2=None, rtt3=3.0, sent_count=3)
    assert (hop.loss_pct, hop.last_rtt, hop.best_rtt, hop.worst_rtt) == (33, 3.0, 1.0, 3.0)


def test_hop_keeps_native_statistics():
    hop = TracerouteHop(hop_number=1, rtt1=1.0, sent_count=10, loss_pct=0, best_rtt=0.5)
    assert (hop.loss_pct, hop.best_rtt) == (0, 0.5)


def test_standard_parser_fills_loss_sent_last_best_worst():
    result = parse_standard_traceroute(
        "1 * * *\n2 192.0.2.1 1.0 ms * 3.0 ms\n3 192.0.2.2 0.5 ms", "192.0.2.2", "test"
    )
    timeout, partial, single = result.hops
    assert (timeout.sent_count, timeout.loss_pct, timeout.last_rtt) == (3, 100, None)
    assert (partial.sent_count, partial.loss_pct, partial.best_rtt, partial.worst_rtt) == (
        3,
        33,
        1.0,
        3.0,
    )
    assert (single.sent_count, single.loss_pct, single.last_rtt) == (1, 0, 0.5)


def test_frr_parser_fills_sent_and_loss():
    result = parse_frr_traceroute(
        "traceroute to 192.0.2.2 (192.0.2.2), 30 hops max, 60 byte packets\n"
        " 1  192.0.2.1  0.084 ms\n 2  *\n 3  192.0.2.2  1.500 ms",
        "192.0.2.2",
        "test",
    )
    hops = {hop.hop_number: hop for hop in result.hops}
    assert (hops[1].sent_count, hops[1].loss_pct, hops[1].last_rtt) == (1, 0, 0.084)
    assert (hops[2].sent_count, hops[2].loss_pct) == (1, 100)


def test_mikrotik_traceroute_stays_text_when_structured_output_is_off():
    raw = json.loads((FIXTURES / "mikrotik-live" / "trace.json").read_text())["raw"]
    query = SimpleNamespace(
        query_target="1.1.1.1", device=SimpleNamespace(structured_output=False, name="lab-mikrotik")
    )
    result = TraceroutePluginMikrotik().process(output=tuple(raw), query=query)
    assert not isinstance(result, TracerouteResult)
    assert isinstance(result, tuple) and "1.1.1.1" in result[0]


def test_all_probes_contribute_to_statistics():
    result = parse_standard_traceroute(
        "1 192.0.2.1 1 ms 2 ms 3 ms * *\n2 * * * 192.0.2.2 0 ms 8 ms",
        "192.0.2.2",
        "test",
    )
    first, second = result.hops
    assert (first.sent_count, first.loss_pct, first.avg_rtt) == (5, 40, 2)
    assert "extra_rtts" not in first.model_dump()
    assert second.model_dump()["avg_rtt"] == 4
    assert (second.sent_count, second.loss_pct, second.avg_rtt) == (5, 60, 4)
    assert (second.best_rtt, second.worst_rtt, second.last_rtt) == (0, 8, 8)
    assert not second.is_timeout


def test_multipath_keeps_rtts_and_timeouts_separate():
    text = "1 a (2001:db8::1) 1 ms b (2001:db8::2) 40 ms * 2001:db8::1 3 ms"
    result = parse_standard_traceroute(text, "2001:db8::3", "test")
    assert result.hop_count == 1
    a, b, timeout = result.hops
    assert (a.ip_address, a.hostname, a.sent_count, a.avg_rtt) == ("2001:db8::1", "a", 2, 2)
    assert (b.ip_address, b.hostname, b.sent_count, b.avg_rtt) == ("2001:db8::2", "b", 1, 40)
    assert timeout.is_timeout and timeout.sent_count == 1
    assert result.raw_output == text


def test_as_path_uses_one_known_responder_per_hop():
    result = TracerouteResult(
        source="test",
        target="192.0.2.1",
        hops=[
            TracerouteHop(hop_number=1),
            TracerouteHop(hop_number=1, asn="174", org="First"),
            TracerouteHop(hop_number=1, asn="3356"),
            TracerouteHop(hop_number=2, asn="174"),
            TracerouteHop(hop_number=2, asn="3356"),
            TracerouteHop(hop_number=3, asn="13335"),
        ],
    )
    assert result.as_path_summary == "174 -> 13335"
    assert result.as_path_detailed == "174 (First) -> 13335"
    assert result.as_path_data == [{"asn": "174", "org": "First"}, {"asn": "13335", "org": None}]
    assert result.unique_asns == ["13335", "174", "3356"]

"""Parse FRR traceroute output to structured data."""

# Standard Library
import re
import typing as t

# Project
from hyperglass.models.data.traceroute import TracerouteResult

# Local
from .._traceroute import TraceroutePlugin, run_parser, debug_parser, parse_traceroute
from .trace_route_standard import parse_standard_traceroute


def parse_frr_traceroute(
    output: t.Union[str, t.Sequence[str]], target: str, source: str
) -> TracerouteResult:
    """Parse an FRR traceroute text response."""
    return parse_traceroute(output, target, source, _parse_text)


class FrrTracerouteTable(TracerouteResult):
    """FRR traceroute table parser."""

    @classmethod
    def parse_text(cls, text: str, target: str, source: str) -> TracerouteResult:
        """FRR uses standard Linux probes with packet metadata in the header."""
        result = parse_standard_traceroute(text, target, source)
        header = re.search(r"(\d+)\s+hops\s+max.*?(\d+)\s+byte", text)
        if header:
            result.max_hops = int(header[1])
            result.packet_size = int(header[2])
        return result


_parse_text = debug_parser("FRR", FrrTracerouteTable.parse_text)


class TraceroutePluginFrr(TraceroutePlugin):
    """Parse FRR traceroute output."""

    platforms: t.Sequence[str] = ("frr", "sonic", "cumulus_linux")
    directives: t.Sequence[str] = (
        "__hyperglass_frr_traceroute__",
        "__hyperglass_sonic_traceroute__",
        "__hyperglass_cumulus_linux_traceroute__",
    )
    common: bool = False

    def parse(
        self, output: t.Union[str, t.Sequence[str]], target: str, source: str
    ) -> TracerouteResult:
        """Parse FRR traceroute output."""
        return run_parser(output, target, source, _parse_text)

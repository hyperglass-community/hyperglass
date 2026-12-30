"""Parse numbered traceroute output from Linux and network device CLIs."""

# Standard Library
import re
import typing as t
from ipaddress import ip_address

# Project
from hyperglass.models.data.traceroute import TracerouteHop, TracerouteResult

# Local
from .._traceroute import TraceroutePlugin, run_parser

PLATFORMS = (
    "arista_eos",
    "juniper",
    "cisco_ios",
    "cisco_xr",
    "cisco_nxos",
    "bird",
    "openbgpd",
    "vyos",
    "vyos_1_3",
    "tnsr",
    "nokia_sros",
    "extreme_exos",
    "extreme_vsp",
    "hp_comware",
    "ipinfusion_ocnos",
    "aruba_aoscx",
    "dell_os10",
    "fortinet",
    "paloalto_panos",
)


_PROBE = re.compile(r"\*|(?<![\w.:])<?(\d+(?:\.\d+)?)\s*(?:msec|ms)\b")


def _parse_hop(number: int, body: str) -> t.List[TracerouteHop]:
    """Group probes by responding address without assigning ECMP timeouts to a peer."""
    body = re.sub(r"<MPLS:[^>]*>|\[MPLS:[^\]]*\]", "", body)
    names: t.Dict[str, str] = {}
    probes: t.List[t.Tuple[t.Optional[str], t.Optional[float]]] = []
    address = None
    offset = 0
    for match in _PROBE.finditer(body):
        previous = None
        for token in body[offset : match.start()].split():
            try:
                address = str(ip_address(token.strip("()")))
            except ValueError:
                previous = token
            else:
                if token.startswith("(") and previous and previous != address:
                    names[address] = previous
                previous = token
        offset = match.end()
        rtt = float(match[1]) if match[1] else None
        probes.append((address if rtt is not None else None, rtt))

    if not probes:
        raise ValueError("Unrecognized traceroute hop")
    responders = {ip for ip, _ in probes if ip is not None}
    single = next(iter(responders)) if len(responders) == 1 else None
    groups: t.Dict[t.Optional[str], t.List[t.Optional[float]]] = {}
    for ip, rtt in probes:
        groups.setdefault(ip or single, []).append(rtt)

    hops = []
    for ip, values in groups.items():
        first = (values + [None] * 3)[:3]
        replies = [value for value in values if value is not None]
        hop = TracerouteHop(
            hop_number=number,
            ip_address=ip,
            hostname=names.get(ip) if ip else None,
            rtt1=first[0],
            rtt2=first[1],
            rtt3=first[2],
            sent_count=len(values),
            loss_pct=round((len(values) - len(replies)) * 100 / len(values)),
            last_rtt=replies[-1] if replies else None,
            best_rtt=min(replies, default=None),
            worst_rtt=max(replies, default=None),
        )
        if len(values) > 3 and replies:
            hop._probe_average = sum(replies) / len(replies)
        hops.append(hop)
    return hops


def parse_standard_traceroute(text: str, target: str, source: str) -> TracerouteResult:
    """Keep all responders and probe statistics for each TTL."""
    hops = []
    for line in text.splitlines():
        match = re.match(r"^\s*(\d+)\s+(.+)$", line)
        if match:
            hops.extend(_parse_hop(int(match[1]), match[2]))
    if not hops:
        raise ValueError("No numbered traceroute hops")
    return TracerouteResult(target=target, source=source, hops=hops, raw_output=text)


class TraceroutePluginStandard(TraceroutePlugin):
    """Parse standard traceroute formats and retain unfamiliar output as text."""

    platforms: t.Sequence[str] = PLATFORMS
    directives: t.Sequence[str] = tuple(f"__hyperglass_{p}_traceroute__" for p in PLATFORMS)

    def parse(
        self, output: t.Union[str, t.Sequence[str]], target: str, source: str
    ) -> TracerouteResult:
        """Parse standard numbered traceroute output."""
        return run_parser(output, target, source, parse_standard_traceroute)

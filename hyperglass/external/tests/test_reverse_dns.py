"""PTR work is bounded and cannot delay the initial traceroute response."""

# Standard Library
import socket
import asyncio
import threading
from types import SimpleNamespace
from datetime import UTC, datetime
from unittest.mock import Mock, AsyncMock
from concurrent.futures import ThreadPoolExecutor

# Third Party
import pytest

# Project
from hyperglass.state import use_state
from hyperglass.external import reverse_dns
from hyperglass.models.config.params import Params
from hyperglass.models.data.traceroute import TracerouteResult


def set_reverse_dns(**config):
    use_state().cache.set("params", Params(structured={"ip_enrichment": {"reverse_dns": config}}))


def trace():
    return TracerouteResult(
        target="1.1.1.1",
        source="test",
        hops=[
            {"hop_number": 1, "ip_address": "1.1.1.1", "hostname": "supplied.example"},
            {"hop_number": 2, "ip_address": "8.8.8.8"},
            {"hop_number": 3, "ip_address": "8.8.8.8"},
            {"hop_number": 4, "ip_address": "9.9.9.9"},
        ],
    )


def single_hop(address):
    return TracerouteResult(
        target=address, source="test", hops=[{"hop_number": 1, "ip_address": address}]
    )


@pytest.mark.asyncio
async def test_ptr_deduplicates_missing_hosts_and_preserves_router_names(monkeypatch):
    calls = []

    def lookup(address):
        calls.append(address)
        if address == "9.9.9.9":
            raise socket.herror("no PTR")
        return "resolved.example", [], [address]

    monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
    output = trace()
    await reverse_dns.enrich_hostnames(output)
    assert sorted(calls) == ["8.8.8.8", "9.9.9.9"]
    assert [hop.hostname for hop in output.hops] == [
        "supplied.example",
        "resolved.example",
        "resolved.example",
        None,
    ]


@pytest.mark.asyncio
async def test_slow_resolver_has_no_unbounded_queue(monkeypatch):
    release = threading.Event()
    started = threading.Event()

    def lookup(address):
        started.set()
        release.wait(2)
        return "late.example", [], [address]

    with ThreadPoolExecutor(max_workers=1) as executor:
        monkeypatch.setattr(reverse_dns, "_executor", executor)
        monkeypatch.setattr(reverse_dns, "_slots", threading.BoundedSemaphore(1))
        set_reverse_dns(workers=1, lookup_timeout=0.02, query_timeout=0.05)
        monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
        try:
            assert await reverse_dns.lookup_hostname("8.8.8.8") is None
            assert started.is_set()
            # The timed-out libc call still holds the only slot. The waiting
            # batch expires without submitting to the executor.
            output = single_hop("9.9.9.9")
            await reverse_dns.enrich_hostnames(output)
            assert output.hops[0].hostname is None
            assert executor._work_queue.qsize() == 0
        finally:
            release.set()


@pytest.mark.asyncio
async def test_overlapping_traces_wait_for_a_ptr_worker(monkeypatch):
    release = threading.Event()
    started = asyncio.Event()
    contended = asyncio.Event()
    loop = asyncio.get_running_loop()
    calls = []

    class ObservedSlots(threading.BoundedSemaphore):
        def acquire(self, blocking=True, timeout=None):
            acquired = super().acquire(blocking, timeout)
            if not acquired:
                contended.set()
            return acquired

    def lookup(address):
        calls.append(address)
        if address == "8.8.8.8":
            loop.call_soon_threadsafe(started.set)
            assert release.wait(2)
        return "resolved.example", [], [address]

    with ThreadPoolExecutor(max_workers=1) as executor:
        monkeypatch.setattr(reverse_dns, "_executor", executor)
        monkeypatch.setattr(reverse_dns, "_slots", ObservedSlots(1))
        monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
        set_reverse_dns(workers=1)
        first = single_hop("8.8.8.8")
        second = single_hop("9.9.9.9")
        async with asyncio.timeout(2), asyncio.TaskGroup() as tasks:
            tasks.create_task(reverse_dns.enrich_hostnames(first))
            try:
                await started.wait()
                tasks.create_task(reverse_dns.enrich_hostnames(second))
                await contended.wait()
            finally:
                release.set()
        assert calls == ["8.8.8.8", "9.9.9.9"]
        assert first.hops[0].hostname == second.hops[0].hostname == "resolved.example"


@pytest.mark.asyncio
async def test_entire_ptr_batch_has_a_deadline(monkeypatch):
    finished = asyncio.Event()

    async def never_finishes(address):
        try:
            await asyncio.Event().wait()
        finally:
            finished.set()

    monkeypatch.setattr(reverse_dns, "lookup_hostname", never_finishes)
    set_reverse_dns(query_timeout=0.02)
    output = trace()
    async with asyncio.timeout(1):
        await reverse_dns.enrich_hostnames(output)
    assert finished.is_set()
    assert output.hops[1].hostname is None


@pytest.mark.asyncio
async def test_response_precedes_ptr_and_poll_receives_enriched_cache(monkeypatch):
    # Project
    from hyperglass.api import routes

    state = use_state()
    state.cache.set("params", Params(structured={"ip_enrichment": {"enrich_traceroute": True}}))
    output = trace()
    monkeypatch.setattr(routes, "_execute_query", AsyncMock(return_value=output))
    release = asyncio.Event()

    async def resolve(address):
        if address == "9.9.9.9":
            await release.wait()
        return "resolved.example"

    lookup = AsyncMock(side_effect=resolve)
    monkeypatch.setattr(reverse_dns, "lookup_hostname", lookup)
    # Inline IP/ASN enrichment already completed before this background phase.
    enrich_ip = AsyncMock(side_effect=AssertionError("Repeated inline enrichment"))
    monkeypatch.setattr(TracerouteResult, "enrich_with_ip_enrichment", enrich_ip)
    query = SimpleNamespace(
        summary=lambda: "trace",
        digest=lambda: "a" * 64,
        timestamp=datetime.now(UTC),
        random=lambda: "random",
        force=False,
        query_variables={},
        _validated_target="192.0.2.1",
        device=SimpleNamespace(structured_output=True, id="test", name="Test"),
        directive=SimpleNamespace(id="traceroute", name="Traceroute"),
    )
    response = await routes.query.fn(state, SimpleNamespace(), query)
    assert response.content["enrichment"] == "pending"
    generation = response.content["enrichment_generation"]
    assert response.content["output"]["hops"][1]["hostname"] is None
    lookup.assert_not_awaited()
    async with asyncio.TaskGroup() as tasks:
        tasks.create_task(response.background())
        try:
            async with asyncio.timeout(1):
                while True:
                    partial = await routes.query_enrichment.fn(response.content["id"])
                    if partial["output"]["hops"][1]["hostname"]:
                        break
                    await asyncio.sleep(0.01)
            assert partial["status"] == "pending"
            assert partial["enrichment_generation"] == generation
            assert partial["output"]["hops"][1]["hostname"] == "resolved.example"
            assert partial["output"]["hops"][3]["hostname"] is None
        finally:
            release.set()
    cached = await routes.query_enrichment.fn(response.content["id"])
    assert cached["status"] == "complete"
    assert cached["enrichment_generation"] == generation
    assert cached["output"]["hops"][1]["hostname"] == "resolved.example"
    assert cached["output"]["hops"][3]["hostname"] == "resolved.example"
    enrich_ip.assert_not_awaited()


@pytest.mark.asyncio
async def test_ptr_worker_failure_stops_other_progress(monkeypatch):
    started = asyncio.Event()
    release = asyncio.Event()

    async def lookup(address):
        if address == "8.8.8.8":
            await started.wait()
            raise RuntimeError("resolver failure")
        started.set()
        await release.wait()
        return "late.example"

    monkeypatch.setattr(reverse_dns, "lookup_hostname", lookup)
    progress = Mock()
    output = trace()
    with pytest.raises(ExceptionGroup, match="unhandled errors"):
        await reverse_dns.enrich_hostnames(output, on_progress=progress)
    release.set()
    await asyncio.sleep(0)
    progress.assert_not_called()
    assert output.hops[3].hostname is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "address",
    [
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "127.0.0.1",
        "169.254.1.1",
        "100.64.0.1",
        "192.0.2.1",
        "0.0.0.0",  # noqa: S104 (PTR input)
        "224.0.0.1",
        "240.0.0.1",
        "::",
        "::1",
        "fc00::1",
        "fe80::1",
        "fec0::1",
        "ff02::1",
        "2001:db8::1",
        "::ffff:10.0.0.1",
        "2606:4700:4700::1111%1",
        "64:ff9b::a00:1",
        "64:ff9b::808:808",
        "3fff::1",
        "2002:a00:1::",
        "2001:0:a00:1::",
        "not-an-address",
    ],
)
async def test_nonpublic_hops_never_reach_resolver(monkeypatch, address):
    lookup = Mock(side_effect=AssertionError("Internal DNS lookup"))
    monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
    output = SimpleNamespace(hops=[SimpleNamespace(ip_address=address, hostname=None)])
    assert reverse_dns._missing_addresses(output) == {}
    await reverse_dns.enrich_hostnames(output)
    assert await reverse_dns.lookup_hostname(address) is None
    lookup.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "address,canonical",
    [
        ("2606:4700:4700::1111", "2606:4700:4700::1111"),
        ("::ffff:8.8.8.8", "8.8.8.8"),
    ],
)
async def test_public_ipv6_and_mapped_hops_resolve(monkeypatch, address, canonical):
    lookup = Mock(return_value=("public.example", [], [canonical]))
    monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
    output = SimpleNamespace(hops=[SimpleNamespace(ip_address=address, hostname=None)])
    await reverse_dns.enrich_hostnames(output)
    assert output.hops[0].hostname == "public.example"
    lookup.assert_called_once_with(canonical)


@pytest.mark.asyncio
async def test_ptr_limits_come_from_configuration(monkeypatch):
    calls = []

    def lookup(address):
        calls.append(address)
        return "resolved.example", [], [address]

    monkeypatch.setattr(reverse_dns.socket, "gethostbyaddr", lookup)
    monkeypatch.setattr(reverse_dns, "_executor", None)
    monkeypatch.setattr(reverse_dns, "_slots", None)
    set_reverse_dns(workers=2, max_addresses=1)
    output = trace()
    await reverse_dns.enrich_hostnames(output)
    assert calls == ["8.8.8.8"]
    assert reverse_dns._executor._max_workers == 2

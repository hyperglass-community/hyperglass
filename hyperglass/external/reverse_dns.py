"""Bounded, best-effort PTR enrichment after a traceroute response is sent."""

# Standard Library
import socket
import asyncio
from ipaddress import ip_address
from threading import Lock
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

# Project
from hyperglass.state import use_state
from hyperglass.util.validation import public_unicast


class _ResolverPool:
    """A resolver executor and its admission limit for one serving loop."""

    def __init__(self, workers: int):
        self.loop = asyncio.get_running_loop()
        self.executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="hyperglass-ptr")
        self.slots = asyncio.BoundedSemaphore(workers)

    def release_on_completion(self, _future):
        try:
            self.loop.call_soon_threadsafe(self.slots.release)
        except RuntimeError:
            # A resolver thread can finish after its worker loop closes.
            if not self.loop.is_closed():
                raise


_resolver_pool: _ResolverPool | None = None
_pool_lock = Lock()


def _config():
    return use_state("params").structured.ip_enrichment.reverse_dns


def _pool() -> _ResolverPool:
    """Create the process-local pool on the worker's serving loop."""
    global _resolver_pool  # noqa: PLW0603
    with _pool_lock:
        if _resolver_pool is None:
            _resolver_pool = _ResolverPool(_config().workers)
        if _resolver_pool.loop is not asyncio.get_running_loop():
            raise RuntimeError("PTR resolver pool belongs to a different event loop")
        return _resolver_pool


def _public_address(address):
    """Return a canonical public unicast address, or None for an internal hop."""
    try:
        parsed = ip_address(address)
    except ValueError:
        return None
    if not public_unicast(parsed):
        return None
    return str(getattr(parsed, "ipv4_mapped", None) or parsed)


async def lookup_hostname(address: str):
    """Return a PTR hostname without blocking the event loop or queueing executor work."""
    address = _public_address(address)
    if address is None:
        return None
    pool = _pool()
    # The batch deadline also covers waiting for a worker.
    await pool.slots.acquire()
    try:
        future = pool.executor.submit(socket.gethostbyaddr, address)
    except Exception:
        pool.slots.release()
        raise
    # Cancelling the await does not stop a running libc DNS call.
    future.add_done_callback(pool.release_on_completion)
    try:
        result = await asyncio.wait_for(asyncio.wrap_future(future), _config().lookup_timeout)
    except (OSError, TimeoutError):
        return None
    hostname = result[0]
    if not hostname or len(hostname) > 253 or any(ord(char) < 33 for char in hostname):
        return None
    return hostname


def _missing_addresses(output):
    """Group missing hostnames by address up to the per-query budget."""
    max_addresses = _config().max_addresses
    pending = {}
    for hop in output.hops:
        if hop.hostname or not hop.ip_address:
            continue
        address = _public_address(hop.ip_address)
        if address is None:
            continue
        if address not in pending and len(pending) >= max_addresses:
            continue
        pending.setdefault(address, []).append(hop)
    return pending


async def enrich_hostnames(output, *, on_progress: Callable[[], None] | None = None) -> None:
    """Fill missing names within one shared deadline and a fixed address budget."""
    config = _config()
    pending = _missing_addresses(output)
    addresses = iter(pending)

    async def worker():
        for address in addresses:
            hostname = await lookup_hostname(address)
            if hostname:
                for hop in pending[address]:
                    if not hop.hostname:
                        hop.hostname = hostname
                if on_progress is not None:
                    on_progress()

    try:
        async with asyncio.timeout(config.query_timeout), asyncio.TaskGroup() as tasks:
            for _ in range(min(config.workers, len(pending))):
                tasks.create_task(worker())
    except TimeoutError:
        # Partial results remain useful; a missing name is not a failed query.
        pass

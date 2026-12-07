"""Tasks to be executed from web API."""

# Standard Library
import json
import typing as t
import asyncio
from datetime import datetime
from contextlib import contextmanager

# Third Party
from httpx import Headers
from litestar import Request

# Project
from hyperglass.log import log
from hyperglass.external import Webhook, network_info
from hyperglass.models.api import Query

# Local
from .client_address import resolve_client_address

if t.TYPE_CHECKING:
    # Project
    from hyperglass.models.config.params import Params

__all__ = ("enrich_query_output", "send_webhook")


async def process_headers(headers: Headers) -> t.Dict[str, t.Any]:
    """Filter out unwanted headers and return as a dictionary."""
    headers = dict(headers)
    header_keys = (
        "user-agent",
        "referer",
        "accept-encoding",
        "accept-language",
        "x-real-ip",
        "x-forwarded-for",
    )
    return {k: headers.get(k) for k in header_keys}


async def send_webhook(
    params: "Params",
    data: Query,
    request: Request,
    timestamp: datetime,
) -> t.NoReturn:
    """If webhooks are enabled, get request info and send a webhook."""
    try:
        if params.logging.http is not None and params.logging.http.enable:
            headers = await process_headers(headers=request.headers)

            peer = request.client.host if request.client else None
            host = resolve_client_address(request.headers, peer, params.web.client_ip)

            network_result = await network_info(host)

            async with Webhook(params.logging.http) as hook:
                await hook.send(
                    query={
                        **data.dict(),
                        "headers": headers,
                        "source": host,
                        "network": network_result.get(host, {}),
                        "timestamp": timestamp,
                    }
                )
    except Exception as err:
        log.bind(destination=params.logging.http.provider, error=str(err)).error(
            "Failed to send webhook: {}", repr(err)
        )


@contextmanager
def _coalesce_progress(publish: t.Callable[[], None]):
    """Group nearby progress updates and discard a queued update on exit."""
    progress: asyncio.TimerHandle | None = None

    def flush() -> None:
        nonlocal progress
        progress = None
        publish()

    def schedule() -> None:
        nonlocal progress
        if progress is None:
            progress = asyncio.get_running_loop().call_later(0.25, flush)

    try:
        yield schedule
    finally:
        if progress is not None:
            progress.cancel()


async def enrich_query_output(
    output: t.Any, cache: t.Any, cache_key: str, generation: str, *, hostnames_only: bool = False
) -> None:
    """Enrich a structured query result and update its cached representation."""
    # Project
    from hyperglass.models.data.bgp_route import BGPRouteTable
    from hyperglass.models.data.traceroute import TracerouteResult

    def publish(status: str) -> None:
        try:
            updated = cache.set_map_items_if(
                cache_key,
                expected_item="enrichment_generation",
                expected_value=generation,
                values={
                    "output": json.loads(output.export_json()),
                    "enrichment_status": status,
                },
            )
            if not updated:
                log.bind(cache_key=cache_key).debug(
                    "Discarded stale asynchronous enrichment result"
                )
        except Exception:
            log.exception("Failed to update asynchronously enriched query output")

    status = "complete"
    try:
        if isinstance(output, BGPRouteTable):
            await output.enrich_as_path_organizations()
            await output.enrich_with_ip_enrichment()
        elif isinstance(output, TracerouteResult):
            # Project
            from hyperglass.external.reverse_dns import enrich_hostnames
            from hyperglass.plugins._builtin.traceroute_ip_enrichment import (
                ZTracerouteIpEnrichment,
            )

            with _coalesce_progress(lambda: publish("pending")) as schedule_progress:
                if not hostnames_only:
                    await ZTracerouteIpEnrichment().enrich(output, include_hostnames=False)
                    schedule_progress()
                await enrich_hostnames(output, on_progress=schedule_progress)
    except Exception:
        status = "failed"
        log.exception("Failed to asynchronously enrich query output")

    publish(status)

"""Response model."""

# Standard Library
import typing as t

# Third Party
from pydantic import Field, BaseModel, StrictStr, ConfigDict

ResponseLevel = t.Literal["success"]
ResponseFormat = t.Literal[r"text/plain", r"application/json"]
EnrichmentStatus = t.Literal["complete", "pending", "failed"]

schema_query_output = {
    "title": "Output",
    "description": "Looking Glass Response",
    "example": """
BGP routing table entry for 1.1.1.0/24, version 224184946
BGP Bestpath: deterministic-med
Paths: (12 available, best #1, table default)
  Advertised to update-groups:
     1          40
  13335, (aggregated by 13335 172.68.129.1), (received & used)
    192.0.2.1 (metric 51) from 192.0.2.1 (192.0.2.1)
      Origin IGP, metric 0, localpref 250, valid, internal
      Community: 65000:1 65000:2
                """,
}

schema_query_level = {"title": "Level", "description": "Severity"}

schema_query_random = {
    "title": "Random",
    "description": "Random string to prevent client or intermediate caching.",
    "example": "504cbdb47eb8310ca237bf512c3e10b44b0a3d85868c4b64a20037dc1c3ef857",
}

schema_query_cached = {
    "title": "Cached",
    "description": "`true` if the response is from a previously cached query.",
}

schema_query_runtime = {
    "title": "Runtime",
    "description": "Time it took to run the query in seconds.",
    "example": 6,
}

schema_query_keywords = {
    "title": "Keywords",
    "description": "Relevant keyword values contained in the `output` field, which can be used for formatting.",
    "example": ["1.1.1.0/24", "best #1"],
}

schema_query_timestamp = {
    "title": "Timestamp",
    "description": "UTC Time at which the backend application received the query.",
    "example": "2020-04-18 14:45:37",
}

schema_query_refresh_in = {
    "title": "Refresh In",
    "description": "Seconds until a query sent with `force` may run this query on the device again. `0` means now; `null` when forced refresh is disabled. Only on successful responses.",
    "example": 30,
}

schema_query_cache_expires_in = {
    "title": "Cache Expires In",
    "description": "Seconds until the cached result of this query expires, read after the response was cached or found in the cache. `null` when the cache entry is gone or has no expiry. Only on successful responses.",
    "example": 120,
}

schema_query_format = {
    "title": "Format",
    "description": "Response [MIME Type](http://www.iana.org/assignments/media-types/media-types.xhtml). Supported values: `text/plain` and `application/json`.",
    "example": "text/plain",
}

schema_query_examples = [
    {
        "output": """
BGP routing table entry for 1.1.1.0/24, version 224184946
BGP Bestpath: deterministic-med
Paths: (12 available, best #1, table default)
  Advertised to update-groups:
     1          40
  13335, (aggregated by 13335 172.68.129.1), (received & used)
    192.0.2.1 (metric 51) from 192.0.2.1 (192.0.2.1)
      Origin IGP, metric 0, localpref 250, valid, internal
      Community: 65000:1 65000:2
                """,
        "level": "success",
        "keywords": ["1.1.1.0/24", "best #1"],
    }
]


class QueryResponse(BaseModel):
    """Query response model."""

    model_config = ConfigDict(
        json_schema_extra={
            "title": "Query Response",
            "description": "Looking glass response",
            "examples": schema_query_examples,
        }
    )

    output: t.Union[t.Dict, StrictStr] = Field(json_schema_extra=schema_query_output)
    id: StrictStr
    enrichment: EnrichmentStatus = "complete"
    enrichment_generation: str | None = None
    level: ResponseLevel = Field("success", json_schema_extra=schema_query_level)
    random: str = Field(json_schema_extra=schema_query_random)
    cached: bool = Field(json_schema_extra=schema_query_cached)
    runtime: int = Field(json_schema_extra=schema_query_runtime)
    keywords: t.List[str] = Field([], json_schema_extra=schema_query_keywords)
    timestamp: str = Field(json_schema_extra=schema_query_timestamp)
    format: ResponseFormat = Field("text/plain", json_schema_extra=schema_query_format)
    refresh_in: t.Optional[int] = Field(None, json_schema_extra=schema_query_refresh_in)
    cache_expires_in: t.Optional[int] = Field(None, json_schema_extra=schema_query_cache_expires_in)

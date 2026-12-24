## API Docs

Hyperglass generates documentation for the REST API from its OpenAPI schema and serves it with Stoplight Elements. The `docs` section sets the path, title and description of that documentation, the server URL used in request samples, and the heading, summary and description of each endpoint.

| Parameter          | Type    | Default Value                    | Description                                                                                                                                                                  |
| :----------------- | :------ | :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs.enable`      | Boolean | `false`                          | Enable or disable the REST API documentation. The documentation is off by default because it publishes the API schema; set `true` to serve it at `docs.path`.              |
| `docs.path`        | String  | /api/docs                        | Path to the REST API documentation.                                                                                                                                          |
| `docs.title`       | String  | {site_title} API Documentation | API docs title. `{site_title}` is replaced with the `site_title` value from the [top level parameters](index.md#top-level-parameters).                      |
| `docs.description` | String  |                                  | API docs description. Appears below the title.                                                                                                                               |
| `docs.base_url`    | URL     | https://lg.example.net           | Server URL for request samples and the try-it console. When you leave it unset, the documentation uses the host that serves it. Set it to the public URL of your looking glass. |

When `cache.refresh.enable` is `true`, a `POST /api/query` request can set `"force": true` to run the query on the device again instead of answering from the cache. Each successful response's `refresh_in` field gives the seconds until a forced query would run, or `null` when forced refresh is disabled. See [Forced refresh](../../install/caching.md#forced-refresh).

Each successful `POST /api/query` response also has `cache_expires_in`: the seconds until its cached result expires, or `null` when the cache entry is gone or has no expiry. See [Caching](../../install/caching.md).

When `query_limit.enable` is `true`, a `POST /api/query` request over the limit gets HTTP 429 with a `Retry-After` header, in seconds. See [Query Rate Limit](../../install/query-limit.md).

`GET /api/devices` and `GET /api/devices/{id}` list each location's query types in `directives`. Send an entry's `id` as `queryType` in `POST /api/query`. An entry also has the query type's `name`, `description`, `field_type` (`text`, `select` or `null`), whether it takes several targets (`multiple`), the `options` of a select field, and the [`variables`](../directives/index.md#variables) a query can set in `queryVariables`. `GET /api/queries` lists only the query type names, which `queryType` doesn't accept.

A `GET /api/devices/{id}` request for an ID that no device has gets HTTP 404, with [`messages.not_found`](messages.md) as `output`. `{type}` is [`web.text.query_location`](web-ui.md) and `{name}` is the requested ID.

When `share.enable` is `true`, `POST /api/share`, `GET /api/share/{id}` and `DELETE /api/share/{id}` copy a cached result into a snapshot, read it and delete it. They are not in the generated documentation; see [Share Snapshots](share.md#api).

`GET /api/query/{query_id}/enrichment` returns a result whose enrichment finishes after the response. It exists only when a query can defer its enrichment: with `structured.ip_enrichment.enrich_traceroute: true`, or with `enrich_bgproute: true` and `mode: async`. Otherwise it returns 404. See [IP Enrichment Examples](structured-output.md#ip-enrichment-examples).

### Endpoint Parameters

The `devices`, `info`, `queries` and `query` sections each take a `title`, `description` and `summary` string. `title` is the section heading the endpoint is grouped under, `summary` is shown beside the endpoint path, and `description` is shown in the endpoint's detail. If you set one of these sections, set all three keys.

| Parameter                  | Default Value                                                                               |
| :------------------------- | :------------------------------------------------------------------------------------------ |
| `docs.devices.title`       | Devices                                                                                     |
| `docs.devices.description` | List of all devices/locations with their identifiers, display names, groups and query types. |
| `docs.devices.summary`     | Devices List                                                                                |
| `docs.info.title`          | System Information                                                                          |
| `docs.info.description`    | General information about this looking glass.                                               |
| `docs.info.summary`        | System Information                                                                          |
| `docs.queries.title`       | Supported Queries                                                                           |
| `docs.queries.description` | List of supported query types.                                                              |
| `docs.queries.summary`     | Query Types                                                                                 |
| `docs.query.title`         | Submit Query                                                                                |
| `docs.query.description`   | Request a query response per-location.                                                      |
| `docs.query.summary`       | Query the Looking Glass                                                                     |

#### Example with Defaults

```yaml title="config.yaml"
docs:
    enable: false
    path: /api/docs
    title: "{site_title} API Documentation"
    description: ""
```

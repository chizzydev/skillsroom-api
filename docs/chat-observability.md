# Chat Observability

Skillsroom exposes chat performance metrics in two forms:

- `GET /community/chat/performance-metrics`: authenticated JSON for the admin observability page.
- `GET /metrics`: Prometheus text exposition for production scraping.

## Production Configuration

Set these environment variables on every API instance:

```bash
METRICS_EXPORT_ENABLED=true
METRICS_BEARER_TOKEN=<long random scrape token>
METRICS_INSTANCE_ID=<stable instance name, pod name, or host id>
```

In production, `/metrics` returns `503 METRICS_TOKEN_REQUIRED` unless `METRICS_BEARER_TOKEN` is configured.

## Prometheus Scrape Example

```yaml
scrape_configs:
  - job_name: skillsroom-api
    metrics_path: /metrics
    scheme: https
    bearer_token: <same token as METRICS_BEARER_TOKEN>
    static_configs:
      - targets:
          - api-1.skillsroom.example
          - api-2.skillsroom.example
```

## Key Metrics

- `skillsroom_chat_latency_ms{metric,percentile}`: p50/p95/p99/max for chat hot paths.
- `skillsroom_chat_operation_failures_total{metric}`: thrown failures by chat operation.
- `skillsroom_chat_http_requests_total`: tracked chat HTTP requests.
- `skillsroom_chat_http_failed_requests_total`: failed tracked chat HTTP requests.
- `skillsroom_chat_http_status_total{status}`: status-code buckets.
- `skillsroom_chat_http_route_requests_total{route}`: route-bucket request counts.
- `skillsroom_chat_http_route_failed_requests_total{route}`: route-bucket failures.
- `skillsroom_chat_sse_active_clients`: active realtime clients.
- `skillsroom_chat_sse_connections_opened_total`: total SSE opens.
- `skillsroom_chat_sse_connections_closed_total`: total SSE closes.
- `skillsroom_db_pool_connections{state}`: Postgres pool total/idle/waiting.
- `skillsroom_process_memory_bytes{state}` and `skillsroom_process_uptime_seconds`: process health context.

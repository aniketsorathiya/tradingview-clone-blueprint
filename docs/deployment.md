# Deployment, Scaling & Observability

## Kubernetes Topology

- **Ingress / Edge**: Envoy / NGINX Ingress + Cloudflare WAF/CDN for static assets and WebSocket termination.
- **Stateless Services** (HPA on CPU/Memory + custom connection count):
  - `ws-gateway` (Go/Rust, horizontal scaling with sticky/consistent hashing or stateless pub/sub)
  - `api-gateway` (REST/GraphQL)
  - `script-worker` (isolated WASM/V8 pods with strict seccomp/cgroups)
- **Stateful / Streaming**:
  - Kafka / Redpanda cluster (3+ brokers, replication factor 3)
  - ClickHouse cluster (sharded by `symbol_id`, replicated MergeTree)
  - PostgreSQL (Primary + Read Replicas + PgBouncer)
  - Redis Cluster (3 shards + replicas)

## Observability Stack
- **Metrics**: Prometheus + Grafana (tick-to-glass latency histogram, WS active connections, Kafka consumer lag, ClickHouse query p95).
- **Tracing**: OpenTelemetry across REST API, alert pipeline, and backtest workers.
- **Logging**: Structured JSON logs shipped to Loki / ELK.

## Disaster Recovery
- Multi-AZ deployment for Kafka, ClickHouse, PostgreSQL, and Redis.
- Continuous WAL archiving for PostgreSQL and daily Parquet snapshots of ClickHouse to S3.

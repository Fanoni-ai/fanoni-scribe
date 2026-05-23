# Tier 2 — Cloud Run deployment plan

**Target:** move the stack off `docker compose` on your laptop and onto managed
Google services. Same codebase, same Postgres schema, same RLS, same FHIR Store
adapter — just hosted on Cloud Run + Cloud SQL + Memorystore + GCS, with TLS,
auto-scaling, and zero local-only state.

This document is the blueprint. Concrete `gcloud` scripts land in `deploy/scripts/`
once you confirm the three decisions below.

---

## Target architecture

```
                       ┌────────────────────────────────────────┐
                       │            Internet (HTTPS)            │
                       └──────────────────┬─────────────────────┘
                                          ▼
                          ┌──────────────────────────────┐
                          │  Cloud Run · scribe          │  public, scale 0→N
                          │  (nginx + static React PWA)  │  *.app or LB
                          │  reverse-proxies /api/* ──┐  │
                          └───────────────────────────┼──┘
                                                      ▼
                          ┌──────────────────────────────┐
                          │  Cloud Run · api             │  internal-only
                          │  (Node 22, Express)          │  min=1, max=10
                          └───────┬───┬────────┬─────────┘
                                  │   │        │
                                  │   │        ├──► Vertex AI · Gemini
                                  │   │        ├──► Healthcare API · FHIR Store
                                  │   │        └──► GCS · audio bucket
                                  │   │
                                  ▼   ▼   (private IPs via VPC connector)
                  Cloud SQL · Postgres    Memorystore · Redis
                  (managed, PITR, daily   (BullMQ broker)
                   automated backups)

                          ┌──────────────────────────────┐
                          │  Cloud Run · worker          │  internal
                          │  (BullMQ poller, min=1)      │  scales 1→5 on
                          └──────────────────────────────┘  queue depth
```

**Single public origin** (the `scribe` service) avoids cross-origin cookie
issues for the refresh-token cookie. The `api` service is `--ingress=internal-and-cloud-load-balancing`
so only the scribe service (and the Cloud LB later) can reach it.

---

## Cost projection (us-central1, monthly)

| Component | Spec | $/mo |
|---|---|---|
| Cloud SQL · Postgres | `db-custom-1-3840` (1 vCPU, 3.75 GB), 10 GB SSD, HA off | ~$35 |
| Memorystore · Redis | Basic tier, 1 GB | ~$30 |
| Cloud Run · api | min=1, 1 vCPU, 512 MB, low traffic | ~$15 |
| Cloud Run · worker | min=1, 1 vCPU, 1 GB | ~$25 |
| Cloud Run · scribe | min=0, cold-start OK, 256 MB | ~$2 |
| VPC connector | smallest (`e2-micro` × 2) | ~$10 |
| Artifact Registry | <1 GB | ~$0 |
| Secret Manager | a dozen secrets | ~$0 |
| Logging / Monitoring | low volume | ~$5 |
| **Total (no LB, *.run.app URL)** | | **~$120** |
| + Cloud Load Balancer (optional Tier 2.3) | global LB + cert | +$18 |
| **Total (with LB + custom domain)** | | **~$140** |

Cheaper alternatives I considered:
- **Upstash Redis** — pay-per-request, $0 for our load. Skips Memorystore + VPC
  connector. Trade-off: external network hop, slightly higher latency.
- **db-f1-micro** — $9/mo Cloud SQL. Trade-off: 0.6 GB RAM is tight; Postgres
  swaps under any concurrent load. Not recommended once a clinic is live.
- **Run Redis as a Cloud Run sidecar** — not possible (Cloud Run doesn't do
  multi-container). Skip.

---

## Three decisions needed from you

### 1. Region

`us-central1` is the default and matches your existing FHIR Store + GCS bucket.
Latency from Lagos: ~150 ms (acceptable for non-streaming use).

Alternative: `europe-west4` (Netherlands) — lower latency to Africa (~90 ms).
But your existing FHIR Store and GCS bucket are in us-central1, so moving to
Europe means an extra cross-region hop (or migrating those too).

### 2. Redis: Memorystore vs Upstash

- **Memorystore** — Google's managed Redis. ~$30/mo. Stays inside your VPC.
  BAA-eligible. Recommended for prod.
- **Upstash** — third-party, free tier covers our load. NOT BAA-eligible
  (Upstash signs DPAs but not BAAs). Use only for non-PHI metadata. BullMQ job
  payloads currently contain `visitId` + `tenantId` only — no PHI — so this is
  defensible, but I'd want a written policy decision before going this way.

### 3. Domain

- **Now:** ship to `*.run.app` Cloud Run URLs — free, instant, HTTPS included.
- **Later (Tier 2.3):** add Cloud Load Balancer + managed cert on
  `app.fanoni.health` (or whatever domain you own).

Default: start with `*.run.app`, add LB once functional smoke tests pass.

---

## What I'll do once you confirm

1. **Generate `deploy/scripts/*.sh`** — gcloud bash scripts, ordered, idempotent
2. **Patch `apps/api/src/worker.ts`** — add a tiny `/health` HTTP server so
   Cloud Run's startup probe is happy (Cloud Run requires the container to
   listen on `$PORT`)
3. **Templatize `docker/nginx.conf`** — `${API_BACKEND}` substituted at start
   so the same image deploys to dev (api:3001) and prod (the api Cloud Run URL)
4. **Run the bootstrap script** — enables Cloud SQL Admin, Run, Secret Manager,
   VPC Access, Artifact Registry, Healthcare API APIs on the `fanoni` project
5. **Provision resources sequentially** — surfaces progress + errors at each step
6. **Run migrations via Cloud Run Job** — `node dist/db/migrate.js` against
   the new Cloud SQL instance
7. **Run seed script** — creates the default tenant + owner with a known password
8. **Smoke test** — `curl https://scribe-XXXX.run.app/api/health` then full
   login + visit-detail flow
9. **Update production-plan.md** to ✅ Tier 2 items 2.1, 2.2, 2.4, 2.5

Tier 2.3 (TLS via Cloud LB + custom domain), 2.6 (alerting), 2.7 (CI/CD) follow.

---

## What I won't do without explicit confirmation

- Run any `gcloud … create` command that bills your account
- Provision instances larger than what's listed above
- Open public ingress on the `api` service
- Disable RLS, audit logging, or any security control to ease the move

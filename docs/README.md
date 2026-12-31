# Documentation index

Product, operations, and sport-specific reference for Play The Cut. For as-built technical specs (APIs, cron, plugins), see [`spec/README.md`](../spec/README.md).

Production is **Base** (`8453`) with **canonical USDC**. Players add and withdraw USDC themselves (Coinbase or Robinhood if they do not already have crypto). An in-app card onramp is not shipped: Stripe does not serve New York, and MoonPay does not quote USD until Meld KYB. See [Player funding](operations/wallet-roles-cashflows.md#player-funding). Staging is Base Sepolia with MockUSDC (xUSDC). Wallet inventory: [wallet-roles-cashflows.md](operations/wallet-roles-cashflows.md). Network addresses: [BASE_DEPLOY.md](../BASE_DEPLOY.md).

## Platform

| Doc | Purpose |
|-----|---------|
| [architecture.md](platform/architecture.md) | Multi-sport platform design intent |
| [agent-onboarding.md](platform/agent-onboarding.md) | Agent-first path: homepage discovery, `llms.txt`, and `@playthecut/agent` |
| [v2-dream-client.md](platform/v2-dream-client.md) | Greenfield web client — Privy shell, one module per noun |
| [client-architecture-plan.md](platform/client-architecture-plan.md) | Incremental map of the current `client/` tree |
| [consensus-axis.md](platform/consensus-axis.md) | Popularity scoring — contest pick rates modulate per-pick scores |
| [lineup-tie-breaker.md](platform/lineup-tie-breaker.md) | Tie-break prediction spec |
| [referral-network.md](platform/referral-network.md) | On-chain referral policy |
| [brand.md](platform/brand.md) | Naming and wordmark conventions |

## Operations (cross-sport)

| Doc | Purpose |
|-----|---------|
| [wallet-roles-cashflows.md](operations/wallet-roles-cashflows.md) | Platform wallet roles, contest cashflows, and player funding. Prod is Base + USDC sent in by the player. Card onramp limits are in that doc. |
| [database-connections.md](operations/database-connections.md) | Connection budget, PgBouncer pooling, pooled vs direct URLs |
| [cron-pi.md](operations/cron-pi.md) | Raspberry Pi cron host (Tailscale, deploy, PM2) |
| [email-program.md](operations/email-program.md) | Contest announcement email and unsubscribe |
| [email-implementation.md](operations/email-implementation.md) | MailerSend engineering companion |

## Competitions

| Doc | Purpose |
|-----|---------|
| [fit-guide.md](competitions/fit-guide.md) | Evaluate whether a format fits the platform |
| [shape-ideas.md](competitions/shape-ideas.md) | Brainstorm domains (not a roadmap) |

**Adding a sport:** [`spec/platform/add-sport-checklist.md`](../spec/platform/add-sport-checklist.md)

## Sports

### Golf (`pga-golf`)

| Doc | Purpose |
|-----|---------|
| [event-activation-runbook.md](sports/golf/event-activation-runbook.md) | Activate a PGA tournament week |

### F1 (`f1`)

| Doc | Purpose |
|-----|---------|
| [event-activation-runbook.md](sports/f1/event-activation-runbook.md) | Activate a Grand Prix race |
| [competition-brief.md](sports/f1/competition-brief.md) | v1 product spec |
| [data-sources.md](sports/f1/data-sources.md) | OpenF1 + Jolpica mapping |

### Commodities (`commodities`)

| Doc | Purpose |
|-----|---------|
| [event-activation-runbook.md](sports/commodities/event-activation-runbook.md) | Activate an ISO-week commodity session |
| [competition-brief.md](sports/commodities/competition-brief.md) | v1 product spec |
| [data-sources.md](sports/commodities/data-sources.md) | Hyperliquid HIP-3 mapping |
| [CONTEST_COMMENTARY.md](../packages/sport-commodities/CONTEST_COMMENTARY.md) | Daily contest overview commentary |

## Internal

| Doc | Purpose |
|-----|---------|
| [economics-sketch.md](internal/economics-sketch.md) | Fee revenue model |
| [product-growth-funnel.md](internal/product-growth-funnel.md) | AARRR funnel definitions |
| [navigation-ia-discussion.md](internal/navigation-ia-discussion.md) | Multi-sport nav draft |
| [drive-referrals.md](internal/drive-referrals.md) | Agent brief: register, then share `?ref=` invite URLs |
| [effect-server-vision.md](internal/effect-server-vision.md) | **Future / not a spec** — Effect-TS server sketch |
| [live-entry-pph.md](internal/live-entry-pph.md) | Live-entry golf contests scored on FORM |
| [live-entry-form-announcement.md](internal/live-entry-form-announcement.md) | Launch announcement for live-entry FORM contests |

## Testing

| Doc | Purpose |
|-----|---------|
| [referral-e2e.md](testing/referral-e2e.md) | Signup invite-tree e2e runbook (Privy test users, Chrome) |

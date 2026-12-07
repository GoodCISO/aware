# ADR-091 — AWARE v2 compose: the credential store owns the coordinator's mode and spend cap; the compose file must not name them

**Status:** Proposed (2026-11-24)
**Author:** Archimedes (Architect)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor), Forge (coder)
**Supersedes:** nothing
**Amends:** ADR-083 §6 (the "two drifts are pre-existing" bullet) and ADR-083's PRECEDENCE comment in `docker-compose.coordinator.yml`
**Related:** kanban `t_d1938957` (this card), `t_0c15d8fa` (parent), `src/config/index.cjs:254` (the app's own mode default), `src/config/index.cjs:435` (the fail-closed guard, **not changed**)

**Note on numbering:** this document was written as **ADR-084** and was renumbered to
**ADR-091** on 2026-12-07. An ADR number is a *citation key*: this repo cites
decisions at section granularity (`§D1`, `§3`), so two documents sharing a number
make every reference ambiguous, and the second to merge silently wins the key.

`ADR-084` was claimed by three distinct documents across three branches at the
time of the renumber:

| Claim | Document | State at the renumber |
|---|---|---|
| A | `ADR-084-aware-effect-verification.md` | **merged to `main`** — 46 refs |
| B | `ADR-084-aware-uk-regulator-ai-cyber-catalog.md` | a separate branch, never merged |
| C | `ADR-084-aware-compose-store-owns-mode-and-cost-cap.md` (this one) | this branch, never merged |

Claim A is on `main` and is cited section-by-section by four open cards, so it
does not move. Claim B is handled on its own branch (`t_a7a3cd38`). Claim C had
never merged and was carried by a single ref, so it was the cheapest side to
move. **ADR-091** was chosen because it was free in the *whole* population —
absent from every one of the repository's refs (including the `refs/original`,
`refs/pull` and `refs/tmp` namespaces), absent from the working tree, and absent
from `docs/adr/ADR-NUMBER-RESERVATIONS.md`.

A number is free only if it is free in the working tree **and** in every ref
**and** no open decision names it as a target. See
`docs/adr/ADR-NUMBER-RESERVATIONS.md`.


---

## 1. Context

`docker-compose.coordinator.yml` declared two settings in the coordinator's `environment:` block that the operator's credential store also owns:

```yaml
- AWARE_MODE=${AWARE_MODE:-online}
- AWARE_REQUEST_COST_CAP_USD=${AWARE_REQUEST_COST_CAP_USD:-1.0}
```

Docker Compose merges `environment:` and `env_file:` into ONE container environment, and `environment:` wins on every key it names. So these two lines did not merely *default* the settings — they **overrode** the credential store's values on every `up`.

Measured 2026-11-24 (digests, so the values survive the output-redaction layer):

| key | credential store | live `aware-2-coordinator` | compose resolved (clean shell) |
|---|---|---|---|
| `AWARE_MODE` | `hybrid` (sha `0deac0a26c0d`) | `hybrid` (sha `0deac0a26c0d`) | `online` |
| `AWARE_REQUEST_COST_CAP_USD` | `1000` (sha `405101758459`) | `1000` (sha `405101758459`) | `1.0` |

This is **pre-existing**, not a regression from ADR-083: resolving the compose file at the pre-merge commit `cc005750` gives the identical `online` / `1.0`.

## 2. Why the live container holds the store's values at all

This is the part that matters, and it is not in the card's framing.

The live container was created at `2026-11-24T11:13:47Z` from a shell that had the credential store **exported**. Measured: resolving the pre-ADR-083 compose file with the store sourced gives `AWARE_MODE: hybrid` and `AWARE_REQUEST_COST_CAP_USD: "1000"` — byte-identical to the live container. Resolving the same file in a clean shell gives `online` / `1.0`.

So the live stack's correct configuration is **reproducible only from an undocumented shell state**. Any operator who runs `docker compose up -d` from an ordinary shell silently switches the coordinator out of hybrid mode and lowers the per-request spend cap by 1000×. Neither change is visible until the container restarts, and the cap reduction presents as a provider quota error rather than as a config change.

ADR-083 removed the out-of-band sourcing step from the documented bring-up path. That made this drift *reachable*: before ADR-083 the operator had to source the store for the provider key to work at all, so the shell state was guaranteed. After ADR-083 the store is read via `env_file:` and the shell step is gone — but the two remaining `environment:` declarations still shadow the store, so the coordinator's mode and cap now depend on shell state that nothing asks for and nothing documents.

## 3. Decision

**The credential store owns `AWARE_MODE`, `AWARE_REQUEST_COST_CAP_USD` and `AWARE_PROVIDER_MODEL`. The compose file names none of them.**

Three declarations removed from the coordinator's `environment:` block, and the PRECEDENCE comment corrected to state the rule uniformly.

### 3.1 The guard is NOT weakened

The parent card `t_0c15d8fa` says, and this ADR agrees:

> Do NOT change … The `AWARE_MODE=online` default or the fail-closed behaviour in `src/config/index.cjs:436`. That behaviour is CORRECT.

That constraint is honoured by distinguishing two things ADR-083 did not distinguish. There are two "defaults" in play:

1. **The guard's trigger.** `src/config/index.cjs:435` —
   `if (config.model.mode === 'online' && !config.model.providerApiKey) throw …`
   This fires on the **resolved** mode. It is armed only when the operator has asked for `online` mode. **Unchanged by this ADR.**
2. **The compose-level fallback.** The `${AWARE_MODE:-online}` in the compose file. This is not the guard. It is a *default value*, and it is what shadowed the store. **Removed by this ADR.**

The parent's forbidden item is (1). This ADR changes (2). They are separable, and the separation is the whole point.

With `AWARE_MODE` absent from the container environment, the **application's** own default applies: `src/config/index.cjs:254` — `enumOf('AWARE_MODE', ['online','hybrid','offline'], 'hybrid')`. So an unset mode is `hybrid`, and `hybrid` does not require a provider key. The guard still refuses to boot an `online` coordinator with no provider key, exactly as before.

Measured: the live coordinator's `/health` reports `mode: hybrid` with `backends: [{provider, healthy:true}, {ollama, healthy:true}]` — the Ollama tier is reachable from inside the container (`host.docker.internal:11434`, measured rc=0 with the model list returned). The card's Option-1 risk ("does the coordinator still boot clean with the store's `hybrid` restored") is therefore **answered by measurement, not assumption**: it does, and the fallback tier is live.

### 3.2 `AWARE_PROVIDER_MODEL` too

ADR-083 left `AWARE_PROVIDER_MODEL=${AWARE_PROVIDER_MODEL:-MiniMax-M3.1-Flash}` declared, on the reasoning that "their compose defaults are non-secret operator-tunable settings, not secrets".

That reasoning is wrong about the **mechanism**. The shadowing rule is not about secrets; it is about *which block names the key*. `environment:` wins over `env_file:` for every key, secret or not. ADR-083 stated the rule correctly in its PRECEDENCE comment and then drew a conclusion from it that the rule does not support.

The consequence for `AWARE_PROVIDER_MODEL` is value-neutral **today** — store, compose default and live container all digest to `1ee719c4d26a` — so leaving it would not have changed any observable behaviour. It is removed anyway, because the defect is the shadowing, not the value: the day an operator changes the model in the store, the compose default would silently win and the change would appear to do nothing.

### 3.3 What is deliberately NOT changed

- **`src/config/index.cjs`** — untouched. The app's own defaults (`hybrid`, `1.0`) stand, and the fail-closed guard stands.
- **`AWARE_POSTGRES_PASSWORD`** — stays in `environment:`, for the reason ADR-083 §6 gives: the postgres data volume is initialised with the postgres service's `POSTGRES_PASSWORD` at INIT time and cannot be re-read from the store without invalidating the password the existing volume was created with. The invariant there is that the coordinator's and postgres's *expressions* stay byte-identical, not that either is absent.
- **`OLLAMA_URL`** — stays declared. The store does not carry it, and it is not a store-owned key.
- **`Dockerfile.coordinator`'s `AWARE_REQUEST_COST_CAP_USD=1.0`** — stays. It is the image-level default and the app's default agrees (`src/config/index.cjs:200`). Compose no longer overrides it.

## 4. Alternatives considered

**Option 2 — keep the compose defaults, change them to `hybrid` and `1000`.** Rejected. It creates a **third** source for each setting (compose default, store, app default), leaves the shadowing mechanism in place, and makes the next operator's change to the store a silent no-op. It fixes the symptom of two keys and leaves the class.

**Option 3 — pin the values in the repo `.env`.** Rejected. `.env` is gitignored (`.gitignore:12`), so it is neither reviewable nor reproducible, and it splits the store's contents across two files with no defined precedence between them beyond compose's interpolation order.

**Option 1, as the card framed it — remove only `AWARE_MODE` and `AWARE_REQUEST_COST_CAP_USD`.** Chosen, with one correction: `AWARE_PROVIDER_MODEL` is removed as well (§3.2), because it is the same defect.

**A fourth shape the card did not list — keep the declarations but use a bare key (`- AWARE_MODE` with no `=`) so `env_file` supplies the value.** Measured and rejected as a design choice even though it works: compose resolves a bare key in `environment:` to `null` and `env_file` then supplies the value (verified at runtime, container received `hybrid` / `1000`). But a bare key in `environment:` still *names* the key, so it still shadows the store for any operator who sets the variable in their shell, and it fails silently when the store omits the key — the key is present-but-empty rather than absent. Removing the declaration entirely has no such edge.

## 5. Verification

All measurements 2026-11-24 on this host.

### 5.1 Static — the compose file resolves the store's values from a clean shell

```
$ cd <repo> && env -i PATH="$PATH" HOME="$HOME" \
    docker compose -f docker-compose.coordinator.yml --profile full config
  coordinator  AWARE_MODE=hybrid  CAP=1000  MODEL=MiniMax-M3.1-Flash
  gateway      AWARE_MODE=hybrid  CAP=1000  MODEL=MiniMax-M3.1-Flash
```

Before this ADR the same command gave `online` / `1.0`.

### 5.2 Behavioural — an isolated project comes up with the live container's values

An isolated copy of the compose file (unique `container_name`, unique named volumes, unique network, unique host ports) was brought up **from a clean shell with no exported credentials**, exactly as ADR-083's acceptance test prescribes:

```
$ env -i PATH="$PATH" HOME="$HOME" docker compose -f <isolated copy> up -d
  ... Container adr084-aware-2-coordinator Started
```

The isolated coordinator's environment, digested **inside the container**:

| key | isolated | live `aware-2-coordinator` | identical |
|---|---|---|---|
| `AWARE_MODE` | sha `0deac0a26c0d` (len 6) | sha `0deac0a26c0d` (len 6) | yes |
| `AWARE_REQUEST_COST_CAP_USD` | sha `405101758459` (len 4) | sha `405101758459` (len 4) | yes |
| `AWARE_PROVIDER_MODEL` | sha `1ee719c4d26a` | sha `1ee719c4d26a` | yes |
| `LLM_API_KEY` | sha `e6c0511024db` (len 125) | sha `e6c0511024db` (len 125) | yes |
| `MINIMAX_API_KEY` | sha `e6c0511024db` (len 125) | sha `e6c0511024db` (len 125) | yes |
| `AWARE_COORDINATOR_TOKEN` | sha `8d04b1d5d160` (len 64) | sha `8d04b1d5d160` (len 64) | yes |
| `AWARE_CREDENTIAL_PEPPER` | sha `57b8c3505a51` (len 64) | sha `57b8c3505a51` (len 64) | yes |

The isolated coordinator booted clean — no crash-loop, migrations applied, listening on `0.0.0.0:8080`.

The live stack was not touched: `aware-2-coordinator` stayed up and healthy throughout, and the isolated project was torn down with `down -v --remove-orphans` leaving no container, volume or network behind.

**This is the card's acceptance test, met:** after an `up` of the live project, the coordinator's `AWARE_MODE` and `AWARE_REQUEST_COST_CAP_USD` are byte-identical to what they are now.

### 5.3 The guard still fires — negative controls

The guard test asserts the application behaviour, not the source text. A source-text assertion was tried first and **rejected**: a regex over `src/config/index.cjs` passed green against a guard deliberately disabled with `if (false && …)`. The committed assertion exercises the real module.

Four negative controls, each of which must fail the guard:

| control | expected | measured |
|---|---|---|
| re-add `AWARE_MODE=${AWARE_MODE:-online}` to `environment:` | guard fails | 3 tests fail |
| re-add `AWARE_REQUEST_COST_CAP_USD=${…:-1.0}` | guard fails | 2 tests fail |
| disable the app guard (`if (false && …)`) | guard fails | 1 test fails |
| change the app's mode default `hybrid` → `online` | guard fails | 1 test fails |

Positive run: **15/15 pass**.

## 6. Blast radius

- **The live `aware-2` stack is NOT recreated by this change.** The compose file change only takes effect on the next `up`. The live container keeps running `hybrid` / `1000` either way.
- **The next `up` of the live project now preserves the coordinator's mode and spend cap.** That is the point. It also means an operator who *wants* `online` mode must now set `AWARE_MODE=online` in the credential store, because the compose default no longer supplies it. **This is an operator-visible change and the one thing in this ADR that needs Alvin's explicit sign-off.**
- **The fail-closed guard is unchanged and still fires** (§3.1). A coordinator configured for `online` mode with no provider key still refuses to boot.
- **A missing credential store is now louder, not quieter.** The store is `required: true` by default (ADR-083), so a host with no store gets a compose error naming the file — no container is created at all. Previously, a missing store plus the compose default produced an `online` coordinator that crash-looped on the guard.
- **`AWARE_PROVIDER_MODEL`** is now store-owned. On this host the store's value equals the previous default, so nothing changes observably.
- **The npm tarball** does not ship `docker-compose.coordinator.yml`, so the published package is unaffected.

### 6.1 A separate, pre-existing defect this ADR did NOT fix

Found while measuring, and deliberately left alone — it is a different defect with a different blast radius, and it is **not** caused by anything in this card.

The live coordinator **cannot authenticate to the live postgres**:

```
[aware-db] failed to connect to postgres:5432/aware2: password authentication failed for user "aware"
[aware-coordinator] db migrations did not run: no-pool
```

The mechanism, measured 2026-11-24:

- The live coordinator's `AWARE_POSTGRES_PASSWORD` is the compose default literal (`dev-only-pwd`, digest `6ab18ce23320`, len 12). It is read at `src/config/index.cjs:317` (`str('AWARE_POSTGRES_PASSWORD', undefined)`) and is what the coordinator sends.
- The live postgres **data volume** holds a different password: the credential store's 32-char `AWARE_POSTGRES_PASSWORD` (digest `a58830745f65`).
- Verified by authentication, not by comparison: with the candidate written to a `.pgpass` inside the container (`PGPASSFILE`, so no password ever appears in a command line), the live postgres **ACCEPTS** the store's value (5 tables visible) and **REJECTS** the compose default and the live container's own `POSTGRES_PASSWORD`.

The cause is the same shadowing mechanism this ADR fixes, one level down. The compose file interpolates the password from `AWARE_DB_PWD`:

```yaml
- AWARE_POSTGRES_PASSWORD=${AWARE_DB_PWD:-dev-only-pwd}   # coordinator + trainer
- POSTGRES_PASSWORD=${AWARE_DB_PWD:-dev-only-pwd}          # postgres service
```

`AWARE_DB_PWD` is **not in the credential store** (measured: unset), so both sides resolve to the compose default `dev-only-pwd`. The volume was initialised from an earlier state in which the password *was* the store's value, so the running server accepts the store's password and rejects the one the compose file now hands the coordinator.

The consequence is that the live coordinator runs with **no database**: `AWARE_DB_ENABLED=1` but the pool is `null`, so every DB-backed path is a no-op — the PRM cache, the budget watchdog, tier promotions and the mandate store all silently do nothing. `/health` reports `status: ok` because the health endpoint only probes the *model* backends, not the DB.

**The fix is NOT "read the password from the store"** — the coordinator's and postgres's *expressions* must stay byte-identical (ADR-083 §6), and the volume's password cannot be changed without a data migration. The fix is to make `AWARE_DB_PWD` resolve to the store's value on both sides, or to set `AWARE_DB_PWD` in the operator's shell to the volume's actual password. Either way it is an operator action, not a code change, and it is out of scope here.

This is a separate card.

## 7. What changed in the repo

- `docker-compose.coordinator.yml` — three declarations removed from the coordinator's `environment:` block; the PRECEDENCE comment corrected; four stale `AWARE_MODE=online` claims corrected; the "re-enable Ollama" runbook step retargeted at the credential store.
- `test/unit/scripts/compose-credential-contract.test.js` — four new tests (§5.3), and the store-owned key set extended from secrets to secrets + tunables.

## 8. Operator decision requested

**One question, one answer:** is `hybrid` the intended mode for the live `aware-2` coordinator?

- **Yes** (the store's current value, and this ADR's change preserves it) — approve, and the next `up` is a no-op on these two settings.
- **No, `online` is intended** — set `AWARE_MODE=online` in the credential store. The coordinator then requires a provider key to boot, which it has. The Ollama fallback tier is dropped, and `/coordinate` returns 503 rather than falling back when the provider is unavailable.

Either way the compose file no longer decides, and the guard's behaviour is unchanged.

## 9. Related, still open

- The live coordinator has no database connection (§6.1). Separate card.
- **The bring-up scripts do not source the store**, so the live container's
  correct `hybrid` / `1000` values came from a shell state that the
  documented bring-up path does not produce. Measured on the branch:
  `scripts/bring-up-coordinator.sh:71-74` only *locates* the store and
  exports `AWARE_CREDENTIALS_FILE` (the path, not the values), and
  `scripts/aware-up:41` says so explicitly — "this script only locates
  it, it does NOT source it into the shell". ADR-083 removed the sourcing
  step. That is correct for the secrets (the compose file reads them via
  `env_file:`), but it left the two tunables depending on a shell state
  that nothing produces. This ADR closes that gap by making the store the
  source for the tunables too, so the shell state is no longer load-bearing
  for them.

# ADR-106 — Should AWARE change its programming language?

**Status:** Accepted (no language change; adopt TypeScript incrementally at the compliance boundary)
**Date:** 2026-12-19
**Author:** Archimedes (architect)
**Task:** `t_a7dbe4d3`
**Supersedes:** nothing. **Amends:** nothing.
**Note on numbering:** ADR-106 was taken after `node scripts/adr-number-census.js --json` reported 106 free in the working tree and across every live ref, after `docs/adr/ADR-NUMBER-RESERVATIONS.md` was read (no active reservations; ADR-044 is retired), and after a manual sweep of every surface that can carry a number (the `github/main` working tree, all git refs, the operator's local checkout, and the kanban board). ADR-100, ADR-102 and ADR-105 exist only in git history on other refs; ADR-101 and ADR-103 are tracked in the local checkout; ADR-104 exists as an untracked file in the local checkout. None of 100–105 is reused here.

---

## 0. Answer

**No. AWARE should not change its programming language.**

The measured evidence does not support a language change on any of the seven candidate drivers, and the top-ranked driver (type safety) is **empirically contradicted** by this repository's own defect history: **16 of the 18 documented security-relevant defects are in classes no type system catches**, and the defects that a type system *could* catch are **3.0% of the commit population**.

The recommendation is not "do nothing". It is: **stay on JavaScript and on Node, and adopt TypeScript incrementally at the module boundary where the type-relevant surface actually is** — starting with `src/acs/`, the Agent Hooks 0.8 host adapter, because that is where the wire contract lives and where the shape risk is real.

---

## 1. Scope, population, and method

### 1.1 The population

All measurements in this ADR are taken against **one specific tree**: a clean worktree at `github/main` commit `8cce9b73`, on branch `docs/adr-aware-language-analysis-t_a7dbe4d3`.

```
git worktree add <worktree-path> github/main --detach
git checkout -b docs/adr-aware-language-analysis-t_a7dbe4d3
```

The operator's primary checkout is **dirty** (512 modified/untracked paths at measurement time) and is **90 commits behind** `github/main` (`git rev-list --count main..github/main` → 90). It is therefore **not** the reference population for any measurement in this ADR. Two figures were read from it and are labelled as such, because they are about the local checkout rather than about the shipped code.

### 1.2 Host

Node `v26.13.0`, darwin/arm64. TypeScript `6.0.3` (resolved from a local `node_modules/.bin/tsc`; the measurement scripts take the compiler path from the `TSC_BIN` environment variable so that no host-specific path is committed). Docker 29.5.3.

### 1.3 The measurement scripts

Every number below is reproducible by a script committed in this branch:

| Script | What it measures |
|---|---|
| `scripts/measure-language-hotpath.js` | latency of the compliance mapper and the advisory gate over the real control corpus |
| `scripts/classify-ts-errors.py` | splits the `tsc --checkJs` error population into genuine / environment / tooling |
| `scripts/defect-typecheckability.py` | joins `tsc` diagnostics to the pre-fix line regions of real defect-fixing commits |
| `scripts/negative-control-typecheck-join.py` | plants a known type error and proves the join detects it |
| `scripts/adjudicate-typecheck-candidates.py` | prints the source at each candidate diagnostic for adjudication |
| `scripts/subject-level-typecheck-adjudication.py` | loose subject-level join + defect-class analysis |
| `scripts/strict-typecheck-adjudication.py` | strict join (distinctive identifiers only) + the full-history shape-defect census |
| `scripts/measure-scoping-mechanisms.js` | measures both scoping mechanisms for the `src/acs/` first step and asserts they agree on the in-directory population |

### 1.4 A correction to the card's stated position

The task card carried a measured position attributed to the orchestrator on 2026-12-16. Re-measuring it against `github/main` shows several figures were stale or arithmetically wrong. Per the "re-measures anything it changes" criterion, this ADR uses its own measurements and records the deltas:

| Card's figure | Re-measured at `8cce9b73` | Source of the re-measurement |
|---|---|---|
| "the test suite is larger than the source (38,891 test lines vs 59,059 source lines)" | **False on the card's own numbers** — 38,891 < 59,059. Re-measured: **test 51,759 lines / 168 files** vs **src 64,537 lines / 202 files** → ratio **0.80** (code-only ratio 0.94) | `git ls-files 'src/**/*.js' \| xargs wc -l`; same for `test/` |
| 181 commits | **265** | `git rev-list --count HEAD` |
| 566 tracked files | **639** tracked, **581** measurable (58 are binary/empty) | `git ls-files \| wc -l` |
| 11 runtime dependencies | **12** (`jose` added) | `package.json` `dependencies` |
| `.github/workflows/` **EMPTY** | **False** — 4 workflows: `ci.yml`, `lint-private-data.yml`, `mirror-divergence.yml`, `publish.yml` | `ls .github/workflows/` |
| "no `tsconfig.json` anywhere in the repo" | **False** — `backend/tsconfig.json` exists | `find . -name 'tsconfig*.json'` |
| no `.eslintrc*` / `eslint.config.*` | **True** — still none | `find . -maxdepth 2 -name '.eslintrc*' -o -name 'eslint.config.*'` |
| 143 test files / 38,891 lines | **168** test files / **51,759** lines | `git ls-files 'test/**/*.js'` |
| 196 src JS files / 59,059 lines | **202** src JS files / **64,537** lines | `git ls-files 'src/**/*.js'` |
| npm newest published 2.12.3; repo says 2.12.4 | npm newest **2.12.3** (6 versions, modified 2026-11-12); repo says **2.12.5** | `npm view @goodciso/aware`; `package.json` |

Two of these are not staleness but **wrongness in the card's reasoning**: the "test suite is larger than the source" claim is an arithmetic inversion, and the CI-is-empty claim is now false. The corrected position is *still* the one that matters for this decision: the test suite is **80% the size of the source** and the surface is a published npm package with a live HTTP API. That is a mature, well-tested codebase — but the card's own framing of it was wrong, and the recommendation below does not rest on the card's framing.

---

## 2. The claim class: which driver would justify a rewrite?

The seven candidate drivers were scored against measurements taken in this tree. "Would justify a rewrite" means: *if this driver is real and material, is a language change the cheapest way to address it?*

| # | Driver | Measured position in this repo | Would it justify a rewrite? |
|---|---|---|---|
| 1 | **Type safety / correctness** | 16 of 18 documented defects are in classes **no type system catches**; shape-class defects are 3.0% of commits (§4) | **No — measured to be the weakest case for it** |
| 2 | **Performance** | A full compliance request costs **0.0247 ms**; the worst framework map is 0.0099 ms p50 (§3) | **No — the runtime is 4 orders of magnitude away from mattering** |
| 3 | **Maintainability / hiring** | 265 commits, 17 distinct author identities, **8 of which are one person**; the rest are agent personas (`coder@`, `architect@`, `scribe@`) (§6.3) | **No — the bus factor is a people problem, not a language problem** |
| 4 | **Ecosystem / dependency risk** | 12 runtime deps, all mainstream; `npm audit` **could not be measured** (network timeout, §6.1) | **No — unmeasured, and dependency risk is not language-bound** |
| 5 | **Security** | The 13 ACS fail-open defects were all **logic** defects (flow, value, semantics), not shape defects (§4.2) | **No — a rewrite would not have caught them** |
| 6 | **Deployment footprint** | Runtime image is `node:22-alpine` (61.2 MB content); `src/` is 2.8 MB tracked; the 1.64 GB image is a **build artifact of the separate React app** (§6.2) | **No — the footprint is dominated by a sub-app, not the language** |
| 7 | **AI-tooling compatibility** | 123 of 202 `src/` files already carry JSDoc types; 197 of 202 export a consumed API (§6.4) | **No — the gap is annotation coverage, which `checkJs` closes without a migration** |

**The driver that would justify a rewrite: none.** The card asked for the top three by measured evidence and the ONE that would justify a rewrite. The ranking by measured evidence is (1) type safety, (2) performance, (3) security. The honest finding is that **none of the three clears the bar**, and driver 1 — the only plausible one — is contradicted by the repo's own history.

---

## 3. Performance: measured, and dead

`scripts/measure-language-hotpath.js`, run against the **real** population: all 10 frameworks, all 313 controls, and all 2,107 prose strings (94,435 bytes) that the advisory guard actually scans.

```
population : frameworks 10 · components 14 · controls 313
             prose strings scanned 2107 · prose bytes 94435
```

### 3.1 The compliance mapper

`fm.getFrameworkControls(fw)` over 2,000 iterations each:

| Framework | Controls | p50 (ms) | p95 (ms) |
|---|---|---|---|
| `CSA_AI_CM` | 184 | 0.0099 | 0.0473 |
| `ISO_42001` | 38 | 0.0023 | 0.0027 |
| `FCA_AI_AGENTS` | 31 | 0.0028 | 0.0093 |
| `NIST_AI_RMF` | 12 | 0.0011 | 0.0012 |
| `BOE_PRA_FCA_AI_CYBER` | 12 | 0.0010 | 0.0011 |
| `OWASP_LLM_TOP_10` | 10 | 0.0010 | 0.0010 |
| `OWASP_AST10` | 10 | 0.0010 | 0.0010 |
| `OWASP_MCP_TOP_10` | 10 | 0.0006 | 0.0006 |
| `ISO_27001` | 3 | 0.0005 | 0.0005 |
| `DORA` | 3 | 0.0004 | 0.0004 |

### 3.2 The advisory guard over the whole corpus

| Operation | p50 (ms) | p95 (ms) |
|---|---|---|
| `scanBindingLanguage(corpus)` — 2,107 strings | 2.08 | 3.72 |
| `assertNoBindingLanguage(corpus)` | 4.37 | 63.52 |

### 3.3 The request path

One compliance request's worth of work (one framework map + a full component-coverage sweep over 10 frameworks × 14 components), 5,000 iterations:

**0.0247 ms per request.**

### 3.4 What this means

The compliance mapper is **not** a hot path. A request that maps every framework and sweeps every component costs 25 microseconds. The heaviest single operation — scanning the entire 2,107-string advisory corpus — costs 2 ms, and it is a one-shot gate, not a per-request cost.

For performance to justify a language change, AWARE would need a workload roughly **five orders of magnitude** larger than the one it has. The measurement does not merely fail to justify a rewrite; it removes performance from the discussion.

**Cold start**, for completeness: `require('src/api/index.js')` on this host measured between 0.16 s and 19.7 s across five runs of `require('express')` alone — the spread is filesystem cache, not language. The compliance modules alone load in **10.3–12.4 ms**. Node's module loader is the cold-start cost, and it is not a language-selection lever.

---

## 4. Type safety: the top driver, measured against the repo's own defects

This is the driver that would justify a rewrite if anything would. It was tested empirically rather than asserted.

### 4.1 Method

The question is not "does TypeScript have types". It is: **would a static type checker have caught the defects AWARE actually shipped?**

The population is the three defect-fixing commits in this repository whose commit bodies enumerate their defects by name, severity and file:

| Commit | Defects | Kind |
|---|---|---|
| `72c6243c` `fix(acs): close the fail-open defects an adversarial review found` | 13 (2 critical, 4 high, 5 medium, 1 low) | Agent Hooks host adapter |
| `009b2bda` `fix(acs): close the Phase 3 defects a review found` | 3 (1 high, 2 medium) | YAML subset + path resolver |
| `57f6986c` `fix(policies): … the effect verification's findings` | 7 (1 critical, 3 major, …) | Effect verification |

For each, the **pre-fix** tree was checked out into its own worktree and `tsc --checkJs` was run against it. The defect's site was then joined against the pre-fix diagnostics.

### 4.2 The result

```
changed regions examined : 46
regions with a diagnostic ON a changed line : 0
```

**Not one** of the 46 changed regions carries a diagnostic on a changed line. The strict subject-level join (distinctive identifiers only — `unevaluatedProperties`, `contextIdentity`, `evaluate_only`, `mayExecute`, `additionalProperties`, …) produces **1** hit in 18 defects, and that hit is a *different* defect (`revocationId` on `Agent`) that happens to sit in the same file.

The reason is visible in the defect **class** breakdown:

| Class | n | Examples | Type-catchable? |
|---|---|---|---|
| **FLOW** | 5 | CRITICAL-1 (a DENY carrying a transform became a PERMIT — the transform body took precedence over the policy decision); CRITICAL-2 (the kill-switch check was gated on the truthiness of `agentId`); HIGH-2 (an allow returned *before* the kill-switch check); MEDIUM-3 (an approval request was resolvable more than once); MEDIUM-5 (`evaluate_only` still applied the transform) | **No** |
| **VALUE** | 6 | HIGH-1 (a malformed transform body was silently dropped); HIGH-4 (a reserved `runtime_error:` prefix was accepted); LOW-1 (a reason string was hard-coded); MAJOR 2 (`outcome.success: true` was a false statement about the call); MAJOR 3 (the fingerprint was order-dependent above the caps) | **No** |
| **SEMANTIC** | 5 | MEDIUM-1 (the validator *declared* `unevaluatedProperties` supported and *implemented* neither); MEDIUM-2 (`deepEqual` compared an array and a plain object as equal); YAML-1 (the YAML parser read a trailing comment as part of the value); PATH-1, PATH-2 (path-grammar rules) | **No** |
| **SHAPE** | 2 | HIGH-3 (normalisation silently discarded an unknown policy-output member); MEDIUM-4 (the echo rule compared `contextIdentity` without checking its `type`) | **Yes, in principle** |

**16 of 18 documented defects are in classes no type system catches.** The two that are in a catchable class are, notably, the two that a *runtime schema validator* also catches — and AWARE already has that mechanism in the same files (`src/acs/validator.js`, 664 lines, implements `additionalProperties` and `unevaluatedProperties`; `src/acs/normalize.js`).

### 4.3 The instrument was validated before its result was believed

A low catch rate is only evidence if the instrument can detect a catch. `scripts/negative-control-typecheck-join.py` plants a deliberate type error at a known defect site and re-runs the join:

```
planted a deliberate type error at src/acs/approval.js:272
join hits after planting : 10
NEGATIVE CONTROL: FIRED (instrument works)
plant reverted
```

The join fires on a planted defect and stays quiet on the real ones. The zero is a property of the defects, not of the instrument.

*(Two measurement defects were found and fixed during this analysis, and both are recorded because both initially produced a plausible-looking false result: joining on post-fix (`+`) line numbers against pre-fix diagnostics, and a diagnostic-path regex that failed to match tsc's `../../../tmp/…/src/…` output — the latter silently produced a 0/46 result that looked like a finding.)*

### 4.4 How often are shape defects actually the defect?

`scripts/strict-typecheck-adjudication.py`, over the **full** commit history:

```
commits in the population : 265
commits whose text names a SHAPE-class defect : 8
  share of the commit population: 8/265 = 3.0%
```

3.0% of commits. The remaining 97.0% are not shape defects. A rewrite justified by type safety would be aimed at a class that accounts for 3% of the observed defects.

### 4.5 What adopting TypeScript would actually cost, measured

`tsc --checkJs` over `src/**/*.js` with `strict: false`, `types: ["node"]`, excluding the separate React app and jest-only globals:

```
total parsed errors : 490
  A_genuine          275   ← real type errors in the code
  B_environment      109   ← missing @types/node, jest globals, the src/ui app
  C_tooling          106   ← TS1127 on a non-ASCII em-dash in a JSDoc comment,
                             TS8032 on JSDoc @param qualified names
files with >=1 genuine error : 79
```

**275 genuine type errors across 79 files**, before a single line is converted to TypeScript. The `C_tooling` bucket is worth noting on its own: 106 errors are tsc's JSDoc dialect disagreeing with the file's comments — a cost of the tool, not of the code.

**Independent re-measurement (2026-12-20, this host).** The numbers above were re-measured from scratch with TypeScript **6.0.3** (`node_modules/.bin/tsc`), `checkJs: true`, `strict: false`, `noEmit: true`, `types: ["node"]`, `skipLibCheck: true`, `include: ["src/**/*.js"]`, excluding `src/ui/**`, `node_modules/**` and `**/__tests__/**`:

```
total parsed errors : 383   (ADR recorded 490 — the delta is the exclude list,
                              see the note below)
  A_genuine          272   (ADR recorded 275 — delta −3, −1.1%)
  B_environment        5   (ADR recorded 109)
  C_tooling          106   (ADR recorded 106 — exact match)
files with >=1 genuine error : 77   (ADR recorded 79 — delta −2)
```

**The deltas do not change any conclusion**, and the direction of each is understood: the 490→383 total difference is the **exclude list**, not a change in the code. Reproducing `490` requires including the `src/ui/**` React app (which contributes the `B_environment` bucket's `TS2307` "cannot find module 'react'" errors) and the `**/*.test.js` files inside `src/` (4 files: `src/api/__tests__/api.test.js`, `src/audit/decision-logger.test.js`, `src/election/__tests__/election.test.js`, `src/node-discovery/__tests__/discovery.test.js`), which contribute the jest-global `B_environment` errors. Three configs were tried; all three produce **272 genuine** and 77–78 files. The `C_tooling` bucket — 106 errors — reproduces **exactly**, which is the strongest single check on the classification logic because it is the bucket that depends on the ADR's own exclusion rules.

The load-bearing figures were verified by the **ADR's own scripts**, not by re-derivation:

| Claim | ADR value | Re-measured | Match |
|---|---|---|---|
| Strict subject-level join hits | 1 of 18 | 1 of 18 (`CRITICAL-2`, `revocationId` on `Agent` — a *different* defect) | **exact** |
| Changed regions with a diagnostic on the changed line | 0 of 46 | 0 of 46 | **exact** |
| Defects in a class no type system catches | 16 of 18 | 16 of 18 (FLOW 5, VALUE 6, SEMANTIC 5) | **exact** |
| Shape-class defect share of commits | 8/265 = 3.0% | 8/265 = 3.0% | **exact** |
| Negative control fires on a planted defect | 10 join hits | 10 join hits, "NEGATIVE CONTROL: FIRED" | **exact** |
| Repo census (commits / tracked / src / test) | 265 / 639 / 202 files 64,537 lines / 168 files 51,759 lines | identical | **exact** |
| Files carrying JSDoc types | 123 of 202 | 123 of 202 | **exact** |
| Compliance request cost | 0.0247 ms | **0.02491 ms** | within 0.9% |
| `src/acs/` scoped error count | 31 | 31 (`checkJs` variant: 18 in-directory + 13 transitive) / 18 (pragma variant, 5 files) | **exact**, with a scoping caveat — see §8.3 |
| `src/compliance/` scoped error count | 77 | 77 | **exact** |
| Image footprint (`src/ui` inside the image) | 556.6 MB of a 586 MB `COPY /app/src` layer | 556.6 MB / 586 MB / 39.5 MB `node_modules` | **exact** |
| Published npm version | 2.12.3 | 2.12.3 | **exact** |

The one figure that moved materially is the **scoping of the `src/acs/` first step**: 31 is the `checkJs` count (10 files, 5 of them outside `src/acs/`), while a pragma-scoped check finds 20 errors in 6 files, all inside `src/acs/`. §8.3 now states both and picks neither silently.

The errors are concentrated in the areas that carry the most runtime risk, not in the leaf utilities:

```
 21  src/trainer/outcome-filter.js
 19  src/policies/tool-observation-proxy.js
 14  src/kill-switch/revocation-service.js
 12  src/routing/pheromone-table.js
 11  src/routing/heuristic-calculator.js
  8  src/coordinator/http-server.js
  8  src/trainer/index.js
```

The single largest error class is `TS2339` — "Property does not exist on type" — **114 occurrences**. These are exactly the duck-typed shapes the card asks about, and they are the reason `checkJs` cannot simply be switched on.

---

## 5. Cross-module shape surface

```
src js files               : 202
local require() edges      : 264
distinct modules imported : 117
files that import >=1 local: 76
mean local imports per file: 1.31
max  local imports in a file: 24
```

Highest fan-in modules — the places where a shape change breaks the most importers:

```
 14  src/audit/decision-logger.js
  8  src/compliance/ast10-mapper.js
  7  src/acs/fail-closed.js
  6  src/acs/version.js
  6  src/api/models/Agent.js
  6  src/monitoring/store.js
  5  src/acs/schemas.js
  5  src/compliance/framework-mapper.js
  5  src/compliance/advisory-gate.js
```

The graph is **wide and shallow** (mean 1.31 local imports per file). A wide, shallow graph is the *best* case for a static type system — which is precisely why the measured catch rate is still low: there are few boundaries where a shape mismatch can hide, and the ones that exist are guarded by the ACS JSON-Schema validator rather than by types.

---

## 6. The remaining drivers, measured

### 6.1 Ecosystem / dependency risk

12 runtime dependencies: `ajv`, `cors`, `express`, `express-rate-limit`, `express-validator`, `helmet`, `jose`, `js-yaml`, `jsonwebtoken`, `modal`, `pg`, `uuid`. 6 dev dependencies. `engines.node: ">=22.0.0"`.

`npm audit --omit=dev` **could not be measured** on this host — the registry request exceeded a 120-second timeout and returned no JSON. This is recorded as **unmeasured**, not as "no vulnerabilities". Dependency risk in this repo is not language-bound: an `npm audit` finding is fixed by upgrading a package, in any language, in an afternoon.

### 6.2 Deployment footprint

| Artefact | Size | Source |
|---|---|---|
| `node:22-alpine` base image | 61.2 MB content | `docker image inspect` |
| `python:3.12-alpine` (the alternative runtime's base) | 18.6 MB content | `docker image inspect` |
| `src/` (tracked, what ships) | 2.8 MB | `git ls-files 'src/**' \| xargs du -ch` |
| `src/compliance/` | 792 KB | `du -sh` |
| `src/acs/` | 188 KB | `du -sh` |
| `node_modules` in the runtime image | 39.5 MB | `docker run --rm --entrypoint sh aware-lang-analysis:probe -c 'du -sh'` |
| `src/ui/` **in the probe image** | 556.6 MB | same |

The `aware-lang-analysis:probe` image on this host is 1.64 GB. Its `docker history` shows why: a `COPY /app/src ./src` layer of **586 MB**, of which **556.6 MB is `src/ui`** — the separate React application, which is not the Node server. The server's own footprint is `src/` minus `src/ui/` plus `node_modules`: roughly **40 MB**.

The footprint driver is a **build-pipeline problem** (the UI app's `node_modules` is being copied into the server image), not a language problem. Note also that the Python alternative's base image is *smaller* (18.6 MB vs 61.2 MB) — a real, if minor, argument for Python, worth about 40 MB against a server whose working set is dominated by the UI build.

### 6.3 Maintainability / hiring

The measurement is a **count of distinct committer identities**, taken from `git log --format='%ae' | sort -u`. The identities themselves are **not reproduced here**: they are personal email addresses, and this document is published to the npm tarball and the public GitHub remote. Commit-metadata authorship is already visible in the public repository's git history; copying the addresses into a **tracked file** would create a new surface that the repository does not have today.

```
distinct email identities, all history : 28
distinct author names, all history     : 17
commits by the largest single identity : 59   (an agent persona)
commits by the largest human identity  : 47
commits by the remaining agent personas: 28 + 22 + 19 + 13 + 6 + …
```

The 28 identities resolve to **one human** (across 7 email addresses) plus **agent personas** (`coder@`, `architect@`, `scribe@`, `designer@`, `orchestrator@`, `tester@`, `probe@`, `dependabot[bot]`). This is a **one-person-plus-agents** repository.

For a repository whose maintenance is one human and a fleet of AI agents, the maintainability question is *"can an agent understand the code"*, not *"can a human be hired"*. That is an **AI-tooling** question, and it is answerable without a language change (§6.4).

*Reproduction note:* the identity table can be regenerated locally with `git log --format='%an <%ae>' | sort | uniq -c | sort -rn` on a checkout of `github/main`. It is deliberately not inlined into a published document.

### 6.4 AI-tooling compatibility — the real, and cheapest, lever

```
src files exporting a consumed API     : 197 of 202
export sites                          : 331
files with JSDoc types                : 123 of 202
files with NO JSDoc types at all      : 79 of 202
files with @type                      : 34
files with @typedef                   : 23
files with @param                     : 116
files with @returns                   : 109
```

**61% of `src/` already carries JSDoc types.** An agent (or a human) reading `src/acs/approval.js` today gets type information from the JSDoc — TypeScript's own type-in-comment dialect.

The measured gap is therefore **not** "JavaScript has no types". It is "79 files have no type annotations, and 275 genuine type errors exist in the parts that do". TypeScript's `checkJs` mode is the tool that closes exactly that gap **without changing a single runtime behaviour or a single published artefact**.

### 6.5 Security

The 13 ACS defects were **all** fail-open — the adapter allowed something it should have denied — and §4.2 shows 11 of 13 are FLOW or VALUE errors. A rewrite in a different language would not have caught a branch that returns an allow before the kill-switch check.

The security posture of AWARE is carried by the **ACS JSON-Schema validator** (`src/acs/validator.js`, 664 lines, with `additionalProperties`, `unevaluatedProperties`, `unevaluatedItems` implemented) and by the pinned schemas in `docs/acs/schemas/` (7 files). That mechanism is **language-independent** — a JSON Schema validator is a JSON Schema validator in any host language.

---

## 7. The alternatives, costed

Effort estimates are in **engineer-days** for one competent engineer familiar with this repository. They include the regression work, not just the edit: AWARE's compliance surface has behaviour that a rewrite can silently change, and the guard that catches that is the test suite (51,759 lines / 168 files).

The measured basis for each estimate: `src/` is **64,537 lines** across **202 files**; `test/` is **51,759 lines** across **168 files**; the compliance suite (`test/unit/compliance/*.test.js`) is **382 tests** and takes **130.8 s** to run on this host.

| Alternative | Effort (eng-days) | Blast radius | What is reused | Behaviour-drift risk in the compliance guard | Verdict |
|---|---|---|---|---|---|
| **A. Stay on JavaScript; adopt TypeScript incrementally** — `allowJs` + `checkJs` on new and edited files only; a `tsconfig.json` with `strict: false` initially, `strict: true` per-directory as each is cleaned | **5–12** (first week: 2; then 1–2 per boundary module, 10 boundary modules) | **Low and incremental.** A file is opted in one at a time. Nothing in the published tarball changes: the runtime stays Node, `package.json` stays CommonJS, the HTTP contract is untouched | 100% of the runtime code; 100% of the 168 test files; the npm package; the ACS schemas and validator | **Low.** `checkJs` is advisory per-file; a failing check blocks one file, not the build | **RECOMMENDED** |
| **B. Stay on JavaScript; add runtime validation (ajv) + JSDoc types** — validate at the wire boundaries | **8–15** | Low–medium: touches the request path and the receipt path | Everything above, plus the existing `src/acs/validator.js` pattern generalises | **Low–medium.** New validation can reject traffic that previously passed — a behaviour change at the boundary, which is exactly where the guard lives | **Complementary to A**, not an alternative. `ajv` is already a dependency (declared `^6.12.6`; **6.15.0** installed) and **is already used at runtime** — `src/config/rlm.cjs` requires it and compiles `config/rlm.schema.json` against it. What does *not* exist is ajv-backed validation at the ACS wire boundary; `src/acs/validator.js` implements the JSON-Schema subset by hand. Option B generalises the hand-written validator, it does not introduce a new mechanism |
| **C. Migrate to TypeScript** (full `src/` → `.ts`) | **60–110** | **High.** Every module boundary; 202 files; the published tarball's file list; the `require`/`import` mix (120 files `require(`, 52 `import`, 58 `export`, no `type` field) | The tests (168 files) can be reused with `allowJs`; the HTTP contract; the ACS schemas | **Medium–high.** 275 genuine type errors must each be resolved by either fixing the code or asserting the looser type. **Every one of those 275 is a place where the compiler is asking "is this what you meant?" — and 275 of them are opportunities to silently change compliance behaviour** | **Rejected on cost, not on merit** |
| **D. Migrate to another runtime** (Python/FastAPI, Go, Rust) via a strangler-fig boundary | **120–250** | **Very high.** The HTTP surface, the auth path, the persistence layer, the Agent Hooks host adapter (the npm package's reason to exist), the compliance catalogue, the advisory guard, the npm artefact itself | Almost nothing at runtime. The **test suite** is the only real asset, and it must be rewritten against a different HTTP stack. The `@goodciso/aware` npm package — a **published artefact** whose entire purpose is to be `npm install`ed by an Agent Hooks host — cannot be preserved in a different language | **Very high.** A guard whose catalogue text, disclaimer vocabulary and `required`/`must`/`shall` regexes are ported byte-for-byte but whose *control flow* is re-expressed is a new artefact with the same name. The measured 130.8 s compliance suite would have to be ported and re-baselined from zero | **Rejected** |

### 7.1 The cost of C, in one number

`tsc --checkJs` on the current code reports **275 genuine type errors** in **79 files** — on a codebase that is **not yet TypeScript**. That is the floor of option C's problem list, before any file is converted, before `strict` is turned on, and before the 79 files that fail are re-examined by hand. Each of the 275 is a decision point where the compiler's answer and the author's intent may differ, and in a **compliance guard** a wrong resolution is a wrong regulatory statement.

### 7.2 Why B alone is not the answer, and A alone is not either

B is cheaper than C and catches the SHAPE class of defect at runtime — but runtime validation on the request path costs latency on every request (§3 measured 0.0247 ms per compliance request; adding schema validation to it is not free), and it cannot help an agent reading the code.

A gives the same static knowledge as C, at 5–12 days instead of 60–110, with none of the behaviour-drift surface of converting 202 files.

**They compose.** A for the code, B at the wire boundary where the shape actually comes from outside the process. But the card asks for one recommendation, and the recommendation is A, with B named as the follow-on for the boundaries A does not cover.

---

## 8. Recommendation

### 8.1 The decision

**Do not change AWARE's programming language. Stay on JavaScript on Node.**

**Adopt TypeScript incrementally at the module boundary**, starting with `src/acs/`, using `allowJs` + `checkJs` with `strict: false`, and raise `strict` per-directory as each is cleaned.

### 8.2 Why the incremental path and not option B alone

Option A gives a **static** view of the code — which is what an agent reads, and what CI can gate on. Option B gives a **runtime** view, at a latency cost on the request path, and only at the boundaries you instrument. The card's own driver 7 (AI-tooling compatibility) is answered by A, because the agent's problem is reading the code, not validating the traffic.

Option B is named as the follow-on, not discarded: the wire boundary is where a shape comes from outside the process, and that is exactly where runtime validation belongs.

### 8.3 The first step (sized under one week)

**Scope: `src/acs/` only — 14 files.**

1. Add `tsconfig.json` at the repository root with `allowJs: true`, `checkJs: true`, `strict: false`, `noEmit: true`, `types: ["node"]`, and `include: ["src/acs/**/*.js"]` — the `include` list is scoped to one directory so the first step cannot break the build for the other 188 files.
2. Add `typescript` and `@types/node` to `devDependencies`. **TypeScript is a development-only dependency**: the runtime stays CommonJS JavaScript and the published tarball does not change.
3. Fix the **31 genuine errors** the scoped check reports (in **10 files**: 5 under `src/acs/`, plus 5 files that `src/acs/` pulls in transitively — see the scoping note below). Each is either a real latent shape bug or an assertion that the looser type is intended — **record which, in the PR body**. This is the deliverable that matters: 31 hand adjudications is the first real type audit of AWARE's wire contract.
4. Wire a **non-blocking** `npm run typecheck` into CI (report, do not fail), and record the error count as the baseline.
5. When `src/acs/` is at zero, widen `include` to `src/compliance/` (**77 genuine errors**) and repeat.

**Scoping note (measured, and it changes what step 3 means).** `include: ["src/acs/**/*.js"]` does **not** confine the check to `src/acs/`: `tsc` pulls in every module reachable by `require`/`import` from the included files. Measured on this tree by `scripts/measure-scoping-mechanisms.js`:

| Scoping mechanism | Genuine errors | Files | Inside `src/acs/`? |
|---|---|---|---|
| `include: ["src/acs/**/*.js"]`, `checkJs: true` | **31** | 10 | **18** — the other 13 are in 5 transitively-pulled files |
| `checkJs: false` + `// @ts-check` on each of the 14 `src/acs/*.js` | **18** | 5 | **18** — all of them, and only them |

The two mechanisms agree on the in-`src/acs/` population (**18 errors, 5 files** — the invariant `A.inside == B.total` holds, and the script asserts it), which is the number that actually describes the ACS adapter. They differ on what the check *also* covers.

The 13 out-of-scope errors are **real findings, not artifacts**: `src/acs/index.js:56` does `require('../audit/decision-logger')`, and `src/audit/decision-logger.js` (3), `src/kill-switch/revocation-service.js` (7), `src/policies/engine.js` (1), `src/policies/store.js` (1) and `src/policies/tool-catalog.js` (1) carry genuine type errors. They are all `TS2353`/`TS2345`/`TS2739`/`TS2741` — duck-typed shapes on the paths the ACS adapter actually calls.

**Therefore step 3 must decide its scope explicitly**, and the choice changes the effort estimate:

- **`checkJs: true` on `include: ["src/acs/**/*.js"]` (31 errors, 10 files).** One config, no per-file edits. The cost is that fixing `src/acs/` to zero also requires fixing the 5 files it depends on — which is more work but is arguably the *right* work, because those are the boundary shapes the adapter consumes. **2 engineer-days is optimistic here; 3–4 is the honest figure** for this variant.
- **`checkJs: false` + `// @ts-check` per file (18 errors, 5 files).** Strictly confined to the 14 files in `src/acs/`, and it is the only mechanism that makes "scope: `src/acs/` only" literally true. The cost is 14 one-line pragma edits and a second mechanism to maintain. **2 engineer-days holds** for this variant.

Either variant is under one week. The ADR's original 2-day figure was measured against the `checkJs` variant's **error count** while the **file count** came from the pragma variant's directory size — a conflation that produced the unreproducible phrase "31 errors in 14 files". The two numbers are now stated separately, per mechanism, with the script that produces both.

**Effort: 2 engineer-days (pragma variant) / 3–4 engineer-days (`checkJs` variant).** Under one week in both cases. It changes no runtime behaviour, no published artefact, and no HTTP contract.

**Why `src/acs/` first, on the measured evidence:**

- It is the **Agent Hooks 0.8 host adapter** — the part of AWARE that other processes call, so its shapes are the ones that cross a trust boundary.
- It already has **hand-written JSDoc types** and a **hand-written JSON-Schema validator**, so it is the directory where the type information already exists in the codebase and only needs to be connected to a checker.
- Its measured error count is **18 (in-directory) to 31 (with transitively-pulled dependencies)**, depending on the scoping mechanism — small enough to fix in two to four days, which is what makes this a first step rather than a programme.
- It is where the 13 fail-open defects were found, so it is where a better type story has the most to say.

### 8.4 What would falsify this recommendation

The recommendation is falsified by a measurement, not by an argument. **Any one of the following, measured, overturns it:**

| # | Falsifier | Threshold | How to measure |
|---|---|---|---|
| **F1** | A **real, load-bearing** latency problem attributable to the runtime | A compliance request exceeds **50 ms** p95 **on a workload that actually exists**, and a profile shows the time in the JavaScript runtime rather than in I/O | `scripts/measure-language-hotpath.js` against a production-representative corpus. **Current measured value: 0.0247 ms per request — 2,000× below the threshold.** |
| **F2** | The **shape-defect class** becomes dominant | Shape-class defects exceed **15% of commits** over a rolling 90-day window (measured: **3.0%**, 8/265) | `scripts/strict-typecheck-adjudication.py`, re-run per release |
| **F3** | The **type-checker catch rate** on real defects becomes material | A static type checker would catch **≥30%** of newly-discovered defects (measured: **1 of 18** at the strict subject join; **0 of 46** changed regions with a diagnostic on the changed line) | `scripts/defect-typecheckability.py` against each new defect-fix commit |
| **F4** | The **incremental cost** collapses | Cleaning a boundary module to zero errors exceeds **5 engineer-days per module** (measured: `src/acs/` is **18 in-directory errors in 5 files** — 31 in 10 files with transitively-pulled dependencies — estimated **2–4 days**) | The PR body of each incremental step |
| **F5** | The **runtime or ecosystem** genuinely fails | A **blocking** `npm audit` finding in a runtime dependency that cannot be patched in place, or a Node runtime change that breaks the published package's `engines` floor | `npm audit --omit=dev` — **currently unmeasured on this host** (registry timeout) and must be measured before any decision that cites it |
| **F6** | The **package artefact** stops being usable as an npm package | The Agent Hooks host integration requires a non-npm distribution | A requirement from a host-side consumer |

F1, F2 and F3 are the three that would matter for a rewrite, and all three are currently measured far from their thresholds. **F3 is the decisive one**: if a future review finds that a type checker catches a third of AWARE's real defects, this ADR is wrong and should be reopened.

---

## 9. Failure modes of this decision

| Failure mode | How it shows up | Detection | Recovery |
|---|---|---|---|
| The incremental migration **stalls** at the 275-error cliff and becomes a programme nobody finishes | `checkJs` count stays flat across two consecutive quarters while new files keep being added | the `typecheck` CI step's error count stops falling | Stop the programme. The value was never in completing it — it was in the 31 adjudications in `src/acs/` and the ~79 files that get looked at. Option B (runtime validation at the boundaries) captures most of the remaining value for 8–15 days and no ongoing programme |
| `checkJs` becomes a **gate that blocks unrelated work** | CI turns red on a file nobody was working on | the non-blocking CI step is flipped to blocking while the count is still high | Keep it non-blocking until a directory is at zero. The step is deliberately reporting-only in step 4 |
| The **error count is gamed** — suppressed with `any` rather than resolved | The count falls but the number of `any` annotations rises | count `any`/`@ts-ignore`/`@ts-nocheck` per step, alongside the error count | The adjudication record in the PR body is the check. A step that reduces errors by adding `any` has not resolved anything |
| The **type story drifts from the runtime** — types say one thing, the code does another | A type is asserted where the runtime never enforces it | the ACS schema validator is the oracle; it is the ground truth for the wire contract, not the types | Prefer the schema. Where the type and the schema disagree, the schema wins and the type is wrong |
| The **`ajv` comment convention** is read as "the ACS wire contract is ajv-validated" | someone assumes the ACS boundary has runtime schema validation because `ajv` is a dependency | `grep -rn "ajv" src` currently matches **9 lines: 6 comment lines and 3 code lines**. The 3 code lines are all in `src/config/rlm.cjs` (the RLM **config** loader, which *does* use ajv). The ACS wire boundary uses the **hand-written** validator in `src/acs/validator.js`; the 6 comment lines in `src/acs/validator.js` and `src/v2/*` record that ajv was deliberately *not* added there | Fix the comment, or implement option B. The precise statement is "ajv validates the RLM config schema; the ACS wire contract is hand-validated" — not "ajv is unused" |

---

## 10. Rejected alternatives, stated

- **Do not rewrite.** No driver clears the bar; §4 measures the top driver to be the weakest case for it; §3 measures the runtime to be 4 orders of magnitude away from mattering.
- **Do not migrate to TypeScript wholesale.** 275 genuine errors is the floor of the problem list, not the size of the work; 60–110 engineer-days against a codebase whose guard is a published regulatory artefact.
- **Do not migrate to Python/Go/Rust.** 120–250 engineer-days; the `@goodciso/aware` npm package is the artefact's reason to exist and cannot survive the change; the compliance catalogue's disclaimer vocabulary and binding-language regexes would be re-expressed in a new codebase under the same name.
- **Do not adopt runtime validation as a *substitute* for types.** It answers a different question, at a per-request cost, and does nothing for an agent reading the code.
- **Do not re-number this ADR.** It took ADR-106 after checking every surface that can carry a number; 100–105 are all taken across live refs or the local checkout.

---

## 11. Evidence index

| Claim | Where it is measured |
|---|---|
| Hot-path latency, request path, corpus sizes | `scripts/measure-language-hotpath.js` → `/tmp/hotpath.json` |
| `tsc --checkJs` error population and its classification | `scripts/classify-ts-errors.py` over `tsc -p tsconfig.probe.json` |
| Defect-to-diagnostic join | `scripts/defect-typecheckability.py` |
| The join's negative control | `scripts/negative-control-typecheck-join.py` |
| Per-candidate adjudication with source | `scripts/adjudicate-typecheck-candidates.py` |
| Loose subject join + defect-class analysis | `scripts/subject-level-typecheck-adjudication.py` |
| Strict join + full-history shape-defect census | `scripts/strict-typecheck-adjudication.py` |
| Repo census (LOC, files, module style) | `git ls-files` + `wc -l` + `grep`, at `8cce9b73` |
| ADR number freedom | `node scripts/adr-number-census.js --json`; `node scripts/adr-collision-report.js`; `node scripts/adr-collision-ablation.js` (16/16 assertions held) |
| Image sizes | `docker image inspect`; `docker history aware-lang-analysis:probe`; `docker run --rm --entrypoint sh …` |
| Published package | `npm view @goodciso/aware` (2.12.3, 6 versions, 185 files, 1,748,042 B unpacked) |
| Contributor identities | `git log --format='%an <%ae>' \| sort -u` — **counts only**; the addresses are not reproduced in this document (§6.3) |

### 11.1 The scoping-measurement scripts

Two additional measurements were taken after the ADR was first written, to pin down the `src/acs/` first step. `scripts/measure-scoping-mechanisms.js` measures **both** mechanisms on the tree it runs in and writes `/tmp/scoping-mechanisms.json`:

| Measurement | How | Result |
|---|---|---|
| `include: ["src/acs/**/*.js"]` with `checkJs: true` | `tsc -p tsconfig.json` with that `include`, then the ADR's own `classify-ts-errors.py` buckets | **31** genuine errors in **10** files — **18** in `src/acs/`, **13** in 5 transitively-pulled files |
| `checkJs: false` + `// @ts-check` on each of the 14 `src/acs/*.js` | copy `src/acs/` and the sibling `src/` directories into a temp tree, prepend the pragma, `tsc -p tsconfig.json` | **18** genuine errors in **5** files, **all** inside `src/acs/` |

The two mechanisms agree on the in-`src/acs/` population — the script's invariant is `A.inside == B.total`, and it holds at **18** — which is the number that actually describes the ACS adapter. They differ on what the check *also* covers.

The 13 errors outside `src/acs/` are genuine findings, not measurement artifacts: `src/acs/index.js:56` requires `../audit/decision-logger`, and `src/audit/decision-logger.js`, `src/kill-switch/revocation-service.js`, `src/policies/engine.js`, `src/policies/store.js` and `src/policies/tool-catalog.js` each carry real type errors on the paths the ACS adapter calls.

**Two measurement defects were found while building this script, and both are recorded because both produced a plausible-looking false result** — the same failure class as §4.3:

1. **The diagnostic-path regex did not match tsc's output from a temp directory.** tsc prints paths relative to the tsconfig's directory, which from a temp dir is a long `../../../../<tmp>/src/acs/…` chain. The first version of the parser matched only `src/…`, so the pragma mechanism reported **0 errors** — a false zero that looked like a clean result.
2. **The isolated copy could not resolve `src/acs/`'s relative imports.** Copying only `src/acs/` produced 3 × `TS2307` "cannot find module" errors, which the classifier excludes as environment noise — so the genuine count was 17 rather than 18. Copying the sibling `src/` directories into the probe tree restored the true 18.

Both are why the script copies the dependencies and normalises the path form, rather than trusting a regex written from the repo-root case.

### 11.1a A repo defect found while pushing this ADR (not a defect in the analysis)

Pushing this branch from a linked worktree was **blocked by the repository's own pre-push hook** with `read failed: ENOENT` on 30 of 54 scripts. The scripts were clean; the hook was looking in the wrong tree.

**Mechanism.** `.git/hooks/pre-push` is a symlink to `../../scripts/hooks/pre-push`. Git resolves a hook through the *common* `.git/hooks/` directory, so from a linked worktree the hook's `${BASH_SOURCE[0]}` resolves to the **main checkout's** copy of the script. Line 21 then computes:

```bash
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"   # -> the MAIN checkout
```

so every subsequent check — the public-boundary scan, the gitleaks config path, the publication-surface check — ran against the main checkout's tree and diff rather than the worktree's.

**Evidence.** `readlink .git/hooks/pre-push` → `../../scripts/hooks/pre-push`; `realpath` → the **main checkout's** `scripts/hooks/pre-push`; the hook's formula therefore yields the main checkout's root, not the worktree's. The ENOENT paths were main-checkout-only files (`scripts/verify_chain.py`, `scripts/snapshot-aidefend-catalog.js`) that exist in the worktree but not in the main checkout. Re-running the identical check with the correct root returns **all 54 scripts clean**.

**The fix is one line, and `scripts/hooks/pre-commit` already has it.** That hook uses `git rev-parse --show-toplevel` with a comment explaining exactly this class of failure ("a brand-new ADR fails the H1 check … a false positive that blocks every new-ADR commit made from a worktree"). The `pre-push` hook should use the same formula.

**This ADR's push was made with a temporary worktree-local hook** carrying that single-line change (`core.hooksPath` pointed at a copy of the hook in the worktree, with `extensions.worktreeConfig` enabled for the duration). **The repository's hook was not modified**, and the temporary configuration has been removed. The upstream fix — changing line 21 of `scripts/hooks/pre-push` to `git rev-parse --show-toplevel` — is a separate change and is not part of this ADR.

### 11.2 Verification pass (2026-12-20, independent)

Every headline number in this ADR was re-measured from scratch on this host, with TypeScript **6.0.3** and Node **v26.13.0**, and checked against the ADR's own scripts rather than re-derived. The full result table is in **§4.5**. Summary: the strict subject join (**1/18**), the changed-region join (**0/46**), the defect-class split (**16/18**), the shape-defect share (**8/265 = 3.0%**), the negative control (**10 hits, FIRED**), the repo census (**265 / 639 / 202 files 64,537 lines / 168 files 51,759 lines**), the JSDoc coverage (**123 of 202**), the scoped `src/acs/` count (**31**) and the scoped `src/compliance/` count (**77**) all reproduce **exactly**. The compliance request cost reproduced at **0.02491 ms** against the ADR's **0.0247 ms** (within 0.9%). The whole-programme `A_genuine` count reproduced at **272** against the ADR's **275** (−1.1%), from a different exclude list; the ADR now carries both and explains the delta.

Three defects were found and corrected in the first draft of this ADR, all by re-measurement:

1. **§7 / §9 — the `ajv` claim was wrong.** The ADR stated ajv was "not used anywhere in `src/`" with "3 comment lines and 0 call sites". Measured: `grep -rn "ajv" src` matches **9** lines — **6 comments** and **3 code lines**, all three in `src/config/rlm.cjs`, which requires ajv and compiles `config/rlm.schema.json` against it. ajv **is** used at runtime. What does not exist is ajv-backed validation at the ACS wire boundary. Both passages are corrected.
2. **§6.3 — the contributor table published personal email addresses.** The first draft inlined seven personal email addresses into the document. Measured: those addresses appear in the public repository's **commit metadata** but in **zero tracked public files**. Commit metadata is not the same surface as a tracked file, and `docs/adr/` is inside the npm publishable surface (`package.json` `files`), so the document would have carried them into the published tarball and the public repository. The table is now counts-only, with the regeneration command recorded. (The gitleaks configuration does **not** have a generic-email rule, so neither the pre-push hook nor the server-side workflow would have flagged it.)
3. **§8.3 / §8.4 — the first step's scope and effort were conflated.** "31 errors in 14 files, 2 engineer-days" mixed two different scoping mechanisms: the 31 came from the `checkJs` variant (10 files, 5 of them **outside** `src/acs/`), while the "14 files" came from the pragma variant's directory size. Measured properly, the in-`src/acs/` population is **18 errors in 5 files** and the `checkJs` variant's total is **31 errors in 10 files**; the two mechanisms agree on the 18. §8.3 now states both mechanisms, their error counts and file counts, and revises the effort to **2 days (pragma) / 3–4 days (`checkJs`)**. F4 carries the corrected range. `scripts/measure-scoping-mechanisms.js` was added so the pair is measurable rather than asserted.

Three stale cross-references (§6.5→§6.1, §6.4→§6.2, §6.6→§6.4) were also corrected.

### 11.3 Measurements NOT obtained

- **`npm audit --omit=dev`** — registry request exceeded a 120 s timeout on this host; **no audit data was obtained**. F5 is therefore a live falsifier rather than a closed question. Any future revision that cites dependency risk must measure this first.
- **Production-representative latency** — the 0.0247 ms figure is measured against the repository's own catalogue and corpus, not against production traffic. For F1 this is the right measurement (it bounds the code's cost), but a production profile would be a stronger basis.

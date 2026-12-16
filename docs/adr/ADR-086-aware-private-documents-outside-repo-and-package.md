# ADR-086 — Private documents live outside the repository and outside the package

**Status:** Proposed (2026-12-02)
**Author:** Chronicler (Scribe)
**Reviewers:** required — Sentinel (auditor), Archimedes (architect)
**Note on numbering:** this file was first written as ADR-084. ADR-084 and ADR-085
were both claimed by other work in flight (`ADR-084-aware-effect-verification.md`
on the `feat/effect-verification` line, and `ADR-085-effect-verification-claim-and-fingerprint-semantics.md`),
so the number was changed to ADR-086. `scripts/pre-commit-check.sh` enforces
filename-level uniqueness of the `ADR-NNN` prefix, and two files sharing a
prefix would fail that check. ADR-086 was free in every worktree and on every
branch when this renumbering was made (2026-12-03).

---

## Context

`@goodciso/aware@2.12.0`, published to the public npm registry on 2026-11-10, shipped **27 files that were in no release and in no tag**. Six of them were the AWARE investor material:

| File | Bytes |
|---|---|
| `docs/investor/AI-SEED-FUND-PITCH.md` | 7,611 |
| `docs/investor/aware-pitch-deck.html` | 62,434 |
| `docs/investor/aware-pitch-deck.pdf` | 703,540 |
| `docs/investor/AWARE-Pitch-Deck.pptx` | 76,399 |
| `docs/investor/CSA-AGM-2026-SPEAKER-SUBMISSION.md` | 4,030 |
| `docs/investor/build-pitch-deck-pptx.py` | 13,128 |

The remaining 21 were 13 ADRs, two `docs/research/` files, one `docs/design/` file, and three source files that no release had ever reviewed — including `src/coordinator/http-server.js.bak` and two live modules (`src/compliance/mcp-governance-catalog.js`, `src/trainer/security-sensitive-diff.js`).

**The mechanism.** `npm pack` reads the **working tree**, not the tag. The publish was run from a dirty checkout, so npm packed files that no reviewer had seen. The GitHub release tarball for the same tag was clean.

**The disclosure.** A secret scan of the 27 files against the published tarball found **zero** matches for private keys, bearer tokens, AWS access keys or Slack tokens. This was a disclosure and correctness failure, not a credential leak. The content disclosed was the founder's professional history, the commercial ask, the use of funds, and a conference submission.

**The permanence.** npm tarballs are immutable. `npm unpublish` only works within 72 hours of publication and is refused entirely for versions with dependents; using it would also break the tag-to-tarball correspondence that `scripts/publish-guard.mjs` exists to guarantee. **The 2.12.0 payload is permanently public.** No decision in this ADR can undo it.

**The second failure mode.** In git, the same six files were never tracked — but they were also never *excluded*. `docs/investor/` was absent from `.gitignore`, so it was untracked by accident rather than by design. One `git add docs/investor/` from any of the ~20 agents sharing this checkout, on any branch, would have published the pitch deck and the founder's employment history to a public Apache-2.0 repository, permanently, in git history. The exposure was one command away.

### The git channel had ALREADY failed — this ADR is not a prevention, it is a repair

The two Sentinel reviews on the planning card (`t_8793b6ef`) each measured the
git channel independently and both found the same thing, contradicting the
plan's §1.1 premise that "git is not currently leaking anything". Re-measured
on 2026-12-03 and again on 2026-12-10, from outside the repository and
unauthenticated:

```
$ curl -s -o /dev/null -w '%{http_code}' \
    https://raw.githubusercontent.com/GoodCISO/aware/1dce5655798a38b186903e635168d1a637903c0a/docs/investor/AI-SEED-FUND-PITCH.md
200
```

On 2026-12-03 the branch-name form of that URL also returned `200`. It now
returns `404` — the branch has been deleted. The commit-SHA form above still
returns `200`, and is the URL this ADR cites.

The material was committed on **2026-11-20 08:10:32 +0000** by the `coder`
profile, in commit `9196faa9` (and, on the same line of work, `44678bff`, which
is **not** reachable on either remote), and the branch
`feat/effect-verification` reached the **public** GitHub remote. The branch is
gone; the commits and the PR are not. Measured 2026-12-10, unauthenticated:

| Door | State on 2026-12-10 | Survives branch deletion? |
|---|---|---|
| GitHub branch `feat/effect-verification` (`1dce5655`) | **deleted**, `HTTP 404` | n/a — already deleted |
| GitHub PR #37 (closed, not merged) | changed-file list lists all 6 files **and the `.diff` serves their full text** (the three text files) | yes |
| GitHub commit served by SHA (`1dce5655`, `9196faa9`) | `HTTP 200` | yes |
| GitHub **source tarball** for that SHA (`codeload.github.com/.../tar.gz/<sha>`) | `HTTP 200` — carries all 6 files, **binaries included** | yes |
| GitHub **API blob/contents/tree** for that SHA | `HTTP 200` — `git/blobs/<sha>`, `contents/...?ref=<sha>`, `git/trees/<sha>?recursive=1` all serve the file bytes | yes |
| Gitea **source tarball** for that SHA (`/alvin/aware/archive/<sha>.tar.gz`) | `HTTP 200` — carries all 6 files | yes |
| Gitea **API blob/contents/tree** for that SHA | `HTTP 200` | yes |
| Gitea `alvin/aware` branch `feat/effect-verification-t_pixel` | **the Gitea repo is `private: false`**, and `GET /alvin/aware/raw/branch/feat/effect-verification-t_pixel/docs/investor/AI-SEED-FUND-PITCH.md` returns `200` unauthenticated | no |
| Gitea PR #28 (open, mergeable) | lists all 6 files; merging it would land them on `main` | yes, as `refs/pull/28/head` |

The Gitea finding matters because `alvin/aware` is **intentionally public** —
the operator decided that on 2026-11-14 (card `t_c99ab1b8`): it is an Apache-2.0
project whose GitHub mirror is public. So "the material is on a public remote"
is not a mistake in the Gitea repo's visibility. It is a mistake in **which
branch** carries the files.

**Therefore the git-channel remedy is not a `.gitignore` line.** The
`.gitignore` rule in §2 below prevents a *future* `git add`. It cannot remove
what is already in two public PRs, two public commit SHAs, and the public
per-SHA content forms those SHAs expose — source tarballs, API blobs, contents
and tree reads — plus one public Gitea branch. The GitHub branch is already
deleted; the rest need the PR remediation recorded in the "Open items" section
below.

**On the count of SHAs.** Two SHAs serve the material, not three: `1dce5655`
and `9196faa9`. The commits `f119b43f`, `d852ee0b` and `92cbe278` are on the
same line of work but predate the `docs/investor/` tree — measured, their trees
carry **zero** `docs/investor/` paths, and their raw URLs return `404` on both
remotes. `44678bff` is likewise not a door: it is `404` on both remotes and
exists only on local branches. Counting *commits that touched the branch* is
not counting *commits that expose the material*, and the two differ here.

---

## Decision

**1. Private documents live in a separate, private repository, outside the AWARE tree.**

```
<private-repo>/        git repo, private remote
├── README.md                        why it is separate; the rules
├── pitch/                           AI-SEED-FUND-PITCH.md, aware-pitch-deck.{html,pdf},
│                                   AWARE-Pitch-Deck.pptx, build-pitch-deck-pptx.py
└── csa/                             CSA-AGM-2026-SPEAKER-SUBMISSION.md
```

Remote: `alvin/aware-investor-private` on the local Gitea (`http://localhost:4001`), created with `private: true` and verified as such.

**2. The AWARE tree keeps a `.gitignore` exclusion.** `docs/investor/`, `docs/design/` and `docs/private/` are now ignored, so a stray `git add -A` cannot resurrect them. `docs/research/` is deliberately **not** ignored: two files under it are tracked in git on `origin/main` and are excluded from the npm tarball by `.npmignore` instead. That is the intended split — public in git, not shipped in the package.

**3. The `.npmignore` entry is kept as a backstop**, annotated to say so. If anyone ever copies the material back into the tree, npm must still refuse to ship it.

**4. The `publish-guard.mjs` header records the resolution** and keeps the historical file list, because that list is the worked example of why the guard exists and is what its own test asserts against.

**5. The private remote is credential-free.** The first push embedded the Gitea token in the remote URL, writing it into `.git/config` in plain text — the exact pattern `STANDARDS.md` §10.2 warns about for HTTPS remotes. The remote URL is now `http://localhost:4001/alvin/aware-investor-private.git`, and a new credential helper `<credentials>/bin/gitea-credential-alfie` resolves the token from the credential store at the moment git asks for it. The token is in no file, no URL, no argv and no log.

### Why a separate repository, and not a git-ignored subdirectory

A subdirectory of AWARE fixes git but **not** npm. `npm pack` reads the working tree, so a private-document directory inside the tree stays one dirty publish away from the registry, and it stays inside the tree that CI and `publish-guard` scan. Being a separate repository fixes both by construction: no AWARE script, CI job or publish step can reach those files by relative path.

### Why this was not done sooner

The `files[]` whitelist and `.npmignore` double guard shipped in 2.12.1 and closed the npm channel for 2.12.1–2.12.3. That was a real fix for a real defect, but it treated the *symptom* — one directory's exclusion — rather than the *class* — private material living inside a tree that a publishing step reads. It also left the git channel unguarded, which is where the larger exposure was.

---

## Consequences

### Positive

- Both channels are now safe by construction rather than by exclusion list.
- The private material gains version history and a controlled share path.
- The `.gitignore` rule means the failure cannot recur through an agent's `git add`.
- The credential-hygiene fix removes a token from `.git/config`, in line with `STANDARDS.md` §10.2.

### Negative and accepted

- **The 2.12.0 payload stays public forever.** No decision here changes that.
- The pitch deck is no longer in the same repository as the code it describes, so a deck update is now a two-repository operation.
- `build-pitch-deck-pptx.py` moved with the artefacts. It resolves its paths relative to its own directory by design, so it works unchanged from the new location — but any future contributor must run it from the private repo, not from `~/src/AWARE`.
- The AWARE tree can no longer regenerate the PDF in place. The private repo's README documents both regeneration commands.

### Neutral

- `docs/design/` becomes git-ignored. It was already npm-excluded and untracked, so this makes an existing asymmetry explicit rather than creating one.
- The two `docs/research/` files stay tracked in git and stay out of the package. Unchanged.

---

## Verification

| Gate | Test | Result |
|---|---|---|
| G1 | SHA-256 of all six files, baseline → private tree → private commit | identical at every step |
| G2 | `git ls-tree -r origin/main -- docs/investor/` | empty |
| G3 | `git ls-tree -r v2.12.4 -- docs/investor/` | empty |
| G4 | `npm pack --dry-run` in AWARE | 0 investor files |
| G5 | `scripts/publish-guard.mjs --tag v2.12.4` | PASS |
| G6 | Rebuild the PPTX in the private tree | 21 slides; slide text identical (sha `fc7ce96e…` both sides); no zip member differs in content — the byte difference is only the archive's embedded timestamp |
| G7 | `git check-ignore -v docs/investor/*` | matches the new rule |
| G8 | A stray `git add -A` | stages 0 investor files |
| G9 | `GET /api/v1/repos/alvin/aware-investor-private` | `"private": true` |
| G10 | No AWARE script references the private path | confirmed |

---

## Open items

1. **The live public git exposure — the highest-priority item, and it is NOT a `.gitignore` line.** Measured 2026-12-10, unauthenticated, from outside the host:
   - GitHub branch `feat/effect-verification` (`1dce5655`) is **deleted**; the branch-name URL now returns `404`. The commit-SHA doors are still open: `https://raw.githubusercontent.com/GoodCISO/aware/1dce5655798a38b186903e635168d1a637903c0a/docs/investor/AI-SEED-FUND-PITCH.md` and the same path under `9196faa9` both return `200` and both serve all six files. Deleting the branch did not retract the material; the SHAs must be handled (see below).
   - **Each of those two SHAs opens further content doors that no ref deletion reaches** — the source tarball (`codeload.github.com/GoodCISO/aware/tar.gz/<sha>`, `200`, all 6 files **including the `.pptx` and `.pdf` binaries**), the API blob (`api.github.com/repos/GoodCISO/aware/git/blobs/<blob-sha>`, `200`, returns the base64 file bytes), the API contents read (`contents/docs/investor/...?ref=<sha>`, `200`) and the recursive tree read (`git/trees/<sha>?recursive=1`, `200`). The same four forms are open on the Gitea mirror (`/alvin/aware/archive/<sha>.tar.gz`, and `/api/v1/repos/alvin/aware/git/blobs/…`, `…/contents/…?ref=<sha>`, `…/git/trees/<sha>?recursive=1`). **The tarball door is the widest of them** — it is the only door measured to serve the binary artefacts, and it is unaffected by closing branches, PRs or refs.
   - The **PR `.diff` serves file text too**, not only a file list: `patch-diff.githubusercontent.com/raw/GoodCISO/aware/pull/37.diff` returns `200` and carries the full body of the three text files (the two binaries appear as `Binary files … differ` and their bytes are not in the diff). The Gitea equivalent, `http://localhost:4001/alvin/aware/pulls/28.diff`, is `200` and likewise carries the text bodies.
   - GitHub PR #37 (closed) still lists all six files in its changed-file list. The diff and the commit SHAs remain retrievable after branch deletion; this reduces discoverability, it does not retract.
   - Gitea `alvin/aware` branch `feat/effect-verification-t_pixel` serves all six files, because `alvin/aware` is `private: false` **by operator decision** (`t_c99ab1b8`, 2026-11-14). **Delete this branch too**, and close Gitea PR #28 without merging it — merging it would land the material on the public `main`.
   - The three commits `f119b43f`, `d852ee0b`, `92cbe278` and the effect-verification work on `1dce5655` are **not** on `main` and must be preserved. A sanitized replacement branch has been prepared at `fix/effect-verification-sanitized-t_8793b6ef`: it carries the same effect-verification content as the clean upstream branch `57f6986c` (which supersedes `1dce5655` with 1 critical, 3 major and 3 minor fixes) plus the three non-investor fix commits, with **zero** `docs/investor/` paths.
   - **This requires an operator "go".** Deleting a public branch and closing a public PR are destructive operations on a remote that the operator controls, and the `git-push-authority` rule blocks public-remote operations without explicit approval.
2. **`npm deprecate @goodciso/aware@2.12.0`** — marks the version deprecated in `npm view`; it does not remove the tarball. Worth doing only if someone has already installed 2.12.0. Not done by this ADR, because it is a registry-side action with an operator-visible effect and no send authority.
3. **The remaining 21 leaked files.** They are public in 2.12.0 and unreviewed. The secret scan was clean, but the correctness question — whether consumers installed code that was never in any tag — is separate, and is with Sentinel.
4. **Fleet-wide guardrails.** This ADR fixes one repository. The general failure mode is a publishing step that reads a working tree instead of a reviewed artefact, and that class can recur on any package the fleet publishes. Sentinel has been asked to design the fleet-level guard; see the card `t_20807bcd`.
5. **The disclosure position.** The accurate answer to "how is this material handled?" is: *it was published by mistake in one historical release; the fix shipped in 2.12.1; the source of truth is now a private repository.* A claim of "never public" would be contradicted by the registry **and by the public git history above**.
6. **`docs/design/2026-09-30-worktree-safe-privacy-hooks.md` is not in the private repo.** This ADR adds `docs/design/` to `.gitignore`, but the file itself is untracked in the AWARE tree and is not preserved anywhere else except the immutable 2.12.0 tarball. It should be moved into the private repository or a private design store before the ignore rule makes it invisible.

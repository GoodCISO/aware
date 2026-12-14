# ADR Number Reservations

**ADR-number: skipped** (this is the registry, not a numbered architecture decision; this file IS the exemption the pre-commit check recognizes)

**This file is the registry of ADR numbers that are CLAIMED but whose document
does not yet exist.** A number listed here is **not free**, even though no
file carries it.

**Why this file exists.** On 2026-12-05 the reviewer's card `t_a7a3cd38`
recommended renumbering the UK-regulator AI cyber-risk catalogue ADR into
`ADR-089`. That card was still open and un-actioned. On 2026-12-06 the
architect wrote a *different* decision into `ADR-089` (the FCA AI-agents
guidance ADR) without reading the open card. Two documents then claimed
`ADR-089`, and the second one to merge would have silently won the citation
key.

The general rule this file encodes:

> **A number is not free because no file carries it. A number is free only if
> it is free in the working tree AND in every live ref, AND no open decision
> names it as a target.**

A reservation is how an open decision holds a number before its document
exists. The writer of the next ADR must skip every reserved number, and must
say which number it took instead.

## How to use this file

- **To reserve a number:** add a row to the reservations table below, in the
  same format as the table header. Keep it one row per reservation.
- **To claim a number:** before writing an ADR, run
  `node scripts/adr-number-census.js --json` and check the number against
  this table AND against the census. If it is reserved, take a different
  number and record the reason in the new ADR's `Note on numbering:` line.
- **To release a reservation:** when the reserved document lands (or the
  decision is dropped), delete the reservation row. A reservation that has
  become a real document is a duplicate of the census and will read as a
  false collision.

## Format

**The table row is the canonical reservation form.** The gate
(`scripts/adr-number-census.js`, `loadReservations()`) reads it, and a
reservation written any other way is invisible to the gate — which means the
reserved number is not actually held.

| Number | Subject | Reserved on | Reserved by | Basis |
|---|---|---|---|---|

_(no active reservations)_

### Legacy bullet form

Before the table was the documented format, a reservation could be written as
a bullet:

```
- ADR-NNN — <subject> — reserved <date> — <ref>
```

The gate still parses this form, so an existing bullet reservation is not
silently dropped. **Do not use it for new reservations** — the table above is
canonical, and it is the only form this file's instructions produce.

## Retired numbers

Numbers below were retired by a decision and must never be reused. This table
is NOT a reservation table: the gate stops reading reservations at this
heading, and a retired number is never "held" by an open decision.

| Number | Retired on | Reason |
|---|---|---|
| ADR-044 | 2026-07-13 | Three-way collision (ASI06 / AISVS / ATLAS). See `docs/adr/AWARE-FIX-2026-07-13.md`. |

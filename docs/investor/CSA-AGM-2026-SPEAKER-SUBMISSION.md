# CSA UK AGM 2026 — Speaker Submission

**Status:** Ready to paste. NOT submitted — submission URL not on file.
**Source of truth:** LinkedIn profile export (`Profile-15.pdf`, generated 2026-10-07).

| Field | Value |
|---|---|
| Speaker | Alvin Chang |
| Email | alvin@goodciso.org |
| LinkedIn | linkedin.com/in/alvinchang |
| Role | CEO & Project Lead, Good CISO / CTO, AWARE |
| Track | Cloud & Internet Resilience & Remediation |

---

## Talk Title (72 chars — validator requires <75, so the 75-char original fails)

```
Auditing Agents You Cannot Switch Off: Why Auditing Needs a Threat Model
```

---

## Why are you going to give an amazing talk? (1,546 chars — under 2,500 limit)

Regulators now ask how autonomous AI systems are governed. Nobody has a good
answer, because every current model assumes a human can pull the plug. In
regulated environments you cannot: the agent is load-bearing, and stopping it
stops the business.

That creates a governance blind spot. When you can't switch something off, you
must be able to *observe* it — and observation is not auditing. Logs without a
threat model produce a record of what happened, not evidence of what could
happen, which is what an auditor actually asks for.

This talk is field-tested rather than theoretical. AWARE has been running as
open-source infrastructure under Apache 2.0, enforcing five constraint tiers
(T0 audit trail through T4 autonomous) that every agent is bound to before it
acts. Every agent carries a cryptographic identity that cannot be forged;
revocation cascades to child agents automatically; audit trails build
themselves. Mapping those controls onto eight frameworks — including the CSA
AI Controls Matrix I co-author — is where the practical gaps showed up.

I'll show the dual-use failure mode that forced a redesign: the audit trail,
our primary defensive artefact, was equally usable by an attacker as a
reconnaissance map. Auditing an agent you cannot halt requires a threat model
written for the auditor's worst case, not the operator's average case.

Attendees leave with a concrete pattern: which controls actually bind an
autonomous agent, which ones merely describe it, and how to tell the difference
before an audit finds it for you.

---

## Presenter Biography (1,105 chars)

Alvin Chang is Founder & CEO of Good CISO and CTO of AWARE, an Apache 2.0
open-source project building autonomous compliance infrastructure for AI
agents. He is a Board Member and Director of Partnerships at the Cloud Security
Alliance UK Chapter, and co-author of the CSA AI Control Matrix.

Previously, as Director of Enterprise Security Architecture and Senior
Responsible Officer at BT, Alvin secured multi-million-pound funding for the
first enterprise-wide CNAPP deployment and led a 15-engineer DevSecOps
transformation across UK Critical National Infrastructure — cutting
vulnerability MTTR by 30% and halving incident response times through
AI-driven automation.

Across a twenty-year career spanning Red Hat, the Financial Times, BlackRock
and Morgan Stanley, Alvin has led security architecture at enterprise scale
across finance, telecoms and public infrastructure, with published work in
open-source hardware licensing and micropower UWB radar profiling. He holds an
MSc in Electrical Engineering and BSc(Hons) Computer Science from the University
of Cape Town, and is RHCE and CSM certified.

---

## Supporting Links (optional fields on the form)

- LinkedIn: https://www.linkedin.com/in/alvinchang
- AWARE: https://github.com/GoodCISO/aware
- npm: https://www.npmjs.com/package/@goodciso/aware

---

## Open items before submission

- [ ] Confirm the AGM 2026 submission URL (not on file — CSA UK chapter page 404s)
- [ ] Confirm the "Cloud & Internet Resilience & Remediation" track name
- [ ] Confirm availability dates
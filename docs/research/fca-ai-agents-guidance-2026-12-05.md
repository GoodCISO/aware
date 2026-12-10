# FCA AI-agents guidance — primary-source evidence brief

**Compiled:** 2026-12-05 (orchestrator) from fca.org.uk and drcf.org.uk only.
**Purpose:** input to the AWARE ADR + catalogue for FCA AI-agents guidance coverage.
**Status of this file:** evidence extraction. It is NOT an AWARE decision. The
decision (tier, control IDs, mapping) belongs to the ADR the architect writes.

**CRITICAL STATUS FACT (load-bearing):** none of the FCA material below is a
rule-making instrument. Every FCA document states in its own words that its
examples "do not create new requirements, prescribe a single model or replace
firms' responsibility to meet their legal and regulatory obligations". Any AWARE
design that treats these as hard requirements misstates the regulator.

---

## 1. Documents in scope

| # | Title | Type | Published | Updated | URL |
|---|---|---|---|---|---|
| D1 | Our approach to agentic AI | FCA guidance web page (expectations) | First published 24/11/2026 | 04/12/2026 | https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai |
| D2 | Personal AI agents: good practice and areas for improvement | FCA "Good and poor practice" publication | 30/11/2026 | 30/11/2026 | https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents |
| D3 | AI in financial services: good practice and areas for improvement | FCA "Good and poor practice" publication | 19/10/2026 | 01/12/2026 | https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services |
| D4 | Protecting people and businesses in an agentic economy | DRCF joint statement (CMA, FCA, ICO, Ofcom) | 30/10/2026 | — | https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf |
| D5 | FCA AI Update | FCA publication (PDF, 26pp) | — | — | https://www.fca.org.uk/publication/corporate/ai-update.pdf |

D4 is the multi-regulator statement the FCA D1 page links as "a statement (PDF)
along with regulators that are part of the Digital Regulation Cooperation Forum
(DRCF)".

---

## 2. Status wording (quoted)

- D2 §1: "These examples are illustrative and non-exhaustive. They do not create
  new requirements, prescribe a single model or replace firms' responsibility to
  meet their legal and regulatory obligations."
- D3 §1.2: "They are illustrative, non-exhaustive and will evolve as practice
  develops. They do not create new requirements, prescribe a single model or
  replace firms' responsibility for considering what is appropriate and
  proportionate for their own AI use cases, risks and potential impact."
- D1: "Our regulatory framework is principles-based and outcomes-focused and
  applies when regulated firms use AI."
- D4: "We want to be explicit that existing legal and regulatory frameworks apply
  to personal AI agents … An AI agent's autonomy does not diminish the
  responsibility of organisations that deploy it to comply with applicable law
  and relevant regulation."

**Interpretation for AWARE:** this is an ADVISORY expectations set, not a
mandatory control catalogue. AWARE must not label any D1/D2/D3 item "REQUIRED".

---

## 3. D2 structure — the agent-specific catalogue spine

D2 is the closest thing to an "FCA AI agents guide" and is the document whose
control structure AWARE should mirror.

```
1. Introduction
   1.1. Who this applies to
2. Agentic service providers
   Key takeaways
   2.1. Good practice
     - Assessing whether an AI agent can perform activities that require FCA
       authorisation, and engaging early with regulators
     - Giving consumers clarity and meaningful control when using an AI agent
     - Adhering to financial promotion requirements
     - Including clear and prominent disclosures in the user journey so consumers
       are clear about what an AI agent can and cannot do
     - Promoting reputable sources for financial questions
     - Protecting consumers' personal and financial information
     - Putting controls in place to mitigate the risk of agents being used in
       fraud or crime
     - Monitoring how agents behave in practice
     - Understanding the payment journey
   2.2. Areas for improvement
     - Launching capabilities before appropriate controls are in place, without
       regulator engagement
     - Not providing consumers with relevant risk information
     - Not acting in line with customer instructions
     - Failing to consider different consumer needs
     - Not considering when active approval from consumers should be required
     - Allowing an AI agent to bypass consumer protections
     - Leaving accountability and protections unclear or difficult to find
3. Financial services firms
   Key takeaways
   3.1. Good practice
     - Understanding when and how agents are interacting with a firm
     - Checking the agent has a clear mandate to act and the consumer has consented
     - Considering which actions the firm allows an agent to take on a consumer's
       behalf
     - Payments firms are confident that the consumer consents to the transaction
     - Supporting consumers in line with existing requirements and expectations
     - Establishing clear senior management responsibility and escalation arrangements
     - Protecting systems and customer journeys from manipulation
     - Managing fraud and financial crime risks arising from agents
   3.2. Areas for improvement
     - Treating the involvement of an AI agent as transferring responsibility away
       from the firm
     - Allowing AI agents to connect without appropriate controls
     - Allowing AI agents to make payments without considering when or how the
       customer consents
     - Failing to work through what happens if something goes wrong
     - Allowing AI agents to bypass consumer protections
     - Allowing AI agents to access security credentials
     - Not considering the risks to consumers or their business, of interacting with
       AI agents
```

Total: 9 provider good-practice themes, 7 provider areas-for-improvement,
8 firm good-practice themes, 7 firm areas-for-improvement.

**Note for the ADR:** D2 has NO numbered control IDs. AWARE will have to mint
them. The minting scheme must be recorded in the ADR and must distinguish
"good practice" (provider/firm) from "areas for improvement" (anti-pattern).

---

## 4. D2 verbatim points that map to AWARE control surfaces

D2 §2.1 "Monitoring how agents behave in practice":
> "There is appropriate traceability built into the AI agent, so that agentic
> interactions can be reconstructed, including identifying where an agent has been
> used."
> "There are clear thresholds and escalation arrangements for intervening where
> issues arise, including restricting or disabling functionality, with real-time
> monitoring, oversight and effective challenge of the AI agent."
> "The AI agent provider maintains records to ensure instructions, interactions and
> actions can be audited, and to support testing of whether the AI agent is
> delivering good outcomes for consumers."

D2 §3.1 "Checking the agent has a clear mandate to act and the consumer has consented":
> "Possible steps could include checking for time-limited permissions, limits on
> actions or transactions, and active consumer approval for specified actions."
> "Where possible, firms have processes in place to record an AI agent's identity,
> authority and actions to support traceability."
> "Clear, consistent standards have been developed covering the key areas of
> information the firm needs to check before engaging with the AI agent. This
> forms the basis of a trust framework for agentic activity."

D2 §3.1 "Considering which actions the firm allows an agent to take":
> "Existing regulatory requirements will continue to apply when firms interact
> with AI agents. These include the Consumer Duty, Senior Managers and
> Certification Regime, the advice perimeter and suitability requirements,
> Payment Services Regulations (including strong customer authentication) and
> expectations to prevent financial crime."

D2 §3.1 "Payments firms are confident that the consumer consents to the transaction":
> "Consent can be part of the AI agent journey, or in line with another form and
> procedure agreed between the consumer and its payment service provider."

D2 §2.1 "Protecting consumers' personal and financial information":
> "AI models rely on existing secure and regulated ways of accessing and sharing
> sensitive financial information. For example, using regulated open banking
> providers, rather than requiring consumers to share login details or
> passwords."

D2 §2.1 "Putting controls in place to mitigate the risk of agents being used in fraud or crime":
> "These are tested regularly for effectiveness against foreseeable manipulation,
> attempts to circumvent safeguards and cyberattacks, and regularly monitored and
> updated as threats and agent capabilities evolve."

---

## 5. D1 — what the FCA says it expects (regulator's own framing)

D1 "Information for regulated firms" → "Developing, deploying or relying on agentic AI":
> "If your regulated firm develops or deploys agentic AI or relies on a third-party
> provider, responsibility for complying with regulatory obligations remains with
> you and senior managers within your firm."
> "We expect you to demonstrate that you understand the systems you use, the
> degree of autonomy those systems have, the risks they create and the controls
> necessary to manage those risks in real time and in stress situations."
> "Senior managers are responsible for any AI models deployed within the area of
> the business they are responsible for, whether these are developed in house or
> by a third party."
> "You should also consider how you will respond when customers use AI agents to
> interact with you, including how you establish that you are dealing with an
> agent, what consents are in place, what an AI agent is allowed to do, and how
> customers can get support if something goes wrong."

D1 "Information for technology providers or social media platforms" →
"Understand the activities your agents undertake":
> "Technology providers should consider carefully the activities their agents
> actually undertake. Just because a business describes itself as a technology
> provider does not mean that they do not need to be authorised by us to provide
> financial services in the UK. This boundary is set by Parliament."
> "This could, for example, include consideration about whether you are offering
> payments services, issuing financial promotions, providing an authorised
> information service, engaging in credit broking or intermediation or
> facilitating or offering financial advice."

D1 also records FCA enforcement posture:
> "We have powers to intervene if we believe regulated financial services are being
> offered without our authorisation and will not hesitate to use them if
> necessary."

---

## 6. D3 — the broader AI good-practice spine (governance themes)

D3 §1.1 names the existing FCA rule set that applies to firms' use of AI:
- Safety, security, robustness: PRIN, COND, SYSC, operational resilience,
  outsourcing and critical third parties regime.
- Fairness, appropriate transparency and explainability: PRIN, Consumer Duty,
  FG21/1 (fair treatment of vulnerable customers), COND, related ICO guidance,
  Equality Act 2010.
- Accountability and governance: SM&CR.
- Contestability and redress: DISP (Dispute Resolution: Complaints' Sourcebook).

D3 section spine: §2 Consumer Duty and consumers in vulnerable circumstances;
§3 Governance and accountability (§3.1 Governance frameworks, §3.2 Monitoring and
oversight, §3.3 SMF and reasonable steps, §3.4 Human oversight, §3.5 Risk
appetite, thresholds and oversight); §4 Operational resilience (§4.1 Operational
and cyber resilience, §4.2 Third-party relationships); §5 Who this applies to;
§6 Resources (§6.1 Other relevant frameworks); §7 AI jargon buster.

---

## 7. D4 — the multi-regulator statement (30 Oct 2026)

Verbatim, the load-bearing sentences:
> "AI agents may amplify and accelerate risks and introduce new ones. These risks
> may increase as the capabilities of personal agents grow and adoption rises."
> "Firms developing or deploying personal agents should think carefully about how
> consumers can understand when and how an agent acts on their behalf, how
> authority to act is given, how their personal data is used, how commercial
> interests that may influence its recommendations are communicated to users, who
> is accountable for the agent's decisions and how to obtain redress when
> something goes wrong."
> "Where we identify conduct that we reasonably suspect breaches the law and risks
> harm to consumers or businesses, we will not hesitate to use our powers."
> "We strongly encourage early engagement and testing with us from firms
> developing and considering deploying personal agents."

Issuing bodies: CMA, FCA, ICO, Ofcom. This matters for AWARE because it makes
the FCA agent expectations a UK-regulator consensus rather than FCA alone.

---

## 8. Numbers in scope (verify each before quoting)

- 75% of firms have already adopted some form of AI. (D-page "AI in financial
  services" landing page, https://www.fca.org.uk/firms/ai-financial-services)
- 84% of firms have an individual accountable for their AI approach. (same page)
- Over 200 firms helped by FCA AI testing and ML services. (same page)
- 400 industry experts and stakeholders at the FCA AI sprint. (same page)
- Dates: D4 30/10/2026; D2 30/11/2026; D3 19/10/2026; D1 first published
  24/11/2026, last updated 04/12/2026; D2/D3 "good practice" publications are
  non-binding.

---

## 9. Unverified / open

- No FCA document titled exactly "AI agents guide" exists. D1 is the FCA's
  agentic-AI expectations page; D2 is the good-practice publication. Both must be
  cited, not merged.
- D5 (FCA AI Update PDF) contents beyond the Foreword were extracted but not
  fully read; its §3 "Our existing approach" and §4 "What we plan to do in the
  next 12 months" may carry further agent-specific commitments. READ IT.
- D1 references a "dedicated agentic payments policy sprint" with expressions of
  interest by email (page updated 04/12/2026, "Information added agentic payments
  policy sprint"). The contact address is redacted in the extracted HTML and MUST
  be re-derived from the live page before quoting.
- The FCA AI Live Testing programme output referenced by D3 is not separately
  catalogued here.

---

## 10. Addendum — 2026-12-06 — Scout (researcher)

**Purpose.** This addendum closes the four evidence gaps listed in §9 "Unverified / open" of
the brief above. It does not revise §1–§8. Where it contradicts earlier text, the
contradiction is stated here with its source; the earlier text is left intact.

**Method.** All four gaps were checked from this host on 2026-12-06 by direct HTTP
fetch (`curl -sL`, status + final URL recorded) and PDF text extraction (PyMuPDF
`fitz`). Quotations below are verbatim; section/page markers are given so a reviewer
can check them without re-fetching. FCA page sitemaps
(`https://www.fca.org.uk/sitemap-main.xml?page=1` and `?page=2`, 25,000 and 19,057
`<loc>` entries respectively) were used as the exhaustive URL inventory, because
the FCA's on-site search returns "No search results" for every query from this host
(including `AI Live Testing`, `agentic` and `AI Live Testing`).

---

### 10.1 Gap 1 — D5 "FCA AI Update" read end to end (§3 "Our existing approach", §4 "What we plan to do in the next 12 months")

**Answer, in short: D5 contains NO agent-specific content whatsoever, and no
content about AI autonomy.** A programmatic full-text scan of all 26 pages of the
PDF returned **0 occurrences** of the strings `agent` (any case) and `autonom` (any
case). D5 predates the FCA's agentic-AI work: its PDF metadata records
`creationDate: D:20240419130252+01'00'` and `modDate: D:20240419153844+01'00'`,
i.e. **19 April 2024**, and the HTTP `Last-Modified` header on the live file is
`Fri, 19 Apr 2024 14:43:38 GMT`. Its Foreword explicitly dates itself to a
pre-agentic policy moment. This is a valid and useful answer: D5 cannot support or
undercut any agent-specific ADR conclusion, and the ADR's confidence must NOT rest
on it.

**D5 identity and dating (so the ADR can cite it correctly).**
- Title: "FCA AI Update"; PDF `title` metadata = "AI Update", `author` = "FCA".
- Landing page: https://www.fca.org.uk/publications/corporate-documents/artificial-intelligence-ai-update-further-governments-response-ai-white-paper
  — "First published: 22/04/2024 Last updated: 03/12/2025". HTTP 200.
- The PDF itself (https://www.fca.org.uk/publication/corporate/ai-update.pdf) is
  HTTP 200, 408,801 bytes, `application/pdf`. **There is no `/publications/...`
  landing page for the PDF itself** — `/publications/corporate/ai-update`,
  `/publication/corporate/ai-update` and `/publications/corporate-documents/ai-update`
  all return HTTP 404. The canonical landing page is the one above.
- Structure (PDF contents page, p.2): Foreword p.3; The FCA's approach to AI p.6;
  §1 The role of the Financial Conduct Authority and its objectives p.7; §2 What we
  have done so far p.8; §3 Our existing approach p.9; §4 What we plan to do in the
  next 12 months p.21; Conclusions p.25.

**§3 "Our existing approach" — the passages that bear on AWARE's design surfaces**
(all verbatim, from https://www.fca.org.uk/publication/corporate/ai-update.pdf):

§3.2 (p.10) — the technology-neutrality principle that governs the whole document:
> "Our rules, regulations and core principles do not usually mandate or prohibit
> specific technologies. Rather, our regulatory approach is to identify and mitigate
> risks to our objectives, including from regulated firms' reliance on different
> technologies, and the harms these could potentially create for consumers and
> financial markets."

§3.18 (p.13) — third-party concentration, the only "third-party" passage in §3 that
is not about outsourcing:
> "Relatedly, we are concerned about the competition risks that could arise from the
> concentration of third-party technology services, such as cloud services and AI
> model development, among Big Tech firms. It may enable them to enter partnerships
> with financial services firms on a 'take-it-or-leave-it' basis, with incumbent
> financial services firms having little bargaining power on the terms of the
> partnerships with Big Tech firms, affecting competition in downstream financial
> services markets. We have highlighted this in the response to our Call For Input
> on the data asymmetry between Big Tech and traditional financial services firms."

§3.35 (p.16) — the load-bearing negative for any AWARE "explainability control":
> "Whilst our regulatory framework does not specifically address the transparency or
> explainability of AI systems, there are a number of high-level requirements and
> principles under our approach to consumer protection, which are relevant to the
> information firms provide to consumers, and which may be relevant to firms using AI
> safely and responsively in the delivery of financial services."

§3.40 (p.17) — SM&CR accountability, i.e. AWARE's "named accountable owner" surface:
> "The Senior Managers and Certification Regime (SM&CR) emphasises senior management
> accountability and is relevant to the safe and responsible use of AI. In the AI DP,
> the FCA and the Bank explicitly sought feedback on whether there should be a
> dedicated Senior Manager responsible for AI within firms. Respondents highlighted
> that existing firm governance structures (and regulatory frameworks such as the
> SM&CR) are sufficient to address AI risks, which was outlined in the AI Feedback
> Statement. [...] That means any use of AI in relation to an activity, business area,
> or management function of a firm would fall within the scope of a SMF manager's
> responsibilities."

§3.45 (p.18) — contestability and redress:
> "Firms that use AI as part of their business operations remain responsible for
> ensuring compliance with our rules, including in relation to consumer protection.
> Where a firm's use of AI results in a breach of our rules (e.g. because an AI
> system produces decisions or outcomes which cause consumer harm), there are a
> range of mechanisms through which firms can be held accountable and through which
> consumers can get redress."

**§4 "What we plan to do in the next 12 months" (pp.21–25) — in full, verbatim.**
The section has thirteen numbered paragraphs (4.1–4.13). The agent-relevant-adjacent
passages are:

§4.2 (p.21):
> "The FCA is currently involved in diagnostic work on the deployment of AI across UK
> financial markets. We are also re-running a third edition of the machine learning
> survey, jointly with the Bank of England, as well as collaborating with the Payment
> Services Regulator (PSR) to consider AI across systems areas. Being proactive in
> gaining insights and intelligence on the impact AI is having on UK financial
> markets allows us to respond to developments with speed and agility."

§4.3 (p.21):
> "The existing regulatory framework covers firms' use of technology, including AI.
> As set out above, the existing framework, in so far as it applies to firms using
> AI, aligns with and supports the Government's AI principles in many ways. However,
> we continue to closely monitor the situation and may actively consider future
> regulatory adaptations if needed."

§4.4 (p.21):
> "Recent developments, such as the rapid rise of Large Language Models (LLMs), for
> example, put resilience at the heart of what we do. This makes regulatory regimes,
> such as those relating to operational resilience, outsourcing and critical third
> parties even more central to our analysis. These regimes will have increasing
> relevance to firms' safe and responsible use of AI and we will feed in lessons from
> our better understanding of AI deployment in UK financial markets into our ongoing
> policy work in these areas."

§4.7 (p.22):
> "We recognise that with greater use of AI by market participants the technology's
> impact on consumers and markets is likely to increase. This is true as much for its
> risks as it is for its benefits. We are working with DRCF member regulators to
> deliver the pilot AI and Digital Hub. The FCA also runs the Digital Sandbox which
> allows for the testing of technology via synthetic data, and the Regulatory
> Sandbox, for which the FCA is the global pioneer. Both services have supported a
> range of AI applications to date."

§4.8 (p.23):
> "To ensure that AI is used in a way that is safe and responsible, we are assessing
> opportunities to pilot new types of regulatory engagement as well as environments in
> which the design and impact of AI on consumers and markets can be tested and
> assessed without harm materialising. This includes exploring changes to our
> innovation services that could enable the testing, design, governance and impact of
> AI technologies in UK financial markets within an AI Sandbox."

§4.13 (p.25, Conclusions):
> "AI can make a significant contribution to economic growth, capital market
> efficiencies, improve consumer outcomes as well as good regulation. This requires a
> strong regulatory framework that adapts, evolves and responds to the new challenges
> and risks that technology brings. We believe that we have the right foundations,
> collaboration and supervision in place. Continuing to ensure the safe and
> responsible deployment of AI in UK financial markets in the interests of consumers
> and the markets we regulate, is a priority for the FCA."

**The only AI-governance-adjacent forward commitment in §4 that a reader could
mistake for an agent-specific one** is §4.8's "exploring changes to our innovation
services ... within an AI Sandbox". It is a sandbox commitment, not an agentic
commitment, and the document never connects it to agents.

**Where the brief's earlier text is imprecise.** §9 of the brief says D5's
"contents beyond the Foreword were extracted but not fully read" and asks whether
§3 and §4 "may carry further agent-specific commitments". The answer is a clean
negative, and it is worth stating precisely because the brief's framing implies D5
is a live input. The brief's D5 row in §1 ("Published — — / Updated — —") can now
be filled in: the PDF is **April 2024**; the landing page was first published
**22/04/2024** and last updated **03/12/2025**.

---

### 10.2 Gap 2 — the agentic payments policy sprint contact address

**Answer.** The FCA renders the contact as a Cloudflare-obfuscated link. The page's
last-updated date is unchanged from the brief: **04/12/2026**. The brief's caution
about re-deriving the address was well founded and it is now derived from the live
page rather than from the redacted HTML extraction.

**The two independent sources of the address DISAGREE IN CASE, and the brief
must not paper over it.** Measured on the live page on 2026-12-06 (orchestrator
re-verification, independent of both the researcher and the reviewer):

| Source | Value |
|---|---|
| the anchor's `title` attribute | `agenticAI@fca.org.uk` (lowercase 'a') |
| the Cloudflare `data-cfemail` payload, XOR-decoded | `AgenticAI@fca.org.uk` (capital 'A') |

The live page served the payload `a1e0c6c4cfd5c8c2e0e8e1c7c2c08fced3c68fd4ca`,
which XOR-decodes to `AgenticAI@fca.org.uk`. The key is the first byte and
varies between payloads, but the decoded local-part has come out capital-A on
every payload measured. **The corrected address is `AgenticAI@fca.org.uk`.**
Quoting the lowercase form would be quoting the `title` attribute alone; the
decoded payload is the address the FCA actually serves for delivery.

Source: https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai
(HTTP 200; "Last updated: 04/12/2026"; page first published 24/11/2026).
The page renders the sentence (verbatim, with the FCA's own placeholder text as the
email renders for a non-CF client):

> "We intend to facilitate cross-industry engagement through the launch of a dedicated
> agentic payments policy sprint for firms, policymakers and tech providers to
> collaborate and unlock innovation in a safe and responsible way. You can register
> expressions of interest by emailing [email protected] ."

The rendered anchor markup (as served 2026-12-06):
> `<a href="/cdn-cgi/l/email-protection#a1e0c6c4cfd5c8c2e0e8e1c7c2c08fced3c68fd4ca" title="agenticAI@fca.org.uk">`

i.e. the FCA's own `title` attribute states the address as
`agenticAI@fca.org.uk`, and decoding the Cloudflare `data-cfemail` payload
yields **`AgenticAI@fca.org.uk`** — capital A. See the correction table above.

**What the brief's earlier text got wrong.** The brief's §9 says "The contact address
is redacted in the extracted HTML and MUST be re-derived from the live page before
quoting." It is not merely redacted — it is Cloudflare-obfuscated, and the plain-text
address is recoverable from the live HTML. The brief is wrong only in
implying the address was unrecoverable; the correct address is
**`AgenticAI@fca.org.uk`**.

**Context a reviewer will want alongside the address** (same page, "Information for
regulated firms" → "Developing, deploying or relying on agentic AI"):
> "We expect AI providers to help consumers understand the limits of financial
> information and advice generated by their models through clear, proportionate and
> consistent disclaimers and also bolster these with effective operational
> safeguards. Our AI Lab provides a range of services to support firms develop and
> test new agentic services and products."

---

### 10.3 Gap 3 — the FCA AI Live Testing programme output that D3 references

**Answer.** AI Live Testing has published a **Feedback Statement (FS25/5)** and a
**Terms of Reference**, plus news items, and its **evaluation report is not yet
published** — the FCA commits to publishing it in **Q1 2027**. The published output
therefore does contain agent-relevant material: the Feedback Statement's respondent
comments on agentic workflows and autonomy-based materiality, and the second-cohort
press release naming **agentic payments** as a live use case. What has NOT been
published is any evaluation of live-testing outcomes.

**The catalogue of what HAS been published** (all verified HTTP 200 on 2026-12-06):

| # | Title | Type | Published / updated | URL |
|---|---|---|---|---|
| L1 | "Feedback statement" (Feedback Statement FS25/5, "Summary of feedback received on the Engagement Paper proposing AI Live Testing") | FCA feedback statement + PDF (17pp) | Page first published 09/09/2025, last updated 16/03/2026; PDF `creationDate` 2025-09-08 | https://www.fca.org.uk/publications/feedback-statements/fs25-5-ai-live-testing · PDF: https://www.fca.org.uk/publication/feedback/fs25-5.pdf |
| L2 | "AI Live Testing Revised Terms of Reference" | FCA terms of reference (PDF, 12pp) | Undated PDF (referenced from L1, L3 and the AI Lab page); application window inside states 19 January – 2 March 2026 | https://nayaone.s3.eu-west-1.amazonaws.com/fca/public/event/50/resource/ai-live-testing-revised-terms-of-reference_1768578165.pdf |
| L3 | "FCA announces second cohort for AI Live Testing" | FCA press release | First published 21/04/2026, last updated 21/04/2026 | https://www.fca.org.uk/news/press-releases/fca-announces-second-cohort-ai-live-testing |
| L4 | "Applications now open for next round of FCA's AI Live Testing" | FCA news story | First published 19/01/2026, last updated 16/03/2026 | https://www.fca.org.uk/news/news-stories/applications-open-second-cohort-ai-live-testing |
| L5 | "AI Lab" (the programme's own page; carries the eligibility criteria, the "Accepted firms – first cohort" list, and the contact) | FCA innovation page | First published 13/10/2024, last updated 01/12/2026 | https://www.fca.org.uk/firms/innovation/ai-lab |
| L6 | "Engagement Paper 2025: Proposal for AI live testing" (pre-programme consultation) | FCA call-for-input PDF | April 2025 | https://www.fca.org.uk/publication/call-for-input/ai-testing-pilot-engagement-paper.pdf |

**The evaluation report is NOT yet published — proof, not assertion.** Three
independent FCA pages state a future date for it:
- L1 (https://www.fca.org.uk/publications/feedback-statements/fs25-5-ai-live-testing):
  > "Applications for the first cohort of AI Live Testing closed on 15 September 2025.
  > Applications for the second cohort are open from 19 January to 24 March 2026. **We
  > will publish an evaluation report on AI Live Testing in Q1 2027.** Insights from AI
  > Live Testing may also inform other areas of our work, such as our international
  > engagement, and feed into our publications."
- L2 (Terms of Reference, "Length of Testing"), which is an **older** commitment and
  has been superseded:
  > "We will publish an evaluation report towards the end of 2026 to assess whether
  > the initiative has met its stated objectives. Depending on industry feedback and
  > overall evaluation, AI Live Testing could become a permanent FCA initiative."
  and, from the same PDF, "AI Live Testing – Pilot and Transparency":
  > "AI Live Testing is currently designed as a pilot, at the end of which we will
  > publish an evaluation report. Given that the actual model testing and evaluation
  > phase can take months, the duration of the pilot has been extended to Q4 2026. We
  > expect to publish the evaluation report towards the end of Q4 2026."
- L3 (press release, 21/04/2026):
  > "Applications for the AI Live Testing second cohort opened in January 2026, with
  > firms beginning testing in April. Testing will conclude by the end of the year,
  > with an evaluation report published in Q1 2027."

An exhaustive check of the FCA's two sitemap pages (25,000 + 19,057 URLs) for
`ai-live-testing` / `ailt` returns exactly four non-warning URLs: L1, L3, L4 and
`/news/warnings/hyperailtd` (an unrelated clone-firm warning). There is **no**
evaluation-report URL on the site as of 2026-12-06.

**Published findings that bear on agentic AI, testing methodology, or AI
governance.** These are the verbatim passages that matter for ADR-089, all from the
FS25/5 PDF (https://www.fca.org.uk/publication/feedback/fs25-5.pdf):

§3.17 (p.9) — respondent view that agentic chaining breaks single-model validation.
This is the single most directly agent-relevant sentence in the published FCA output:
> "A small number of respondents noted that, while AI models are often evaluated in a
> single setting, when they are used in the real world they are increasingly chained
> together in agentic workflows. So, AI validation approaches will increasingly need
> to include validation of interactions."

§3.33 (p.11) — respondent view that materiality thresholds should key off autonomy,
not statistical risk. Directly relevant to an AWARE tiering scheme:
> "Many respondents argued that AI system materiality thresholds should be
> established, based on AI model decision criticality and autonomy levels instead of
> statistical risk scores. They suggested the relevant governance frameworks,
> including operational resilience approaches, could be developed on the basis of these
> AI system materiality thresholds."

§3.21 (p.10) — stress-testing methodology:
> "A significant number of respondents said we should emphasise developing and
> applying rigorous methods for stress-testing AI models. This includes against
> unexpected or adversarial data inputs, evolving market conditions and potential
> cybersecurity threats, to ensure their ongoing reliability and safety. Many
> respondents pointed out that all AI models have inherent fragilities, which go
> undetected during tests and are encountered at runtime. These fragilities can
> possibly also be exploited by adversaries."

§3.35 (p.12) — third-party model opacity, the "black box" problem for explainability:
> "According to some respondents, this is a particularly acute issue when complying
> with data protection requirements. The 'black box' nature of AI systems remains a
> key challenge. As more models from AI third party suppliers are onboarded, the
> underlying logic of how the AI arrives at decisions is partly or fully unknown to
> the deployer. [...] Third party suppliers may be unable or unwilling to provide
> details on algorithms, known biases in training data or margins of error."

§3.36 (p.12):
> "Respondents also pointed out that the use of third party models carries regulatory
> risk, if the FCA considers there has been insufficient testing or the regulated firm
> did not do enough to fully evaluate the underlying AI model."

§2.6 (p.6) — the FCA's standing transparency commitment:
> "We want to be transparent with the wider industry about our work. For AI Live
> Testing, we have committed to publish an evaluation report at the end of the
> approximately 12-month process."

And from L1 (the feedback-statement landing page):
> "We received 67 responses to our Engagement Paper, representing a broad range of
> views from regulated and unregulated firms, civil society, academia, big tech and AI
> testing experts."

**The live agentic use case, from L3 (press release, 21/04/2026)** — the only place
in the published output where the FCA names agentic AI as an active live-testing
subject, with the cohort membership:
> "Applications reflect the fast-evolving nature of the technology, with a diverse
> range of AI models underpinning use cases – from agentic AI and small language
> models to emerging solutions such as neurosymbolic AI. Firms in the second group are
> testing both customer-facing and business-to-business use cases, including
> AI-enabled targeted support for investments, credit score insights for consumers,
> **agentic payments**, anti-money laundering detection, and Know Your Customer."

and, from the same release:
> "The full list of firms in the second cohort are as follows: Aereve, Coadjute,
> Barclays, Experian, Go-Cardless, Lloyds Banking Group (Scottish Widows), UBS and
> Palindrome. [...] Firms in the first group included: Gain Credit, Homeprotect, part
> of the Avantia Group, NatWest, Monzo, Santander, Scottish Widows, part of Lloyds
> Banking Group and Snorkl."

**Methodological caution for the ADR.** FS25/5 is a summary of **respondent
comment**, not FCA findings. Its agent-relevant content (§3.17, §3.33 above) is
attributed to respondents ("A small number of respondents noted…", "Many
respondents argued…"). AWARE must not restate these as FCA positions. The FCA's own
statements about agentic AI live in D1/D2/D3, not here.

**The AI Lab page's framing of the programme** (L5,
https://www.fca.org.uk/firms/innovation/ai-lab, "AI Live Testing" section):
> "AI Live Testing provides firms with a safe place to test AI systems in real-world
> conditions, with appropriate regulatory support and oversight. It will help firms
> who are further along in AI development and are ready to use it in live markets. AI
> Live Testing can provide: Clarity on expectations. Confidence in deployment. A
> chance to shape best practice."

and the eligibility criterion most relevant to AWARE's scope test:
> "Have already considered pre-deployment testing and be willing to share your approach
> and findings to ensure readiness for live market rollout."

and the governance expectation from the Terms of Reference (L2, p.6):
> "AI governance and AI risk identification are core components of safe and
> responsible AI deployment. We expect firms to ensure the right levels of oversight
> and AI governance for your AI system are in place."

**Programme contact** (decoded from the live page's Cloudflare-obfuscated mailto, L1,
L4 and L5 all use it): `AILiveTesting@fca.org.uk`. (The AI Lab page also lists
`AILab@fca.org.uk` for the Observatory.)

**One adjacent published item worth an ADR footnote.** L5 (AI Lab page) describes
the AI Spotlight Observatory, which explicitly contains agentic use cases:
> "The Observatory features a broad range of use cases, from solutions designed to
> combat financial crime and enhance compliance processes to emerging technologies
> such as agentic payments and neurosymbolic AI."

---

### 10.4 Gap 4 — the five URLs in the §1 table, re-checked 2026-12-06

All five resolve. **No redirects among the four fca.org.uk items**; the DRCF PDF
resolves with a `?v=427414` cache-busting query string appended, which is the same
query string the live D1 page links (i.e. the link in D1 is intact).

| Brief row | URL | HTTP | Final URL | Bytes | Content-Type |
|---|---|---|---|---|---|
| D1 | https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai | 200 | https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai | 185,754 | text/html |
| D2 | https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents | 200 | https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents | 208,905 | text/html |
| D3 | https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services | 200 | https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services | 283,403 | text/html |
| D4 | https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf | 200 | https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf?v=427414 | 348,354 | application/pdf |
| D5 | https://www.fca.org.uk/publication/corporate/ai-update.pdf | 200 | https://www.fca.org.uk/publication/corporate/ai-update.pdf | 408,801 | application/pdf |

Two additional URLs the brief's References section will need, both verified 200 on
2026-12-06:
- D5 landing page: https://www.fca.org.uk/publications/corporate-documents/artificial-intelligence-ai-update-further-governments-response-ai-white-paper
- AI Live Testing Feedback Statement landing page: https://www.fca.org.uk/publications/feedback-statements/fs25-5-ai-live-testing

**Page-level dates re-confirmed from the live pages** (so the ADR's References
section is current as of 2026-12-06):
- D1: "First published: 24/11/2026 Last updated: 04/12/2026" — unchanged from the brief.
- D2: "Published: 30/11/2026 Last updated: 30/11/2026" — unchanged from the brief.
- D3: "Published: 19/10/2026 Last updated: 01/12/2026" — unchanged from the brief.
- D4 (PDF, p.1, byline): "A Joint Statement by the Digital Regulation Cooperation
  Forum's members: the Competition and Markets Authority (CMA), the Financial Conduct
  Authority (FCA), the Information Commission's Office (ICO) and Ofcom — 30 October
  2026". 3 pages. Consistent with the brief's D4 row.
- D5: PDF dated 19/04/2024; landing page "First published: 22/04/2024 Last updated:
  03/12/2025". **The brief's D5 row has no dates — this is new.**

**§8 numbers re-verified against the live D-landing page**
(https://www.fca.org.uk/firms/ai-financial-services, HTTP 200, re-fetched
2026-12-06). The brief's four numbers all still hold, each with its sentence:
- "75% firms have already adopted some form of AI."
- "84% of firms have an individual accountable for their AI approach."
- "Over 200 firms helped by our AI testing and machine learning services."
- "400 industry experts and stakeholders came together to map out the benefits and
  risks of AI." (the brief labels this "at the FCA AI sprint"; the live page states
  the number and links it to the AI sprint, so the brief's attribution is correct.)

**Also confirmed, because it bears on the brief's D2 structure count:** D2's
section spine was re-counted from the live page's heading structure on 2026-12-06
and is unchanged — §2.1 Good practice 9 headings, §2.2 Areas for improvement 7
headings, §3.1 Good practice 8 headings, §3.2 Areas for improvement 7 headings
(31 items total). The brief's counts of 9 / 7 / 8 / 7 are correct, and D2 still has
no numbered control IDs.

---

### 10.5 What this changes for ADR-089 (summary of the addendum's findings)

1. **D5 is not a live input.** It predates the agentic era by two and a half years
   and contains zero agent or autonomy content. If the ADR cites D5 for anything
   agent-specific, that citation is wrong.
2. **The agent-specific normative content is D1 + D2 + D3 + D4 only**, and all four
   are advisory. D5 and the AI Live Testing output add *no* new requirements — the
   Terms of Reference and FS25/5 are programme documents and respondent comments.
3. **The sprint contact is `AgenticAI@fca.org.uk`**, on a page last updated 04/12/2026.
   (The anchor's `title` attribute renders the local-part with a lowercase 'a'; the
   Cloudflare-encoded payload the FCA serves for delivery decodes with a capital 'A'.
   The capital-A form is the correct one.)
4. **The AI Live Testing evaluation report is not published** (committed to Q1 2027).
   The published material is FS25/5, the Terms of Reference, and two 2026 news
   items; the agent-specific published facts are (a) agentic AI and agentic payments
   are named live use cases of the second cohort, and (b) respondents argued for
   autonomy-based materiality thresholds and interaction-level validation.
5. **All five §1 URLs resolve, unchanged, as of 2026-12-06**, and the two date rows
   the brief left blank (D5) are now filled.

**Still UNVERIFIED (stated honestly, per the card's instruction that "UNVERIFIED" is
a correct answer):**
- The FCA's own **evaluation report on AI Live Testing does not exist yet**; its
  content and therefore any findings it will carry on agentic AI cannot be quoted.
- Whether the FCA will publish a **dedicated agentic-AI control catalogue** (as
  opposed to D1's expectations page plus D2's good-practice publication) is not
  determinable from any published source as of 2026-12-06.
- The **specific content** of the "agentic payments policy sprint" beyond the one
  sentence on D1 — its terms of reference, scope and timetable — has not been
  published by the FCA as of 2026-12-06. Only the expressions-of-interest address
  is public.

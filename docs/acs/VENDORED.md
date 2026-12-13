# Vendored upstream notices

This directory contains copies of JSON Schema documents and data files from
third-party open-source projects. The originals remain under their own
licences and copyright. The copies here are unmodified except where a file
is explicitly noted as an adaptation.

AWARE is licensed Apache-2.0 (see `/LICENSE`). The vendored material below is
MIT-licensed, which is compatible with Apache-2.0.

---

## 1. Agent Control Specification (ACS)

- **Project**: https://github.com/responsibleai/agent-control-spec
- **Licence**: MIT (see `/LICENSE.acs` for the full upstream licence text)
- **Copyright**: Copyright (c) Microsoft Corporation
- **Release tag**: `v0.4.0-beta.2`
- **Commit**: `b11ae38b1bd53d299789c1724f4f94f80a0c6540`
- **Tree**: `51781ee9be8a56eb86cf304448facf80076ca9be`

### Files vendored from ACS

All files below are byte-identical copies taken from the pinned commit.

| File in this directory | Upstream path | SHA-256 |
| --- | --- | --- |
| `manifest.schema.json` | `spec/schema/manifest.schema.json` | `6a897f5930d500b470ba30369f530bdccd378aac080d8505d1ac4aca2007c570` |
| `policy-input.schema.json` | `spec/schema/wire/policy-input.schema.json` | `e0ee81de0f3f9fc2a98e3ef52966d888cc49c4eabe136cfe29b64bd71da38e38` |
| `verdict.schema.json` | `spec/schema/wire/verdict.schema.json` | `57971b0178826bcb15e8e58d0c70f5137053e7420d37ef99c1ddf3623ffdefe8` |
| `result.schema.json` | `spec/schema/wire/result.schema.json` | `9c7ba788ab8d2788bed5cfb805700db1446b717639fc6b858688efde4094fd72` |
| `request.schema.json` | `spec/schema/wire/request.schema.json` | `bbbfe0893f11cd197133f9bd53602cdd4b702b19777de7fd1d99d4ae5c37c190` |
| `snapshot.schema.json` | `spec/schema/wire/snapshot.schema.json` | `4bb8dff18b67e3d10c8340e68548dbfea69a3dc6e96e8f1fcb869a16560b37b8` |
| `approval.schema.json` | `spec/schema/approval.schema.json` | `780e4dd570b405f95a565a7080d0018808a26a698dbf76cd4988ac956b04ab43` |
| `reserved-reasons.json` | `spec/reserved-reasons.json` | `d54b1de88c0d32bbc18244c10d1525ba4d7862f09ca522c0436fd81f91c66cdb` |

A drift test (`test/unit/acs/schema-drift.test.js`) recomputes each SHA-256
above and fails if a vendored copy differs from the pinned value. The values
are recorded in `/docs/acs/VERSION`.

### Modified files

None. The vendored copies are unmodified.

---

## 2. Agent Hooks

- **Project**: https://github.com/responsibleai/agent-hooks
- **Licence**: MIT (see `/LICENSE.acs` for the full upstream licence text)
- **Copyright**: Copyright (c) Microsoft Corporation
- **Commit**: `7e13a74b34af30f2049d902cc656c247c81d2f95` (2026-11-20)

### Files vendored from Agent Hooks

| File in this directory | Upstream path | SHA-256 |
| --- | --- | --- |
| `interception-record.schema.json` | `spec/draft/schema/generated/interception-record.schema.json` | `82a08006a2e9b4b85277435c40c9a81d878c0456f8259b7a137ead7cadeaf3e5` |

This schema is the ACS **receipt** schema. The ACS specification defines the
receipt by reference to AGENT-HOOKS-0.1 section 10.3 rather than shipping its
own copy, so the receipt schema is vendored from the Agent Hooks project.

### Modified files

None. The vendored copy is unmodified.

---

## 3. Agent Governance Toolkit (AGT)

- **Project**: https://github.com/microsoft/agent-governance-toolkit
- **Licence**: MIT (see `/LICENSE.acs` for the full upstream licence text)
- **Copyright**: Copyright (c) Microsoft Corporation
- **Commit**: `f85abe1fffc5aaeed716a94bd6654677329215b9` (2026-11-18)

### Files vendored from AGT

None. AGT is consulted as a **reference implementation only**. No AGT source
file is copied into this repository. The AWARE host adapter in
`src/acs/host-adapter.js` is an independent implementation written against
the ACS specification text and the pinned schemas.

The AGT `examples/acs-email-tool` example is reproduced as an AWARE
conformance fixture under `test/unit/acs/fixtures/`, with the policy logic
rewritten in AWARE's own terms. The upstream example is MIT-licensed and its
notice is reproduced in `test/unit/acs/fixtures/README.md`.

---

## 4. Licence compatibility note

MIT is one of the licences Apache-2.0 is explicitly compatible with. The
vendored material above may be redistributed inside an Apache-2.0 project
provided the MIT notice and this notice are both retained, which they are:
`/docs/acs/LICENSE.acs` carries the MIT text and this file records the
provenance of every vendored file.

No vendored file is modified. If a future revision modifies one, that file
must be listed under a "Modified files" heading with the nature of the
change stated, per the terms of the MIT licence.


---

## 3. Agent Hooks 0.8 (generated schemas)

- **Project**: https://github.com/responsibleai/agent-hooks
- **Release**: 0.8, released 2026-12-10 (`responsibleai.github.io/agent-hooks/spec/`)
- **Commit pinned for byte-identity verification**: `b8f4440b95539e0d2fd71c8875426ad5a86bbb5e`
- **Licence**: MIT (see `/LICENSE.acs` for the full upstream licence text — the
  upstream repository is Microsoft-authored under MIT, the same notice as §1)

All files below are byte-identical copies taken from
`spec/0.8/schema/generated/` at the pinned commit (verified 2026-12-12: 25/25
files hash-identical). They are the normative validation artefacts for the
`src/acs/host-hooks/` host layer (§4 request shapes, §5 response shapes,
§10.3 record, §11/§11.1 reason sets).

| File in this directory | Upstream path | SHA-256 |
| --- | --- | --- |
| `agent-hooks-0.8/AgentContext.json` | `spec/0.8/schema/generated/AgentContext.json` | `0ecb4ff684214ca0ce185e3199c4937f0d061250e220c1f16df357357022738c` |
| `agent-hooks-0.8/AgentShutdownHookResponse.json` | `spec/0.8/schema/generated/AgentShutdownHookResponse.json` | `d231eebf2b0b8e6f52c232d4cbfb44524c7ccf97a07a0e6c3b3fc37a03ab0141` |
| `agent-hooks-0.8/AgentShutdownRequest.json` | `spec/0.8/schema/generated/AgentShutdownRequest.json` | `116e7afbc4f592876e9feb6a4fb2270505b13ca77db14b4a7e66aa5980b68ecf` |
| `agent-hooks-0.8/AgentStartupHookResponse.json` | `spec/0.8/schema/generated/AgentStartupHookResponse.json` | `7d3ffbdf6732e0af4c997b9e861f4a99441656d62f0628712097b3a2384e0830` |
| `agent-hooks-0.8/AgentStartupRequest.json` | `spec/0.8/schema/generated/AgentStartupRequest.json` | `fd9037619e449dcb78feaf872d5cca2e60dbffeed533cdcb99260fc350fcb361` |
| `agent-hooks-0.8/ApprovalRequest.json` | `spec/0.8/schema/generated/ApprovalRequest.json` | `4d98f5cbb8377a2837e8348995369dcc0ae13ea692de9bd6cf0f6804312fe6f7` |
| `agent-hooks-0.8/ApprovalResolution.json` | `spec/0.8/schema/generated/ApprovalResolution.json` | `f5758270045e543193e0e94fd1a39729cc23f4dd5f0f6405ef1130082827b959` |
| `agent-hooks-0.8/DeclarationErrorCode.json` | `spec/0.8/schema/generated/DeclarationErrorCode.json` | `902b49e2fcf8fe0be0a1973c268671ad128c721dda4a891b9a190e1fb23751bc` |
| `agent-hooks-0.8/HostDeclaration.json` | `spec/0.8/schema/generated/HostDeclaration.json` | `ffb67d6c8388d4c6aac1a661173199d10269a8774f59f75a9883d5c01e55b0b6` |
| `agent-hooks-0.8/HostErrorReason.json` | `spec/0.8/schema/generated/HostErrorReason.json` | `849175524c1b9d20f19ba290a95cb6342257ff1e0b1ddb1eaf511cff0c22e98e` |
| `agent-hooks-0.8/HostWarningReason.json` | `spec/0.8/schema/generated/HostWarningReason.json` | `4c6ce75e348f74f45e5812a86d358bb7ec6970170274025059d098417b4c2342` |
| `agent-hooks-0.8/InputHookResponse.json` | `spec/0.8/schema/generated/InputHookResponse.json` | `34956b01f24c8bc640ad1a5a45e339532c1bf594f7182e69f59c4bd2cbc9c7f4` |
| `agent-hooks-0.8/InputRequest.json` | `spec/0.8/schema/generated/InputRequest.json` | `4bf0af81f4b6bdeef7c039c06985c77decb2d01aa1985655a1281e71a0555bdf` |
| `agent-hooks-0.8/InterceptionPoint.json` | `spec/0.8/schema/generated/InterceptionPoint.json` | `ec8c6a2e44a43cba5ca34c6ce0cd7d03f1a7ddf2f060fbc26f98b55d50f93018` |
| `agent-hooks-0.8/InterceptionRecord.json` | `spec/0.8/schema/generated/InterceptionRecord.json` | `c6a7a8020614f890dd61afca56af87089beebe526a054012c4c3c6f7b7359da9` |
| `agent-hooks-0.8/OutputHookResponse.json` | `spec/0.8/schema/generated/OutputHookResponse.json` | `ae37d0d794ec52a9fc822173dc211d923c1aad9b436a9bc5ef7732cb7739e38b` |
| `agent-hooks-0.8/OutputRequest.json` | `spec/0.8/schema/generated/OutputRequest.json` | `2e4ec49a820cb322a14c33520f3821379a8b6a19c26447173f744d58008a94f6` |
| `agent-hooks-0.8/PostModelCallRequest.json` | `spec/0.8/schema/generated/PostModelCallRequest.json` | `c72411ea2a6a6f17fcf7481d1e6cac760fa87714b74a0d3355192e0722b4cfb0` |
| `agent-hooks-0.8/PostModelHookResponse.json` | `spec/0.8/schema/generated/PostModelHookResponse.json` | `dc1c1e004c23a839859def83b5bcc11211fd3a16602db2162ec42b9fb21c92b3` |
| `agent-hooks-0.8/PostToolCallRequest.json` | `spec/0.8/schema/generated/PostToolCallRequest.json` | `85a3536c453510ab8864ba1ce5beabd7dd772274ac64f868117d413016cc84ff` |
| `agent-hooks-0.8/PostToolHookResponse.json` | `spec/0.8/schema/generated/PostToolHookResponse.json` | `4719b26642b7fbef8072f7495ce4428c98546a6b0b92b16b951e60b7c522d2d1` |
| `agent-hooks-0.8/PreModelCallRequest.json` | `spec/0.8/schema/generated/PreModelCallRequest.json` | `ec84604955aa66ff421c71d41a8590950d71da40333dd4d2302a56c35495a254` |
| `agent-hooks-0.8/PreModelHookResponse.json` | `spec/0.8/schema/generated/PreModelHookResponse.json` | `23188791a0c981f43760a14cd742061cc8e651ddbc0f1b28db55185b378dd994` |
| `agent-hooks-0.8/PreToolCallRequest.json` | `spec/0.8/schema/generated/PreToolCallRequest.json` | `a80bb69bff60adfb7f050fc9a85c2139f684d6cf08d61469cd51b49b697fa46c` |
| `agent-hooks-0.8/PreToolHookResponse.json` | `spec/0.8/schema/generated/PreToolHookResponse.json` | `00edc2a90ff945eefa31ad548cbc8c8472be2724703d3eadb778a8e2dfff6940` |
| `agent-hooks-0.8/golden/identity.json` | `conformance/golden/identity.json` | `160eb2f2886472e56bad59caa09b2431748c5b65c41fa99ef7930d7776255072` |

The golden identity file is upstream `conformance/golden/identity.json`
verbatim. It declares `spec: agent-hooks/0.1` and its identity scheme is
incompatible with §10.2; `test/unit/acs/host-hooks-identity.test.js` records
the measured discrepancy. The schemas in this section are 0.8 by `$id`
(`https://responsibleai.github.io/agent-hooks/schema/v0.8/…`).

The drift test (`test/unit/acs/schema-drift.test.js`) recomputes each SHA-256
above and fails if a vendored copy differs from the pinned value.

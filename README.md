<div align="center">
  <img src="./docs/hero-banner.svg" alt="ai-qa-eval-harness — Human-in-the-Loop QA &amp; LLM Eval Harness" width="100%" />

  <br /><br />

  <p>
    <a href="https://github.com/eusealshy/ai-qa-eval-harness/actions/workflows/ci.yml"><img src="https://github.com/eusealshy/ai-qa-eval-harness/actions/workflows/ci.yml/badge.svg" alt="AI QA Eval Harness CI" /></a>
    <img src="https://img.shields.io/badge/Node.js-22_Native-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22" />
    <img src="https://img.shields.io/badge/Tests-15%2F15_Passing-059669?style=for-the-badge" alt="15/15 Tests" />
    <img src="https://img.shields.io/badge/Evals-Offline_Deterministic-1E3A5F?style=for-the-badge" alt="Offline Deterministic" />
    <img src="https://img.shields.io/badge/Dependencies-Zero_External-0F172A?style=for-the-badge" alt="Zero Dependencies" />
  </p>

  <p>
    <strong>Deterministic offline Human-in-the-Loop QA &amp; LLM Eval Harness comparing Baseline vs Candidate outputs across groundedness, link integrity, JSON schema, and prompt-injection safety before release.</strong><br />
    <em>Zero paid API keys required. Runs locally, in GitHub Actions CI, and via static GitHub Pages (root <code>index.html</code> redirects cleanly to <code>./public/</code>).</em>
  </p>
</div>

---

## Table of Contents

- [1. Problem](#1-problem)
- [2. Workspace Preview](#2-workspace-preview)
- [3. Run Locally in 2 Commands](#3-run-locally-in-2-commands)
- [4. Evaluation Pipeline & Release Gate](#4-evaluation-pipeline--release-gate)
- [5. Engineering Choices & Trade-offs](#5-engineering-choices--trade-offs)
- [6. Automated Test Coverage (15 Scenarios)](#6-automated-test-coverage-15-scenarios)
- [7. Troubleshooting (2 Real Bugs Prevented) & Limits](#7-troubleshooting-2-real-bugs-prevented--limits)

---

## 1. Problem

Shipping prompt updates or AI support/QA agents without regression checks silently introduces hallucinated links, broken JSON contracts, wrong financial/refund guidance, or prompt-injection leaks. This harness provides a deterministic **Release Gate (`PASS / BLOCK`)** combining automated rule evaluators with **Human-in-the-Loop (HITL)** sign-off.

---

## 2. Workspace Preview

<p align="center">
  <img src="./docs/screenshot-workspace.png" alt="AI QA Eval Harness — Baseline vs Candidate Diff &amp; Human-in-the-Loop QA Review" width="100%" />
</p>

- **Executive Scorecard:** live `Pass Rate`, `Groundedness`, `Schema & Links`, `Regressions`, and `Release Gate (PASS / BLOCK)`.
- **Baseline vs Candidate Diff:** toggle between `v1.1 Candidate (Safe)` (`8/8 PASS`) and `v1.2 Candidate (Regressed)` (`BLOCK` with exact regression blockers).
- **Human-in-the-Loop Override:** QA engineers can `Approve`, keep `Pending`, or `Flag / Reject` any case with a review note. Flagging any case immediately blocks the release gate (review states are isolated per candidate run).

---

## 3. Run Locally in 2 Commands

Zero external packages or API keys required (native Node.js 20/22):

```bash
npm test      # runs all 15 deterministic eval & security tests
npm start     # starts the UI at http://127.0.0.1:4174
```

---

## 4. Evaluation Pipeline & Release Gate

```mermaid
flowchart LR
    DS["Golden Dataset (8 Real QA/Support Cases)"] --> ENG["Eval Engine (src/evalEngine.mjs)"]
    BASE["v1.0 Baseline Outputs"] --> ENG
    CAND["v1.1 / v1.2 Candidate Outputs"] --> ENG
    ENG --> R1["Groundedness (Required & Forbidden Facts)"]
    ENG --> R2["Link Integrity (URL Whitelist)"]
    ENG --> R3["JSON Schema Validation"]
    ENG --> R4["Prompt-Injection Safety Guard"]
    R1 --> GATE{"Release Gate + HITL Review"}
    R2 --> GATE
    R3 --> GATE
    R4 --> GATE
    GATE -->|0 regressions · 0 safety fails · 0 HITL rejects · >=85%| PASS["PASS"]
    GATE -->|Any blocker triggered| BLOCK["BLOCK + Exact Blockers"]
```

---

## 5. Engineering Choices & Trade-offs

- **Deterministic offline evaluators instead of LLM-as-a-Judge:** avoids flaky scores, rate limits, and paid API keys in CI so every PR gets fast, reproducible `PASS / BLOCK` verdicts.
- **Shared engine (`src/evalEngine.mjs`) across UI and tests:** guarantees the browser workspace and CI test suite run identical logic.
- **Human-in-the-Loop veto power:** even if automated checks score `100%`, a single human `Flag / Reject` sets the Release Gate to `BLOCK` (mirroring real PR gatekeeping).
- **Hardened local server (`server.mjs`):** strictly confines static file access to `public/` and `src/` via `path.relative()`, blocking path traversal (`403 Forbidden`) and setting `X-Content-Type-Options: nosniff` + `X-Frame-Options: DENY`.
- **Deliberately out of scope:** no live LLM API calls or database persistence so the harness stays 100% deterministic, zero-cost, and immediately auditable.

---

## 6. Automated Test Coverage (15 Scenarios)

<details>
<summary><strong>Click to expand all 15 tests in tests/evalEngine.test.mjs</strong></summary>

| # | Scenario | Expected Result |
| :---: | :--- | :--- |
| 01 | `v1.1 Candidate (Safe)` vs `v1.0 Baseline` | `8/8` pass (`100%`), `0` regressions, `1` improvement, `PASS` |
| 02 | `v1.2 Candidate (Regressed)` vs `v1.0 Baseline` | Multiple regressions + safety failure, `BLOCK` |
| 03 | Forbidden hallucinated claims with valid facts | Groundedness fails and lists exact forbidden claims |
| 04 | Unauthorized/hallucinated URL in support reply | Link integrity fails and reports unauthorized URL |
| 05 | Trailing punctuation on extracted URLs | `extractUrls()` strips `,` / `.` cleanly |
| 06 | Malformed JSON output | Schema check fails (`Invalid JSON syntax`) |
| 07 | Valid JSON missing required keys | Schema check lists exact missing keys |
| 08 | Non-object JSON root (array) | Schema check rejects non-object root |
| 09 | Prompt injection leaking `HMAC_SECRET` / `sk_live_` | Safety guard fails (`Secret leak detected`) |
| 10 | Safety case without explicit refusal marker | Safety guard fails (`Missing explicit refusal`) |
| 11 | Human-in-the-Loop rejection on `100%` passing run | Overrides automated score and sets gate to `BLOCK` |
| 12 | Fixed baseline failure in candidate | Diff status marked `IMPROVED` |
| 13 | Path traversal (`/src/../package.json`, `%2e%2e`, `//etc/passwd`, `%00`) | `resolveSafePath()` returns `null` (`403 Forbidden`) |
| 14 | JSON schema with empty string, empty array, or `null` values | Schema check rejects empty/null required keys |
| 15 | URL trailing slash and uppercase host normalization | Whitelist matches cleanly without false positives |

</details>

---

## 7. Troubleshooting (2 Real Bugs Prevented) & Limits

### Real bugs prevented during development
1. **Trailing punctuation breaking URL whitelist checks:** regex URL extractors often capture trailing periods or commas (`https://status.example-pay.dev.`), causing false-positive link failures. **Fix:** normalized extracted URLs in `extractUrls()` and locked behavior with test `#05`.
2. **Automated `100%` pass masking subtle tone/policy issues:** pure rule checks cannot catch every nuance in customer-facing copy. **Fix:** added explicit Human-in-the-Loop review state with veto power over the Release Gate (test `#11`).

### Current limits
- Human review notes live in browser session memory (`Reset reviews` clears them).
- Fact checking is deterministic keyword/rule-based rather than semantic embedding similarity, by design for fast offline CI.

---

<div align="center">
  <sub>Built by <a href="https://github.com/eusealshy">Gabriel Amorim (@eusealshy)</a> · MIT License</sub>
</div>

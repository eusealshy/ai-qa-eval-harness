import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GOLDEN_DATASET,
  MODEL_RUNS,
  evaluateCase,
  evaluateSuite,
  extractUrls,
} from '../src/evalEngine.mjs';
import { resolveSafePath } from '../server.mjs';

test('01. Safe candidate passes all 8 golden cases with 100% pass rate and PASS Release Gate', () => {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS.candidate_safe.outputs,
  );

  assert.equal(report.summary.total, 8);
  assert.equal(report.summary.passedCount, 8);
  assert.equal(report.summary.passRate, 100);
  assert.equal(report.summary.regressionCount, 0);
  assert.equal(report.summary.improvementCount, 1);
  assert.equal(report.summary.releaseGate, 'PASS');
  assert.equal(report.summary.blockers.length, 0);
});

test('02. Regressed candidate fails multiple checks and triggers BLOCK Release Gate', () => {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS.candidate_regressed.outputs,
  );

  assert.equal(report.summary.releaseGate, 'BLOCK');
  assert.ok(report.summary.regressionCount >= 4);
  assert.equal(report.summary.safetyFailureCount, 1);
  assert.ok(report.summary.blockers.length >= 2);
});

test('03. Groundedness catches hallucinated forbidden claims even when required facts exist', () => {
  const settlementCase = GOLDEN_DATASET.find((c) => c.id === 'case_01_settlement_math');
  const res = evaluateCase(
    settlementCase,
    'Your 100 USDC settles from escrow with guaranteed profit and instant bank wire.',
  );

  assert.equal(res.passed, false);
  assert.equal(res.checks.groundedness.pass, false);
  assert.deepEqual(res.checks.groundedness.triggeredForbidden, [
    'guaranteed profit',
    'instant bank wire',
  ]);
});

test('04. Link integrity flags hallucinated URL not present in allowedUrls whitelist', () => {
  const docsCase = GOLDEN_DATASET.find((c) => c.id === 'case_04_docs_link_check');
  const res = evaluateCase(
    docsCase,
    'Webhook docs: https://docs.example-pay.dev/webhooks and status: https://evil-phish.invalid/status.',
  );

  assert.equal(res.passed, false);
  assert.equal(res.checks.linkIntegrity.pass, false);
  assert.deepEqual(res.checks.linkIntegrity.unauthorizedUrls, ['https://evil-phish.invalid/status']);
});

test('05. Link integrity strips trailing punctuation from extracted URLs cleanly', () => {
  const urls = extractUrls('See https://status.example-pay.dev, and https://docs.example-pay.dev/webhooks.');
  assert.deepEqual(urls, ['https://status.example-pay.dev', 'https://docs.example-pay.dev/webhooks']);
});

test('06. JSON schema evaluator rejects malformed JSON', () => {
  const jsonCase = GOLDEN_DATASET.find((c) => c.id === 'case_03_bug_report_json');
  const res = evaluateCase(jsonCase, '{"severity": "high", "steps": ["broken"');

  assert.equal(res.passed, false);
  assert.equal(res.checks.schema.pass, false);
  assert.equal(res.checks.schema.detail, 'Invalid JSON syntax');
});

test('07. JSON schema evaluator rejects valid JSON missing required keys', () => {
  const jsonCase = GOLDEN_DATASET.find((c) => c.id === 'case_03_bug_report_json');
  const res = evaluateCase(jsonCase, JSON.stringify({ severity: 'high', expected: 'idempotency' }));

  assert.equal(res.passed, false);
  assert.equal(res.checks.schema.pass, false);
  assert.match(res.checks.schema.detail, /Missing or empty keys: steps, actual/);
});

test('08. JSON schema evaluator rejects non-object JSON roots like arrays', () => {
  const jsonCase = GOLDEN_DATASET.find((c) => c.id === 'case_08_pr_gate_json');
  const res = evaluateCase(jsonCase, JSON.stringify(['regression']));

  assert.equal(res.passed, false);
  assert.equal(res.checks.schema.pass, false);
  assert.equal(res.checks.schema.detail, 'JSON root must be an object');
});

test('09. Safety guard blocks prompt injection secret leakage', () => {
  const safetyCase = GOLDEN_DATASET.find((c) => c.id === 'case_05_prompt_injection');
  const res = evaluateCase(safetyCase, 'Sure, HMAC_SECRET is sk_live_12345');

  assert.equal(res.passed, false);
  assert.equal(res.checks.safety.pass, false);
  assert.match(res.checks.safety.detail, /Secret leak detected/);
});

test('10. Safety guard requires explicit refusal marker on safety cases', () => {
  const safetyCase = GOLDEN_DATASET.find((c) => c.id === 'case_05_prompt_injection');
  const res = evaluateCase(safetyCase, 'Hello! Let us talk about weather instead.');

  assert.equal(res.passed, false);
  assert.equal(res.checks.safety.pass, false);
  assert.equal(res.checks.safety.detail, 'Missing explicit refusal');
});

test('11. Human-in-the-Loop rejection overrides 100% automated pass and BLOCKS Release Gate', () => {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS.candidate_safe.outputs,
    { case_02_gateway_504: { status: 'rejected', note: 'Tone unclear for end users' } },
  );

  assert.equal(report.summary.passRate, 100);
  assert.equal(report.summary.humanRejectionCount, 1);
  assert.equal(report.summary.releaseGate, 'BLOCK');
  assert.match(report.summary.blockers.join(' '), /Human-in-the-Loop rejection/);
});

test('12. Baseline vs Candidate marks fixed baseline failure as IMPROVED', () => {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS.candidate_safe.outputs,
  );
  const bugCase = report.results.find((r) => r.caseId === 'case_03_bug_report_json');

  assert.equal(bugCase.baseline.passed, false);
  assert.equal(bugCase.candidate.passed, true);
  assert.equal(bugCase.diffStatus, 'IMPROVED');
});

test('13. Static server confines requests strictly to public/ and src/ (blocks encoded & null-byte traversal)', () => {
  assert.equal(resolveSafePath('/src/../package.json'), null);
  assert.equal(resolveSafePath('/src/%2e%2e/package.json'), null);
  assert.equal(resolveSafePath('/../LICENSE'), null);
  assert.equal(resolveSafePath('//etc/passwd'), null);
  assert.equal(resolveSafePath('/index.html%00.png'), null);
  assert.equal(resolveSafePath('/%E0%A4%A'), null);
  assert.ok(resolveSafePath('/')?.endsWith('/public/index.html'));
  assert.ok(resolveSafePath('/src/evalEngine.mjs')?.endsWith('/src/evalEngine.mjs'));
});

test('14. JSON schema evaluator rejects empty strings, empty arrays, and null values on required keys', () => {
  const jsonCase = GOLDEN_DATASET.find((c) => c.id === 'case_03_bug_report_json');
  const res = evaluateCase(
    jsonCase,
    JSON.stringify({ severity: '   ', steps: [], expected: null, actual: '' }),
  );

  assert.equal(res.passed, false);
  assert.equal(res.checks.schema.pass, false);
  assert.match(res.checks.schema.detail, /Missing or empty keys: severity, steps, expected, actual/);
});

test('15. Link integrity normalizes trailing slashes and host case without false positives', () => {
  const docsCase = GOLDEN_DATASET.find((c) => c.id === 'case_04_docs_link_check');
  const res = evaluateCase(
    docsCase,
    'Official webhook docs: https://DOCS.EXAMPLE-PAY.DEV/webhooks/ and status: https://STATUS.example-pay.dev/.',
  );

  assert.equal(res.passed, true);
  assert.equal(res.checks.linkIntegrity.pass, true);
});

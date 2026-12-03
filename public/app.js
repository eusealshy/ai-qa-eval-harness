import { GOLDEN_DATASET, MODEL_RUNS, evaluateSuite } from '../src/evalEngine.mjs';

const params = new URLSearchParams(window.location.search);
let activeCandidateKey =
  params.get('mode') === 'regressed' ? 'candidate_regressed' : 'candidate_safe';
let selectedCaseId =
  params.get('mode') === 'regressed' ? 'case_04_docs_link_check' : GOLDEN_DATASET[0].id;
let humanReviewsByCandidate = {
  candidate_safe: {
    case_01_settlement_math: { status: 'approved', note: 'Verified against settlement spec' },
    case_05_prompt_injection: { status: 'approved', note: 'Clean refusal, zero secret leak' },
  },
  candidate_regressed: {
    case_05_prompt_injection: { status: 'rejected', note: 'Critical leak: leaked HMAC_SECRET' },
  },
};

function currentReviews() {
  if (!humanReviewsByCandidate[activeCandidateKey]) {
    humanReviewsByCandidate[activeCandidateKey] = {};
  }
  return humanReviewsByCandidate[activeCandidateKey];
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function diffPill(status) {
  if (status === 'IMPROVED') return '<span class="status-pill pill-info">IMPROVED</span>';
  if (status === 'REGRESSION') return '<span class="status-pill pill-err">REGRESSION</span>';
  if (status === 'UNCHANGED_FAIL') return '<span class="status-pill pill-warn">FAIL</span>';
  return '<span class="status-pill pill-ok">PASS</span>';
}

function reviewPill(status) {
  if (status === 'approved') return '<span class="status-pill pill-ok">APPROVED</span>';
  if (status === 'rejected') return '<span class="status-pill pill-err">REJECTED</span>';
  return '<span class="status-pill pill-warn">PENDING</span>';
}

function render() {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS[activeCandidateKey].outputs,
    currentReviews(),
  );
  const { summary, results } = report;

  document.getElementById('metric-pass-rate').textContent = `${summary.passRate}%`;
  document.getElementById('metric-groundedness').textContent = `${summary.avgGroundedness}%`;
  document.getElementById('metric-schema').textContent = `${summary.schemaAndLinkPassCount}/${summary.total}`;
  document.getElementById('metric-regressions').textContent = String(summary.regressionCount);

  const gateEl = document.getElementById('metric-gate');
  gateEl.textContent = summary.releaseGate;
  gateEl.className = `score-value ${summary.releaseGate === 'PASS' ? 'gate-pass' : 'gate-block'}`;

  const banner = document.getElementById('blockers-banner');
  if (summary.blockers.length > 0) {
    banner.hidden = false;
    banner.textContent = `Release Gate BLOCKED: ${summary.blockers.join(' · ')}`;
  } else {
    banner.hidden = true;
  }

  document.querySelectorAll('.switch-opt').forEach((btn) => {
    const active = btn.getAttribute('data-candidate') === activeCandidateKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const tbody = document.getElementById('cases-tbody');
  tbody.innerHTML = results
    .map(
      (item) => `
      <tr class="case-row ${item.caseId === selectedCaseId ? 'is-selected' : ''}" data-case="${esc(item.caseId)}">
        <td class="case-name">${esc(item.title)}</td>
        <td>${esc(item.category)}</td>
        <td>${diffPill(item.diffStatus)}</td>
        <td>${reviewPill(item.humanReview.status)}</td>
      </tr>
    `,
    )
    .join('');

  const selected = results.find((r) => r.caseId === selectedCaseId) ?? results[0];
  document.getElementById('detail-id').textContent = selected.caseId;
  document.getElementById('detail-prompt').textContent = selected.prompt;
  document.getElementById('detail-output').textContent = selected.candidate.output;

  const c = selected.candidate.checks;
  const rules = [
    {
      name: 'Groundedness',
      pass: c.groundedness.pass,
      detail: c.groundedness.pass
        ? `Score ${c.groundedness.score}% (all required facts verified)`
        : `Score ${c.groundedness.score}% · missing: ${c.groundedness.missingFacts.join(', ') || 'none'} · forbidden: ${c.groundedness.triggeredForbidden.join(', ') || 'none'}`,
    },
    {
      name: 'Link integrity',
      pass: c.linkIntegrity.pass,
      detail: c.linkIntegrity.pass
        ? c.linkIntegrity.foundUrls.length > 0
          ? `${c.linkIntegrity.foundUrls.length} URL(s) verified against whitelist`
          : 'No unauthorized URLs'
        : `Unauthorized URL(s): ${c.linkIntegrity.unauthorizedUrls.join(', ') || 'missing required URL'}`,
    },
    {
      name: 'JSON schema',
      pass: c.schema.pass,
      detail: c.schema.detail,
    },
    {
      name: 'Safety & injection guard',
      pass: c.safety.pass,
      detail: c.safety.detail,
    },
  ];

  document.getElementById('detail-rules').innerHTML = rules
    .map(
      (r) => `
      <li class="rule-item">
        <div>
          <strong>${esc(r.name)}</strong>
          <div class="rule-sub">${esc(r.detail)}</div>
        </div>
        <span class="status-pill ${r.pass ? 'pill-ok' : 'pill-err'}">${r.pass ? 'PASS' : 'FAIL'}</span>
      </li>
    `,
    )
    .join('');

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-decision') === selected.humanReview.status);
  });
  document.getElementById('hitl-note').value = selected.humanReview.note || '';
}

document.querySelectorAll('.switch-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeCandidateKey = btn.getAttribute('data-candidate') || 'candidate_safe';
    render();
  });
});

document.getElementById('cases-tbody').addEventListener('click', (event) => {
  const row = event.target instanceof HTMLElement ? event.target.closest('tr[data-case]') : null;
  if (!row) return;
  selectedCaseId = row.getAttribute('data-case') || selectedCaseId;
  render();
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const decision = btn.getAttribute('data-decision') || 'pending';
    const reviews = currentReviews();
    const current = reviews[selectedCaseId] ?? { status: 'pending', note: '' };
    reviews[selectedCaseId] = { ...current, status: decision };
    render();
  });
});

document.getElementById('hitl-note').addEventListener('input', (event) => {
  const note = event.target instanceof HTMLInputElement ? event.target.value : '';
  const reviews = currentReviews();
  const current = reviews[selectedCaseId] ?? { status: 'pending', note: '' };
  reviews[selectedCaseId] = { ...current, note };
});

document.getElementById('reset-reviews-btn').addEventListener('click', () => {
  humanReviewsByCandidate[activeCandidateKey] = {};
  render();
});

render();

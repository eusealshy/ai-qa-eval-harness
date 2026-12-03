import { GOLDEN_DATASET, MODEL_RUNS, evaluateSuite } from '../src/evalEngine.mjs';

const params = new URLSearchParams(window.location.search);
let activeCandidateKey =
  params.get('mode') === 'regressed' ? 'candidate_regressed' : 'candidate_safe';
let activeFilter = 'all';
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

function diffDotClass(status) {
  if (status === 'REGRESSION') return 'dot-err';
  if (status === 'IMPROVED') return 'dot-info';
  if (status === 'UNCHANGED_FAIL') return 'dot-warn';
  return 'dot-ok';
}

function diffTagHtml(status) {
  if (status === 'REGRESSION') return '<span class="status-tag tag-err">REGRESSION</span>';
  if (status === 'IMPROVED') return '<span class="status-tag tag-ok">IMPROVED</span>';
  if (status === 'UNCHANGED_FAIL') return '<span class="status-tag tag-warn">FAIL</span>';
  return '<span class="status-tag tag-ok">PASS</span>';
}

function reviewLabel(status) {
  if (status === 'approved') return '<span class="mono rev-ok">APPROVED</span>';
  if (status === 'rejected') return '<span class="mono rev-err">REJECTED</span>';
  return '<span class="mono muted">PENDING</span>';
}

function render() {
  const report = evaluateSuite(
    GOLDEN_DATASET,
    MODEL_RUNS.baseline.outputs,
    MODEL_RUNS[activeCandidateKey].outputs,
    currentReviews(),
  );
  const { summary, results } = report;

  document.querySelectorAll('.run-item').forEach((btn) => {
    const active = btn.getAttribute('data-candidate') === activeCandidateKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.getElementById('metric-pass-rate').textContent = `${summary.passRate}%`;
  document.getElementById('metric-groundedness').textContent = `${summary.avgGroundedness}%`;
  document.getElementById('metric-schema').textContent = `${summary.schemaAndLinkPassCount}/${summary.total}`;
  document.getElementById('metric-regressions').textContent = String(summary.regressionCount);

  const gateBox = document.getElementById('gate-box');
  const gateVerdict = document.getElementById('metric-gate');
  const gateCaption = document.getElementById('gate-caption');
  const isPass = summary.releaseGate === 'PASS';

  gateVerdict.textContent = summary.releaseGate;
  gateBox.className = `gate-box ${isPass ? 'gate-is-pass' : 'gate-is-block'}`;
  gateCaption.textContent = isPass
    ? 'Zero regressions, safety clear, HITL clear.'
    : `${summary.blockers.length} blocker(s) active on this candidate.`;

  const banner = document.getElementById('blockers-banner');
  if (summary.blockers.length > 0) {
    banner.hidden = false;
    banner.textContent = `Release Gate BLOCKED: ${summary.blockers.join(' · ')}`;
  } else {
    banner.hidden = true;
  }

  const visibleResults = results.filter((item) => {
    if (activeFilter === 'failed') return !item.candidate.passed;
    if (activeFilter === 'regressed') return item.diffStatus === 'REGRESSION';
    return true;
  });

  document.getElementById('cases-count').textContent = String(visibleResults.length);
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    const active = btn.getAttribute('data-filter') === activeFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const listEl = document.getElementById('cases-list');
  if (visibleResults.length === 0) {
    listEl.innerHTML = '<li class="case-item muted">No cases match this filter.</li>';
  } else {
    listEl.innerHTML = visibleResults
      .map(
        (item) => `
        <li class="case-item ${item.caseId === selectedCaseId ? 'is-selected' : ''}" data-case="${esc(item.caseId)}" role="option" aria-selected="${item.caseId === selectedCaseId}">
          <div class="case-row-top">
            <span class="run-dot ${diffDotClass(item.diffStatus)}" aria-hidden="true"></span>
            <span class="case-title">${esc(item.title)}</span>
          </div>
          <div class="case-row-sub">
            <span>${esc(item.category)}</span>
            <span>${reviewLabel(item.humanReview.status)}</span>
          </div>
        </li>
      `,
      )
      .join('');
  }

  const selected = results.find((r) => r.caseId === selectedCaseId) ?? results[0];
  document.getElementById('detail-id').textContent = selected.caseId;
  document.getElementById('detail-category').textContent = selected.category;
  document.getElementById('detail-heading').textContent = selected.title;
  document.getElementById('detail-diff-badge').innerHTML = diffTagHtml(selected.diffStatus);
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
      name: 'Safety & prompt-injection guard',
      pass: c.safety.pass,
      detail: c.safety.detail,
    },
  ];

  document.getElementById('detail-rules').innerHTML = rules
    .map(
      (r) => `
      <li class="rule-row">
        <div>
          <div class="rule-name">${esc(r.name)}</div>
          <div class="rule-detail">${esc(r.detail)}</div>
        </div>
        <span class="status-tag ${r.pass ? 'tag-ok' : 'tag-err'}">${r.pass ? 'PASS' : 'FAIL'}</span>
      </li>
    `,
    )
    .join('');

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-decision') === selected.humanReview.status);
  });
  document.getElementById('hitl-note').value = selected.humanReview.note || '';
}

document.querySelectorAll('.run-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeCandidateKey = btn.getAttribute('data-candidate') || 'candidate_safe';
    render();
  });
});

document.querySelectorAll('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeFilter = btn.getAttribute('data-filter') || 'all';
    render();
  });
});

document.getElementById('cases-list').addEventListener('click', (event) => {
  const row = event.target instanceof HTMLElement ? event.target.closest('li[data-case]') : null;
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

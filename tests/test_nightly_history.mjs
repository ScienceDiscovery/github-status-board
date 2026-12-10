import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Exercise the production aggregation with fixture records, including retired details.
const source = readFileSync(new URL('../static/app.js', import.meta.url), 'utf8');
const start = source.indexOf('    const nightlyTrendPts = visibleDays.map(');
const end = source.indexOf('    const activeAiPt =', start);
const aggregate = new Function('visibleDays', 'runByDay', 'findDayE2eRec', 'reconcileRetryReports',
  'realCases', 'casePointForDay', 'nightlyCaseScore10', 'STATE', 'nightlyJobBucket', 'activeDay',
  source.slice(start, end) + '\nreturn { nightlyTrendPts, activePt };');
const days = ['2026-12-08', '2026-12-09'];
const records = [
  { status: 'ready', summary_only: true, steps: null, reports: [{ totals: { passed: 544, failed: 1, flaky: 0, skipped: 0 } }] },
  { status: 'ready', reports: [{ totals: { passed: 564, failed: 0, flaky: 0, skipped: 0 } }] },
];
function calculate(recs, jobs = {}, cases = Array.from({ length: 7 }, (_, i) => ({ i }))) {
  return aggregate(days, new Map(days.map((d, i) => [d, { run_id: i + 1 }])),
    d => recs[days.indexOf(d)], r => r || [], cases,
    (c, d) => ({ delivery: 'passed', quality_status: c.i < days.indexOf(d) + 1 ? 'scored' : 'error' }),
    () => null, { nightlyRunJobs: jobs }, () => ({ group: 'L4 Real E2E 分片' }), days[1]);
}
test('new nightly data leaves the previous day denominator intact with summary-only counts', () => {
  const { nightlyTrendPts: pts } = calculate(records);
  assert.equal(pts[0].executed, 552);
  assert.equal(pts[0].passRate, 545 / 552 * 100);
  assert.equal(pts[1].passRate, 566 / 571 * 100);
});
test('missing Mocked data produces no misleading 1/7 or 2/7 historical rate', () => {
  const result = calculate([null, null]);
  assert.deepEqual(result.nightlyTrendPts.map(p => p.passRate), [null, null]);
  assert.equal(result.activePt, null);
});
test('missing selected day does not display another day rate', () => {
  const result = calculate([records[0], null]);
  assert.ok(result.nightlyTrendPts[0].passRate > 98);
  assert.equal(result.activePt, null);
});
test('job shard fallback cannot enter the case-level strict pass rate', () => {
  const result = calculate(records, { '1-1': [{ conclusion: 'success' }], '2-1': [{ conclusion: 'failure' }] }, []);
  assert.deepEqual(result.nightlyTrendPts.map(p => p.passRate), [544 / 545 * 100, 100]);
  assert.ok(result.nightlyTrendPts.every(p => p.partial));
});
test('missing Real case statistics explicitly mark the Mocked-only rate as partial', () => {
  const result = calculate(records, {}, []);
  assert.deepEqual(result.nightlyTrendPts.map(p => p.passRate), [544 / 545 * 100, 100]);
  assert.ok(result.nightlyTrendPts.every(p => p.partial));
});

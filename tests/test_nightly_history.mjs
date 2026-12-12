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
  assert.deepEqual(result.nightlyTrendPts.map(p => p.passRate), [null, null]);
  assert.ok(result.nightlyTrendPts.every(p => p.partial));
});
test('missing Real case statistics explicitly mark the Mocked-only rate as partial', () => {
  const result = calculate(records, {}, []);
  assert.deepEqual(result.nightlyTrendPts.map(p => p.passRate), [null, null]);
  assert.ok(result.nightlyTrendPts.every(p => p.partial));
});


test('Release summary survives missing steps and history-window membership', () => {
  const start = source.indexOf('  function e2eRuns() {');
  const end = source.indexOf('  const e2eHasData', start);
  const runs = new Function('STATE', 'lineRunInfo', 'lineReleaseRunIds', 'realE2eTotalsByRun', 'beijingParts',
    source.slice(start, end) + '; return e2eRuns();');
  const record = { run_id: 48331879164, artifact_id: 1, status: 'ready', summary_only: true,
    title: 'Release', branch: 'main', steps: null, created_at: '2026-12-09T19:36:33Z',
    totals: {tests: 586}, reports: [{totals: {tests: 586, passed: 584, flaky: 2}}] };
  const result = runs({e2e: {records: [record]}}, () => new Map(), () => new Set(), () => new Map(), () => ({}));
  assert.equal(result.length, 1);
  assert.equal(result[0].isRelease, true);
  assert.equal(result[0].totals.tests, 586);
  assert.equal(result[0].totals.passed, 584);
  assert.equal(result[0].record.steps, null);
});


test('Nightly days without E2E artifacts remain visible, including failed and queued runs', () => {
  const start = source.indexOf('    const allDays = [...daySet]');
  const end = source.indexOf('    if (!allDays.length', start);
  const select = new Function('daySet', 'runsByDay', 'dayHasE2eData', source.slice(start, end) + ';return allDays;');
  const days = new Set(['2026-12-10', '2026-12-12', '2026-12-13']);
  assert.deepEqual(select(days, new Map([['2026-12-12', [{conclusion: 'failure'}]], ['2026-12-13', [{conclusion: null}]]]), d => d === '2026-12-10'), [...days]);
});


test('rerun reconciliation matches cases and preserves recovered failures as flaky', () => {
  const start = source.indexOf('    const findDayE2eRec =');
  const end = source.indexOf('    const dayHasE2eData', start);
  const select = new Function('STATE', 'runByDay', 'isNightlyE2eRec', 'scoreDay', source.slice(start,end) + ';return findDayE2eRec("day");');
  const rec = (date, outcomes) => ({run_id: 1, status: 'ready', created_at: date, reports: [{slice: 'mocked', outcomes, totals: {tests: 2}}]});
  const result = select({e2e:{records:[rec('2026-12-10', {a:'failed',b:'passed'}),rec('2026-12-11',{a:'passed',b:'passed'})]}}, new Map([['day',{run_id:1}]]),()=>true,()=> 'day');
  assert.deepEqual(result.reports[0].totals,{tests:2,passed:1,failed:0,flaky:1,skipped:0});
  const unknown=select({e2e:{records:[rec('2026-12-10',null),rec('2026-12-11',null)]}},new Map([['day',{run_id:1}]]),()=>true,()=> 'day');
  assert.equal(unknown.reports[0].rerun_unknown,true);
});

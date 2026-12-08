import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { preferPerfDayRow, perfFmtRow, perfRowRank } = require('../static/perf-rules.js');

test('preferPerfDayRow keeps measured first-session chat over later warm skipped', () => {
  const first = {
    component: 'run-enqueue', metric: 'chat', sessionKind: 'first',
    durationMs: 43, verdict: 'ok', note: '',
  };
  const warm = {
    component: 'run-enqueue', metric: 'chat', sessionKind: 'warm',
    durationMs: null, verdict: 'skipped',
    note: 'no chat in this session (pure launch smoke) — first-chat segments not judged',
  };
  assert.equal(preferPerfDayRow(first, warm), first);
  assert.equal(preferPerfDayRow(warm, first), first);
  assert.equal(preferPerfDayRow(null, first), first);
  assert.ok(perfRowRank(first) > perfRowRank(warm));
});

test('perfFmtRow shows uninstall ok-null as 0 处 and hang as 有残留', () => {
  assert.equal(perfFmtRow({ component: 'processes', metric: 'uninstall', durationMs: null, verdict: 'ok' }, '处'), '0 处');
  assert.equal(perfFmtRow({ component: 'ports', sessionKind: 'uninstall', durationMs: null, verdict: 'hang' }, '处'), '有残留');
  assert.equal(perfFmtRow({ component: 'run-enqueue', metric: 'chat', durationMs: null, verdict: 'skipped' }, 'ms'), '未测量');
  assert.equal(perfFmtRow({ component: 'run-enqueue', metric: 'chat', durationMs: 43, verdict: 'ok' }, 'ms'), '43 ms');
});

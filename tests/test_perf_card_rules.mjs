import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  preferPerfDayRow, perfFmtRow, perfRowRank, perfFmtNumber, perfStoredToDisplay, perfSkipLabel,
} = require('../static/perf-rules.js');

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
  assert.equal(perfFmtRow({ component: 'run-enqueue', metric: 'chat', durationMs: 43, verdict: 'ok' }, 'ms'), '43 ms');
});

test('install durationMs/budget stay in ms and display as seconds', () => {
  assert.equal(perfStoredToDisplay(42000, 's'), 42);
  assert.equal(perfStoredToDisplay(180000, 's'), 180);
  assert.equal(perfStoredToDisplay(102901, 's'), 102.901);
  assert.equal(perfFmtNumber(42000, 's'), '42 s');
  assert.equal(perfFmtNumber(180000, 's'), '180 s');
  assert.equal(perfFmtNumber(102901, 's'), '102.9 s');
  assert.equal(perfFmtRow({ component: 'install-dit', metric: 'install', durationMs: 42000, verdict: 'ok' }, 's'), '42 s');
  assert.equal(perfFmtRow({ component: 'install-nsis', metric: 'install', durationMs: 102901, verdict: 'ok' }, 's'), '102.9 s');
  // Non-install units stay unscaled.
  assert.equal(perfStoredToDisplay(43, 'ms'), 43);
  assert.equal(perfFmtNumber(548.5, 'MB'), '548.5 MB');
});

test('skipped / feature-off rows are labeled, never 未测量', () => {
  assert.equal(
    perfFmtRow({
      component: 'agent-build', metric: 'chat', durationMs: null, verdict: 'skipped',
      note: 'feature off (evidence: skipped marker)',
    }, 'ms'),
    '跳过（功能关闭）',
  );
  assert.equal(
    perfFmtRow({
      component: 'run-enqueue', metric: 'chat', durationMs: null, verdict: 'skipped',
      note: 'no chat in this session (pure launch smoke) — first-chat segments not judged',
    }, 'ms'),
    '跳过（本会话无对话）',
  );
  assert.equal(perfSkipLabel({ verdict: 'skipped', note: 'feature off' }), '跳过（功能关闭）');
  assert.equal(perfSkipLabel({ verdict: 'skipped', note: '' }), '跳过');
  assert.equal(perfFmtRow({ component: 'x', metric: 'chat', durationMs: null, verdict: 'skipped', note: '' }, 'ms'), '跳过');
});

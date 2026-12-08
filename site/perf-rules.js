/* Shared perf-card rules (browser via index.html; Node via require). */
'use strict';

function perfRowRank(row) {
  if (!row) return -1;
  const verdict = String(row.verdict || '').toLowerCase();
  if (row.durationMs != null && Number.isFinite(Number(row.durationMs))) return 4;
  // Uninstall gates write durationMs:null with ok/hang — still a real judgment.
  if (verdict === 'ok' || verdict === 'hang' || verdict === 'regression') return 3;
  if (verdict && verdict !== 'skipped' && verdict !== 'none') return 2;
  if (verdict === 'skipped' || verdict === 'none') return 0;
  return 1;
}

/** Prefer a measured / judged row over a later skipped warm-session placeholder. */
function preferPerfDayRow(existing, candidate) {
  if (!existing) return candidate;
  if (!candidate) return existing;
  return perfRowRank(candidate) > perfRowRank(existing) ? candidate : existing;
}

/**
 * Convert a stored CI value into the board display unit.
 * Install rows keep durationMs/budget in milliseconds; PERF_METRICS unit is seconds.
 */
function perfStoredToDisplay(v, unit) {
  if (v == null || !Number.isFinite(Number(v))) return null;
  const num = Number(v);
  if (unit === 's') return num / 1000;
  return num;
}

function perfFmtNumber(v, unit) {
  const num = perfStoredToDisplay(v, unit);
  if (num == null) return null;
  const txt = Math.abs(num) >= 1000 && unit === 'ms'
    ? Number(num).toLocaleString('zh-CN', { maximumFractionDigits: 0 })
    : Number(num.toFixed(unit === 's' ? 1 : 1)).toString();
  return `${txt} ${unit}`;
}

/** Human label for skipped / feature-off rows (never treat as 未测量). */
function perfSkipLabel(row) {
  if (!row) return null;
  const verdict = String(row.verdict || '').toLowerCase();
  if (verdict !== 'skipped' && verdict !== 'none') return null;
  const note = String(row.note || '');
  if (/feature\s*off|功能关闭/i.test(note)) return '跳过（功能关闭）';
  if (/no chat|本会话无对话|pure launch/i.test(note)) return '跳过（本会话无对话）';
  if (verdict === 'skipped') return '跳过';
  return null;
}

/**
 * Display a perf row. Uninstall CI writes durationMs:null with verdict ok (=0 residue)
 * or hang (=residue found); never show 未测量 for those judged rows.
 * Skipped / feature-off rows show an explicit skip reason, not 未测量.
 */
function perfFmtRow(row, unit) {
  if (!row) return '未测量';
  const numbered = perfFmtNumber(row.durationMs, unit);
  if (numbered != null) return numbered;
  const skip = perfSkipLabel(row);
  if (skip) return skip;
  const verdict = String(row.verdict || '').toLowerCase();
  const uninstall = unit === '处' || String(row.metric || row.sessionKind || '').toLowerCase() === 'uninstall';
  if (uninstall) {
    if (verdict === 'ok') return '0 处';
    if (verdict === 'hang' || verdict === 'regression') return '有残留';
  }
  if (verdict === 'hang') return 'HANG';
  return '未测量';
}

const api = { perfRowRank, preferPerfDayRow, perfStoredToDisplay, perfFmtNumber, perfSkipLabel, perfFmtRow };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else if (typeof globalThis !== 'undefined') globalThis.PerfRules = api;

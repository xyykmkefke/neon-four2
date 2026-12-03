// NEON FOUR2 · deterministic self-test
// Extracts the CORE block from index.html and drives the real parser (no DOM, no eval).
// Run: node selftest.mjs    → exit 0 = all pass, exit 1 = failure
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const parts = html.split('// --- CORE START ---');
if (parts.length < 2) { console.error('FAIL: CORE START marker missing'); process.exit(1); }
const core = parts[1].split('// --- CORE END ---')[0];
if (!core) { console.error('FAIL: CORE END marker missing'); process.exit(1); }

const api = new Function(core + '\nreturn { evaluate, SOLUTIONS, TARGETS, tokenize, parseValue };')();
const { evaluate, SOLUTIONS, TARGETS, parseValue, tokenize } = api;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  -> ' + detail : '')); }
}
function eq(name, actual, expected) {
  ok(name, Math.abs(actual - expected) < 1e-9, 'got ' + actual + ', want ' + expected);
}

console.log('--- 1. solution table self-consistency (each must use exactly four 2s and hit its target) ---');
for (const t of TARGETS) {
  const expr = SOLUTIONS[t];
  const twos = (expr.match(/2/g) || []).length;
  const r = evaluate(expr, t);
  ok(`target ${String(t).padStart(3)} : ${expr.padEnd(14)} twos=4 value=${t}`,
     twos === 4 && r.ok && Math.abs(r.value - t) < 1e-9,
     JSON.stringify(r));
}

console.log('--- 2. parser algebra / precedence ---');
eq('2+2+2+2 = 8', parseValue(tokenize('2+2+2+2')), 8);
eq('2+2*2-2 = 4', parseValue(tokenize('2+2*2-2')), 4);
eq('22/2-2 = 9', parseValue(tokenize('22/2-2')), 9);
eq('2^2^2 = 16 (right assoc)', parseValue(tokenize('2^2^2')), 16);
eq('-2^2 = -4 (unary binds looser than power)', parseValue(tokenize('-2^2')), -4);
eq('(2+2/2)! = 6', parseValue(tokenize('(2+2/2)!')), 6);
eq('2/.2/2+2 = 7', parseValue(tokenize('2/.2/2+2')), 7);
eq('222/2 = 111', parseValue(tokenize('222/2')), 111);

console.log('--- 3. rejection cases ---');
ok('too few 2s rejected', !evaluate('2+2', 4).ok && /四个 2/.test(evaluate('2+2', 4).msg));
ok('too many 2s rejected', !evaluate('2+2+2+2+2', 10).ok);
ok('illegal character rejected', !evaluate('2+2+2+2x', 8).ok && /不允许的字符/.test(evaluate('2+2+2+2x', 8).msg));
ok('incomplete expression rejected', !evaluate('2+2+2+', 6).ok);
ok('unbalanced parens rejected', !evaluate('(2+2+2+2', 8).ok && /右括号/.test(evaluate('(2+2+2+2', 8).msg));
ok('division by zero rejected', !evaluate('2/(2-2)+2', 2).ok && /不能除以 0/.test(evaluate('2/(2-2)+2', 2).msg));
ok('wrong value rejected with computed value', !evaluate('2+2+2+2', 9).ok && /算出来是 8/.test(evaluate('2+2+2+2', 9).msg));
ok('factorial argument > 20 rejected', (() => {
  try { parseValue(tokenize('(22+22)!')); return false; }
  catch (e) { return /阶乘/.test(e.message); }
})());
ok('nested parens within limit parse', (() => {
  const e = '('.repeat(120) + '2' + ')'.repeat(120) + '+2+2+2';
  return e.length <= 256 && evaluate(e, 8).ok;
})());
ok('long unary chain rejected deterministically', (() => {
  const r = evaluate('-'.repeat(210) + '2+2+2+2', 8);
  return !r.ok && /嵌套太深/.test(r.msg);
})());
ok('float-zero residue accepted for target 0', evaluate('2.2-2-.2', 0).ok);
ok('exact zero still accepted', evaluate('2-2+2-2', 0).ok);
ok('relative window inside', evaluate('2+2+2+2', 8.000000005).ok);
ok('relative window outside', !evaluate('2+2+2+2', 8.0000001).ok);
ok('underflow not treated as zero', !evaluate('2^-2^22', 0).ok);
ok('small value message keeps magnitude', (() => {
  const r = evaluate('2/(2^22)', 0);
  return !r.ok && r.value === 2 / 2 ** 22 && r.msg === '算出来是 4.76837158203e-7，不是 0';
})());
ok('large value message not truncated', (() => {
  const r = evaluate('2^2^2^2', 111);
  return !r.ok && r.value === 65536 && r.msg.includes('65536');
})());
ok('length limit allows exactly 256 chars', evaluate(' '.repeat(249) + '2+2+2+2', 8).ok);
ok('length limit rejects 257 chars', (() => {
  const r = evaluate(' '.repeat(250) + '2+2+2+2', 8);
  return !r.ok && /太长/.test(r.msg);
})());
ok('length guard runs before tokenize/factorial', (() => {
  const r = evaluate('2+2+2+2' + '!'.repeat(300), 8);
  return !r.ok && /太长/.test(r.msg) && !/阶乘/.test(r.msg);
})());

console.log('--- 4. input/output samples ---');
for (const s of ['2+2+2+2', '22/2-2', '2^2^2', '2/.2/2+2', '222/2']) {
  console.log(`  IN  ${s.padEnd(12)} OUT ${parseValue(tokenize(s))}`);
}
console.log('  IN  evaluate("2+2+2+2", 9)  OUT ' + JSON.stringify(evaluate('2+2+2+2', 9)));
console.log('  IN  evaluate("2+2", 4)       OUT ' + JSON.stringify(evaluate('2+2', 4)));

console.log('--- 5. state / DOM regression (stubbed) ---');
// 用最小 DOM + localStorage 桩加载完整内联脚本，覆盖 submit/newRound/loadStats。
function loadApp(statsRaw) {
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    value: '', textContent: '', className: '', focused: false, listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    focus() { this.focused = true; },
  });
  const document = { getElementById: el };
  const store = {};
  if (statsRaw !== undefined) store['neon-four2-stats'] = statsRaw;
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
  };
  const body = html.split('<script>')[1].split('</script>')[0];
  const api = new Function('document', 'localStorage', body + `
    return { submit: submit, newRound: newRound,
             getStats: function(){ return { streak: stats.streak, best: stats.best, solved: stats.solved }; },
             setTarget: function(t){ target = t; } };`)(document, localStorage);
  return { api, els, store };
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  api.submit();
  const once = api.getStats();
  ok('re-submitting a solved round scores once', once.solved === 1 && once.streak === 1, JSON.stringify(once));

  api.newRound();
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  const afterWrong = api.getStats();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const afterRight = api.getStats();
  ok('wrong answer resets streak', afterWrong.streak === 0, JSON.stringify(afterWrong));
  ok('correct answer after a wrong one in a new round counts', afterRight.solved === 2 && afterRight.streak === 1, JSON.stringify(afterRight));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  api.setTarget(8);
  els.expr.value = '2+2+2+2x';
  api.submit();
  const s = api.getStats();
  ok('wrong answer after a solved round keeps streak', s.streak === 1 && s.solved === 1, JSON.stringify(s));

  api.setTarget(8);
  els.expr.value = '2+2+2-2';
  api.submit();
  const s2 = api.getStats();
  ok('value-wrong after a solved round keeps streak', s2.streak === 1 && s2.solved === 1, JSON.stringify(s2));

  els.expr.value = '2+2+2+2';
  api.submit();
  const s3 = api.getStats();
  ok('re-correct after a solved round does not score again', s3.streak === 1 && s3.solved === 1, JSON.stringify(s3));
}

for (const [raw, want, label] of [
  ['{"streak":-5,"best":-1,"solved":"abc"}', { streak: 0, best: 0, solved: 0 }, 'negative/garbage stats clamped'],
  ['{"streak":1e400,"best":2,"solved":3}', { streak: 0, best: 2, solved: 3 }, 'Infinity streak clamped, valid kept'],
  ['not json', { streak: 0, best: 0, solved: 0 }, 'malformed stats fall back to zero'],
  ['{"streak":3,"best":5,"solved":2}', { streak: 3, best: 5, solved: 2 }, 'valid stats preserved'],
  ['{"streak":"0x10","best":"1e3","solved":2.5}', { streak: 0, best: 0, solved: 0 }, 'non-number types rejected'],
  ['{"streak":true,"best":[1],"solved":null}', { streak: 0, best: 0, solved: 0 }, 'boolean/array/null rejected'],
  ['{"streak":5,"best":1,"solved":2}', { streak: 5, best: 5, solved: 2 }, 'best raised to streak'],
  ['{"streak":1e308,"best":0,"solved":0}', { streak: 0, best: 0, solved: 0 }, 'unsafe huge value rejected'],
  ['{"streak":9007199254740992,"best":0,"solved":0}', { streak: 0, best: 0, solved: 0 }, 'value above MAX_SAFE rejected'],
]) {
  const { api } = loadApp(raw);
  const s = api.getStats();
  ok(label, s.streak === want.streak && s.best === want.best && s.solved === want.solved, JSON.stringify(s));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  api.newRound();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const s = api.getStats();
  ok('best tracks the highest streak', s.streak === 2 && s.best === 2, JSON.stringify(s));
  api.newRound();
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  const s2 = api.getStats();
  ok('best survives a streak reset', s2.streak === 0 && s2.best === 2, JSON.stringify(s2));
}

{
  const { api, els, store } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const raw = store['neon-four2-stats'];
  const saved = raw ? JSON.parse(raw) : null;
  ok('saveStats writes current stats', Boolean(saved) && saved.streak === 1 && saved.best === 1 && saved.solved === 1, raw);
  const reloaded = loadApp(raw).api.getStats();
  ok('persisted stats reload', reloaded.streak === 1 && reloaded.best === 1 && reloaded.solved === 1, JSON.stringify(reloaded));
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

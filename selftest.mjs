// NEON FOUR2 · deterministic self-test
// Extracts the CORE block from index.html and drives the real parser (no DOM, no eval).
// Run: node selftest.mjs    → exit 0 = all pass, exit 1 = failure
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

let html, readme;
try {
  html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
} catch (e) {
  console.error('FAIL: cannot read index.html/README.md: ' + e.message);
  process.exit(1);
}
const parts = html.split('// --- CORE START ---');
if (parts.length !== 2) { console.error('FAIL: CORE START marker must appear once'); process.exit(1); }
const coreParts = parts[1].split('// --- CORE END ---');
if (coreParts.length !== 2 || !coreParts[0].trim()) { console.error('FAIL: CORE END marker must appear once after CORE START'); process.exit(1); }
const core = coreParts[0];

const appParts = html.split('// --- APP START ---');
if (appParts.length !== 2) { console.error('FAIL: APP START marker must appear once'); process.exit(1); }
const appRest = appParts[1].split('// --- APP END ---');
if (appRest.length !== 2 || !appRest[0].trim()) { console.error('FAIL: APP END marker must appear once after APP START'); process.exit(1); }
const appBody = appRest[0];
const KEY = (appBody.match(/STORAGE_KEY\s*=\s*['"]([^'"]+)['"]/) || [])[1];
const EPS_TEST = Number((core.match(/EPS\s*=\s*([0-9.eE+-]+)/) || [])[1]);
if (!KEY || !Number.isFinite(EPS_TEST)) { console.error('FAIL: cannot read STORAGE_KEY/EPS from app'); process.exit(1); }

const mk = (s) => html.indexOf(s);
const scriptOpen = html.search(/<script\b/i);
const closeMatch = /<\/script[\s/>]/i.exec(html);
const scriptClose = closeMatch ? closeMatch.index : -1;
const coreStart = mk('// --- CORE START ---'), coreEnd = mk('// --- CORE END ---');
const appStart = mk('// --- APP START ---'), appEnd = mk('// --- APP END ---');
if (scriptOpen === -1 || scriptClose === -1 || scriptClose <= scriptOpen) {
  console.error('FAIL: page must contain an inline script with an end tag');
  process.exit(1);
}
if (!(coreStart > scriptOpen && coreEnd > coreStart && appStart > coreEnd && appEnd > appStart && appEnd < scriptClose)) {
  console.error('FAIL: marker topology must be script > CORE START > CORE END > APP START > APP END');
  process.exit(1);
}
if ((html.match(/<script\b/gi) || []).length !== 1) {
  console.error('FAIL: page must contain exactly one inline script');
  process.exit(1);
}
const scriptBody = html.slice(html.indexOf('>', scriptOpen) + 1, scriptClose);
if ((html.match(/<\/script[\s/>]/gi) || []).length !== 1) {
  console.error('FAIL: page must contain exactly one script end tag');
  process.exit(1);
}
const htmlNoScript = html.slice(0, html.indexOf('>', scriptOpen) + 1) + html.slice(scriptClose);
const gap1 = scriptBody.slice(0, scriptBody.indexOf('// --- CORE START ---'));
const gap2 = scriptBody.slice(scriptBody.indexOf('// --- CORE END ---') + '// --- CORE END ---'.length, scriptBody.indexOf('// --- APP START ---'));
const gap3 = scriptBody.slice(scriptBody.indexOf('// --- APP END ---') + '// --- APP END ---'.length);
if (![gap1, gap2, gap3].every((g) => /^\s*$/.test(g))) {
  console.error('FAIL: code outside CORE/APP markers is not allowed');
  process.exit(1);
}

const SINK_RE = /\beval\s*(?:\?\.)?\s*\(|\(\s*0\s*,\s*eval\s*\)\s*\(|\bFunction\b|innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|document\.write\s*\(|\bsetAttribute\s*\(|setTimeout\s*\(\s*['"]|setInterval\s*\(\s*['"]|\bnew\s+(?:(?:window|self|top)\s*\.\s*)?(?:Audio|Image|SharedWorker|RTCPeerConnection|WebTransport|BroadcastChannel|AudioContext|OfflineAudioContext|FontFace)\s*\(|\.\s*constructor\b|\.\s*(?:src|srcset|poster|data|href)\s*=|document\.cookie|\bcreateElement\s*\(|\bserviceWorker\b|\baudioWorklet\b|\baddModule\b|\b(?:process|require|module|globalThis)\b|\bthis\s*\[[^\]]*\]\s*\(|\b(?:globalThis|window|self)\s*\[\s*['"](?:eval|Function|fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|Worker|importScripts|constructor|process)['"]\s*\]|\[\s*['"](?:write|sendBeacon|src|href|setItem)['"]\s*\]|\blocation\s*(?:\.\s*href)?\s*=[^=]|\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|Worker|importScripts|WebTransport|BroadcastChannel)\s*(?:\?\.)?\s*\(|import\s*\(|window\.open\s*\(|location\.(?:assign|replace)\s*\(/;
const INLINE_HANDLER_RE = /\bon[a-z]+\s*=/i;
const JS_URL_RE = /javascript\s*:/i;
const ELEM_RE = /<(?:link|img|iframe|audio|video|source|track|embed|object|base|svg|use|image)\b/i;
const ATTR_RE = /<[^>]*[\s/](?:src|srcset|poster|data|background|action|formaction|srcdoc|ping|href|xlink:href|cite|manifest)\s*=/i;
const CSS_RE = /url\s*\(|image-set\s*\(|cross-fade\s*\(/i;
const UNICODE_ESCAPE_RE = /\\u[0-9a-fA-F]{4}/;
if (SINK_RE.test(core) || SINK_RE.test(appBody)) {
  console.error('FAIL: unsafe API in page script (checked before execution)');
  process.exit(1);
}
if (UNICODE_ESCAPE_RE.test(core) || UNICODE_ESCAPE_RE.test(appBody)) {
  console.error('FAIL: unicode escapes hide identifiers from the sink check');
  process.exit(1);
}

const makeCtx = (extra) => createContext({ ...extra }, { codeGeneration: { strings: false, wasm: false } });
const coreCtx = makeCtx({});
try {
  runInContext(core, coreCtx, { timeout: 2000 });
} catch (e) {
  console.error('FAIL: core script failed to load: ' + e.message);
  process.exit(1);
}
const { evaluate, SOLUTIONS, TARGETS, parseValue, tokenize, fact } = coreCtx;
if (typeof coreCtx.process !== 'undefined' || typeof coreCtx.require !== 'undefined') {
  console.error('FAIL: sandbox leaked process/require');
  process.exit(1);
}

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '  -> ' + detail : '')); }
}
function eq(name, actual, expected) {
  ok(name, Math.abs(actual - expected) < EPS_TEST, 'got ' + actual + ', want ' + expected);
}
function rejects(src, target, re) {
  const r = evaluate(src, target);
  return !r.ok && re.test(r.msg);
}

console.log('--- 1. solution table self-consistency (each must use exactly four 2s and hit its target) ---');
for (const t of TARGETS) {
  const expr = SOLUTIONS[t];
  const twos = (expr.match(/2/g) || []).length;
  const r = evaluate(expr, t);
  ok(`target ${String(t).padStart(3)} : ${expr.padEnd(14)} twos=4 value=${t}`,
     twos === 4 && r.ok && Math.abs(r.value - t) < EPS_TEST,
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
ok('too few 2s rejected', rejects('2+2', 4, /四个 2/));
ok('too many 2s rejected', !evaluate('2+2+2+2+2', 10).ok);
ok('illegal character rejected', rejects('2+2+2+2x', 8, /不允许的字符/));
ok('digits other than 2 are rejected', rejects('1+2+2+2+2', 9, /不允许的字符/) && rejects('0+2+2+2+2', 8, /不允许的字符/) && rejects('5+2+2+2+2', 13, /不允许的字符/));
ok('incomplete expression rejected', (() => {
  const r = evaluate('2+2+2+2+', 8);
  return !r.ok && /不完整/.test(r.msg);
})());
ok('unbalanced parens rejected', rejects('(2+2+2+2', 8, /右括号/));
ok('trailing token rejected', rejects('2+2+2+2)', 8, /多余的符号/));
ok('missing operand after operator rejected', rejects('2*+2+2+2', 8, /这里需要数字/));
ok('division by zero rejected', rejects('2/(2-2)+2', 2, /不能除以 0/));
ok('wrong value rejected with computed value', rejects('2+2+2+2', 9, /算出来是 8/));
ok('factorial argument > 20 rejected', (() => {
  try { parseValue(tokenize('(22+22)!')); return false; }
  catch (e) { return /阶乘/.test(e.message); }
})());
ok('NaN reports no real result', (() => {
  const r = evaluate('(.2-2)^.2/2', 0);
  return !r.ok && /没有实数结果|暂不支持/.test(r.msg);
})());
ok('negative base fractional exponent says unsupported', (() => {
  const r = evaluate('(2-2-2)^.2', -1.148698354997035);
  return !r.ok && /暂不支持/.test(r.msg);
})());
ok('NaN cannot be laundered by ^0', !evaluate('((-2)^.2)^(2-2)', 1).ok);
ok('factorial overflow reports too large', (() => {
  try { parseValue(tokenize('2'.repeat(400) + '!')); return false; }
  catch (e) { return /结果太大/.test(e.message); }
})());
ok('factorial snaps float-zero residue', (() => {
  const r = evaluate('(2.2-2-.2)!', 1);
  return r.ok && r.value === 1;
})());
ok('factorial rejects non-integer residue', (() => {
  const r = evaluate('(2.2+2*2)!', 720);
  return !r.ok && /阶乘/.test(r.msg);
})());
ok('factorial rejects negative values', rejects('((2-2)-2-2)!', 1, /阶乘/));
ok('factorial snaps tiny negative residue', fact(-1.8e-16) === 1);
ok('factorial rejects negative non-integer residue', (() => {
  try { fact(-0.5); return false; }
  catch (e) { return /阶乘/.test(e.message); }
})());
ok('factorial snaps negative residue', (() => {
  const r = evaluate('(-(2^-222))!', 1);
  return r.ok && r.value === 1;
})());
ok('factorial snaps symmetric negative residue', (() => {
  const r = evaluate('((2-2.2)+.2)!', 1);
  return r.ok && r.value === 1;
})());
ok('illegal astral char reported as codepoint', /U\+1F600/.test(evaluate('2+2+2+2\u{1F600}', 8).msg));
ok('illegal NBSP reported as codepoint', /U\+00A0/.test(evaluate('2+2+2+2\u00A0', 8).msg));
ok('0^0 is rejected', (() => {
  const r = evaluate('(2-2)^(2-2)', 1);
  return !r.ok && /没有实数结果/.test(r.msg);
})());
ok('0 to a positive power is allowed', (() => {
  const r = evaluate('(2-2)^(2/2)', 0);
  return r.ok && r.value === 0;
})());
ok('0 to a negative zero exponent is rejected', !evaluate('(2-2)^(-(2-2))', 1).ok);
ok('tokenizer errors win over the four-2 count', /不允许的字符/.test(evaluate('2+2x', 0).msg) && /小数点/.test(evaluate('2..2', 0).msg));
ok('trailing decimal point is rejected', /小数点后面/.test(evaluate('2.+2+2+2', 8).msg) && /小数点后面/.test(evaluate('2222.', 8).msg));
ok('factorial chains apply repeatedly', evaluate('(2+2-2/2)!!', 720).ok && parseValue(tokenize('(2+2-2/2)!!')) === 720);
ok('non-finite target is rejected', ['undefined', 'NaN', 'Infinity', '-Infinity'].every((k) => {
  const t = { undefined, NaN, Infinity, '-Infinity': -Infinity }[k];
  return evaluate('2+2+2+2', t).msg === '目标无效';
}));
ok('nested parens within limit parse', (() => {
  const e = '('.repeat(120) + '2' + ')'.repeat(120) + '+2+2+2';
  return e.length <= 256 && evaluate(e, 8).ok;
})());
ok('long unary chain rejected deterministically', (() => {
  const r = evaluate('-'.repeat(210) + '2+2+2+2', 8);
  return !r.ok && /嵌套太深/.test(r.msg);
})());
ok('paren depth limit enforced directly', (() => {
  try { parseValue(tokenize('('.repeat(201) + '2' + ')'.repeat(201))); return false; }
  catch (e) { return /嵌套太深/.test(e.message); }
})());
ok('power chain depth limited directly', (() => {
  try { parseValue(tokenize('2^'.repeat(210) + '2')); return false; }
  catch (e) { return /嵌套太深/.test(e.message); }
})());
ok('200 unary minuses with power still evaluate', evaluate('-'.repeat(200) + '2^2+2+2', 8).ok);
ok('200 unary minuses inside parens still evaluate', evaluate('(' + '-'.repeat(200) + '2+2+2+2' + ')', 8).ok);
ok('200 nested parens accepted', parseValue(tokenize('('.repeat(200) + '2' + ')'.repeat(200))) === 2);
ok('200-deep power chain rejected as non-finite', (() => {
  try { parseValue(tokenize('2^'.repeat(200) + '2')); return false; }
  catch (e) { return /有限数/.test(e.message); }
})());
ok('20! accepted and 21! rejected', (() => {
  try {
    const v = parseValue(tokenize('(22-2)!'));
    let rejected = false;
    try { parseValue(tokenize('((22*2-2)/2)!')); } catch (e) { rejected = /阶乘/.test(e.message); }
    return v === 2432902008176640000 && rejected;
  } catch (e) { return false; }
})());
ok('float-zero residue accepted for target 0', evaluate('2.2-2-.2', 0).ok);
ok('exact zero still accepted', evaluate('2-2+2-2', 0).ok);
ok('relative window inside', evaluate('2+2+2+2', 8.000000005).ok);
ok('relative window just outside is rejected', !evaluate('2+2+2+2', 8.00000002).ok);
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
ok('huge integer messages keep exact digits', (() => {
  const a = evaluate('(22-2)!/2', 0);
  const b = evaluate('2^(22*2)', 0);
  return !a.ok && a.msg.includes('1216451004088320000') && !b.ok && b.msg.includes('17592186044416');
})());
ok('decimal literals still count four 2s', evaluate('2.2+2-.2', 4).ok);
ok('length limit allows exactly 256 chars', evaluate(' '.repeat(249) + '2+2+2+2', 8).ok);
ok('length limit rejects 257 chars', (() => {
  const r = evaluate(' '.repeat(250) + '2+2+2+2', 8);
  return !r.ok && /太长/.test(r.msg);
})());
ok('length guard runs before tokenize', (() => {
  const r = evaluate('2+2+2+2' + 'x'.repeat(300), 8);
  return !r.ok && /太长/.test(r.msg) && !/不允许的字符/.test(r.msg);
})());

console.log('--- 4. input/output samples ---');
for (const [s, want] of [['2+2+2+2', 8], ['22/2-2', 9], ['2^2^2', 16], ['2/.2/2+2', 7], ['222/2', 111]]) {
  const got = parseValue(tokenize(s));
  console.log(`  IN  ${s.padEnd(12)} OUT ${got}`);
  eq(`sample ${s}`, got, want);
}
const r9 = evaluate('2+2+2+2', 9);
console.log('  IN  evaluate("2+2+2+2", 9)  OUT ' + JSON.stringify(r9));
ok('sample wrong value reports computed value', !r9.ok && r9.value === 8 && /算出来是 8/.test(r9.msg), JSON.stringify(r9));
const r2 = evaluate('2+2', 4);
console.log('  IN  evaluate("2+2", 4)       OUT ' + JSON.stringify(r2));
ok('sample two-2s rejected', !r2.ok && /四个 2/.test(r2.msg), JSON.stringify(r2));

console.log('--- 5. state / DOM regression (stubbed) ---');
// 用最小 DOM + localStorage 桩加载完整内联脚本，覆盖 submit/newRound/loadStats。
// 所有从宿主发起的调用都经 runInContext + timeout，避免页面代码在导出函数里死循环卡住自测。
function makeApi(ctx, timeout) {
  const run = (code) => runInContext(code, ctx, { timeout: timeout || 2000 });
  return {
    run,
    submit() { run('submit();'); },
    newRound() { run('newRound();'); },
    getStats() { return run('({ streak: stats.streak, best: stats.best, solved: stats.solved })'); },
    getTarget() { return run('target'); },
    setTarget(t) { run('target=' + Number(t) + ';'); },
  };
}
function loadApp(statsRaw, failSave, win, sharedStore, failGet, rngSeq) {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const els = {};
  for (const id of ids) els[id] = {
    value: '', textContent: '', className: '', focused: false, listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    focus() { this.focused = true; },
  };
  const document = { getElementById(id) { if (!els[id]) throw new Error('unknown id: ' + id); return els[id]; } };
  const store = sharedStore || {};
  if (statsRaw !== undefined) store[KEY] = statsRaw;
  const localStorage = {
    getItem(k) { if (typeof failGet === 'function' ? failGet() : failGet) throw new Error('denied'); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { if (typeof failSave === 'function' ? failSave() : failSave) throw new Error('denied'); store[k] = String(v); },
  };
  const body = core + '\n' + appBody;
  let appCtx;
  // 页面里 setTimeout 的回调同样是不可信代码，必须回到 vm 的 timeout 内执行。
  const setTimeoutGuarded = (fn, ms) => setTimeout(() => {
    appCtx.__deferred = fn;
    try { runInContext('__deferred();', appCtx, { timeout: 2000 }); } catch (e) { /* 超时/异常都不能带走自测进程 */ }
  }, ms);
  appCtx = makeCtx({ document, localStorage, window: win, setTimeout: setTimeoutGuarded });
  if (rngSeq) {
    runInContext(`Math.random=(function(){var s=${JSON.stringify(rngSeq)};var i=0;return function(){if(i<s.length)return s[i++];throw new Error('rng exhausted');};})();`, appCtx);
  }
  try {
    runInContext(body, appCtx, { timeout: 2000 });
  } catch (e) {
    console.error('FAIL: app script failed to load: ' + e.message);
    process.exit(1);
  }
  return { api: makeApi(appCtx), els, store };
}

function emit(el, type, ev) { for (const fn of el.listeners[type] || []) fn(ev); }

{
  const ctx = makeCtx({});
  runInContext('function spin(){ while(1){} }', ctx);
  const api = makeApi(ctx, 50);
  const started = Date.now();
  let err = null;
  try { api.run('spin();'); } catch (e) { err = e; }
  ok('host calls into vm are timeout-guarded', /timed out/i.test(String(err && err.message)) && Date.now() - started < 1500,
    JSON.stringify({ msg: err && err.message, ms: Date.now() - started }));
}

{
  const { api, els } = loadApp();
  els.expr.value = 'stale';
  els.result.textContent = 'stale';
  els.hintbox.textContent = '旧提示';
  els.expr.focused = false;
  api.newRound();
  ok('newRound renders target', els.target.textContent === String(api.getTarget()), els.target.textContent);
  ok('newRound clears input and result', els.expr.value === '' && els.result.className === 'result' && els.result.textContent !== 'stale', JSON.stringify({ v: els.expr.value, t: els.result.textContent }));
  ok('newRound clears the hint', els.hintbox.textContent === '', els.hintbox.textContent);
  ok('newRound focuses the input', els.expr.focused === true, String(els.expr.focused));
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  emit(els.go, 'click', {});
  ok('click submits and renders stats', els.streak.textContent === '1' && els.best.textContent === '1' && els.solved.textContent === '1', JSON.stringify({ s: els.streak.textContent, b: els.best.textContent, d: els.solved.textContent }));
  ok('correct result is announced', /正确/.test(els.result.textContent) && /ok/.test(els.result.className), els.result.textContent);
  api.newRound();
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  emit(els.expr, 'keydown', { key: 'Enter' });
  ok('Enter submits and marks a wrong answer', els.streak.textContent === '0' && /bad/.test(els.result.className), JSON.stringify({ s: els.streak.textContent, c: els.result.className }));
  emit(els.hint, 'click', {});
  ok('hint renders a solution', /可行解/.test(els.hintbox.textContent), els.hintbox.textContent);
  const hintExpr = (els.hintbox.textContent.split('可行解：')[1] || '').split('　')[0];
  ok('hint solution actually solves the target', hintExpr.length > 0 && evaluate(hintExpr, api.getTarget()).ok, hintExpr);

  const before = api.getTarget();
  els.expr.value = 'stale';
  els.result.textContent = 'stale';
  els.hintbox.textContent = '旧提示';
  els.expr.focused = false;
  emit(els.next, 'click', {});
  ok('next starts a fresh round', els.expr.value === '' && api.getTarget() !== before && els.result.textContent !== 'stale' && els.hintbox.textContent === '' && els.expr.focused === true, JSON.stringify({ before, after: api.getTarget() }));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2' + ' '.repeat(249) + '+2+2+2';
  emit(els.go, 'click', {});
  const base = api.getStats();
  ok('submit accepts exactly 256 chars', base.streak === 1 && base.solved === 1, JSON.stringify(base));

  api.newRound();
  api.setTarget(9);
  els.expr.value = ' '.repeat(250) + '2+2+2+2';
  api.submit();
  const padded = api.getStats();
  ok('padding is trimmed and counted as an attempt', padded.streak === 0 && padded.solved === 1 && /算出来是 8/.test(els.result.textContent), JSON.stringify(padded));

  api.newRound();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  emit(els.expr, 'keydown', { key: 'Enter' });
  const rebuilt = api.getStats();
  api.newRound();
  api.setTarget(9);
  els.expr.value = ' '.repeat(5000) + '2+2+2+2';
  api.submit();
  const huge = api.getStats();
  ok('raw over 4096 rejected and keeps streak', huge.streak === rebuilt.streak && huge.solved === rebuilt.solved && /输入过长/.test(els.result.textContent) && /4096/.test(els.result.textContent), JSON.stringify({ rebuilt, huge }));

  const beforeLong = api.getStats();
  api.newRound();
  api.setTarget(9);
  els.expr.value = '('.repeat(125) + '2' + ')'.repeat(125) + '+2+2+2';
  api.submit();
  const longTrimmed = api.getStats();
  ok('trimmed over 256 rejected and keeps streak', longTrimmed.streak === beforeLong.streak && longTrimmed.solved === beforeLong.solved && /太长/.test(els.result.textContent), JSON.stringify(longTrimmed));

  api.newRound();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  emit(els.expr, 'keydown', { key: 'a' });
  ok('non-Enter key does not submit', api.getStats().solved === 2 && !/正确/.test(els.result.textContent), JSON.stringify(api.getStats()));
  emit(els.expr, 'keydown', { key: 'Enter', isComposing: true });
  ok('composing Enter does not submit', api.getStats().solved === 2, JSON.stringify(api.getStats()));
  emit(els.expr, 'keydown', { key: 'Enter', keyCode: 229 });
  ok('keyCode 229 Enter does not submit', api.getStats().solved === 2, JSON.stringify(api.getStats()));
  emit(els.expr, 'keydown', { key: 'Enter' });
  const s2 = api.getStats();
  ok('plain Enter submits', s2.solved === 3 && s2.streak === 2, JSON.stringify(s2));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  let extra = 0;
  els.expr.addEventListener('keydown', () => { extra++; });
  emit(els.expr, 'keydown', { key: 'Enter' });
  const s = api.getStats();
  ok('multiple keydown listeners are preserved', extra === 1 && s.solved === 1, JSON.stringify({ extra, ...s }));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  emit(els.expr, 'compositionstart', {});
  emit(els.expr, 'compositionend', {});
  emit(els.expr, 'keydown', { key: 'Enter', isComposing: false, keyCode: 13 });
  ok('compositionend-before-Enter does not submit', api.getStats().solved === 0, JSON.stringify(api.getStats()));
  await new Promise((r) => setTimeout(r, 0));
  emit(els.expr, 'keydown', { key: 'Unidentified', keyCode: 13 });
  const s = api.getStats();
  ok('Unidentified Enter submits after composition ends', s.solved === 1 && s.streak === 1, JSON.stringify(s));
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
  ['{"streak":3,"best":5,"solved":7}', { streak: 3, best: 5, solved: 7 }, 'valid stats preserved'],
  ['{"streak":"0x10","best":"1e3","solved":2.5}', { streak: 0, best: 0, solved: 0 }, 'non-number types rejected'],
  ['{"streak":true,"best":[1],"solved":null}', { streak: 0, best: 0, solved: 0 }, 'boolean/array/null rejected'],
  ['{"streak":5,"best":1,"solved":2}', { streak: 5, best: 5, solved: 5 }, 'best/solved raised to streak'],
  ['{"streak":1,"best":5,"solved":2}', { streak: 1, best: 2, solved: 2 }, 'best clamped to solved'],
  ['{"streak":0,"best":999,"solved":3}', { streak: 0, best: 3, solved: 3 }, 'corrupt best does not inflate solved'],
  ['{"streak":9007199254740991,"best":0,"solved":0}', { streak: 0, best: 0, solved: 0 }, 'MAX_SAFE rejected'],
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
  const raw = store[KEY];
  const saved = raw ? JSON.parse(raw) : null;
  ok('saveStats writes current stats', Boolean(saved) && saved.streak === 1 && saved.best === 1 && saved.solved === 1, raw);
  const reloaded = loadApp(raw).api.getStats();
  ok('persisted stats reload', reloaded.streak === 1 && reloaded.best === 1 && reloaded.solved === 1, JSON.stringify(reloaded));

  api.newRound();
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  const rawWrong = store[KEY];
  const savedWrong = rawWrong ? JSON.parse(rawWrong) : null;
  ok('saveStats persists a streak reset', Boolean(savedWrong) && savedWrong.streak === 0 && savedWrong.best === 1, rawWrong);
  const reloadedWrong = loadApp(rawWrong).api.getStats();
  ok('persisted reset reloads', reloadedWrong.streak === 0 && reloadedWrong.best === 1, JSON.stringify(reloadedWrong));
}

{
  const { api, els } = loadApp(undefined, true);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('storage failure is surfaced', api.getStats().solved === 1 && /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  const { api, els } = loadApp(undefined, false, undefined, undefined, true);
  ok('getItem failure still loads', api.getStats().streak === 0 && els.streak.textContent === '0', JSON.stringify(api.getStats()));
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('read failure blocks scoring with a warning', api.getStats().solved === 0 && /不会保存/.test(els.result.textContent), els.result.textContent);
}

{
  const shared = { [KEY]: '{"streak":5,"best":5,"solved":5}' };
  let reads = 0;
  const failFirst = () => reads++ === 0;
  const { api, els } = loadApp(undefined, false, undefined, shared, failFirst);
  ok('startup read failure surfaces a warning', /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('recovered read scores on top of disk', disk.solved === 6 && disk.best === 6 && disk.streak === 6, JSON.stringify(disk));
  ok('recovered save clears the warning', !/不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  const shared = { [KEY]: 'not json' };
  const { api, els } = loadApp(undefined, false, undefined, shared);
  ok('corrupt record loads as zero without warning', api.getStats().solved === 0 && !/不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('corrupt record is overwritten by a save', disk.solved === 1, JSON.stringify(disk));
}

{
  const shared = {};
  let failOn = false;
  const failWhen = () => failOn;
  const { api, els } = loadApp(undefined, false, undefined, shared, failWhen);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('first solve scores before the forced failure', api.getStats().solved === 1, JSON.stringify(api.getStats()));
  failOn = true;
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('null read on resubmit does not throw', /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  const shared = { [KEY]: '{"streak":5,"best":5,"solved":5}' };
  const winStore = {};
  let handler = null;
  const win = { localStorage: winStore, addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { api, els } = loadApp(undefined, false, win, shared);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  shared[KEY] = '{"streak":5,"best":5,"solved":5}';
  handler({ key: null, storageArea: { other: true } });
  ok('foreign storageArea events are ignored', api.getStats().streak === 6, JSON.stringify(api.getStats()));
  delete shared[KEY];
  handler({ key: null, storageArea: winStore });
  ok('local storageArea clear resets stats', api.getStats().streak === 0 && els.streak.textContent === '0', JSON.stringify(api.getStats()));
}

{
  let handler = null;
  let reads = 0;
  const win = { localStorage: {}, addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { api, els } = loadApp(undefined, false, win, { [KEY]: '{"streak":1,"best":1,"solved":1}' }, () => reads++ >= 1);
  ok('no warning before the event failure', !/不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
  let threw = false;
  try { handler({ key: KEY }); } catch (e) { threw = true; }
  ok('storage event read failure warns', !threw && /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
  api.newRound();
  ok('event failure survives newRound', /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  let calls = 0;
  const failOnce = () => calls++ === 0;
  const { api, els } = loadApp(undefined, failOnce);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  emit(els.hint, 'click', {});
  api.submit();
  ok('warning is cleared after a successful retry', !/不会保存/.test(els.hintbox.textContent) && /可行解/.test(els.hintbox.textContent), els.hintbox.textContent);
  api.newRound();
  ok('a successful retry resets the saved-failure state', !/不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  const shared = {};
  let failOnce = true;
  const failFirstSave = () => { const f = failOnce; failOnce = false; return f; };
  const { api, els } = loadApp(undefined, failFirstSave, undefined, shared);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  shared[KEY] = '{"streak":5,"best":5,"solved":5}';
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('resubmit merges disk before retrying save', disk.best === 5 && disk.solved === 5, JSON.stringify(disk));
}

{
  const shared = { [KEY]: '{"streak":5,"best":5,"solved":5}' };
  const { api, els } = loadApp(undefined, false, undefined, shared, true);
  ok('read failure surfaces a warning', /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('read failure does not overwrite disk', disk.solved === 5 && disk.best === 5, JSON.stringify(disk));
}

{
  let reads = 0;
  const countGet = () => { reads++; return false; };
  const { api, els } = loadApp(undefined, false, undefined, undefined, countGet);
  const before = reads;
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('a solve reads storage once', reads - before === 1, String(reads - before));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = '2+2+2+2\u00A0';
  api.submit();
  ok('submit does not trim NBSP into a valid expression', api.getStats().solved === 0 && /U\+00A0/.test(els.result.textContent), els.result.textContent);
}

{
  const { api, els } = loadApp();
  emit(els.expr, 'compositionstart', {});
  api.newRound();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  emit(els.expr, 'keydown', { key: 'Enter' });
  ok('newRound clears a stuck composition state', api.getStats().solved === 1, JSON.stringify(api.getStats()));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = ' \t';
  api.submit();
  ok('empty input is rejected', api.getStats().solved === 0 && /先写点什么吧/.test(els.result.textContent), els.result.textContent);
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.expr.value = ' '.repeat(4089) + '2+2+2+2';
  api.submit();
  ok('raw exactly 4096 accepted', api.getStats().solved === 1, JSON.stringify(api.getStats()));
  api.newRound();
  api.setTarget(9);
  els.expr.value = ' '.repeat(4090) + '2+2+2+2';
  api.submit();
  ok('raw 4097 rejected', api.getStats().solved === 1 && /输入过长/.test(els.result.textContent), els.result.textContent);
}

{
  const { api, els } = loadApp(undefined, true);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const first = els.hintbox.textContent;
  api.newRound();
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('storage warning reappears after a failed save', /不会保存/.test(first) && /不会保存/.test(els.hintbox.textContent), JSON.stringify([first, els.hintbox.textContent]));
}

{
  let calls = 0;
  const failOnce = () => calls++ === 0;
  const { api, els, store } = loadApp(undefined, failOnce);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const firstRaw = store[KEY];
  api.submit();
  const saved = store[KEY] ? JSON.parse(store[KEY]) : null;
  ok('resubmit retries a failed save', firstRaw === undefined && Boolean(saved) && saved.solved === 1 && saved.streak === 1 && els.hintbox.textContent === '', JSON.stringify({ firstRaw, saved }));
}

{
  const { api, els } = loadApp(undefined, true);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  api.newRound();
  ok('storage warning survives newRound', /不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  const { api, els } = loadApp(undefined, true);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  emit(els.hint, 'click', {});
  const hinted = els.hintbox.textContent;
  emit(els.next, 'click', {});
  ok('storage warning survives hint and next', /不会保存/.test(hinted) && /不会保存/.test(els.hintbox.textContent), JSON.stringify([hinted, els.hintbox.textContent]));
}

{
  let handler = null;
  const win = { addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { els, store } = loadApp(undefined, false, win);
  store[KEY] = '{"streak":4,"best":4,"solved":5}';
  ok('storage listener is registered', typeof handler === 'function', typeof handler);
  handler({ key: KEY });
  ok('storage event merges best/solved', els.best.textContent === '4' && els.solved.textContent === '5', JSON.stringify({ b: els.best.textContent, d: els.solved.textContent }));
  ok('storage event keeps local streak', els.streak.textContent === '0', els.streak.textContent);
  store[KEY] = '{"streak":1,"best":1,"solved":1}';
  handler({ key: KEY });
  ok('storage event merges instead of reloading', els.best.textContent === '4' && els.solved.textContent === '5', JSON.stringify({ b: els.best.textContent, d: els.solved.textContent }));
  store[KEY] = '{"streak":9,"best":9,"solved":9}';
  handler({ key: 'other' });
  ok('unrelated storage keys are ignored', els.solved.textContent === '5', els.solved.textContent);
  handler({ key: KEY });
  ok('matching storage key merges again', els.best.textContent === '9' && els.solved.textContent === '9', JSON.stringify({ b: els.best.textContent, d: els.solved.textContent }));
  ok('null storage event is ignored', (() => {
    try { handler(); handler(null); return els.solved.textContent === '9'; } catch (e) { return false; }
  })());
}

{
  const shared = {};
  let handlerA = null;
  const winA = { addEventListener(type, fn) { if (type === 'storage') handlerA = fn; } };
  const a = loadApp(undefined, false, winA, shared);
  const b = loadApp(undefined, false, undefined, shared);
  a.api.setTarget(8); a.els.expr.value = '2+2+2+2'; a.api.submit();
  a.api.newRound(); a.api.setTarget(8); a.els.expr.value = '2+2+2+2'; a.api.submit();
  b.api.setTarget(8); b.els.expr.value = '2+2+2+2'; b.api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('save merges disk progress instead of overwriting', disk.solved >= 2 && disk.best >= 2, JSON.stringify(disk));
  handlerA({ key: KEY });
  const afterEvent = a.api.getStats();
  ok('storage event does not roll stats back', afterEvent.solved >= 2 && a.els.solved.textContent === String(afterEvent.solved), JSON.stringify(afterEvent));
}

{
  const shared = { [KEY]: '{"streak":5,"best":5,"solved":5}' };
  let handlerB = null;
  const winB = { addEventListener(type, fn) { if (type === 'storage') handlerB = fn; } };
  const b = loadApp(undefined, false, winB, shared);
  b.api.setTarget(8); b.els.expr.value = '2+2+2+2'; b.api.submit();
  delete shared[KEY];
  handlerB({ key: null });
  ok('clear event resets stats', b.api.getStats().streak === 0 && b.els.streak.textContent === '0', JSON.stringify(b.api.getStats()));
  b.els.expr.value = '2+2+2+2'; b.api.submit();
  const raw = shared[KEY];
  const disk = raw ? JSON.parse(raw) : null;
  ok('cleared stats are not resurrected', Boolean(disk) && disk.solved === 1 && disk.best === 1, JSON.stringify(disk));
}

{
  const shared = {};
  let handler = null;
  const win = { addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const b = loadApp(undefined, false, win, shared);
  b.api.setTarget(8); b.els.expr.value = '2+2+2+2'; b.api.submit();
  delete shared[KEY];
  handler({ key: KEY, newValue: null });
  ok('removeItem resets stats', b.api.getStats().solved === 0, JSON.stringify(b.api.getStats()));
  b.els.expr.value = '2+2+2+2'; b.api.submit();
  const raw = shared[KEY];
  const disk = raw ? JSON.parse(raw) : null;
  ok('removed record is not resurrected', Boolean(disk) && disk.solved === 1 && disk.best === 1, JSON.stringify(disk));
}

{
  const shared = {};
  const a = loadApp(undefined, false, undefined, shared);
  a.api.setTarget(8); a.els.expr.value = '2+2+2+2'; a.api.submit();
  shared[KEY] = '{"streak":1,"best":5,"solved":5}';
  a.els.expr.value = '2+2+2+2'; a.api.submit();
  ok('resubmit refreshes merged stats', a.els.best.textContent === '5' && a.els.solved.textContent === '5', JSON.stringify({ b: a.els.best.textContent, d: a.els.solved.textContent }));
}

{
  const shared = {};
  const b = loadApp(undefined, false, undefined, shared);
  const a = loadApp(undefined, false, undefined, shared);
  a.api.setTarget(8); a.els.expr.value = '2+2+2+2'; a.api.submit();
  a.api.newRound(); a.api.setTarget(8); a.els.expr.value = '2+2+2+2'; a.api.submit();
  b.api.setTarget(8); b.els.expr.value = '2+2+2+2'; b.api.submit();
  const disk = JSON.parse(shared[KEY]);
  ok('concurrent solve does not lose its increment', disk.solved === 3 && disk.best >= 2, JSON.stringify(disk));
}

{
  const { api, els } = loadApp();
  api.setTarget(8);
  els.target.textContent = 'sentinel';
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('submit does not rewrite the target', els.target.textContent === 'sentinel' && els.solved.textContent === '1', JSON.stringify({ t: els.target.textContent, s: els.solved.textContent }));
}

{
  const api = loadApp(undefined, false, undefined, undefined, false, [0]).api;
  ok('first target can be 0', api.getTarget() === 0, String(api.getTarget()));
}

{
  const { api } = loadApp(undefined, false, undefined, undefined, false, [0.5, 0.5]);
  api.setTarget(8);
  api.newRound();
  const targetAfter = api.getTarget();
  ok('pickTarget advances without unbounded retry', targetAfter === 7, String(targetAfter));
}

{
  const seq = [0.5];
  for (let k = 0; k < 15; k++) seq.push((k + 0.5) / 15);
  const { api } = loadApp(undefined, false, undefined, undefined, false, seq);
  const seen = [];
  for (let k = 0; k < 15; k++) { api.setTarget(8); api.newRound(); seen.push(api.getTarget()); }
  const expected = TARGETS.filter((t) => t !== 8).slice().sort((a, b) => a - b);
  const sorted = seen.slice().sort((a, b) => a - b);
  ok('pickTarget is uniform over all other targets',
    seen.every((t) => t !== 8) && JSON.stringify(sorted) === JSON.stringify(expected),
    JSON.stringify({ seen }));
}

{
  let failSet = true;
  let handler;
  const win = { addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { api, els, store } = loadApp('{"streak":0,"best":0,"solved":0}', () => failSet, win);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const local = api.getStats();
  const before = store[KEY];
  failSet = false;
  handler({ key: KEY, newValue: store[KEY] });
  api.submit();
  const saved = JSON.parse(store[KEY]);
  ok('write failure survives a storage event and the resubmit persists the score',
    local.solved === 1 && before === '{"streak":0,"best":0,"solved":0}' && saved.solved === 1 && saved.streak === 1,
    JSON.stringify({ local, before, saved }));
  handler({ key: KEY, newValue: store[KEY] });
  ok('successful retry clears the write-failure flag', !/不会保存/.test(els.hintbox.textContent), els.hintbox.textContent);
}

{
  let fail = true;
  const { api, els } = loadApp('{"streak":5,"best":5,"solved":5}', false, { addEventListener() {} }, undefined, () => fail);
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  fail = false;
  api.setTarget(8);
  api.submit();
  const s = api.getStats();
  ok('a wrong answer cancels startup streak import', s.streak === 1 && s.solved === 6 && s.best === 5, JSON.stringify(s));
}

{
  let first = true;
  const { api, els, store } = loadApp('{"streak":5,"best":5,"solved":5}', false, { addEventListener() {} }, undefined, () => { const f = first; first = false; return f; });
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  const saved = JSON.parse(store[KEY]);
  const reloaded = loadApp(store[KEY]).api.getStats();
  ok('a wrong answer after a startup read failure persists the reset',
    saved.streak === 0 && saved.best === 5 && saved.solved === 5 && reloaded.streak === 0,
    JSON.stringify({ saved, reloaded }));
}

{
  let failGet = false;
  let handler;
  const win = { addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { api, els, store } = loadApp('{"streak":1,"best":1,"solved":1}', false, win, undefined, () => failGet);
  failGet = true;
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  const afterWrong = store[KEY];
  failGet = false;
  handler({ key: KEY, newValue: store[KEY] });
  const saved = JSON.parse(store[KEY]);
  ok('a read-aborted reset is retried on storage recovery',
    afterWrong === '{"streak":1,"best":1,"solved":1}' && saved.streak === 0 && !/不会保存/.test(els.hintbox.textContent),
    JSON.stringify({ afterWrong, saved, hint: els.hintbox.textContent }));
}

{
  let failGet = false;
  const { api, els, store } = loadApp('{"streak":1,"best":1,"solved":1}', false, { addEventListener() {} }, undefined, () => failGet);
  failGet = true;
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  failGet = false;
  api.newRound();
  const saved = JSON.parse(store[KEY]);
  ok('newRound retries a read-aborted pending write',
    saved.streak === 0 && !/不会保存/.test(els.hintbox.textContent),
    JSON.stringify({ saved, hint: els.hintbox.textContent }));
}

{
  let fail = true;
  let handler;
  const win = { addEventListener(type, fn) { if (type === 'storage') handler = fn; } };
  const { api, els, store } = loadApp(undefined, false, win, undefined, () => fail);
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  ok('storage failure is shown in the result area', /不会保存/.test(els.result.textContent) && /不会保存/.test(els.hintbox.textContent), els.result.textContent);
  fail = false;
  store[KEY] = '{"streak":0,"best":0,"solved":0}';
  handler({ key: KEY, newValue: store[KEY] });
  ok('storage recovery clears the stale result warning',
    !/不会保存/.test(els.result.textContent) && !/不会保存/.test(els.hintbox.textContent) && els.result.textContent.length > 0,
    JSON.stringify({ result: els.result.textContent, hint: els.hintbox.textContent }));
}

{
  const cap = 9007199254740990;
  const { api, els, store } = loadApp('{"streak":' + cap + ',"best":' + cap + ',"solved":' + cap + '}');
  api.setTarget(8);
  els.expr.value = '2+2+2+2';
  api.submit();
  const s = api.getStats();
  const reloaded = loadApp(store[KEY]).api.getStats();
  ok('counters clamp at safe integer', s.streak === cap && s.best === cap && s.solved === cap && reloaded.streak === cap && reloaded.solved === cap, JSON.stringify({ s, reloaded }));
}

{
  const { api, els, store } = loadApp();
  api.setTarget(9);
  els.expr.value = '2+2+2+2';
  api.submit();
  api.submit();
  ok('wrong answers at zero streak do not rewrite storage', store[KEY] === undefined, String(store[KEY]));
}

console.log('--- 6. page safety & docs consistency ---');
{
  const listed = (readme.match(/目标数（([^）]+)）/) || [])[1];
  const listedTargets = listed ? listed.split('/').map((s) => Number(s.trim())) : [];
  ok('README target list matches TARGETS', listedTargets.length === TARGETS.length && listedTargets.every((t, i) => t === TARGETS[i]), JSON.stringify(listedTargets));
  ok('page lists accepted whitespace', /<p class="allowed">[\s\S]*?<code>空格<\/code>[\s\S]*?<code>制表符<\/code>[\s\S]*?<\/p>/.test(html));
  ok('README describes live regions, depth and factorial tolerance accurately',
    /目标、提示与结果/.test(readme) && /一元链可在 256 字符内触发/.test(readme) && /与整数相差不超过/.test(readme));
  ok('page has no external references or refresh', !/@import|http-equiv\s*=\s*["']?refresh/i.test(htmlNoScript));
  ok('page has no external elements', !ELEM_RE.test(htmlNoScript) && !/<script\b[^>]*\bsrc\s*=/i.test(htmlNoScript));
  ok('page has no resource attributes', !ATTR_RE.test(htmlNoScript));
  ok('page has no CSS fetch functions', !CSS_RE.test(htmlNoScript));
  ok('page has no CSS escapes', !/\\/.test(htmlNoScript));
  ok('page has no inline handlers or script URLs', !INLINE_HANDLER_RE.test(htmlNoScript) && !JS_URL_RE.test(htmlNoScript));
  ok('page has no encoded URL entities', !/&#(?:x[0-9a-f]+|\d+);/i.test(htmlNoScript));
  ok('page has no eval/sink/network APIs', !SINK_RE.test(html));
  ok('sink detector catches representative payloads', SINK_RE.test('fetch("x")') && SINK_RE.test('location.href="x"') && SINK_RE.test('img.src="x"') && SINK_RE.test('globalThis["eval"]("1")') && SINK_RE.test('x.constructor("1")') && SINK_RE.test('new WebTransport("x")') && SINK_RE.test('new BroadcastChannel("x")'));
  ok('sink detector catches prefixed constructors and optional/indirect calls',
    SINK_RE.test('new window.Image()') && SINK_RE.test('new self.Audio()') && SINK_RE.test('new FontFace("x","url(y)")') &&
    SINK_RE.test('x.audioWorklet.addModule("y")') && SINK_RE.test('fetch?.("x")') && SINK_RE.test('(0,eval)("1")') &&
    SINK_RE.test('eval?.("1")') && SINK_RE.test('this["fe"+"tch"]("x")'));
  ok('unicode escape detector catches hidden identifiers', UNICODE_ESCAPE_RE.test('fe\\u0074ch') && !UNICODE_ESCAPE_RE.test('fetch'));
  ok('script end-tag detector handles case/whitespace', /<\/script[\s/>]/i.test('x</script >') && /<\/script[\s/>]/i.test('</SCRIPT/>') && !/<\/script[\s/>]/i.test('</scriptx>'));
  ok('inline-handler detector catches onclick/javascript:', INLINE_HANDLER_RE.test('<button onclick="x()">') && JS_URL_RE.test('href="javascript:1"'));
  ok('resource detectors reuse production regexes', ELEM_RE.test('<svg><image href="x">') && ATTR_RE.test('<a href="x">') && CSS_RE.test('a{background:image-set("x" 1x)}'));
  ok('resource attribute detector handles slash separators', ATTR_RE.test('<input/type=image/src=//evil>') && ATTR_RE.test('<a href="x">'));
  ok('result area wraps long text', /\.result\s*\{[^}]*overflow-wrap\s*:\s*anywhere/.test(html));
  ok('input keeps a visible focus outline', /input\[type=text\]:focus-visible\{[^}]*outline\s*:\s*2px/.test(html) && /outline-offset\s*:\s*2px/.test(html));
  ok('target status has an accessible name', /id="target"[^>]*aria-labelledby="targetlabel"/.test(html) && /id="targetlabel"/.test(html));
  const live = (id) => new RegExp('id="' + id + '"[^>]*(?:role="status"[^>]*aria-live="polite"|aria-live="polite"[^>]*role="status")').test(html);
  ok('target/hint/result are live status regions', live('target') && live('hintbox') && live('result'));
  const allIds = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  ok('element ids are unique', new Set(allIds).size === allIds.length, JSON.stringify(allIds));
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

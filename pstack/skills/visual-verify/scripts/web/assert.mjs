// Assertions for the web adapter. Each assertion is a flat object with ONE type key (see TYPES), plus optional
// { name, only: [viewport names], skip: [viewport names], timeout: ms }.  Returns { name, pass, detail }.
// Checks retry every 100ms until `timeout` (default env.assertTimeoutMs) so transitions can finish; noConsoleErrors never retries.
// All DOM checks run in the page through Playwright locators, so any Playwright selector works (css, text=..., role=...).

const sleep = ms => new Promise(r => setTimeout(r, ms));
export const TYPES = ['visible', 'hidden', 'count', 'inViewport', 'noHOverflow', 'notClipped', 'minTapTarget', 'style', 'text', 'js', 'metric', 'noConsoleErrors'];
export const typeOf = a => TYPES.find(t => t in a);

// One real function evaluated in the page (no eval / new Function, so strict CSP pages work). `kind` picks the probe.
function probe(els, { kind, arg }) {
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }); };
  const desc = el => { const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (c ? '.' + c : ''); };
  const rnd = r => [r.left, r.top, r.right, r.bottom].map(Math.round).join(',');
  const shown = els.filter(vis);
  if (kind === 'count') return { n: els.length, v: shown.length };
  if (kind === 'inViewport') {
    const W = document.documentElement.clientWidth, H = window.innerHeight, tol = arg.tol;
    const bad = shown.filter(e => { const r = e.getBoundingClientRect(); return r.left < -tol || r.top < -tol || r.right > W + tol || r.bottom > H + tol; });
    return { n: shown.length, W, H, bad: bad.length, first: bad[0] ? desc(bad[0]) + ' [' + rnd(bad[0].getBoundingClientRect()) + ']' : null };
  }
  if (kind === 'notClipped') {
    const scrollable = o => o === 'auto' || o === 'scroll';
    const bad = shown.filter(e => {
      const s = getComputedStyle(e);
      const x = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !scrollable(s.overflowX);
      const y = arg.vertical && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0 && !scrollable(s.overflowY);
      return x || y;
    });
    return { n: els.length, bad: bad.length, first: bad.slice(0, 3).map(e => desc(e) + ' ' + e.scrollWidth + '>' + e.clientWidth + (arg.vertical ? ' / ' + e.scrollHeight + '>' + e.clientHeight : '')) };
  }
  if (kind === 'minTapTarget') {
    const bad = shown.filter(e => { const r = e.getBoundingClientRect(); return r.width < arg.size - 0.5 || r.height < arg.size - 0.5; });
    return { n: shown.length, bad: bad.length, first: bad.slice(0, 3).map(e => { const r = e.getBoundingClientRect(); return desc(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); }) };
  }
  if (kind === 'style') { const e = shown[0] ?? els[0]; return e ? getComputedStyle(e).getPropertyValue(arg.prop) || getComputedStyle(e)[arg.prop] : null; }
  if (kind === 'text') { const e = shown[0] ?? els[0]; return e ? (e.innerText ?? e.textContent ?? '') : null; }
  return null;
}
const inPage = (page, sel, kind, arg) => page.locator(sel).evaluateAll(probe, { kind, arg });

const cmp = (v, a) => {
  const fails = [];
  if (a.eq !== undefined && !(v === a.eq || String(v) === String(a.eq))) fails.push(`!= ${a.eq}`);
  if (a.equals !== undefined && String(v) !== String(a.equals)) fails.push(`!= ${a.equals}`);
  if (a.min !== undefined && !(parseFloat(v) >= a.min)) fails.push(`< min ${a.min}`);
  if (a.max !== undefined && !(parseFloat(v) <= a.max)) fails.push(`> max ${a.max}`);
  if (a.contains !== undefined && !String(v).includes(a.contains)) fails.push(`lacks "${a.contains}"`);
  if (a.matches !== undefined && !new RegExp(a.matches).test(String(v))) fails.push(`!~ /${a.matches}/`);
  return fails;
};

const CHECKS = {
  async visible(page, a) {
    const r = await inPage(page, a.visible, 'count');
    return { pass: r.v > 0, detail: `${r.v}/${r.n} visible` };
  },
  async hidden(page, a) {
    const r = await inPage(page, a.hidden, 'count');
    return { pass: r.v === 0, detail: r.n ? `${r.v}/${r.n} visible` : 'not in DOM' };
  },
  async count(page, a) {
    const n = await page.locator(a.count).count();
    const f = cmp(n, a);
    return { pass: !f.length, detail: `count=${n}${f.length ? ' ' + f.join(', ') : ''}` };
  },
  async inViewport(page, a) {
    const r = await inPage(page, a.inViewport, 'inViewport', { tol: a.tolerance ?? 1 });
    return { pass: r.n > 0 && r.bad === 0, detail: r.n === 0 ? 'no visible match' : r.bad ? `${r.bad}/${r.n} outside ${r.W}x${r.H}: ${r.first}` : `${r.n} inside ${r.W}x${r.H}` };
  },
  async noHOverflow(page, a) {
    const r = await page.evaluate(({ tol }) => {
      const de = document.documentElement;
      const W = de.clientWidth;
      const out = { sw: Math.max(de.scrollWidth, document.body?.scrollWidth ?? 0), cw: W };
      if (out.sw > W + tol) {
        const desc = el => { const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (c ? '.' + c : ''); };
        out.culprits = [...document.body.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + tol && e.checkVisibility(); })
          .sort((x, y) => y.getBoundingClientRect().right - x.getBoundingClientRect().right).slice(0, 3).map(e => `${desc(e)} right=${Math.round(e.getBoundingClientRect().right)}`);
      }
      return out;
    }, { tol: a.tolerance ?? 1 });
    return { pass: r.sw <= r.cw + (a.tolerance ?? 1), detail: `scrollWidth=${r.sw} clientWidth=${r.cw}${r.culprits?.length ? ` wider: ${r.culprits.join('; ')}` : ''}` };
  },
  async notClipped(page, a) {
    const sel = typeof a.notClipped === 'string' ? a.notClipped : 'body *';
    const r = await inPage(page, sel, 'notClipped', { vertical: !!a.vertical });
    return { pass: r.bad === 0, detail: r.bad ? `${r.bad}/${r.n} clipped: ${r.first.join('; ')}` : `${r.n} checked, none clipped` };
  },
  async minTapTarget(page, a) {
    const size = a.size ?? 44;
    const r = await inPage(page, a.minTapTarget, 'minTapTarget', { size });
    return { pass: r.n > 0 && r.bad === 0, detail: r.n === 0 ? 'no visible match' : r.bad ? `${r.bad}/${r.n} under ${size}px: ${r.first.join('; ')}` : `${r.n} >= ${size}px` };
  },
  async style(page, a) {
    const v = await inPage(page, a.style, 'style', { prop: a.prop });
    if (v === null) return { pass: false, detail: 'no element' };
    const f = cmp(v, a);
    return { pass: !f.length, detail: `${a.prop}=${v}${f.length ? ' ' + f.join(', ') : ''}` };
  },
  async text(page, a) {
    const v = await inPage(page, a.text, 'text');
    if (v === null) return { pass: false, detail: 'no element' };
    const f = cmp(v.trim(), a);
    return { pass: !f.length, detail: `text="${v.trim().slice(0, 60)}"${f.length ? ' ' + f.join(', ') : ''}` };
  },
  async js(page, a, env) {
    const v = typeof a.js === 'function' ? await a.js(page, env) : await page.evaluate(a.js);
    return { pass: Boolean(v), detail: `-> ${JSON.stringify(v)?.slice(0, 80)}` };
  },
  async metric(page, a, env) {
    const m = env.metrics.get(a.metric);
    if (!m) return { pass: false, detail: 'metric never reported' };
    const f = cmp(m.value, a);
    return { pass: !f.length && m.pass, detail: `${a.metric}=${m.value}${f.length ? ' ' + f.join(', ') : ''}${m.pass ? '' : ' (page marked pass=0)'}` };
  },
  async noConsoleErrors(page, a, env) {
    const e = env.consoleErrors;
    return { pass: e.length === 0, detail: e.length ? `${e.length}: ${e.slice(0, 2).map(x => x.slice(0, 100)).join(' | ')}` : 'none' };
  },
};

const label = a => {
  const t = typeOf(a);
  const v = a[t];
  return `${t}${typeof v === 'string' ? ':' + v : t === 'metric' ? ':' + v : ''}`.slice(0, 70);
};

/** Run one assertion with retry; never throws. */
export async function runAssertion(page, a, env, where) {
  const t = typeOf(a);
  const name = `${a.name ?? label(a)}${where ? `@${where}` : ''}`;
  if (!t) return { name, pass: false, detail: `unknown assertion ${JSON.stringify(a).slice(0, 80)}; types: ${TYPES.join(',')}` };
  const timeout = t === 'noConsoleErrors' ? 0 : (a.timeout ?? env.assertTimeoutMs);
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    try { last = await CHECKS[t](page, a, env); } catch (e) { last = { pass: false, detail: `error: ${String(e.message).split('\n')[0].slice(0, 120)}` }; }
    if (last.pass || Date.now() >= deadline) break;
    await sleep(100);
  }
  return { name, pass: last.pass, detail: last.detail };
}

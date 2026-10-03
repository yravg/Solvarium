// Financial calculation commands (F73: SP-AB-06): PROJSETCOST, PROJSETNPV, PROJSETPAYBACK set the options; PROJCALCIRR, PROJCALCMIRR and
// PROJCALCPAYBACK calculate. They run over the same settings object the Investment analysis dialog edits, so a command and a click give the
// same result. The PRD gives the signatures and the 11 PROJSETCOST keys, not the value domains; the readings below are SchedMate's and are
// stated in the dialog:
//   PROJSETCOST (PERIOD : M|Q|Y, USEDISCOUNT : Y|N, SIMPLE : Y|N, END : Y|N, PF, CODEEVA, TYPEEVA, CALCEVA, DEFPF, CODEMIRR, TYPEMIRR)
//        PERIOD month / quarter / year; USEDISCOUNT N = no discounting (rate 0); SIMPLE Y = simple interest; END Y = at end of period.
//        PF, CODEEVA, TYPEEVA, CALCEVA, DEFPF are the earned-value options: stored and echoed, applied by the earned-value screen, not here.
//        CODEMIRR / TYPEMIRR: the component whose capitalisation rate is the MIRR reinvestment rate (code) and a note (type), stored.
//   PROJSETNPV (code, type)            discount rule of one component: type D = discount at its rate, N = do not discount, C = capitalise
//   PROJSETPAYBACK (code, type, moment) moment Y = first date the cumulative flow reaches zero, N = last date (code / type name the flow, stored)
//   PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ()    print the result with the options in force
import { analyse } from './finance.js';

export const COST_KEYS = ['PERIOD', 'USEDISCOUNT', 'SIMPLE', 'END', 'PF', 'CODEEVA', 'TYPEEVA', 'CALCEVA', 'DEFPF', 'CODEMIRR', 'TYPEMIRR'];
const PERIOD_OF = { M: 'month', Q: 'quarter', Y: 'year' };
const yn = (v) => { const s = String(v).trim().toUpperCase(); return s === 'Y' || s === 'YES' || s === 'TRUE' ? true : s === 'N' || s === 'NO' || s === 'FALSE' ? false : null; };

export const defaultSettings = () => ({ period: 'year', method: 'complex', at: 'end', payback: 'first', useDiscount: true, rules: {}, extra: {} });

/** Split `NAME (args);` statements. */
export function parseCommands(text) {
  const out = [];
  for (const raw of String(text || '').replace(/\/\/[^\n]*/g, '').split(';')) {
    const s = raw.trim(); if (!s) continue;
    const m = /^([A-Za-z_]+)\s*(?:\(([\s\S]*)\))?$/.exec(s);
    if (!m) { out.push({ error: 'cannot read: ' + s }); continue; }
    out.push({ name: m[1].toUpperCase(), args: m[2] == null ? '' : m[2].trim(), raw: s });
  }
  return out;
}
const kv = (args) => { const o = {}; for (const p of args.split(',')) { const i = p.indexOf(':'); if (i > 0) o[p.slice(0, i).trim().toUpperCase()] = p.slice(i + 1).trim(); } return o; };

/**
 * Run a script. settings = defaultSettings() shape; flows(settings) returns the analyse() input components for the current source.
 * Returns { settings, output: [string], errors: [string] }; a failing line is reported and the next one still runs.
 */
export function runCommands(text, settings, getInput) {
  let s = { ...defaultSettings(), ...settings, rules: { ...(settings && settings.rules) }, extra: { ...(settings && settings.extra) } };
  const output = [], errors = [];
  const result = () => analyse({ ...getInput(s), period: s.period, method: s.method, at: s.at, payback: s.payback });
  const opt = () => (s.period + ' · ' + s.method + ' · ' + (s.at === 'end' ? 'end of period' : 'start of period'));
  for (const c of parseCommands(text)) {
    if (c.error) { errors.push(c.error); continue; }
    if (c.name === 'PROJSETCOST') {
      const k = kv(c.args); let bad = false;
      for (const key of Object.keys(k)) if (!COST_KEYS.includes(key)) { errors.push('PROJSETCOST: unknown key ' + key + ' (keys: ' + COST_KEYS.join(', ') + ')'); bad = true; }
      if (bad) continue;
      const next = { ...s, extra: { ...s.extra } };
      if ('PERIOD' in k) { const p = PERIOD_OF[k.PERIOD.toUpperCase()]; if (!p) { errors.push('PROJSETCOST: PERIOD must be M, Q or Y'); continue; } next.period = p; }
      if ('USEDISCOUNT' in k) { const v = yn(k.USEDISCOUNT); if (v == null) { errors.push('PROJSETCOST: USEDISCOUNT must be Y or N'); continue; } next.useDiscount = v; }
      if ('SIMPLE' in k) { const v = yn(k.SIMPLE); if (v == null) { errors.push('PROJSETCOST: SIMPLE must be Y or N'); continue; } next.method = v ? 'simple' : 'complex'; }
      if ('END' in k) { const v = yn(k.END); if (v == null) { errors.push('PROJSETCOST: END must be Y or N'); continue; } next.at = v ? 'end' : 'start'; }
      for (const key of ['PF', 'CODEEVA', 'TYPEEVA', 'CALCEVA', 'DEFPF', 'CODEMIRR', 'TYPEMIRR']) if (key in k) next.extra[key] = k[key];
      s = next; output.push('PROJSETCOST: ' + opt() + (s.useDiscount ? '' : ' · no discounting'));
    } else if (c.name === 'PROJSETNPV') {
      const a = c.args.split(',').map(x => x.trim()); if (a.length < 2 || !a[0]) { errors.push('PROJSETNPV needs (code, type)'); continue; }
      const t = a[1].toUpperCase(); if (!['D', 'N', 'C'].includes(t)) { errors.push('PROJSETNPV: type must be D (discount), N (no discount) or C (capitalise)'); continue; }
      s = { ...s, rules: { ...s.rules, [a[0]]: t } }; output.push('PROJSETNPV: ' + a[0] + ' = ' + (t === 'D' ? 'discounted at its rate' : t === 'N' ? 'not discounted' : 'capitalised'));
    } else if (c.name === 'PROJSETPAYBACK') {
      const a = c.args.split(',').map(x => x.trim());
      const mom = a.length >= 3 ? a[2].replace(/^moment\s*:\s*/i, '') : a[a.length - 1];
      const v = yn(mom); if (v == null) { errors.push('PROJSETPAYBACK needs (code, type, moment : Y|N)'); continue; }
      s = { ...s, payback: v ? 'first' : 'last', extra: { ...s.extra, PAYBACK_CODE: a[0] || '', PAYBACK_TYPE: a[1] || '' } }; output.push('PROJSETPAYBACK: ' + (v ? 'first' : 'last') + ' date the cumulative flow reaches zero');
    } else if (c.name === 'PROJCALCIRR' || c.name === 'PROJCALCMIRR' || c.name === 'PROJCALCPAYBACK' || c.name === 'PROJCALCNPV') {
      let r; try { r = result(); } catch (e) { errors.push(c.name + ': ' + e.message); continue; }
      if (c.name === 'PROJCALCIRR') output.push('IRR = ' + (r.irr == null ? 'not defined' : r.irr.toFixed(2) + ' %') + '  (' + opt() + ')');
      else if (c.name === 'PROJCALCMIRR') output.push('MIRR = ' + (r.mirr == null ? 'not defined' : r.mirr.toFixed(2) + ' %') + '  (finance ' + r.financeRate + ' %, reinvest ' + r.reinvestRate + ' %)');
      else if (c.name === 'PROJCALCNPV') output.push('NPV = ' + r.npv.toFixed(2) + '  (' + opt() + ')');
      else output.push('Payback = ' + (r.payback == null ? 'not reached' : r.payback.toFixed(2) + ' periods') + '  (' + r.paybackText + ')');
    } else errors.push('unknown command ' + c.name);
  }
  return { settings: s, output, errors };
}

/** The commands that reproduce the options in force (the "Copy commands" box). */
export function commandsFor(settings, components = []) {
  const s = { ...defaultSettings(), ...settings }, L = { month: 'M', quarter: 'Q', year: 'Y' };
  const lines = ['PROJSETCOST (PERIOD : ' + L[s.period] + ', USEDISCOUNT : ' + (s.useDiscount ? 'Y' : 'N') + ', SIMPLE : ' + (s.method === 'simple' ? 'Y' : 'N') + ', END : ' + (s.at === 'end' ? 'Y' : 'N') + ');'];
  // components: codes, or { code, capitalise }; a capitalised component is C, else D, unless a rule was set
  for (const c of components) { const code = typeof c === 'string' ? c : c.code; lines.push('PROJSETNPV (' + code + ', ' + ((s.rules && s.rules[code]) || (c && c.capitalise ? 'C' : 'D')) + ');'); }
  lines.push('PROJSETPAYBACK (' + ((s.extra && s.extra.PAYBACK_CODE) || '*') + ', ' + ((s.extra && s.extra.PAYBACK_TYPE) || 'P') + ', moment : ' + (s.payback === 'first' ? 'Y' : 'N') + ');');
  lines.push('PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ();');
  return lines.join('\n');
}

/** Apply the settings' discount switches to the component list before analyse(): USEDISCOUNT N -> rate 0; rule N -> rate 0; rule C -> capitalised; rule D -> discounted. */
export function applyRules(components, s) {
  return components.map(c => {
    const r = s.rules && (s.rules[c.code] || s.rules[c.name]), x = { ...c };
    if (!s.useDiscount || r === 'N') x.rate = 0;
    if (r === 'C') x.capitalise = true; else if (r === 'D') x.capitalise = false;
    return x;
  });
}

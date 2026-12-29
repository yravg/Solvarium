const MAX_TERM_CHARS = 200000; // Contract: docs/architecture/home-opendesign-cores.md#homeclijs

const FG_MAP = {
  30: 't-fg-muted',
  31: 't-fg-bad',
  32: 't-fg-ok',
  33: 't-fg-warn',
  34: 't-fg-accent',
  35: 't-fg-purple',
  36: 't-fg-cyan',
  37: 't-fg-text',
  90: 't-fg-muted',
  91: 't-fg-bad',
  92: 't-fg-ok',
  93: 't-fg-warn',
  94: 't-fg-accent',
  95: 't-fg-purple',
  96: 't-fg-cyan',
  97: 't-fg-text',
};

function styleClasses(st?: any) {
  const parts: any[] = [];
  if (st.fg) parts.push(st.fg);
  if (st.bold) parts.push('t-bold');
  if (st.dim) parts.push('t-dim');
  if (st.italic) parts.push('t-italic');
  if (st.underline) parts.push('t-ul');
  return parts.join(' ');
}

function applySgr(st?: any, params?: any) {
  const codes = params === '' ? [0] : params.split(';').map((x?: any) => Number.parseInt(x || '0', 10));
  for (let i = 0; i < codes.length; i += 1) {
    const c = Number.isNaN(codes[i]) ? 0 : codes[i];
    if (c === 0) {
      st.fg = '';
      st.bold = false;
      st.dim = false;
      st.italic = false;
      st.underline = false;
    } else if (c === 1) st.bold = true;
    else if (c === 2) st.dim = true;
    else if (c === 3) st.italic = true;
    else if (c === 4) st.underline = true;
    else if (c === 22) { st.bold = false; st.dim = false; }
    else if (c === 23) st.italic = false;
    else if (c === 24) st.underline = false;
    else if (c === 39) st.fg = '';
    else if ((FG_MAP as Record<string, any>)[c]) st.fg = (FG_MAP as Record<string, any>)[c];
    else if (c === 38 || c === 48) {
      if (codes[i + 1] === 5) i += 2;
      else if (codes[i + 1] === 2) i += 4;
    }
  }
}

function cellsToSpans(cells?: any) {
  if (!cells.length) return [{ text: '', cls: '' }];
  const spans: any[] = [];
  let curCls = cells[0].cls;
  let curText = cells[0].ch;
  for (let i = 1; i < cells.length; i += 1) {
    if (cells[i].cls === curCls) {
      curText += cells[i].ch;
    } else {
      spans.push({ text: curText, cls: curCls });
      curCls = cells[i].cls;
      curText = cells[i].ch;
    }
  }
  spans.push({ text: curText, cls: curCls });
  return spans;
}

function makeScreen(rows?: any, cols?: any) {
  return {
    rows: Math.max(5, rows || 30),
    cols: Math.max(20, cols || 110),
    grid: [[]],
    scrollback: [],
    r: 0,
    c: 0,
    savedR: 0,
    savedC: 0,
  };
}

function ensureRow(scr?: any, r?: any) {
  while (scr.grid.length <= r) scr.grid.push([]);
}

function newlineScreen(scr?: any, altActive?: any) {
  scr.r += 1;
  scr.c = 0;
  if (!altActive && scr.r >= scr.rows) {
    const top = scr.grid.shift() || [];
    scr.scrollback.push(top);
    if (scr.scrollback.length > 2000) scr.scrollback.shift();
    scr.r = scr.rows - 1;
  }
  ensureRow(scr, scr.r);
}

export function parseAnsi(raw?: any, opts: any = {}) {
  const s = String(raw || '');
  if (!s) return [];
  const rows = Math.max(5, Number(opts.rows) || 30);
  const cols = Math.max(20, Number(opts.cols) || 110);
  const mainScr = makeScreen(rows, cols);
  let altScr: any = null;
  let scr = mainScr;
  const st = { fg: '', bold: false, dim: false, italic: false, underline: false };

  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\u001b') {
      const next = s[i + 1];
      if (next === '[') {
        let j = i + 2;
        while (j < s.length && (s.charCodeAt(j) < 0x40 || s.charCodeAt(j) > 0x7e)) j += 1;
        if (j < s.length) {
          const finalCh = s[j];
          const params = s.slice(i + 2, j);
          const isPriv = params.startsWith('?');
          const cleanParams = params.replace(/^[?>=]/, '');
          const parts = cleanParams ? cleanParams.split(';') : [];
          const n1 = Number.parseInt(parts[0] || '', 10);
          const count = Number.isNaN(n1) || n1 < 1 ? 1 : n1;

          if (isPriv && (finalCh === 'h' || finalCh === 'l')) {
            if (parts.some((p?: any) => p === '1049' || p === '1047' || p === '47')) {
              if (finalCh === 'h') {
                altScr = makeScreen(rows, cols);
                scr = altScr;
              } else {
                altScr = null;
                scr = mainScr;
              }
            }
          } else if (finalCh === 'm') {
            applySgr(st, cleanParams);
          } else if (finalCh === 'A') {
            scr.r = Math.max(0, scr.r - count);
            ensureRow(scr, scr.r);
          } else if (finalCh === 'B') {
            scr.r = Math.min(scr.rows - 1, scr.r + count);
            ensureRow(scr, scr.r);
          } else if (finalCh === 'E') {
            scr.r = Math.min(scr.rows - 1, scr.r + count);
            scr.c = 0;
            ensureRow(scr, scr.r);
          } else if (finalCh === 'F') {
            scr.r = Math.max(0, scr.r - count);
            scr.c = 0;
            ensureRow(scr, scr.r);
          } else if (finalCh === 'C') {
            scr.c = Math.min(scr.cols - 1, scr.c + count);
          } else if (finalCh === 'D') {
            scr.c = Math.max(0, scr.c - count);
          } else if (finalCh === 'G' || finalCh === '`') {
            scr.c = Math.max(0, Math.min(scr.cols - 1, count - 1));
          } else if (finalCh === 'H' || finalCh === 'f') {
            const row = Number.parseInt(parts[0] || '1', 10);
            const col = Number.parseInt(parts[1] || '1', 10);
            scr.r = Math.max(0, Math.min(scr.rows - 1, (Number.isNaN(row) ? 1 : row) - 1));
            scr.c = Math.max(0, Math.min(scr.cols - 1, (Number.isNaN(col) ? 1 : col) - 1));
            ensureRow(scr, scr.r);
          } else if (finalCh === 'K') {
            ensureRow(scr, scr.r);
            const line: any[] = scr.grid[scr.r];
            if (cleanParams === '2') {
              scr.grid[scr.r] = [];
            } else if (cleanParams === '1') {
              for (let k = 0; k <= scr.c && k < line.length; k += 1) line[k] = { ch: ' ', cls: '' };
            } else {
              line.length = Math.min(line.length, scr.c);
            }
          } else if (finalCh === 'J') {
            if (cleanParams === '2' || cleanParams === '3') {
              scr.grid = [[]];
              if (cleanParams === '3') scr.scrollback = [];
              scr.r = 0;
              scr.c = 0;
            } else if (cleanParams === '' || cleanParams === '0') {
              ensureRow(scr, scr.r);
              scr.grid[scr.r].length = Math.min(scr.grid[scr.r].length, scr.c);
              scr.grid.length = scr.r + 1;
            }
          } else if (finalCh === 's') {
            scr.savedR = scr.r;
            scr.savedC = scr.c;
          } else if (finalCh === 'u') {
            scr.r = scr.savedR;
            scr.c = scr.savedC;
            ensureRow(scr, scr.r);
          }
          i = j + 1;
          continue;
        }
        i = j;
        continue;
      }
      if (next === ']') {
        let j = i + 2;
        while (j < s.length) {
          if (s[j] === '\u0007') { j += 1; break; }
          if (s[j] === '\u001b' && s[j + 1] === '\\') { j += 2; break; }
          j += 1;
        }
        i = j;
        continue;
      }
      if (next === '(' || next === ')' || next === '*' || next === '+') {
        i += 3;
        continue;
      }
      i += 2;
      continue;
    }
    if (ch === '\r') {
      if (s[i + 1] === '\n') {
        newlineScreen(scr, !!altScr);
        i += 2;
      } else {
        scr.c = 0;
        i += 1;
      }
      continue;
    }
    if (ch === '\n') {
      newlineScreen(scr, !!altScr);
      i += 1;
      continue;
    }
    if (ch === '\b') {
      if (scr.c > 0) scr.c -= 1;
      i += 1;
      continue;
    }
    if (ch === '\u0007') {
      i += 1;
      continue;
    }
    ensureRow(scr, scr.r);
    const line: any[] = scr.grid[scr.r];
    const cls = styleClasses(st);
    if (scr.c < line.length) {
      line[scr.c] = { ch, cls };
    } else {
      while (line.length < scr.c) line.push({ ch: ' ', cls: '' });
      line.push({ ch, cls });
    }
    scr.c += 1;
    i += 1;
  }

  let end = scr.grid.length;
  while (end > 1 && (!scr.grid[end - 1] || scr.grid[end - 1].length === 0)) end -= 1;
  const allRows = altScr ? scr.grid.slice(0, end) : [...scr.scrollback, ...scr.grid.slice(0, end)];
  return allRows.map((cells?: any) => ({ spans: cellsToSpans(cells) }));
}

export function cliProviderId(cliId?: any) {
  const id = String(cliId || '').trim();
  return id ? 'cli:' + id : '';
}

export function parseCliProviderId(providerId?: any) {
  const s = String(providerId || '').trim();
  return s.startsWith('cli:') ? s.slice(4) : '';
}

export function cliAuthBadge(cli?: any) {
  if (!cli || !cli.installed) return { tone: 'mute', key: 'ws.home.od.cli_not_installed' };
  if (cli.auth === 'ok') return { tone: 'ok', key: 'ws.home.od.cli_signed_in' };
  if (cli.auth === 'required') return { tone: 'warn', key: 'ws.home.od.cli_sign_in' };
  return { tone: 'ok', key: 'ws.home.od.cli_installed' };
}

export function buildEngineMenu(providers?: any, clis?: any, activeCli?: any) {
  const runner = String((activeCli && activeCli.runner) || 'claude');
  const apiProviders = (Array.isArray(providers) ? providers : [])
    .filter((p?: any) => p && p.available)
    .map((p?: any) => ({ id: p.id, label: p.label || p.id, modelShort: p.model_short || p.id, kind: 'api', available: true }));
  const localClis = (Array.isArray(clis) ? clis : []).filter((c?: any) => c && c.id).map((c?: any) => ({
    id: c.id,
    providerId: cliProviderId(c.id),
    name: c.name || c.id,
    installed: !!c.installed,
    version: c.version || '',
    auth: c.auth || 'n/a',
    model: c.model || '',
    models: Array.isArray(c.models) ? c.models : [],
    installHint: c.install_hint || '',
    isRunner: c.id === runner,
    badge: cliAuthBadge(c),
    canChat: !!c.installed,
    canTerminal: !!c.installed,
  }));
  localClis.sort((a?: any, b?: any) => (a.isRunner !== b.isRunner ? (a.isRunner ? -1 : 1) : a.installed !== b.installed ? (a.installed ? -1 : 1) : 0));
  return { localClis, apiProviders, installedCount: localClis.filter((c?: any) => c.installed).length, runner };
}

export function resolveCurrentEngine(currentProvider?: any, providers?: any, clis?: any) {
  const list = Array.isArray(clis) ? clis : [];
  const cliId = parseCliProviderId(currentProvider);
  if (cliId) {
    const hit = list.find((c?: any) => c && c.id === cliId);
    if (hit) return { kind: 'cli', id: cliProviderId(hit.id), cliId: hit.id, short: (hit.name || hit.id) + ' CLI', ready: !!hit.installed };
  }
  const usable = (Array.isArray(providers) ? providers : []).filter((p?: any) => p && p.available);
  const api = usable.find((p?: any) => p.id === currentProvider) || usable[0];
  if (api) return { kind: 'api', id: api.id, cliId: '', short: api.model_short || api.id, ready: true };
  const installed = list.find((c?: any) => c && c.installed);
  if (installed) return { kind: 'cli', id: cliProviderId(installed.id), cliId: installed.id, short: (installed.name || installed.id) + ' CLI', ready: true };
  return { kind: 'rules', id: 'skedy', cliId: '', short: 'Skedy · Rules', ready: true };
}

export function slashCommandsFor(cliId?: any, scheduleLabel?: any) {
  const sched = String(scheduleLabel || '').trim();
  const chips = [
    { id: 'help', label: '/help', send: '/help\r', titleKey: 'ws.home.od.slash_help' },
    { id: 'status', label: '/status', send: '/status\r', titleKey: 'ws.home.od.slash_status' },
    { id: 'clear', label: '/clear', send: '/clear\r', titleKey: 'ws.home.od.slash_clear' },
    { id: 'ctrlc', label: 'Ctrl+C', send: '\u0003', titleKey: 'ws.home.od.slash_ctrlc' },
  ];
  if (cliId === 'claude') {
    chips.splice(1, 0,
      { id: 'model', label: '/model', send: '/model\r', titleKey: 'ws.home.od.slash_model' },
      { id: 'compact', label: '/compact', send: '/compact\r', titleKey: 'ws.home.od.slash_compact' });
  } else if (cliId === 'codex' || cliId === 'gemini' || cliId === 'opencode') {
    chips.splice(1, 0, { id: 'model', label: '/model', send: '/model\r', titleKey: 'ws.home.od.slash_model' });
  }
  const on = sched ? ' of the schedule ' + sched : ' of the open schedule';
  chips.push(
    { id: 'health', label: '/health', send: 'Run the solv.* health checks (strict DCMA 14)' + on + ' and list every failing check\r', titleKey: 'ws.home.od.slash_health' },
    { id: 'critical', label: '/critical', send: 'Use solv.* to list the critical path' + on + ' with float and the driving links\r', titleKey: 'ws.home.od.slash_critical' },
    { id: 'inspect', label: sched ? 'Inspect ' + sched : 'Inspect folder', send: (sched ? 'Summarize the schedule ' + sched + ': dates, critical path, open risks' : 'List the schedule files in this working folder and summarize what is here') + '\r', titleKey: 'ws.home.od.slash_inspect' });
  return chips;
}

export function mergeTermBuffer(prev?: any, chunk?: any, maxChars = MAX_TERM_CHARS) {
  const next = String(prev || '') + String(chunk || '');
  return next.length <= maxChars ? next : next.slice(next.length - maxChars);
}

export function stripAnsiPlain(raw?: any) {
  return parseAnsi(raw).map((line?: any) => line.spans.map((sp?: any) => sp.text).join('')).join('\n').trim();
}

export function formatTermSelectionForChat(cliName?: any, cwd?: any, output?: any, maxChars = 6000) {
  const clean = stripAnsiPlain(output);
  if (!clean) return '';
  const tail = clean.length > maxChars ? '…\n' + clean.slice(clean.length - maxChars) : clean;
  const head = 'From ' + (cliName || 'CLI') + ' terminal' + (cwd ? ' (' + cwd + ')' : '') + ':';
  return head + '\n\n```text\n' + tail + '\n```\n\nPlease review and summarize the key findings above.';
}

export function cliStudioVisible(probeStatus?: any) {
  return Number(probeStatus) === 200;
}

export function cliPickRows(clis?: any, options?: any, value?: any, preset: any = {}) {
  const opts = Array.isArray(options) ? options : [];
  return (Array.isArray(clis) ? clis : []).filter((c?: any) => c && c.id).map((c?: any) => {
    const provider = preset[c.id] || '', opt = opts.find((o?: any) => o && o.id === provider), ready = !!(c.installed && opt && opt.ok);
    const badge = !c.installed ? { tone: 'mute', key: 'ws.home.od.cli_not_installed' } : ready ? { tone: 'ok', key: 'ws.home.od.cli_signed_in' } : { tone: 'warn', key: 'ws.home.od.cli_sign_in' };
    return { id: c.id, name: c.name || c.id, installed: !!c.installed, provider, ready, active: !!provider && value === provider, badge };
  }).sort((a?: any, b?: any) => (a.installed !== b.installed ? (a.installed ? -1 : 1) : 0));
}


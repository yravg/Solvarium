// F127 Extract (XLG-105..117; boards 47, 48, 49): read a field report in place. PDFcraft (text layer, signature integrity, comments; a
// scan sends its values to Review), GridCraft (vessel DPR templates and coded tables, totals recomputed) and WordCraft (MOM items, actions,
// tracked changes). Each file is checked for size first; only values are kept (ext F126 extracts), never the file. Findings go to F126 Review.
import React, { useState } from 'react';
import type { ChangeEvent } from 'react';
import { useAppRev } from './c08kit.tsx';
import { ROOT, muted, Table, FilePick, Err, Note } from './fieldkit.tsx';
import { readField, addFindings, fieldData, twinsOf } from '../logic/fieldView.ts';
import { sizeProblem } from '../../io/uploadGuard.js';
import { hostPick } from '../logic/hostView.ts';
import { addStrings } from '../../i18n/index.js';
import gridcraft from '../../i18n/ws/gridcraft.json' with { type: 'json' };
addStrings(gridcraft);

// the add-in's Extract menu picks one extractor (props.cmd); standalone the picker takes all three
const ACCEPT: Record<string, string> = { pdf: '.pdf', excel: '.xlsx,.xlsm', word: '.docx' };

interface FieldExtract {
  name: string;
  kind?: string;
  vessel?: string;
  findings: number;
  summary: Array<[string, string]>;
  [key: string]: unknown;
}

interface FieldStoreData {
  findings: unknown[];
  extracts: FieldExtract[];
  [key: string]: unknown;
}

export interface F127WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    setExt: (id: string, next: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    open: (id: string, props?: Record<string, unknown>) => void;
    [key: string]: unknown;
  };
  props?: { cmd?: string };
}

export default function F127Window({ api, props }: F127WindowProps) {
  const t = api.t;
  useAppRev(api);
  const [vessel, setVessel] = useState<string>('');
  const [err, setErr] = useState<string>('');
  const [msg, setMsg] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [sel, setSel] = useState<number>(0);
  const data = fieldData(api) as FieldStoreData;
  const extracts = data.extracts;
  const take = async (files: FileList | File[]) => {
    setErr(''); setMsg(''); setBusy(true);
    let next: FieldStoreData = data;
    let n = 0;
    const bad: string[] = [];
    const list = Array.from(files);
    const twins = twinsOf(list.map((f) => f.name)) as Map<string, unknown>;
    for (const f of list) {
      const big = sizeProblem(f.size);
      if (big) { bad.push(f.name + ': ' + big); continue; }
      try {
        const x = await (readField as (name: string, buf: ArrayBuffer, opts: Record<string, unknown>) => Promise<unknown>)(f.name, await f.arrayBuffer(), { vessel: vessel.trim(), twin: twins.get(f.name) }) as {
          name: string;
          findings: unknown[];
          warnings: string[];
          summary: Array<[string, string]>;
          [key: string]: unknown;
        };
        bad.push(...x.warnings);
        const { findings, warnings: _warnings, ...keep } = x;
        next = {
          ...next,
          findings: addFindings(next.findings, x),
          extracts: [...next.extracts.filter((e) => e.name !== x.name), { ...keep, findings: findings.length } as FieldExtract],
        };
        n++;
      } catch (e) { bad.push(e instanceof Error ? e.message : String(e)); }
    }
    setBusy(false);
    if (n) {
      const r = api.setExt('F126', next, t('ws.xlgfield.extract_label', { n }));
      if (r && r.ok === false) { setErr(r.error || t('ws.xlgfield.refused')); return; }
      setMsg(t('ws.xlgfield.extracted', { n, f: next.findings.length - data.findings.length }));
      setSel(next.extracts.length - 1);
    }
    if (bad.length) setErr(bad.join('\n'));
  };
  const x = extracts[sel] || null;
  return (
    <div className="c4" data-testid="f127" data-help="F127" style={{ ...ROOT, gridTemplateRows: 'auto auto 1fr' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <label style={{ fontSize: 11 }}>{t('ws.xlgfield.vessel')} <input value={vessel} onChange={(e: ChangeEvent<HTMLInputElement>) => setVessel(e.target.value)} data-testid="f127-vessel" title={t('ws.xlgfield.vessel_tip')} style={{ width: 140 }} /></label>
        <FilePick multiple accept={hostPick(props, ACCEPT) || '.pdf,.xlsx,.xlsm,.docx'} label={t('ws.xlgfield.pick_files')} title={t('ws.xlgfield.pick_files_tip')} onFiles={take} testid="f127-files" />
        <FilePick accept=".xlsx,.xlsm" label={t('ws.gridcraft.from_extract')} title={t('ws.gridcraft.from_extract_tip')} testid="f127-gridcraft"
          onFiles={async (fs) => { const f = fs[0]; const big = sizeProblem(f.size); if (big) { setErr(f.name + ': ' + big); return; } api.open('F182', { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), token: Date.now() }); }} />
        {busy ? <span role="status" style={muted}>{t('ws.xlgfield.reading')}</span> : null}
        <span style={muted}>{t('ws.xlgfield.extract_note')}</span>
      </div>
      <div><Err msg={err} testid="f127-error" /><Note msg={msg} testid="f127-msg" /></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10, minHeight: 0, overflow: 'auto' }}>
        <Table testid="f127-list" cols={[['name', t('ws.xlgfield.file')], ['kind', t('ws.xlgfield.kind')], ['vessel', t('ws.xlgfield.vessel')], ['findings', t('ws.xlgfield.findings')]]}
          rows={extracts} sel={sel} onRow={(_r, i) => setSel(i)} empty={t('ws.xlgfield.extract_empty')} />
        {x ? <Table testid="f127-summary" caption={x.name} cols={[['0', t('ws.xlgfield.field')], ['1', t('ws.xlgfield.value')]]} rows={x.summary.map(([a, b]) => ({ 0: a, 1: b }))} empty="" /> : <span />}
      </div>
    </div>
  );
}

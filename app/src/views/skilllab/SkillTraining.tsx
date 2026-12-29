// Skill Lab › Training agent and Memory (board CH17, rows CHS-320..325). Training runs the plan in this browser on the rule path: it reads
// chats only after the person says yes, runs the eval of the draft against Production, and records the run with its cost. It never
// promotes and never edits the schedule (decision 2026-11-07). Memory lists what the agent learned, with forget, export and a retention.
import React, { useMemo, useState } from 'react';
import { Card, Row, Pill, Btn, Toggle, Select, Table, Step, Empty, Banner, fmtTime, lsStore } from './kit.tsx';
import type { LabApi, LabDoc, LabUpdater } from './state.ts';
import { useT, demoProject } from './state.ts';
import { allSkills, latestEval, recordEval, recordRun, setSetting, memoryRows, retentionCutoff } from '../../agent/skillLab.ts';
import { runSkillEval } from '../../agent/skillEval.ts';
import { createLessons } from '../../agent/brain.ts';
import { exportMemory, memoryStats, forgetMemory, forgetAllMemory, pruneMemory } from '../../agent/memory/index.ts';

interface LessonEntry {
  id: string;
  kind?: string;
  request?: string;
  impact?: string;
  when?: number;
}

interface SkillSummary {
  id: string;
  name: string;
  draft: number | null;
  production: number | null;
  cases: unknown[];
}

interface SkillEvalRun {
  pass: number;
  total: number;
  [k: string]: unknown;
}

interface MemoryRow {
  id: string;
  q?: string;
  summary?: string;
  op?: string;
  outcome: string;
  at?: number;
}

const lessonsList = (): LessonEntry[] => {
  try {
    const s = lsStore();
    return s ? (createLessons(s).list() as LessonEntry[]).filter(l => l.kind !== 'analysis' && l.request) : [];
  } catch { return []; }
};

export interface TrainingTabProps {
  api?: LabApi | null;
  doc: LabDoc;
  update: LabUpdater;
}

export function TrainingTab({ api, doc, update }: TrainingTabProps) {
  const t = useT(api, 'skilllab');
  const skills = allSkills(doc) as SkillSummary[];
  const [id, setId] = useState<string>((skills.find(s => s.cases.length) || skills[0]).id);
  const [stage, setStage] = useState<number>(0);
  const [busy, setBusy] = useState<boolean>(false);
  const skill = skills.find(s => s.id === id) || skills[0];
  const S = doc.settings;
  const lessons = useMemo(lessonsList, []);
  const bN = skill.draft != null ? skill.draft : skill.production, aN = skill.draft != null ? skill.production : null;
  const start = async () => {
    setBusy(true); setStage(1);
    const p = demoProject(), at = Date.now();
    setStage(2);
    let b: SkillEvalRun | null = null, a: SkillEvalRun | null = null;
    if (skill.cases.length) {
      setStage(3);
      b = await runSkillEval(skill, bN, p, { at }) as SkillEvalRun;
      a = aN != null ? await runSkillEval(skill, aN, p, { at: at + 1 }) as SkillEvalRun : null;
    }
    update(d => {
      let x = d;
      if (b) x = recordEval(x, skill.id, b) as LabDoc;
      if (a) x = recordEval(x, skill.id, a) as LabDoc;
      return recordRun(x, { id: 'r' + at.toString(36), at, skill: skill.id, name: skill.name, version: bN, examples: S.useChats ? lessons.length : 0,
        pass: b ? b.pass : null, total: b ? b.total : null, credits: 0 }) as LabDoc;
    });
    setStage(4); setBusy(false);
  };
  const st = (n: number) => (stage > n || (stage === 4 && n === 4) ? <Pill k="ok">{t('done')}</Pill> : stage === n && busy ? <Pill k="acc">{t('running')}</Pill> : <Pill>{t('queued')}</Pill>);
  const last = (skill.draft != null ? latestEval(skill, skill.draft) : latestEval(skill, skill.production)) as SkillEvalRun | null;
  return (
    <div data-testid="skilllab-training">
      <div className="lq-bar"><Select value={skill.id} onChange={(v) => { setId(v); setStage(0); }} options={skills.map(s => [s.id, s.name] as const)} label={t('skill')} width={240} /></div>
      <Card title={t('plan')} desc={t('plan_d')} right={<Btn k="pri" onClick={start} disabled={busy} testid="skilllab-train">{t('start_training')}</Btn>}>
        <Step n={1} title={t('p_collect')} detail={S.useChats ? t('p_collect_d', { n: lessons.length }) : t('p_collect_off')} right={S.useChats ? st(1) : <Pill k="warn">{t('waiting_ok')}</Pill>} />
        <Step n={2} title={t('p_lessons')} detail={t('p_lessons_d', { n: S.useChats ? lessons.length : 0 })} right={st(2)} />
        <Step n={3} title={t('p_eval')} detail={skill.cases.length ? t('p_eval_d', { n: skill.cases.length, b: bN, a: aN != null ? aN : '-' }) : t('needs_cases')} right={skill.cases.length ? st(3) : <Pill k="warn">{t('st_needs-eval')}</Pill>} />
        <Step n={4} title={t('p_report')} detail={stage === 4 && last ? t('p_report_done', { pass: last.pass, n: last.total }) : t('p_report_d')} right={st(4)} />
      </Card>
      <Card title={t('train_settings')}>
        <Row title={t('apply_after')} desc={t('apply_after_d')}><Pill k="ok">{t('manual_only')}</Pill></Row>
        <Row title={t('use_chats')} desc={t('use_chats_d')}><Toggle on={S.useChats} onChange={(v) => update(d => setSetting(d, 'useChats', v) as LabDoc)} label={t('use_chats')} testid="skilllab-use-chats" /></Row>
        <Row title={t('share_org')} desc={t('share_org_d')}><Toggle on={S.shareOrg} onChange={(v) => update(d => setSetting(d, 'shareOrg', v) as LabDoc)} label={t('share_org')} /></Row>
      </Card>
      <Card title={t('lessons')} desc={t('lessons_d', { n: lessons.length })}>
        {lessons.length ? <Table label={t('lessons')} heads={[t('h_lesson'), t('h_source'), t('h_impact'), t('h_when')]} widths={[330, 150, 140, 120]}
          rows={lessons.slice(-20).reverse().map(l => ({ key: l.id, cells: [l.request, t('src_accepted'), l.impact || '-', fmtTime(l.when)] }))} /> : <Empty>{t('no_lessons')}</Empty>}
      </Card>
      <Card title={t('runs')}>
        {doc.runs.length ? <Table label={t('runs')} heads={[t('h_run'), t('h_started'), t('h_what'), t('h_result'), t('h_cost')]} widths={[70, 140, 280, 110, 100]}
          rows={[...doc.runs].reverse().slice(0, 12).map((r, i) => ({ key: r.id, cells: ['#' + (doc.runs.length - i), fmtTime(r.at), t('run_what', { name: r.name, v: r.version }),
            r.total ? <Pill key="r" k={r.pass === r.total ? 'ok' : 'warn'}>{r.pass} / {r.total}</Pill> : '-', t('credits', { n: r.credits })] }))} /> : <Empty>{t('no_runs')}</Empty>}
      </Card>
    </div>
  );
}

export interface MemoryTabProps {
  api?: LabApi | null;
  doc: LabDoc;
  update: LabUpdater;
}

export function MemoryTab({ api, doc, update }: MemoryTabProps) {
  const t = useT(api, 'skilllab');
  const [rev, setRev] = useState<number>(0);
  const [confirm, setConfirm] = useState<boolean>(false);
  const [note, setNote] = useState<string>('');
  const stats = useMemo<{ learned: number; cap: number }>(() => { try { return memoryStats() as { learned: number; cap: number }; } catch { return { learned: 0, cap: 5000 }; } }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo<MemoryRow[]>(() => { try { return memoryRows(exportMemory()) as MemoryRow[]; } catch { return []; } }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = doc.settings.retentionMonths;
  const session = (api && api.app && api.app.state && api.app.state.agent && api.app.state.agent.msgs) || [];
  const bump = () => setRev(r => r + 1);
  const exportFile = () => {
    try {
      const url = URL.createObjectURL(new Blob([exportMemory()], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = 'solvarium-agent-memory.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setNote(t('export_failed')); }
  };
  return (
    <div data-testid="skilllab-memory">
      <Card title={t('scopes')} testid="skilllab-scopes">
        <Table label={t('scopes')} heads={[t('h_scope'), t('h_holds'), t('h_items'), t('h_kept')]} widths={[230, 300, 80, 170]} num={[2]}
          rows={[
            { key: 's', cells: [t('scope_session'), t('scope_session_d'), session.length, t('kept_chat')] },
            { key: 'p', cells: [t('scope_learned'), t('scope_learned_d'), stats.learned, t('kept_months', { n: months })] },
            { key: 'o', cells: [t('scope_org'), t('scope_org_d'), '-', <Pill key="o">{t('not_yet')}</Pill>] },
          ]} />
      </Card>
      <Card title={t('learned')} desc={t('learned_d', { n: stats.learned, cap: stats.cap })} testid="skilllab-learned">
        {rows.length ? <Table label={t('learned')} heads={[t('h_memory'), t('h_edit'), t('h_outcome'), t('h_when'), '']} widths={[260, 170, 90, 110, 80]}
          rows={rows.slice(0, 50).map(r => ({ key: r.id, cells: [r.q || '-', r.summary || r.op, t('out_' + r.outcome), r.at ? fmtTime(r.at) : '-',
            <Btn key="f" k="sm" onClick={() => { forgetMemory([r.id]); bump(); }} label={t('forget_named', { q: r.q })}>{t('forget')}</Btn>] }))} /> : <Empty>{t('no_memory')}</Empty>}
      </Card>
      <Card title={t('retention')}>
        <Row title={t('keep_memory')} desc={t('keep_memory_d')}>
          <Select value={String(months)} onChange={(v) => update(d => setSetting(d, 'retentionMonths', Number(v)) as LabDoc)} options={[3, 6, 12, 24, 36].map(n => [String(n), t('n_months', { n })] as const)} label={t('keep_memory')} width={150} />
          <Btn onClick={() => { const n = pruneMemory(retentionCutoff(months)); setNote(t('pruned', { n })); bump(); }} testid="skilllab-prune">{t('apply_now')}</Btn>
        </Row>
        <Row title={t('forget_all')} desc={t('forget_all_d')}><Btn onClick={exportFile}>{t('export')}</Btn><Btn k="bad" onClick={() => setConfirm(true)}>{t('forget_all')}</Btn></Row>
        {confirm ? <div className="lq-confirm" role="alertdialog" aria-label={t('forget_all_q')}>{t('forget_all_q')}<span className="lq-sp" />
          <Btn k="sm bad" onClick={() => { const n = forgetAllMemory(); setNote(t('pruned', { n })); setConfirm(false); bump(); }}>{t('forget_all')}</Btn><Btn k="sm" onClick={() => setConfirm(false)}>{t('cancel')}</Btn></div> : null}
      </Card>
      {note ? <Banner k="info">{note}</Banner> : null}
    </div>
  );
}

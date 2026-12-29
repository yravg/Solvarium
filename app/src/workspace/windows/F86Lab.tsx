// S27 Skill lab (tab of F86): idea cards and the four steps Describe, Map, Test, Deploy. The skill goes to the Library's pending list: a person approves it before it is live.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { Btn as RawBtn, Chip as RawChip, Sec as RawSec } from './c04kit.tsx';
import * as K from '../logic/skills.js';
import { IDEAS, mapWorkflow, configOf, CHECK_CODE, sectionsOf } from '../logic/boardsSkills.ts';
import { runSkill } from '../logic/skillSandbox.js';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as JsxComp;
const Chip = RawChip as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;

interface MappedStep {
  text: string;
  rule?: unknown;
}

interface SkillFinding {
  text: string;
}

interface SkillRunResult {
  ok: boolean;
  error?: string;
  result?: { findings: SkillFinding[] };
}

export interface F86LabProps {
  api: { t: (key: string, params?: Record<string, unknown>) => string };
  wiki: unknown;
  touch: () => void;
  setMsg: (msg: string) => void;
  project: unknown;
}

const TRIGGERS = K.TRIGGER_KINDS as string[];

export default function F86Lab({ api, wiki, touch, setMsg, project }: F86LabProps) {
  const t = api.t;
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [trigger, setTrigger] = useState('chat');
  const [space, setSpace] = useState('workspace');
  const [expected, setExpected] = useState('');
  const [run, setRun] = useState<SkillRunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const steps = mapWorkflow(text) as MappedStep[];
  const asks = steps.filter((s) => !s.rule);
  const rules = steps.filter((s) => s.rule);
  const start = (k: string) => { setName(t('ws.lab.idea_' + k)); setText(t('ws.lab.text_' + k)); setRun(null); };
  const edit = (v: string) => { setText(v); setRun(null); };
  const test = async () => {
    setBusy(true);
    setRun(null);
    const r = (await runSkill({ code: CHECK_CODE, project, config: configOf(steps), budgetMs: 30000 }).promise) as SkillRunResult;
    setBusy(false);
    setRun(r);
  };
  const found = run && run.ok && run.result ? run.result.findings.length : null;
  const match = found != null && (expected === '' || +expected === found);
  const ready = !!name.trim() && rules.length > 0 && !asks.length && match;
  const deploy = () => {
    try {
      K.createSkill(
        wiki,
        { title: name.trim(), space, code: CHECK_CODE, config: configOf(steps), trigger: { kind: trigger }, sections: sectionsOf(text, steps) },
        { type: 'agent', name: t('ws.lab.title') },
        new Date().toISOString(),
      );
      touch();
      setMsg(t('ws.lab.deployed', { n: name.trim() }));
      setName('');
      setText('');
      setRun(null);
      setExpected('');
    } catch (e: unknown) {
      const msg = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
      setMsg(t('ws.kb.err', { error: String(msg || e) }));
    }
  };

  return (
    <div data-testid="f86-lab" style={{ display: 'grid', gap: 10 }}>
      <Sec title={t('ws.lab.ideas')} testid="f86-lab-ideas">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
          {(IDEAS as string[]).map((k) => (
            <button key={k} type="button" className="c4-sec" onClick={() => start(k)} data-testid={'f86-idea-' + k} style={{ textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit', color: 'inherit' }}>
              <b>{t('ws.lab.idea_' + k)}</b>
              <div className="c4-muted">{t('ws.lab.text_' + k)}</div>
            </button>
          ))}
        </div>
      </Sec>
      <Sec title={t('ws.lab.s1')} testid="f86-lab-describe">
        <label className="c4-field" style={{ display: 'block' }}>{t('ws.lab.name')} <input type="text" value={name} onChange={(e) => setName(e.target.value)} style={{ display: 'block', width: '100%' }} data-testid="f86-lab-name" /></label>
        <label className="c4-field" style={{ display: 'block', marginTop: 6 }}>{t('ws.lab.workflow')} <textarea value={text} onChange={(e) => edit(e.target.value)} rows={3} style={{ display: 'block', width: '100%' }} data-testid="f86-lab-text" /></label>
        <label className="c4-field">{t('ws.lab.trigger')} <select value={trigger} onChange={(e) => setTrigger(e.target.value)} data-testid="f86-lab-trigger">{TRIGGERS.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
      </Sec>
      <Sec title={t('ws.lab.s2')} testid="f86-lab-map">
        {!steps.length ? <div className="c4-muted">{t('ws.lab.map_none')}</div> : null}
        {steps.map((s, i) => (
          <div key={i} className="c4-row" data-testid={'f86-lab-step-' + i}>
            <span>{i + 1}. {s.text}</span><span className="c4-grow" />
            <Chip kind={s.rule ? 'good' : 'warn'}>{s.rule ? t('ws.lab.mapped') : t('ws.lab.ask')}</Chip>
          </div>
        ))}
        {asks.length ? <div className="c4-note" data-testid="f86-lab-asks">{t('ws.lab.asks', { n: asks.length })}</div> : null}
      </Sec>
      <Sec title={t('ws.lab.s3')} testid="f86-lab-test">
        <div className="c4-row" style={{ flexWrap: 'wrap' }}>
          <label className="c4-field">{t('ws.lab.expected')} <input type="number" min={0} value={expected} onChange={(e) => setExpected(e.target.value)} style={{ width: 70 }} data-testid="f86-lab-expected" /></label>
          <Btn onClick={test} disabled={busy || !rules.length} data-testid="f86-lab-run">{t('ws.lab.run')}</Btn>
          {found != null ? <Chip kind={match ? 'good' : 'bad'} testid="f86-lab-found">{t('ws.lab.found', { n: found })}</Chip> : null}
        </div>
        {run && !run.ok ? <div className="c4-note" role="alert" data-testid="f86-lab-error">{run.error}</div> : null}
        {found && run && run.result ? <ul style={{ margin: '4px 0 0 16px' }} data-testid="f86-lab-findings">{run.result.findings.slice(0, 12).map((f, i) => <li key={i}>{f.text}</li>)}</ul> : null}
      </Sec>
      <Sec title={t('ws.lab.s4')} testid="f86-lab-deploy">
        <div className="c4-row" style={{ flexWrap: 'wrap' }}>
          <label className="c4-field">{t('ws.lab.scope')} <select value={space} onChange={(e) => setSpace(e.target.value)} data-testid="f86-lab-scope"><option value="personal">{t('ws.kb.space_personal')}</option><option value="workspace">{t('ws.kb.space_workspace')}</option></select></label>
          <Btn kind="primary" onClick={deploy} disabled={!ready} data-testid="f86-lab-deploy-btn">{t('ws.lab.deploy')}</Btn>
        </div>
        <div className="c4-muted">{t('ws.lab.approval')}</div>
      </Sec>
    </div>
  );
}

// One animated stage per workflow of the Tutorials gallery (F201), data-driven from a manifest entry (tutorials/README.md). Built on the
// stageshow kit (./kit, copied) after its gold ai-chat / ai-cards scenes: the Solvarium Home window, a file dropped into the composer when
// the entry has one, the question typed and sent, Thinking, then the outcome: an answer streaming with its number and sources, a
// proposal card with a Gantt preview and Accept, a draft opening line by line, or a feature window sliding in. The payoff holds and the
// exchange leaves as one. Only entry.stage's strings are real words; the rest is filler. playing=false is the still (the payoff frame),
// and the kit shows that still under reduced motion too.
import React from 'react';
import { Stage, Window, Bar, Text, Collapse, Stream, Check, Button } from './kit/index.ts';
import { G } from '../../workspace/shell/glyphs.jsx';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/tutorials.json' with { type: 'json' };
import './stage.css';

addStrings(strings);
const BRAND = 'Solvarium';
const WIDE = { w: 720, h: 480 }, COMPACT = { w: 358, h: 476 };
const REST = { wide: { x: 760, y: 330 }, compact: { x: 392, y: 300 } }; // the cursor waits past the right edge and comes in from there
const words = (s) => String(s || '').split(' ').length;
const hasNumber = (w) => /\d/.test(w);

const initialOf = () => ({ held: null, over: false, file: false, focus: false, draft: '', sent: false, phase: 'idle', words: 0, body: false, acc: 'idle', pay: false });
const posterOf = (e) => ({ held: null, over: false, file: !!e.stage.file, focus: false, draft: '', sent: true, phase: 'reply', words: words(e.stage.answer), body: true, acc: 'done', pay: true });

// The beats. Every wait is a reading beat; the reset closes the exchange as one and snaps the rest while it is hidden.
const scriptOf = (e) => async (a) => {
  const st = e.stage, n = words(st.answer);
  await a.wait(500);
  if (st.file) {
    a.mark('drop');
    await a.move('composer', { onMove: (at, _f, t) => a.put({ held: at, over: t > 0.7 }) });
    a.put({ held: null, over: false, file: true });
    await a.wait(450);
    await a.click({ at: 'cmp-box', x: 0.8, y: 0.5 });
  } else {
    await a.click({ at: 'cmp-box', x: 0.8, y: 0.5 });
  }
  a.put({ focus: true });
  a.mark('type');
  await a.type('draft', st.question, { interval: 28 });
  await a.wait(300);
  await a.click({ at: 'send', x: 0.6, y: 0.6 });
  a.mark('send');
  a.put({ sent: true, draft: '', focus: false });
  await a.wait(420);
  a.put({ phase: 'thinking' });
  await a.wait(1000);
  a.mark('reply');
  a.put({ phase: 'reply' });
  for (let i = 1; i <= n; i++) { a.put({ words: i }); await a.wait(55); }
  await a.wait(250);
  a.put({ body: true });
  if (e.outcome === 'proposal') {
    await a.wait(1000);
    a.mark('accept');
    await a.click({ at: 'accept', x: 0.8, y: 0.62 });
    a.put({ acc: 'busy' });
    await a.wait(650);
    a.put({ acc: 'done', pay: true });
  } else {
    await a.wait(e.outcome === 'answer' ? 700 : 1300);
    a.put({ pay: true });
  }
  a.mark('payoff');
  await a.wait(2300);
  await a.move(REST[a.layout]);
  a.put({ sent: false, file: false, phase: 'idle', body: false, pay: false });
  await a.wait(750);
  await a.snap({ ...initialOf() });
  await a.wait(300);
};

// The Solvarium chrome: the tab row in the title bar (Home on), the side menu with New chat and the chat list
const Tabs = ({ compact }) => (
  <span className="tut-tabs" aria-hidden="true">
    <span className="tut-tab on"><Bar w={30} h={6} tone={5} /></span>
    {(compact ? [34, 40] : [34, 40, 46, 38, 44]).map((w, i) => <span key={i} className="tut-tab"><Bar w={w} h={6} tone={3} /></span>)}
  </span>
);
const Side = () => (
  <div className="tut-side">
    <span className="tut-new"><G n="plus" s={12} /><Bar w={46} h={6} tone={4} /></span>
    {[78, 64, 88, 56, 70].map((w, i) => <span key={i} className={'tut-chat' + (i === 0 ? ' on' : '')}><Bar w={w} h={6} tone={i === 0 ? 4 : 2} /></span>)}
  </div>
);
const FileChip = ({ name, small }) => (
  <span className={'tut-file' + (small ? ' small' : '')}><G n="doc" s={small ? 12 : 14} /><Text>{name}</Text></span>
);
const Payoff = ({ on, text }) => (
  <div className="tut-pay" data-on={on || undefined}><Check on={!!on} size={14} /><Text wrap>{text}</Text></div>
);

// What the reply holds, by outcome. `s.body` opens it once the headline has streamed.
function Reply({ e, s, compact }) {
  const st = e.stage;
  const head = <Stream className="tut-head" text={st.answer} count={s.words} mark={hasNumber} />;
  if (e.outcome === 'proposal') {
    const rows = compact ? [[8, 34, 10], [24, 30, 14]] : [[6, 30, 10], [18, 34, 14], [34, 26, 0]];
    return (<>
      {head}
      <Collapse open={s.body} reveal="drop">
        <div className="tut-card" data-done={s.acc === 'done' || undefined}>
          <div className="tut-gantt">
            {rows.map(([x, w, shift], i) => (
              <div key={i} className="tut-grow">
                <Bar w={[54, 40, 62, 46][i]} h={6} tone={3} />
                <span className="tut-track">
                  {shift ? <span className="tut-ghost" style={{ left: x + '%', width: w + '%' }} /> : null}
                  <span className={'tut-gbar' + (shift ? ' moved' : '')} style={{ left: (x - shift) + '%', width: w + '%' }} />
                </span>
              </div>))}
          </div>
          <div className="tut-acts">
            <Button variant="primary" data-target="accept" icon={s.acc === 'done' ? <Check on size={14} /> : s.acc === 'busy' ? <Check on={false} pending size={14} /> : null}>
              {s.acc === 'done' ? tr('ws.tut.accepted') : tr('ws.tut.accept')}
            </Button>
            <Button className="tut-reject" data-off={s.acc !== 'idle' || undefined}>{tr('ws.tut.reject')}</Button>
          </div>
          <Payoff on={s.pay} text={st.payoff} />
        </div>
      </Collapse>
    </>);
  }
  if (e.outcome === 'draft') {
    const lines = compact ? [[1, 46], [0, 92], [0, 70]] : [[1, 34], [0, 94], [0, 82], [1, 28], [0, 74]];
    return (
      <div className="tut-card tut-draft">
        <div className="tut-dhead"><G n="doc" s={14} />{head}</div>
        <Collapse open={s.body}>
          <div className="tut-dlines">
            {lines.map(([h, w], i) => <Bar key={i} w={w + '%'} h={h ? 7 : 5} tone={h ? 4 : 2} className={h ? 'tut-h' : undefined} style={{ transitionDelay: (i * 70) + 'ms' }} />)}
          </div>
        </Collapse>
        <Payoff on={s.pay} text={st.payoff} />
      </div>
    );
  }
  return (<>
    {head}
    <Collapse open={s.body}>
      <div className="tut-lines"><Bar w="88%" h={5} tone={2} /><Bar w="64%" h={5} tone={2} /></div>
    </Collapse>
    {e.outcome === 'answer' ? (
      <div className="tut-srcs" data-on={s.body || undefined}>
        <span className="tut-src"><G n="doc" s={12} /><Bar w={52} h={5} tone={3} /></span>
        <span className="tut-src"><G n="doc" s={12} /><Bar w={38} h={5} tone={3} /></span>
      </div>) : null}
    {e.outcome === 'answer' ? <Payoff on={s.pay} text={st.payoff} /> : null}
  </>);
}

// The feature window an outcome 'window' opens: it slides in over the right of the main column with its result, then the payoff
function FeatureWindow({ e, s }) {
  return (
    <div className="tut-fwin" data-on={s.body || undefined}>
      <Window className="tut-fwin-w" lead={<Bar w={84} h={6} tone={4} />}>
        <div className="tut-fbody">
          <div className="tut-chart">{[38, 52, 46, 70, 64, 82, 76].map((h, i) => <span key={i} style={{ height: h + '%' }} className={i === 5 ? 'hi' : undefined} />)}</div>
          <Payoff on={s.pay} text={e.stage.payoff} />
        </div>
      </Window>
    </div>
  );
}

function Scene({ e, s, layout }) {
  const compact = layout === 'compact', st = e.stage;
  return (<>
    <Window title={BRAND} className="tut-win" lead={<Tabs compact={compact} />}>
      <div className="tut-body">
        {compact ? null : <Side />}
        <div className="tut-main">
          <div className="tut-thread">
            {[[120, '70%', '46%'], [170, '84%', '60%'], [150, '78%', '52%']].map(([q, a1, a2]) => (
              <div key={q} className="tut-past"><Bar w={q} h={26} r={6} tone={1} className="tut-past-q" /><Bar w={a1} h={5} tone={2} /><Bar w={a2} h={5} tone={2} /></div>))}
            <Collapse open={s.sent} reveal="drop" from="below">
              <div className="tut-q">
                {st.file ? <FileChip name={st.file} small /> : null}
                <span className="tut-qb"><Text wrap>{st.question}</Text></span>
              </div>
            </Collapse>
            <Collapse open={s.phase === 'thinking'}>
              <div className="tut-think"><Check on={false} pending size={14} /><Text>{tr('ws.tut.thinking')}</Text></div>
            </Collapse>
            <Collapse open={s.phase === 'reply'}>
              <div className="tut-a">
                {e.outcome === 'window' ? <><Stream className="tut-head" text={st.answer} count={s.words} mark={hasNumber} /><Collapse open={s.body}><div className="tut-lines"><Bar w="70%" h={5} tone={2} /></div></Collapse></> : <Reply e={e} s={s} compact={compact} />}
              </div>
            </Collapse>
          </div>
          <div className="tut-cmp" data-target="composer" data-drop={s.over || undefined} data-focus={s.focus || undefined}>
            <Collapse open={s.file && !s.sent}>
              <div className="tut-refs">{st.file ? <span className="tut-ref"><FileChip name={st.file} /><G n="x" s={12} /></span> : null}</div>
            </Collapse>
            <div className="tut-tx" data-target="cmp-box" data-cursor="ibeam">{s.draft}{s.focus ? <span key={s.draft.length} className="tut-caret" /> : null}</div>
            <div className="tut-cmp-f">
              <span className="tut-ib"><G n="attach" s={14} /></span>
              <span className="tut-ch"><G n="folder" s={14} /><Bar w={compact ? 34 : 54} h={6} tone={4} /><G n="chevd" s={12} /></span>
              {compact ? null : <span className="tut-ch"><Bar w={26} h={6} tone={4} /><G n="chevd" s={12} /></span>}
              <Button className="tut-send" variant={s.draft ? 'primary' : 'tertiary'} data-target="send">{tr('ws.tut.send')}</Button>
            </div>
          </div>
        </div>
      </div>
    </Window>
    {e.outcome === 'window' ? <FeatureWindow e={e} s={s} /> : null}
    {s.held ? <div className="tut-held" style={{ left: s.held.x - 24, top: s.held.y - 18 }}><FileChip name={st.file} /></div> : null}
  </>);
}

/** entry: a manifest entry; compact: the 358 px design whatever the width; playing: run the loop, else the still payoff frame. */
export default function WorkflowStage({ entry, compact = false, playing = false }) {
  const script = React.useMemo(() => (playing ? scriptOf(entry) : undefined), [entry, playing]);
  const initial = React.useMemo(initialOf, []), poster = React.useMemo(() => posterOf(entry), [entry]);
  return (
    <div className="tut-stage-wrap" aria-hidden="true">{/* decorative: the title, prompt and steps beside it carry the content */}
      <Stage key={playing ? 'play' : 'still'} width={WIDE.w} height={WIDE.h} compact={{ below: compact ? 1e6 : 560, width: COMPACT.w, height: COMPACT.h }}
        initial={initial} poster={poster} script={script} play="loop" cursor={{ at: REST }} className="tut-stage">
        {(s, _r, layout) => <Scene e={entry} s={s} layout={layout} />}
      </Stage>
    </div>
  );
}

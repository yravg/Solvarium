import React, { useState } from 'react';
import { reviewLabels as labels } from './plannerDesk.ts';

export interface RunTraceProps {
  steps: string[];
  complete?: boolean;
  failed?: boolean;
}

export interface ReviewMilestoneItem {
  id: string;
  name?: string;
  date: string;
  day: number;
  float?: number | null;
}

export interface MilestoneReviewCard {
  title: string;
  milestones: ReviewMilestoneItem[];
}

export interface MilestoneReviewProps {
  cards: MilestoneReviewCard[];
  open: () => void;
}

export function RunTrace({ steps, complete, failed }: RunTraceProps) {
  return (
    <div role="status" className="sk-trace" data-testid="run-trace">
      <strong>{failed ? labels.failed : complete ? labels.done : labels.pending}</strong>
      {steps.map((text, i) => <span key={i}>{text}</span>)}
    </div>
  );
}

export function MilestoneReview({ cards, open }: MilestoneReviewProps) {
  const [only, filter] = useState<boolean>(false);
  const base = cards[0].milestones;
  if (!base.length || cards.length < 2) return null;
  const maps = cards.slice(1).map((c) => new Map<string, ReviewMilestoneItem>(c.milestones.map((m) => [m.id, m])));
  const rows = base.map((m) => ({ m, options: maps.map((map) => map.get(m.id)) }));
  const changed = rows.filter(({ m, options }) => options.some((o) => o && o.day !== m.day));
  return (
    <section className="sk-impact" data-testid="milestone-impact">
      <header>
        <strong>{`${labels.heading} · ${changed.length}/${rows.length} ${labels.moved}`}</strong>
        <label>
          <input type="checkbox" checked={only} onChange={(e: React.ChangeEvent<HTMLInputElement>) => filter(Boolean(e.target.checked))} />
          {labels.only}
        </label>
        <button type="button" className="smw-btn" onClick={open}>{labels.full}</button>
      </header>
      <div className="sk-scroll">
        <table>
          <caption>{labels.days}</caption>
          <thead>
            <tr>
              <th>{labels.name}</th>
              <th>{labels.tf}</th>
              {cards.map((c) => <th key={c.title}>{c.title}</th>)}
            </tr>
          </thead>
          <tbody>
            {(only ? changed : rows).map(({ m, options }) => (
              <tr key={m.id}>
                <th scope="row"><small>{m.id}</small>{m.name}</th>
                <td>{m.float ?? 'N/A'}</td>
                <td>{m.date}</td>
                {options.map((o, i) => {
                  const d = o ? o.day - m.day : 0;
                  return (
                    <td key={i}>
                      {o?.date ?? 'N/A'}
                      {d !== 0 && <b data-shift={d > 0 ? 'late' : 'early'}>{` ${d > 0 ? '+' : ''}${d}d`}</b>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {only && !changed.length && <p>{labels.empty}</p>}
      </div>
    </section>
  );
}

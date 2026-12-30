import { useState } from 'react';
import { diagramReportOptions } from '../analysis/gantt/diagramReportTemplates.ts';
import type { DiagramReportTemplate as Template } from '../analysis/gantt/diagramReportTemplates.ts';
import type { DiagramOptions } from '../analysis/gantt/diagramActions.ts';

export type ReportTemplateControls = {
  templates: Template[];
  editable: boolean;
  save: (selection: { id: string } | { name: string }, options: DiagramOptions) => boolean;
};

export default function DiagramReportTemplate({ label, controls, options, valid, onUse }: {
  label: (key: string) => string;
  controls: ReportTemplateControls;
  options: DiagramOptions;
  valid: boolean;
  onUse: (options: DiagramOptions) => void;
}) {
  const [choice, setChoice] = useState<'existing' | 'new' | null>(null);
  const [selection, setSelection] = useState('');
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState<'saved' | 'error' | null>(null);
  const start = (mode: 'existing' | 'new') => {
    setFeedback(null);
    setChoice(mode);
  };
  const save = () => {
    const ok = controls.save(choice === 'existing' ? { id: selection } : { name }, options);
    setFeedback(ok ? 'saved' : 'error');
    if (ok) setChoice(null);
  };
  return <fieldset style={{marginTop:12, border:'1px solid var(--line-2)'}}>
    <legend>{label('report_template')}</legend>
    {!!controls.templates.length && <label>
      <span>{label('use_template')} </span>
      <select data-testid="diagram-template-select" value={selection} onChange={event => {
        const id = event.target.value;
        setSelection(id);
        const template = controls.templates.find(template => template.id === id);
        if (template && choice !== 'existing') onUse(diagramReportOptions(template));
      }}>
        <option value="">{label('choose_template')}</option>
        {controls.templates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
      </select>
    </label>}
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
      <button type="button" className="btn sm" data-testid="diagram-template-existing" disabled={!valid || !controls.editable || !controls.templates.length}
        onClick={() => start('existing')}>{label('save_template_existing')}</button>
      <button type="button" className="btn sm" data-testid="diagram-template-new" disabled={!valid || !controls.editable}
        onClick={() => start('new')}>{label('save_template_new')}</button>
    </div>
    {choice && <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,marginTop:8}}>
      {choice === 'new' && <label>
        {label('template_name')} <input data-testid="diagram-template-name" maxLength={120} value={name} onChange={event => setName(event.target.value)} />
      </label>}
      <button type="button" className="btn sm primary" data-testid="diagram-template-save" disabled={!valid || (choice==='existing' ? !selection : !name.trim())} onClick={save}>{label('template_save')}</button>
      <button type="button" className="btn sm ghost" onClick={() => setChoice(null)}>{label('cancel')}</button>
    </div>}
    {feedback && <p role={feedback === 'error' ? 'alert' : 'status'}>{label(feedback === 'error' ? 'template_error' : 'template_saved')}</p>}
  </fieldset>;
}

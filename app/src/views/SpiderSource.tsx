import React from 'react';
import { tr } from '../i18n/index.js';

export function SpiderSource({ app }: { app: any }) {
  let input: HTMLInputElement | null = null;
  if (app.project?.spiderSource?.project?.Code !== 'MeuPredio2022-07') return null;
  return <>
    <input ref={(node: HTMLInputElement | null) => { input = node; }} type="file" accept=".sprj" hidden onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) app.wsGuard(() => app.importFile(file, { preview: true, toProject: true }));
    }} />
    <button type="button" className="btn" data-testid="gantt-open-spider-source" onClick={() => input?.click()}>
      {tr('ws.ver.open_file')} .sprj · {tr('ws.gt.lens_saveas')}
    </button>
  </>;
}

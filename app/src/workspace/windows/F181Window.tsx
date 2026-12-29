// F181 as a window: the Project folders shelf on the same project actions as Projects home.
import React from 'react';
import { FolderLibrary } from '../../projects/FolderLibrary.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

export default function F181Window({ api }: WinWindowProps) {
  const pv = api.app.projApi ? api.app.projVals() : null;
  return (
    <div className="yr-app-shell pj-a1" data-testid="f181">
      <div className="yr-files pj-lib-win">{pv ? <FolderLibrary pv={pv} inWindow /> : <p className="projects-lead" role="alert">{api.t('ws.pj.lib_no_store')}</p>}</div>
    </div>
  );
}

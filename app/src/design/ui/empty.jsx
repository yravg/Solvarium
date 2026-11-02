// EmptyState on the real B1 piece, in today's element so role, test id and classes stay. Actions are children, usually one .btn. workspace/EmptyState.jsx adds the preset kinds on top.
// A file of its own so the shell module it comes from stays out of the entry chunk: nothing in the entry draws an empty state.
import React from 'react';
import { EmptyState as Piece } from '../../../vendor/yravg-b1/_affect/app-shell.tsx';

export function EmptyState({ title, body, testid, children }) {
  return (
    <div className="empty ui-empty" role="status" data-testid={testid}>
      <Piece bare title={title} text={body} action={children && <div>{children}</div>} />
    </div>
  );
}

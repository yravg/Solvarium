import React, { useEffect, useState } from 'react';

type Comment = { by: string; text: string };
type Snapshot = { title: string; rows: string[][] };

function snapshot(html: string): Snapshot {
  const template = document.createElement('template');
  template.innerHTML = html;
  const rows = Array.from(template.content.querySelectorAll('#tbl tr'), row =>
    Array.from(row.querySelectorAll('td,th'), cell => cell.textContent || ''));
  return { title: template.content.querySelector('h1')?.textContent || '', rows };
}

export default function GuestReview({ token }: { token: string }) {
  const [page, setPage] = useState<Snapshot>();
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = '/api/client-link/' + token + '/comments';
  useEffect(() => {
    const ctrl = new AbortController();
    const init = { signal: ctrl.signal, credentials: 'omit' as const };
    Promise.all([fetch('/r/' + token, init), fetch(url, init)]).then(async ([doc, thread]) => {
      if (!doc.ok || !thread.ok) throw new Error();
      const data = await thread.json();
      const view = snapshot(await doc.text());
      if (!view.rows.length) throw new Error();
      setComments(data.comments);
      setPage(view);
    }).catch(() => { if (!ctrl.signal.aborted) setError('This review is unavailable. Ask the planner for a new link.'); });
    return () => ctrl.abort();
  }, [token, url]);

  async function post(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      const reply = await fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!reply.ok) throw new Error();
      setComments((await reply.json()).comments);
      setText('');
      setError('');
    } catch {
      setError('Comment not saved. Check the connection and whether the link is still active.');
    } finally { setBusy(false); }
  }

  return <main style={{ margin: 'auto', maxWidth: 1100, padding: 16, height: '100dvh', overflow: 'auto', overflowWrap: 'anywhere', boxSizing: 'border-box' }}>
    {error && <p role="alert">{error}</p>}
    {page && <>
      <h1>{page.title}</h1>
      <div style={{ overflow: 'auto', maxHeight: '50dvh' }}>
        <table style={{ textAlign: 'left', whiteSpace: 'nowrap', borderSpacing: 10 }}>
          <thead><tr>{page.rows[0].map((cell, i) => <th key={i}>{cell}</th>)}</tr></thead>
          <tbody>{page.rows.slice(1).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <h2>Comments</h2>
      {comments.map((comment, i) => <p key={i}><strong>{comment.by}</strong> {comment.text}</p>)}
      <form onSubmit={post}>
        <label htmlFor="ct">Comment</label>
        <textarea id="ct" style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginBlock: 8 }} rows={3} disabled={busy} value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" id="cadd" disabled={busy || !text.trim()}>Post comment</button>
      </form>
    </>}
  </main>;
}

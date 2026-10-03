// Bring an activity into view on the Gantt (or the Data grid): select it, go to the Gantt unless told not to, scroll its row to the middle once it is drawn.
export function reveal(app, id, o = {}) {
  const api = app.wsApi();
  api.select([id]);
  if (o.tab !== false && !['gantt', 'data'].includes(app.state.tab)) api.goTab('gantt');
  let tries = 0;
  const go = () => {
    const el = document.querySelector('[data-testid="gt-row-' + id + '"]') || document.querySelector('[data-aid="' + id + '"]');
    if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); return; }
    if (++tries < 6) setTimeout(go, 70 * tries);
  };
  setTimeout(go, 0);
}

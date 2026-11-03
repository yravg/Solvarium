// Review 2026-11-03 (F118): a header pop-over closes on Escape and on a press outside it, like the Ribbon menus.
/** Listen on `doc` while a pop-over is open; `close(why)` gets 'esc' or 'away'. Returns the cleanup for useEffect. */
export function dismissOn(doc, isInside, close) {
  const away = (e) => { if (!isInside(e.target)) close('away'); };
  const esc = (e) => { if (e.key === 'Escape') close('esc'); };
  doc.addEventListener('mousedown', away); doc.addEventListener('keydown', esc);
  return () => { doc.removeEventListener('mousedown', away); doc.removeEventListener('keydown', esc); };
}

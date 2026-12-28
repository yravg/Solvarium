// Review 2026-11-03 (F118): a header pop-over closes on Escape and on a press outside it, like the Ribbon menus.
export type DismissReason = 'away' | 'esc';

export interface DismissDoc {
  addEventListener: (type: string, listener: (e: any) => void) => void;
  removeEventListener: (type: string, listener: (e: any) => void) => void;
}

/** Listen on `doc` while a pop-over is open; `close(why)` gets 'esc' or 'away'. Returns the cleanup for useEffect. */
export function dismissOn(
  doc: DismissDoc,
  isInside: (target: EventTarget | null) => boolean,
  close: (why: DismissReason) => void,
): () => void {
  const away = (e: MouseEvent): void => { if (!isInside(e.target)) close('away'); };
  const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') close('esc'); };
  doc.addEventListener('mousedown', away); doc.addEventListener('keydown', esc);
  return () => { doc.removeEventListener('mousedown', away); doc.removeEventListener('keydown', esc); };
}

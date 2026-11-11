/**
 * Keyboard activation for a clickable element that is not a <button> (WCAG 2.1.1).
 * Returns an onKeyDown handler that runs fn on Enter or Space pressed ON the element itself: a key typed in a child
 * (an input in a row, a button inside a card) bubbles here and must keep its own meaning, so it is left alone.
 */
export function keyActivate(fn) {
  return (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (fn) fn(e);
    }
  };
}

export default keyActivate;

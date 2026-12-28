const done = new Set<string>();

export function injectCss(id: string, css: string): void {
  if (done.has(id) || typeof document === 'undefined') return;
  done.add(id);
  const s = document.createElement('style');
  s.setAttribute('data-ws-css', id);
  s.textContent = css;
  document.head.appendChild(s);
}

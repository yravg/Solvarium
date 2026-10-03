// A lazy window brings its own CSS: `import css from './x.css?inline'; injectCss('x', css);` adds one <style> the first time
// the chunk loads, so window styles stay out of the main stylesheet (single-file budget) and travel with the window's JS.
const done = new Set();
export function injectCss(id, css) {
  if (done.has(id) || typeof document === 'undefined') return;
  done.add(id);
  const s = document.createElement('style');
  s.setAttribute('data-ws-css', id);
  s.textContent = css;
  document.head.appendChild(s);
}

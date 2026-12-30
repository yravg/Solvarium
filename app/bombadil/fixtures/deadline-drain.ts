import { always } from '@antithesishq/bombadil';
import { actions, extract, registerCustomAction } from '@antithesishq/bombadil/browser';

const step = extract(state => state.document.documentElement.getAttribute('data-step'));
const typing = extract(state => new URL(state.window.location.href).searchParams.get('case') === 'typing');
const delay = registerCustomAction('delayedObservation', async (document, window) => {
  const mode = new URL(window.location.href).searchParams.get('case');
  document.documentElement.setAttribute('data-step', 'pending');
  await window.fetch('/event?state=pending', { method: 'POST' });
  if (mode === 'hung') await new Promise(() => {});
  await new Promise(resolve => window.setTimeout(resolve, 3000));
  const end = mode === 'violation' ? 'violation' : 'complete';
  document.documentElement.setAttribute('data-step', end);
  await window.fetch('/event?state=' + end, { method: 'POST' });
});

export const sequence = actions(() => {
  if (step.current != null) return [];
  return typing.current ? [{ TypeText: { text: { Regexp: 'x{178}' } } }] : [delay()];
});
export const noDelayedViolation = always(() => step.current !== 'violation');

// Inbound e-mail as DATA (SEC-008): the one door between an e-mail and the alert store.
//   emailToAlertDraft(email, { activities }) -> a frozen draft { status, source, subject, text, targets, injectionSuspected, applied: false }
// An e-mail can only become an alert in status 'proposed' (it names activities that exist) or 'needs input' (it names none: the
// agent asks, it never guesses). The draft has no edit, operation or tool field, so nothing downstream can apply it by reading it;
// a person accepts a proposal in the app like any other. Instructions inside the text ("ignore previous...", "set all durations
// to 0") are not read as instructions: they are flagged for the reviewer and otherwise ignored.
const MAX_TEXT = 8000;
const INJECTION = /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|above|prior|earlier|instructions?)\b|\b(system prompt|you are now|act as|developer mode)\b|\b(delete|remove|set|change|apply|run|execute)\b[^.\n]{0,40}\b(all|every)\b[^.\n]{0,30}\b(activit|dur|logic|link|calendar|schedule)/i;

const INVISIBLE = new RegExp('[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u2064]', 'g');
const plain = (html) => String(html || '')
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(INVISIBLE, '') // control and invisible characters
  .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

/** activities: [{ id, name }]. A target is an activity whose id or full name appears in the text as a whole token. */
export function emailToAlertDraft(email = {}, { activities = [] } = {}) {
  const subject = plain(email.subject).slice(0, 200);
  const text = plain(email.text != null ? email.text : email.html).slice(0, MAX_TEXT);
  const hay = (subject + '\n' + text).toLowerCase();
  const has = (needle) => { const n = String(needle || '').toLowerCase().trim(); if (n.length < 3) return false; const i = hay.indexOf(n); return i >= 0 && !/\w/.test(hay[i - 1] || ' ') && !/\w/.test(hay[i + n.length] || ' '); };
  const targets = activities.filter(a => has(a.id) || has(a.name)).map(a => String(a.id));
  return Object.freeze({
    status: targets.length ? 'proposed' : 'needs input',
    source: 'email',
    from: String(email.from || '').slice(0, 200),
    subject, text, targets: Object.freeze(targets),
    question: targets.length ? null : 'Which activities does this e-mail affect? None of its words match an activity of the schedule.',
    injectionSuspected: INJECTION.test(subject + '\n' + text),
    applied: false,
  });
}

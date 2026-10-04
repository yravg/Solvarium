// A hard time limit for a browser measure script: a page blocked by a long task never answers page.evaluate, so the script would wait for ever.
// withDeadline(promise, ms, what) settles with the promise, or rejects once ms have passed (the promise itself is left behind).
export const withDeadline = (p, ms, what = 'step') => {
  let t;
  const stop = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout after ' + Math.round(ms / 1000) + ' s: ' + what)), ms); });
  return Promise.race([p, stop]).finally(() => clearTimeout(t));
};

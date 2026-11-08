// Round a generated duration up to 1, 5 or 10 working days (ALICE F-06, G38).
// Interval 1 is today's behaviour: the next whole day, with the same 1e-9 tolerance the rate and hours
// conversions already use. Any other number is 1. A non-positive duration stays 0; a failed formula's
// 1-day placeholder is applied by the caller, not here.

export function roundInterval(n) {
  const x = +n;
  return x === 5 || x === 10 ? x : 1;
}

/** A positive day count rounded up to `interval` working days. */
export function roundUpDays(days, interval = 1) {
  const step = roundInterval(interval);
  if (!(days > 0)) return 0;
  return Math.max(step, Math.ceil(days / step - 1e-9) * step);
}

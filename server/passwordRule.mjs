// ASSUMED: ALICE does not publish a password rule. Solvarium uses this one for new passwords only.
// Accepted when the string is at least 10 characters and has three of the four classes
// (lowercase, uppercase, digit, symbol), or when it is a passphrase of 16 or more characters.
// Sign-in does not apply it, so an account created under the old rule still signs in.

export const PASSWORD_MIN = 10;
export const PASSPHRASE_MIN = 16;
export const PASSWORD_RULE = 'ASSUMED: at least 10 characters with 3 of lowercase, uppercase, digit and symbol, or a passphrase of 16 or more characters. ALICE does not publish its rule.';

const CLASSES = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9\s]/];

export function passwordAcceptable(pw) {
  const s = String(pw ?? '');
  if (s.length >= PASSPHRASE_MIN) return true;
  if (s.length < PASSWORD_MIN) return false;
  return CLASSES.filter(re => re.test(s)).length >= 3;
}

export function passwordError(pw) {
  if (passwordAcceptable(pw)) return '';
  return 'Use at least 10 characters with three of lowercase, uppercase, a digit and a symbol, or a passphrase of 16 or more characters.';
}

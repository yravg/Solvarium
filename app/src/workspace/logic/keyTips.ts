// Key tips of the ribbon: a tab keeps one letter from its name, a command a code (1-9, then AA, AB ...). No code is the start of another. Pure.
export function keyCodes(n: number): string[] {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', out: string[] = [];
  for (let i = 0; i < n; i++) out.push(i < 9 ? String(i + 1) : A[Math.floor((i - 9) / 26) % 26] + A[(i - 9) % 26]);
  return out;
}
export function tabLetters(names: unknown[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const c = [...String(name).toUpperCase(), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(x => /[A-Z]/.test(x) && !used.has(x));
    if (c) used.add(c);
    return c || '';
  });
}

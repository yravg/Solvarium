// PLG-062: WebAssembly engine rules with fuel metering (PRD 6.10). A priority.rule may ship as a .wasm module instead of JS (for
// instance a Rust crate, engine-rs/crates/solvarium-rule-priority). The host:
//   - refuses a module with any import (no host function, no memory, no table: the rule computes on what it is handed and nothing else),
//     and any opcode it does not know (SIMD, threads, exceptions, GC);
//   - adds fuel metering before it compiles the module: one exported i64 global `__fuel`, decremented on every function entry and every
//     loop iteration; at zero the code traps. A run therefore stops after the same amount of work on every machine, independent of speed;
//   - runs the guest ABI with scalar arguments: rule_reset(n), rule_set(i, dur, ES, LS, units), rule_run() -> 0, rule_key(i) -> f64.
// The output is { keys } like a JS priority.rule, so checkOutput / orderOf (rulePoints.js) and the engine are the same for both.
//
//   instrument(bytes)                    -> { ok, bytes, error }
//   runWasmRule(bytes, input, { fuel })  -> { keys }   throws 'out of fuel' / the refusal
//   wasmHash(bytes)                      -> 8 hex digits (FNV-1a over the bytes), the "#hash" of the calc stamp

export type WasmInstrumentResult =
  | { ok: true; bytes: Uint8Array; error: '' }
  | { ok: false; bytes: null; error: string };

export const DEFAULT_FUEL = 50_000_000;
const MAX_PAGES = 256;
const MAGIC = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];

export function wasmHash(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

class Refuse extends Error {}
const refuse = (m: string): never => { throw new Refuse(m); };

interface ByteReader {
  pos: number;
  byte(): number;
  u32(): number;
  skipLeb(): void;
  skip(n: number): void;
}

function reader(b: Uint8Array, pos = 0, end = b.length): ByteReader {
  const r: ByteReader = {
    pos,
    byte() { if (r.pos >= end) refuse('the module ends early'); return b[r.pos++]; },
    u32() { let x = 0, s = 0, c: number; do { c = r.byte(); x += (c & 0x7f) * 2 ** s; s += 7; if (s > 35) refuse('bad LEB number'); } while (c & 0x80); return x; },
    skipLeb() { let n = 0, c: number; do { c = r.byte(); if (++n > 10) refuse('bad LEB number'); } while (c & 0x80); },
    skip(n: number) { if (r.pos + n > end) refuse('the module ends early'); r.pos += n; },
  };
  return r;
}
const leb = (n: number): number[] => { const out: number[] = []; do { let c = n % 128; n = Math.floor(n / 128); if (n) c |= 0x80; out.push(c); } while (n); return out; };
const vecBytes = (items: number[][]): number[] => [...leb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...leb(body.length), ...body];

// immediates of each opcode the host accepts (WebAssembly 2.0 without SIMD); anything else refuses the module
function skipBlockType(r: ByteReader): void { const c = r.byte(); if (c === 0x40 || (c >= 0x6f && c <= 0x7f)) return; r.pos--; r.skipLeb(); }
function skipInstr(r: ByteReader, op: number): void {
  if (op <= 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || op === 0xd1 || (op >= 0x45 && op <= 0xc4)) return;
  if (op >= 0x02 && op <= 0x04) return skipBlockType(r);
  if (op === 0x0c || op === 0x0d || op === 0x10 || (op >= 0x20 && op <= 0x26) || op === 0xd2) return r.skipLeb();
  if (op === 0x0e) { const n = r.u32(); for (let i = 0; i <= n; i++) r.skipLeb(); return; }
  if (op === 0x11) { r.skipLeb(); r.skipLeb(); return; }
  if (op === 0x1c) { const n = r.u32(); r.skip(n); return; }
  if (op >= 0x28 && op <= 0x3e) { r.skipLeb(); r.skipLeb(); return; }
  if (op === 0x3f || op === 0x40 || op === 0xd0) return r.skipLeb();
  if (op === 0x41 || op === 0x42) return r.skipLeb();
  if (op === 0x43) return r.skip(4);
  if (op === 0x44) return r.skip(8);
  if (op === 0xfc) {
    const sub = r.u32();
    if (sub <= 7) return;
    if (sub === 8 || sub === 10 || sub === 12 || sub === 14) { r.skipLeb(); r.skipLeb(); return; }
    if (sub === 9 || sub === 11 || sub === 13 || (sub >= 15 && sub <= 17)) return r.skipLeb();
  }
  refuse('opcode 0x' + op.toString(16) + ' is not allowed in an engine rule');
}

/** The module with fuel metering added, or { ok: false, error } (imports, a start function, unknown opcodes, a malformed module). */
export function instrument(input: Uint8Array | ArrayBuffer | ArrayLike<number> | null | undefined): WasmInstrumentResult {
  try {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input || []);
    if (b.length < 8 || MAGIC.some((x, i) => b[i] !== x)) refuse('not a WebAssembly module');
    const r = reader(b, 8), secs: Array<{ id: number; start: number; end: number }> = [];
    while (r.pos < b.length) { const id = r.byte(), size = r.u32(), start = r.pos; r.skip(size); secs.push({ id, start, end: start + size }); }
    const of = (id: number) => secs.find((s) => s.id === id);
    if (of(2)) refuse('an engine rule may not import anything');
    if (of(8)) refuse('an engine rule may not have a start function');
    if (!of(7)) refuse('the module exports nothing');
    if (!WebAssembly.validate(b as BufferSource)) refuse('not a valid WebAssembly module'); // else a reference to the future __fuel index would become valid
    // fuel does not meter memory.grow / fill: every memory gets a maximum of at most MAX_PAGES (a missing maximum is set to it)
    const mems: number[][] = [], ms = of(5);
    if (ms) {
      const mr = reader(b, ms.start, ms.end);
      for (let i = mr.u32(); i > 0; i--) {
        const flag = mr.byte(); if (flag > 1) refuse('shared or 64-bit memory is not allowed in an engine rule');
        const min = mr.u32(), max = flag ? mr.u32() : MAX_PAGES;
        if (min > MAX_PAGES || max > MAX_PAGES) refuse('an engine rule may use at most ' + MAX_PAGES + ' memory pages (16 MiB)');
        mems.push([0x01, ...leb(min), ...leb(max)]);
      }
    }
    const gs = of(6), nGlobals = gs ? reader(b, gs.start, gs.end).u32() : 0;
    const F = leb(nGlobals);
    const check = [0x23, ...F, 0x50, 0x04, 0x40, 0x00, 0x0b, 0x23, ...F, 0x42, 0x01, 0x7d, 0x24, ...F]; // if fuel == 0 trap; fuel -= 1
    const out = [...MAGIC];
    const fuelGlobal = [0x7e, 0x01, 0x42, 0x00, 0x0b]; // mut i64 = 0, the host sets it
    const fuelExport = [...leb(6), ...new TextEncoder().encode('__fuel'), 0x03, ...F];
    const has = (id: number) => !!of(id);
    for (const s of secs) {
      const body = b.subarray(s.start, s.end);
      if (s.id === 7 && !has(6)) out.push(...section(6, vecBytes([fuelGlobal])));
      if (s.id === 5) { out.push(...section(5, vecBytes(mems))); continue; }
      if (s.id === 6) { const rr = reader(b, s.start, s.end), n = rr.u32(); out.push(...section(6, [...leb(n + 1), ...b.subarray(rr.pos, s.end), ...fuelGlobal])); continue; }
      if (s.id === 7) { const rr = reader(b, s.start, s.end), n = rr.u32(); out.push(...section(7, [...leb(n + 1), ...b.subarray(rr.pos, s.end), ...fuelExport])); continue; }
      if (s.id === 10) {
        const rr = reader(b, s.start, s.end), n = rr.u32(), bodies: number[][] = [];
        for (let f = 0; f < n; f++) {
          const size = rr.u32(), end = rr.pos + size, fr = reader(b, rr.pos, end), code: number[] = [];
          const nl = fr.u32(); for (let i = 0; i < nl; i++) { fr.skipLeb(); fr.byte(); }
          code.push(...b.subarray(rr.pos, fr.pos), ...check);
          let from = fr.pos;
          while (fr.pos < end) {
            const op = fr.byte(); skipInstr(fr, op);
            if (op === 0x03) { code.push(...b.subarray(from, fr.pos), ...check); from = fr.pos; }
          }
          code.push(...b.subarray(from, end));
          bodies.push([...leb(code.length), ...code]);
          rr.pos = end;
        }
        out.push(...section(10, vecBytes(bodies)));
        continue;
      }
      out.push(...section(s.id, [...body]));
    }
    return { ok: true, bytes: new Uint8Array(out), error: '' };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, bytes: null, error: e.message };
    throw e;
  }
}

/** Runs the guest ABI on a priority.rule input. Synchronous; call it inside the engine-rule worker. */
export function runWasmRule(bytes: Uint8Array, input: { activities?: Array<Record<string, any>> }, { fuel = DEFAULT_FUEL }: { fuel?: number } = {}): { keys: Record<string, number> } {
  const ins = instrument(bytes);
  if (!ins.ok) throw new Error(ins.error);
  const x: Record<string, any> = new WebAssembly.Instance(new WebAssembly.Module(ins.bytes as BufferSource), {}).exports;
  for (const k of ['rule_reset', 'rule_set', 'rule_run', 'rule_key']) if (typeof x[k] !== 'function') throw new Error('the module does not export ' + k);
  x.__fuel.value = BigInt(Math.max(1, Math.floor(fuel)));
  const acts = input.activities || [], keys: Record<string, number> = {};
  try {
    x.rule_reset(acts.length);
    acts.forEach((a, i) => { let u = 0; for (const k in a.req) u += a.req[k]; if (x.rule_set(i, a.dur, a.ES ?? 0, a.LS ?? 0, u) !== 0) throw new Error('rule_set refused activity ' + i); });
    if (x.rule_run() !== 0) throw new Error('rule_run failed');
    acts.forEach((a, i) => { keys[a.id] = x.rule_key(i) + 0; }); // + 0: -0 reads as 0, as the JSON of a JS rule gives
  } catch (e) {
    if (x.__fuel.value === 0n) throw new Error('the rule ran out of fuel (' + Math.floor(fuel) + ')');
    throw e;
  }
  return { keys };
}

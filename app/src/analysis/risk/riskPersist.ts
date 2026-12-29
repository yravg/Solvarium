import { readSolvKey } from '../../util/storageMigrate.ts';

export interface RiskPersistCtx {
  isDemo?: boolean;
  project?: { name?: string; key?: string } | null;
  meta?: { name?: string } | null;
}

export interface LocalRiskModel {
  groups: Array<Record<string, unknown>>;
  branches: Array<Record<string, unknown>>;
}

const cleanName = (raw: string): string =>
  raw.replace(/^[\s⬆●*]+/, '').trim() || 'default';

export function riskStorageStem(ctx: RiskPersistCtx | null | undefined): string {
  if (!ctx || ctx.isDemo) return 'demo';
  const raw = (ctx.meta && ctx.meta.name && ctx.meta.name !== '—' ? ctx.meta.name : '') || (ctx.project && ctx.project.name) || 'default';
  return cleanName(String(raw));
}

export function localInputsKey(ctx: RiskPersistCtx | null | undefined): string {
  return 'solv.risk-inputs.' + riskStorageStem(ctx);
}

export function localRegisterKey(ctx: RiskPersistCtx | null | undefined): string {
  return 'solv.risk-register.' + riskStorageStem(ctx);
}

export function localModelKey(ctx: RiskPersistCtx | null | undefined): string {
  return 'solv.risk-model.' + riskStorageStem(ctx);
}

function readJson<T>(primary: string, fallbacks: string[] = []): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const direct = readSolvKey(primary, fallbacks[0] || null);
    if (direct != null) return JSON.parse(direct) as T;
    for (let i = 1; i < fallbacks.length; i++) {
      const hit = localStorage.getItem(fallbacks[i]);
      if (hit != null) {
        try { localStorage.setItem(primary, hit); } catch { /* ignore quota */ }
        return JSON.parse(hit) as T;
      }
    }
  } catch { /* no storage or corrupt JSON */ }
  return null;
}

function writeJson(key: string, value: unknown): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalInputs(ctx: RiskPersistCtx | null | undefined): Record<string, Record<string, unknown>> | null {
  const stem = riskStorageStem(ctx);
  const rawMeta = ctx && ctx.meta && ctx.meta.name ? String(ctx.meta.name) : '';
  const fallbacks = ['schedmate.risk-inputs.' + stem];
  if (rawMeta && rawMeta !== stem) {
    fallbacks.push('solv.risk-inputs.' + rawMeta, 'schedmate.risk-inputs.' + rawMeta);
  }
  return readJson<Record<string, Record<string, unknown>>>(localInputsKey(ctx), fallbacks);
}

export function saveLocalInputs(ctx: RiskPersistCtx | null | undefined, inputs: Record<string, unknown>): boolean {
  return writeJson(localInputsKey(ctx), inputs);
}

export function loadLocalRegister(ctx: RiskPersistCtx | null | undefined): Array<Record<string, unknown>> | null {
  const stem = riskStorageStem(ctx);
  const raw = readJson<Array<Record<string, unknown>>>(localRegisterKey(ctx), ['schedmate.risk-register.' + stem]);
  return Array.isArray(raw) ? raw : null;
}

export function saveLocalRegister(ctx: RiskPersistCtx | null | undefined, register: Array<Record<string, unknown>>): boolean {
  return writeJson(localRegisterKey(ctx), register);
}

export function loadLocalRiskModel(ctx: RiskPersistCtx | null | undefined): LocalRiskModel | null {
  const stem = riskStorageStem(ctx);
  const raw = readJson<Partial<LocalRiskModel>>(localModelKey(ctx), ['schedmate.risk-model.' + stem]);
  if (!raw || (!Array.isArray(raw.groups) && !Array.isArray(raw.branches))) return null;
  return {
    groups: Array.isArray(raw.groups) ? raw.groups : [],
    branches: Array.isArray(raw.branches) ? raw.branches : [],
  };
}

export function saveLocalRiskModel(ctx: RiskPersistCtx | null | undefined, model: LocalRiskModel): boolean {
  return writeJson(localModelKey(ctx), model);
}

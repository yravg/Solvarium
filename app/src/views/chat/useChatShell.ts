// Home chat: what the Solvarium server says about this user (GET me) and its model list (GET models), through src/chat/api.js.
// One answer per visit is shared by every caller. status: 'loading' | 'online' | 'offline'. Offline (no server, signed out, 404)
// is the normal local-first case: the composer keeps today's agent pipeline and model setup (chat-contract.md).
import { useEffect, useReducer } from 'react';
import * as A from '../../chat/api.ts';

export type ChatBillingMode = 'credits' | 'byok';
export type ChatShellStatus = 'loading' | 'online' | 'offline';

export interface WalletBalance {
  balance: number;
  starter?: number;
  monthly?: number;
  purchased?: number;
  starterExpiresAt?: string | null;
}

export interface ChatByokState {
  status?: 'connected' | 'invalid' | 'unset' | string | null;
  provider?: string | null;
  hint?: string | null;
}

export interface ChatShellMe {
  mode?: ChatBillingMode | string;
  wallet?: 'personal' | 'org' | string;
  plan?: string;
  byok?: ChatByokState | null;
  balance?: {
    personal?: WalletBalance | null;
    org?: WalletBalance | null;
  } | null;
  [key: string]: unknown;
}

export interface ChatModelInfo {
  id: string;
  name: string;
  vendor?: string;
  auto?: boolean;
  local?: boolean;
  locked?: boolean;
  tier?: string;
  cost?: number | null;
  vision?: boolean;
  [key: string]: unknown;
}

export interface ChatPickState {
  model: string;
  compare: boolean;
  sel: string[];
  last: string;
}

export type ChatPickPatch = Partial<ChatPickState> | ((prev: ChatPickState) => Partial<ChatPickState>);

export interface ChatShellState {
  status: ChatShellStatus;
  me: ChatShellMe | null;
  mode: ChatBillingMode;
  pick: ChatPickState;
  models: ChatModelInfo[];
  setMode: (next: ChatBillingMode) => Promise<Awaited<ReturnType<typeof A.putMe>>>;
  setBalance: (wallet: WalletBalance | null | undefined) => void;
}

interface ModelCacheEntry {
  list: ChatModelInfo[];
  loading: boolean;
}

let me: ChatShellMe | null = null;
let status: ChatShellStatus = 'loading';
const models: Partial<Record<ChatBillingMode, ModelCacheEntry>> = {};
let asked = false;
const subs = new Set<() => void>();
const emit = (): void => { subs.forEach(f => f()); };

function load(): void {
  if (asked) return;
  asked = true;
  A.getMe().then((r: { ok?: boolean; data?: ChatShellMe }) => {
    if (r.ok && r.data) {
      me = r.data;
      status = 'online';
    } else {
      status = 'offline';
    }
    emit();
    if (status === 'online' && me) loadModels(me.mode);
  });
}

function loadModels(mode?: string): void {
  const m: ChatBillingMode = mode === 'byok' ? 'byok' : 'credits';
  if (models[m]) return;
  models[m] = { list: [], loading: true };
  A.getModels(m).then((r: { ok?: boolean; data?: unknown }) => {
    models[m] = { list: r.ok && Array.isArray(r.data) ? (r.data as ChatModelInfo[]) : [], loading: false };
    emit();
  });
}

let pick: ChatPickState = { model: 'auto', compare: false, sel: [], last: 'auto' };

export const setPick = (patch: ChatPickPatch): void => {
  pick = { ...pick, ...(typeof patch === 'function' ? patch(pick) : patch) };
  emit();
};

export function useChatShell(): ChatShellState {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    subs.add(bump);
    load();
    return () => { subs.delete(bump); };
  }, []);
  const mode: ChatBillingMode = me && me.mode === 'byok' ? 'byok' : 'credits';
  return {
    status,
    me,
    mode,
    pick,
    models: (models[mode] && models[mode]!.list) || [],
    setMode: async (next: ChatBillingMode) => {
      const r = await A.putMe({ mode: next });
      if (r.ok && r.data) {
        me = r.data as ChatShellMe;
        loadModels(me.mode);
        emit();
      }
      return r;
    },
    setBalance: (wallet: WalletBalance | null | undefined) => {
      if (me && wallet && me.balance) {
        me = {
          ...me,
          balance: {
            ...me.balance,
            [me.wallet === 'org' ? 'org' : 'personal']: wallet,
          },
        };
        emit();
      }
    },
  };
}

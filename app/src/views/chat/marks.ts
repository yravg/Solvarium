// Vendor marks of the model picker and the compare columns (design D12): the real mark in a white tile, Solvarium's own mark for Auto;
// a vendor with no mark file gets its first letter. Files copied from docs/design/chat-shell-canvas/project/img.
import auto from './marks/solvarium-mark.svg';
import anthropic from './marks/vendor-anthropic.svg';
import openai from './marks/vendor-openai.svg';
import deepseek from './marks/vendor-deepseek.svg';
import gemini from './marks/vendor-gemini.svg';
import openrouter from './marks/vendor-openrouter.svg';
import meta from './marks/vendor-meta.svg';

export type VendorKey = 'auto' | 'anthropic' | 'openai' | 'deepseek' | 'gemini' | 'openrouter' | 'meta';

export interface VendorMarkRow {
  auto?: boolean;
  vendor?: string;
  name?: string;
}

export type VendorMarkResult =
  | { url: string; auto: boolean; letter?: undefined }
  | { letter: string; url?: undefined; auto?: undefined };

const URL: Record<VendorKey, string> = { auto, anthropic, openai, deepseek, gemini, openrouter, meta };

const vkey = (s: string): VendorKey | '' => (
  /^auto/i.test(s) ? 'auto'
    : /^(claude|anthropic)/i.test(s) ? 'anthropic'
      : /^(gpt|openai)/i.test(s) ? 'openai'
        : /^deepseek/i.test(s) ? 'deepseek'
          : /^(gemini|google)/i.test(s) ? 'gemini'
            : /^openrouter/i.test(s) ? 'openrouter'
              : /^(llama|meta)/i.test(s) ? 'meta'
                : ''
);

export function markOf(row?: VendorMarkRow | null): VendorMarkResult {
  const k = vkey((row && row.auto) ? 'auto' : (row && row.vendor) || '') || vkey((row && row.name) || '');
  return k
    ? { url: URL[k], auto: k === 'auto' }
    : { letter: String((row && (row.vendor || row.name)) || '?').trim().charAt(0).toUpperCase() || '?' };
}

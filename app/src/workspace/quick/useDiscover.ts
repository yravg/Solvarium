import { useEffect, useRef } from 'react';
import { getQuick } from '../logic/quick.js';
import { nextTip, tickFlag } from '../logic/discover.js';
import { stripKeys } from '../logic/tips.js';
import { effectiveKeys } from '../logic/keys.js';
import { builtinKeys } from '../logic/commands.js';

export interface DiscoverTip {
  id: string;
  key: string;
  dismiss: () => void;
}

export interface DiscoverResult {
  tip: DiscoverTip | null;
}

export interface UseDiscoverOptions {
  app: {
    state: {
      tab: string;
      ws?: { wins?: Record<string, unknown> };
      wsRev?: number;
    };
    setState: (patch: (s: { wsRev?: number }) => Record<string, unknown>) => void;
    wsApi: () => {
      prefs: (id: string) => {
        get: <T>(key: string, fallback: T) => T;
        set: (key: string, value: unknown) => void;
      };
    };
  };
  build?: unknown;
  keymap: Record<string, unknown>;
  platform?: string;
  ready: boolean;
  qs: { open?: string | null };
}

const nameOf = (el: Element | null): string => {
  if (!el || !el.getAttribute) return '';
  const own =
    el.getAttribute('aria-label') ||
    el.getAttribute('data-wq-title') ||
    el.getAttribute('title') ||
    el.getAttribute('placeholder');
  return stripKeys(own || el.textContent).slice(0, 80);
};

export default function useDiscover({ app, keymap, ready, qs }: UseDiscoverOptions): DiscoverResult {
  const prefs = app.wsApi().prefs('U12');
  const lastHover = useRef<Element | null>(null);

  const q = getQuick();
  q.hooks.helpAt = () => {
    const f = document.activeElement;
    const el: Element | null = f && f !== document.body ? f : lastHover.current;
    const btn =
      el && el.closest
        ? el.closest('button, [role="button"], a, input, select, textarea, [title], [aria-label]') || el
        : el;
    const frame = el && el.closest ? el.closest('[data-ws-gid]') : null;
    const fid = frame ? (frame.getAttribute('data-testid') || '').replace(/^ws-win-/, '').replace(/#\d+$/, '') : null;
    q.help({ label: nameOf(btn), tab: app.state.tab, featureId: fid || null });
  };

  useEffect(() => {
    const over = (e: MouseEvent): void => {
      lastHover.current = e.target instanceof Element ? e.target : null;
    };
    document.addEventListener('mouseover', over, true);
    return () => document.removeEventListener('mouseover', over, true);
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const id = requestAnimationFrame(() => {
      for (const b of Array.from(document.querySelectorAll('button:not([aria-label]), [role="button"]:not([aria-label])'))) {
        if ((b.textContent || '').trim()) continue;
        const t = b.getAttribute('title');
        if (t) b.setAttribute('aria-label', t);
      }
    });
    return () => cancelAnimationFrame(id);
  });

  useEffect(() => {
    if (qs.open === 'palette') tickFlag('palette');
    if (qs.open === 'overlay') tickFlag('hotkeys');
  }, [qs.open]);
  useEffect(() => {
    if (app.state.ws && app.state.ws.wins && app.state.ws.wins.F28) tickFlag('hotkeys');
  }, [app.state.ws]);

  if (!ready || prefs.get<boolean>('tips', true) === false || prefs.get<boolean>('reduce', false)) return { tip: null };
  const dismissed = prefs.get<string[]>('tipsDismissed', []);
  const t = nextTip(dismissed) as { id: string; cmd?: string } | null;
  if (!t) return { tip: null };
  const key = t.cmd ? (effectiveKeys({ id: t.cmd, keys: builtinKeys(t.cmd) }, keymap)[0] || '') : '';
  return {
    tip: {
      id: t.id,
      key,
      dismiss: () => {
        prefs.set('tipsDismissed', [...dismissed, t.id]);
        app.setState((s) => ({ wsRev: (s.wsRev || 0) + 1 }));
      },
    },
  };
}

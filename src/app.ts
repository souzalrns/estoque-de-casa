import { useSyncExternalStore } from 'react';
import { ActionError } from './domain/actions';
import type { Snapshot } from './domain/types';
import { isNative, storage } from './platform/storage';
import { Engine, STATE_KEY } from './sync/engine';
import { httpBackend } from './sync/http';
import { connect, currentAccount, supabaseBackend, supabaseConfigured, type Account } from './sync/supabase';

export const engine = new Engine(storage);
export const useView = () => useSyncExternalStore(engine.subscribe, engine.getView);
/** Servidor próprio: a página diz que existe sessão por senha da casa. */
export const standalone = document.body.dataset.standalone === 'true';

export interface Notice {
  id: number;
  text: string;
  error?: boolean;
  undo?: () => void;
}
function box<T>(value: T) {
  const listeners = new Set<() => void>();
  const get = () => value;
  const set = (next: T) => {
    value = next;
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}
export const notice = box<Notice | null>(null);
/** undefined = ainda a verificar; null = sem sessão. */
export const account = box<Account | null | undefined>(supabaseConfigured ? undefined : null);

let sequence = 0;
let hide: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, extra: Partial<Notice> = {}) {
  clearTimeout(hide);
  notice.set({ id: ++sequence, text, ...extra });
  hide = setTimeout(() => notice.set(null), extra.undo ? 7000 : 4000);
}

/** Aplica uma alteração. Devolve false (e explica) se não for possível. */
export function act(change: (s: Snapshot) => Snapshot, done?: string): boolean {
  const before = engine.getView().state;
  try {
    const after = change(before);
    engine.commit(after);
    if (done)
      say(done, {
        undo: () => {
          if (engine.getView().state !== after) return say('Já houve outra alteração depois desta.', { error: true });
          engine.commit(before);
          say('Alteração desfeita.');
        },
      });
    return true;
  } catch (e) {
    if (!(e instanceof ActionError)) throw e;
    say(e.message, { error: true });
    return false;
  }
}

/** Liga ao Supabase com a sessão atual. Sem sessão ou sem casa, a app funciona só no aparelho. */
export async function refreshAccount() {
  const client = await connect(storage);
  const current = await currentAccount(client);
  account.set(current);
  await engine.attach(current?.household ? supabaseBackend(client, current.household.id) : null);
}

export async function start() {
  await engine.load();
  const check = () => {
    if (document.visibilityState === 'visible') void engine.sync();
  };
  for (const event of ['online', 'focus']) window.addEventListener(event, check);
  document.addEventListener('visibilitychange', check);
  setInterval(check, 30_000);
  if (!isNative) window.addEventListener('storage', (e) => e.key === STATE_KEY && void engine.reload());

  if (supabaseConfigured) refreshAccount().catch(() => account.set(account.get() ?? null));
  else if (!isNative) void engine.attach(httpBackend());

  if (!isNative && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

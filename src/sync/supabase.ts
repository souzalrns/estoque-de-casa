import type { SupabaseClient } from '@supabase/supabase-js';
import type { Snapshot } from '../domain/types';
import type { Storage } from '../platform/storage';
import { SyncError, type Backend } from './backend';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && key);

let client: Promise<SupabaseClient> | null = null;
/** A biblioteca só é carregada quando o Supabase está configurado. */
export function connect(storage: Storage): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url!, key!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: { getItem: storage.get, setItem: storage.set, removeItem: storage.remove },
      },
    }),
  );
  return client;
}

export interface Household {
  id: string;
  name: string;
}
export interface Account {
  email: string;
  household: Household | null;
}

const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/already registered|already been registered/i, 'Já existe uma conta com esse e-mail. Use Entrar.'],
  [/email not confirmed/i, 'Confirme o e-mail que recebeu e volte a entrar.'],
  [/password should|weak password/i, 'A senha é fraca. Use pelo menos 10 caracteres.'],
  [/rate limit|too many/i, 'Muitas tentativas. Aguarde um minuto.'],
  [/convite/i, 'O código não existe, já foi usado ou passou do prazo.'],
  [/fetch|network/i, 'Sem ligação. Tente de novo.'],
];
export const friendly = (e: unknown) => {
  const text = (e as { message?: string })?.message ?? '';
  return MESSAGES.find(([re]) => re.test(text))?.[1] ?? 'Não foi possível concluir. Tente de novo.';
};
async function rpc<T>(c: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await c.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export async function currentAccount(c: SupabaseClient): Promise<Account | null> {
  const { data } = await c.auth.getSession();
  const user = data.session?.user;
  if (!user) return null;
  const { data: rows, error } = await c.from('households').select('id, name').limit(1);
  if (error) throw error;
  return { email: user.email ?? '', household: (rows?.[0] as Household) ?? null };
}
export async function signIn(c: SupabaseClient, email: string, password: string) {
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
/** Devolve false quando ainda falta confirmar o e-mail. */
export async function signUp(c: SupabaseClient, email: string, password: string): Promise<boolean> {
  const { data, error } = await c.auth.signUp({ email, password });
  if (error) throw error;
  return Boolean(data.session);
}
export const signOut = async (c: SupabaseClient) => void (await c.auth.signOut({ scope: 'local' }));
export const createHousehold = (c: SupabaseClient, name: string) => rpc<string>(c, 'create_household', { p_name: name });
export const createInvite = (c: SupabaseClient) => rpc<string>(c, 'create_invite');
export const joinHousehold = (c: SupabaseClient, code: string) => rpc<string>(c, 'join_household', { p_code: code });
export const leaveHousehold = (c: SupabaseClient) => rpc<void>(c, 'leave_household');
export const deleteAccount = (c: SupabaseClient) => rpc<void>(c, 'delete_account');

function fail(error: { code?: string; message?: string }): never {
  if (error.code === '42501' || error.code === 'PGRST301' || /jwt/i.test(error.message ?? '')) throw new SyncError('auth');
  if (error.code === '54000') throw new SyncError('too-big');
  if (error.code === '22023') throw new SyncError('rejected');
  throw new SyncError('unavailable', error.message);
}

export function supabaseBackend(c: SupabaseClient, household: string): Backend {
  return {
    scope: `supabase:${household}`,
    async read(known) {
      // Primeiro só a revisão: evita gastar o tráfego grátis a cada verificação.
      const head = await c.from('household_state').select('revision').eq('household_id', household).maybeSingle();
      if (head.error) fail(head.error);
      if (!head.data) return { revision: 0, data: null };
      if (known !== null && Number(head.data.revision) === known) return { revision: known, data: null, unchanged: true };
      const full = await c.from('household_state').select('revision, snapshot').eq('household_id', household).single();
      if (full.error) fail(full.error);
      return { revision: Number(full.data.revision), data: full.data.snapshot };
    },
    async write(revision, data: Snapshot) {
      const { data: saved, error } = await c.rpc('save_state', { p_household: household, p_revision: revision, p_snapshot: data });
      if (error) fail(error);
      return saved === null ? { ok: false } : { ok: true, revision: Number(saved) };
    },
  };
}

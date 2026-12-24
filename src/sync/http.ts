import type { Snapshot } from '../domain/types';
import { SyncError, type Backend, type RemoteState, type WriteResult } from './backend';

const isJson = (r: Response) => r.headers.get('content-type')?.includes('application/json');

/** Servidor na mesma origem: ChatGPT Sites (D1) ou servidor próprio (SQLite). */
export function httpBackend(fetcher: typeof fetch = (...a) => fetch(...a)): Backend {
  const check = (r: Response) => {
    // Sessão terminada no Sites: o pedido é levado para a página de entrada.
    if (r.redirected) throw new SyncError('auth');
    // Alojamento só de ficheiros: responde 404 ou devolve a própria página. Não há servidor de casa.
    if (r.status === 404 || r.status === 405 || (r.ok && !isJson(r))) throw new SyncError('none');
    if (r.status === 401) throw new SyncError('auth');
    if (r.status === 413) throw new SyncError('too-big');
    if (r.status === 422 || r.status === 400) throw new SyncError('rejected');
    if (!r.ok && r.status !== 409) throw new SyncError('unavailable', String(r.status));
  };
  return {
    scope: 'servidor',
    async read(known) {
      const r = await fetcher('./api/state' + (known === null ? '' : `?revision=${known}`), { cache: 'no-store', credentials: 'same-origin' });
      check(r);
      return (await r.json()) as RemoteState;
    },
    async write(revision, data: Snapshot): Promise<WriteResult> {
      const r = await fetcher('./api/state', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, data }),
      });
      check(r);
      if (r.status === 409) return { ok: false };
      return { ok: true, revision: ((await r.json()) as { revision: number }).revision };
    },
  };
}

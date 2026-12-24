import { emptySnapshot, hasContent } from '../domain/actions';
import { merge, type MergeConflict, type Side } from '../domain/merge';
import { normalize } from '../domain/normalize';
import type { Snapshot } from '../domain/types';
import type { Storage } from '../platform/storage';
import { SyncError, type Backend } from './backend';

// Mesmas chaves da primeira versão: quem já usa a app no mesmo endereço não perde nada ao atualizar.
export const STATE_KEY = 'estq-casa-demo-v1';
export const META_KEY = `${STATE_KEY}-cloud-v1`;
export const RECOVERY_KEY = `${STATE_KEY}-recuperacao`;

export type SyncStatus = 'device' | 'pending' | 'syncing' | 'saved' | 'offline' | 'conflict' | 'auth' | 'error' | 'rejected' | 'too-big';

interface Meta {
  revision: number | null;
  dirty: boolean;
  /** Última versão conhecida pelos dois lados: a referência para juntar alterações. */
  base: Snapshot | null;
  scope: string | null;
}
export interface Conflict {
  items: MergeConflict[];
  /** Sem versão comum: escolhe-se a casa inteira. */
  whole: boolean;
}
export interface View {
  state: Snapshot;
  status: SyncStatus;
  conflict: Conflict | null;
  /** false quando o aparelho não deixa guardar. */
  persisted: boolean;
  /** Dados antigos ilegíveis foram postos de lado, não apagados. */
  recovered: boolean;
}

export class Engine {
  private view: View = { state: emptySnapshot(), status: 'device', conflict: null, persisted: true, recovered: false };
  private meta: Meta = { revision: null, dirty: false, base: null, scope: null };
  private backend: Backend | null = null;
  private remote: { revision: number; data: Snapshot } | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();

  constructor(private storage: Storage, private delay = 450) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getView = () => this.view;
  get dirty() {
    return this.meta.dirty;
  }
  private emit(patch: Partial<View>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  async load() {
    try {
      const raw = await this.storage.get(STATE_KEY);
      let state: Snapshot | null = null;
      if (raw) {
        try {
          state = normalize(JSON.parse(raw));
        } catch {
          /* tratado abaixo */
        }
        if (!state) {
          await this.storage.set(RECOVERY_KEY, raw);
          this.view.recovered = true;
        }
      }
      this.meta = this.readMeta(await this.storage.get(META_KEY), state);
      this.emit({ state: state ?? emptySnapshot() });
    } catch {
      this.emit({ persisted: false });
    }
  }
  private readMeta(raw: string | null, state: Snapshot | null): Meta {
    // Sem estado legível, o que vier do servidor é que vale: nunca enviar uma casa vazia por cima.
    if (!state) return { revision: null, dirty: false, base: null, scope: null };
    try {
      const m = JSON.parse(raw ?? 'null');
      if (m && typeof m.dirty === 'boolean' && (m.revision === null || Number.isSafeInteger(m.revision)))
        return { revision: m.revision, dirty: m.dirty, base: normalize(m.base) ?? (m.dirty ? null : state), scope: m.scope ?? null };
    } catch {
      /* meta ilegível: tratar como primeira ligação */
    }
    return { revision: null, dirty: hasContent(state), base: null, scope: null };
  }
  private persist() {
    const state = JSON.stringify(this.view.state);
    const meta = JSON.stringify(this.meta);
    this.saving = this.saving.then(async () => {
      try {
        await this.storage.set(STATE_KEY, state);
        await this.storage.set(META_KEY, meta);
        if (!this.view.persisted) this.emit({ persisted: true });
      } catch {
        if (this.view.persisted) this.emit({ persisted: false });
      }
    });
    return this.saving;
  }

  /** Outro separador do mesmo navegador gravou: usar a versão dele em vez de a sobrescrever. */
  async reload() {
    if (this.running) await this.running;
    const [raw, meta] = [await this.storage.get(STATE_KEY), await this.storage.get(META_KEY)];
    if (!raw) return;
    try {
      const state = normalize(JSON.parse(raw));
      if (!state) return;
      this.meta = this.readMeta(meta, state);
      this.emit({ state });
    } catch {
      /* gravação a meio: chega novo aviso a seguir */
    }
  }

  commit(state: Snapshot) {
    if (state === this.view.state) return;
    this.meta.dirty = true;
    this.emit({ state, ...(this.backend && !this.view.conflict ? { status: 'pending' as const } : {}) });
    void this.persist();
    if (this.backend) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.sync(), this.delay);
    }
  }

  attach(backend: Backend | null) {
    clearTimeout(this.timer);
    this.backend = backend;
    this.remote = null;
    if (backend && this.meta.scope !== null && this.meta.scope !== backend.scope)
      this.meta = { revision: null, base: null, dirty: hasContent(this.view.state), scope: backend.scope };
    this.emit({ conflict: null, status: backend ? 'pending' : 'device' });
    return backend ? this.sync() : Promise.resolve();
  }

  sync(): Promise<void> {
    if (!this.backend || this.view.conflict) return Promise.resolve();
    this.running ??= this.run(this.backend).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(backend: Backend) {
    const stale = () => backend !== this.backend;
    try {
      this.emit({ status: 'syncing' });
      for (let attempt = 0; attempt < 5; attempt++) {
        const remote = await backend.read(this.meta.revision);
        if (stale()) return;
        this.meta.scope = backend.scope;
        const moved = !remote.unchanged && remote.revision !== this.meta.revision;

        if (moved && remote.data) {
          const data = normalize(remote.data);
          if (!data) throw new SyncError('rejected');
          if (!this.meta.dirty || !hasContentOrBase(this.view.state, this.meta.base)) {
            this.accept(remote.revision, data);
            return;
          }
          const result = this.meta.base ? merge(this.meta.base, this.view.state, data) : null;
          if (!result || result.conflicts.length) {
            this.remote = { revision: remote.revision, data };
            this.emit({ status: 'conflict', conflict: { whole: !result, items: result?.conflicts ?? [] } });
            return;
          }
          this.meta = { ...this.meta, revision: remote.revision, base: data, dirty: true };
          this.emit({ state: result.state });
          void this.persist();
        } else if (moved) {
          // Servidor vazio: enviar o que houver aqui.
          this.meta = { ...this.meta, revision: remote.revision, base: null, dirty: hasContent(this.view.state) };
        }

        if (!this.meta.dirty) {
          void this.persist();
          this.emit({ status: 'saved' });
          return;
        }
        const sent = this.view.state;
        const written = await backend.write(this.meta.revision ?? 0, sent);
        if (stale()) return;
        if (!written.ok) continue;
        this.meta = { ...this.meta, revision: written.revision, base: sent, dirty: this.view.state !== sent };
        void this.persist();
        if (!this.meta.dirty) {
          this.emit({ status: 'saved' });
          return;
        }
      }
      this.emit({ status: 'pending' });
    } catch (e) {
      if (stale()) return;
      const kind = e instanceof SyncError ? e.kind : null;
      if (kind === 'none' && this.meta.revision === null) {
        this.backend = null;
        this.emit({ status: 'device' });
      } else if (kind === 'auth' || kind === 'rejected' || kind === 'too-big') this.emit({ status: kind });
      else this.emit({ status: globalThis.navigator?.onLine === false ? 'offline' : 'error' });
    }
  }
  private accept(revision: number, data: Snapshot) {
    this.meta = { ...this.meta, revision, base: data, dirty: false };
    this.emit({ state: data, status: 'saved', conflict: null });
    void this.persist();
  }

  resolve(side: Side) {
    const { remote } = this;
    if (!remote) return Promise.resolve();
    this.remote = null;
    const { base } = this.meta;
    if (!base && side === 'remote') {
      this.accept(remote.revision, remote.data);
      return Promise.resolve();
    }
    const state = base ? merge(base, this.view.state, remote.data, side).state : this.view.state;
    this.meta = { ...this.meta, revision: remote.revision, base: remote.data, dirty: true };
    this.emit({ state, conflict: null, status: 'pending' });
    void this.persist();
    return this.sync();
  }

  /** Apaga a cópia deste aparelho ao terminar sessão. */
  async clear() {
    clearTimeout(this.timer);
    this.backend = null;
    this.remote = null;
    await this.saving;
    this.meta = { revision: null, dirty: false, base: null, scope: null };
    for (const k of [STATE_KEY, META_KEY, RECOVERY_KEY]) await this.storage.remove(k);
    this.emit({ state: emptySnapshot(), status: 'device', conflict: null });
  }
}

/** Um aparelho novo e vazio não tem nada a defender contra a versão do servidor. */
const hasContentOrBase = (s: Snapshot, base: Snapshot | null) => hasContent(s) || base !== null;

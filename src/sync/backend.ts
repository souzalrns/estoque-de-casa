import type { Snapshot } from '../domain/types';

export interface RemoteState {
  revision: number;
  data: unknown;
  /** true quando a revisão pedida continua a ser a última: os dados não são reenviados. */
  unchanged?: boolean;
}
export type WriteResult = { ok: true; revision: number } | { ok: false };

/** Onde a casa é guardada. A app não sabe se é o ChatGPT Sites, o servidor próprio ou o Supabase. */
export interface Backend {
  /** Identifica a casa. Se mudar, o histórico de sincronização local deixa de valer. */
  scope: string;
  read(known: number | null): Promise<RemoteState>;
  /** Só grava se `revision` ainda for a última. */
  write(revision: number, data: Snapshot): Promise<WriteResult>;
}

export type SyncErrorKind = 'auth' | 'unavailable' | 'rejected' | 'too-big' | 'none';
export class SyncError extends Error {
  constructor(public kind: SyncErrorKind, detail = '') {
    super(detail || kind);
  }
}

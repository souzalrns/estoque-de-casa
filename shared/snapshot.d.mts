import type { Snapshot } from '../src/domain/types';
export const MAX_BYTES: number;
export const MAX_STEPS: number;
export function validSnapshot(value: unknown): value is Snapshot;

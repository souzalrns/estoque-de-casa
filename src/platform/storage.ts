import { Capacitor } from '@capacitor/core';

// Na web usa localStorage. Nas apps usa o armazenamento nativo, que o sistema não apaga para libertar espaço.
export interface Storage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const isNative = Capacitor.isNativePlatform();

const web: Storage = {
  get: async (k) => localStorage.getItem(k),
  set: async (k, v) => localStorage.setItem(k, v),
  remove: async (k) => localStorage.removeItem(k),
};

const native: Storage = {
  get: async (key) => (await (await import('@capacitor/preferences')).Preferences.get({ key })).value,
  set: async (key, value) => (await import('@capacitor/preferences')).Preferences.set({ key, value }),
  remove: async (key) => (await import('@capacitor/preferences')).Preferences.remove({ key }),
};

export const storage: Storage = isNative ? native : web;

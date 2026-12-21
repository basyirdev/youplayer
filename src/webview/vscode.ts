import { signal } from '@preact/signals';
import type { ToHost, ViewState } from '../types.ts';

declare function acquireVsCodeApi(): { postMessage(m: unknown): void; getState(): any; setState(s: unknown): void };
const api = acquireVsCodeApi();

export const send = (m: ToHost) => api.postMessage(m);
export const st = signal<ViewState | null>(null);

/** Tab aktif disimpan di state webview supaya selamat saat view dimuat ulang. */
export const ui = signal<{ tab: string }>({ tab: 'favorites', ...api.getState() });
export const setTab = (tab: string) => { ui.value = { ...ui.value, tab }; api.setState(ui.value); };

/** String UI: kunci = teks Inggris; terjemahan dari bundle l10n extension (package.nls / l10n/bundle.l10n.*.json). */
export const t = (key: string, ...args: (string | number)[]) =>
  (st.value?.l10n?.[key] ?? key).replace(/\{(\d+)\}/g, (_, i) => String(args[+i] ?? ''));

export const fmt = (s: number) => {
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};

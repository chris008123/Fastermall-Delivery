import Constants from 'expo-constants';
import { API_BASE_URL } from '@/src/config/env';

// GET /app/config?app=partner&version=1.2.0 (no sign-in). The oldest app
// version still allowed, where to get the update, the maintenance notice, and
// the links to the privacy policy and terms.
// Below the minimum the app shows "Update the app" and nothing else, so an
// old app never runs against a backend it no longer matches.

export interface AppConfig {
  minVersion: string | null;
  updateRequired: boolean;
  updateUrl: string | null;
  maintenance: { enabled: boolean; message: string | null };
  /** Where the privacy policy and terms are published. Null until set on the server. */
  legal: { privacyUrl: string | null; termsUrl: string | null };
}

/** This build's version (app.json "version"). */
export const APP_VERSION: string | null = Constants.expoConfig?.version ?? null;

/** "1.10.2" vs "1.9": -1, 0 or 1, the same way the server compares. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
/** A link the app is willing to open: https only. */
const httpsUrl = (v: unknown) => {
  const s = str(v)?.trim() ?? null;
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : null;
};

/** Null when the answer isn't a config (an old server, a proxy page). */
export function parseAppConfig(raw: unknown): AppConfig | null {
  const body = raw && typeof raw === 'object' && 'data' in raw && 'success' in raw ? (raw as { data: unknown }).data : raw;
  if (!body || typeof body !== 'object') return null;
  const r = body as Record<string, unknown>;
  const m = (r.maintenance && typeof r.maintenance === 'object' ? r.maintenance : {}) as Record<string, unknown>;
  const l = (r.legal && typeof r.legal === 'object' ? r.legal : {}) as Record<string, unknown>;
  return {
    minVersion: str(r.minVersion),
    updateRequired: r.updateRequired === true,
    updateUrl: str(r.updateUrl),
    maintenance: { enabled: m.enabled === true, message: str(m.message) },
    legal: { privacyUrl: httpsUrl(l.privacyUrl), termsUrl: httpsUrl(l.termsUrl) },
  };
}

/** The server's answer, or the minimum checked here when it didn't get the version. */
export function mustUpdate(config: AppConfig | null, version: string | null): boolean {
  if (!config) return false;
  if (config.updateRequired) return true;
  return !!(config.minVersion && version && compareVersions(version, config.minVersion) < 0);
}

// The last answer, kept so the settings screens don't ask again.
let lastConfig: AppConfig | null = null;

/** For tests. */
export function resetAppConfigCache() {
  lastConfig = null;
}

/** Never throws: without an answer the app carries on as normal. */
export async function fetchAppConfig(version: string | null = APP_VERSION, timeoutMs = 8000): Promise<AppConfig | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const q = `app=partner${version && /^\d+(\.\d+){0,3}(-[A-Za-z0-9.]+)?$/.test(version) ? `&version=${encodeURIComponent(version)}` : ''}`;
    const res = await fetch(`${API_BASE_URL}/app/config?${q}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const config = parseAppConfig(await res.json());
    if (config) lastConfig = config;
    return config;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Where to send the partner for the update: the admin's link, else the Play Store page. */
export function storeUrl(config: AppConfig | null, platform: string): string | null {
  if (config?.updateUrl) return config.updateUrl;
  const pkg = Constants.expoConfig?.android?.package;
  return platform === 'android' && pkg ? `market://details?id=${pkg}` : null;
}

/**
 * The address of the privacy policy or the terms, from the server. Null when
 * the server can't be reached or no page is published: the screens then say
 * so, and never open an address written into the app.
 */
export async function legalPageUrl(kind: 'privacy' | 'terms'): Promise<string | null> {
  const config = lastConfig ?? (await fetchAppConfig());
  return (kind === 'privacy' ? config?.legal.privacyUrl : config?.legal.termsUrl) ?? null;
}

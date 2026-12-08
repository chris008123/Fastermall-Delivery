// M4: the app reads GET /app/config and asks to be updated below the
// minimum version. Without an answer it carries on.
import { compareVersions, fetchAppConfig, mustUpdate, parseAppConfig } from '@/src/services/appConfig';

const config = (over: Record<string, unknown> = {}) => ({
  app: 'partner', minVersion: '1.2.0', updateRequired: false, updateUrl: null,
  maintenance: { enabled: false, message: 'x' }, ...over,
});

describe('app config', () => {
  it('compares versions the way the server does', () => {
    expect(compareVersions('1.10.0', '1.9')).toBe(1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('0.1.0', '1.0.0')).toBe(-1);
  });

  it('reads the config, wrapped or not', () => {
    expect(parseAppConfig({ success: true, data: config() })?.minVersion).toBe('1.2.0');
    expect(parseAppConfig(config({ maintenance: { enabled: true, message: 'Back at 6' } }))?.maintenance).toEqual({ enabled: true, message: 'Back at 6' });
    expect(parseAppConfig('<html>')).toBeNull();
  });

  it('must update when the server says so, or below the minimum', () => {
    expect(mustUpdate(parseAppConfig(config({ updateRequired: true })), '9.9.9')).toBe(true);
    expect(mustUpdate(parseAppConfig(config()), '1.1.9')).toBe(true);
    expect(mustUpdate(parseAppConfig(config()), '1.2.0')).toBe(false);
    expect(mustUpdate(parseAppConfig(config({ minVersion: null })), '0.1.0')).toBe(false);
    expect(mustUpdate(null, '0.1.0')).toBe(false);
  });

  it('sends its version and never throws', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, data: config() }) });
    global.fetch = fetchMock as never;
    await expect(fetchAppConfig('1.0.0')).resolves.toMatchObject({ minVersion: '1.2.0' });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/app\/config\?app=partner&version=1\.0\.0$/);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchAppConfig('1.0.0')).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    await expect(fetchAppConfig('1.0.0')).resolves.toBeNull();
  });
});

// The privacy policy and terms used to open a placeholder address written
// into the app. They now come from the server (GET /app/config → legal).
describe('legal pages', () => {
  const { legalPageUrl, resetAppConfigCache } = require('@/src/services/appConfig');
  const legal = { privacyUrl: 'https://api.example/legal/privacy/page', termsUrl: 'https://api.example/legal/terms/page' };
  const answer = (body: unknown) => ({ ok: true, json: async () => ({ success: true, data: body }) });

  beforeEach(() => resetAppConfigCache());

  it('reads the two links from the config', () => {
    expect(parseAppConfig(config({ legal }))?.legal).toEqual(legal);
    expect(parseAppConfig(config())?.legal).toEqual({ privacyUrl: null, termsUrl: null });
  });

  it('only accepts https links', () => {
    expect(parseAppConfig(config({ legal: { privacyUrl: 'http://x.co/p', termsUrl: 'javascript:alert(1)' } }))?.legal).toEqual({ privacyUrl: null, termsUrl: null });
  });

  it('gives the link the server sent, asking once', async () => {
    const fetchMock = jest.fn().mockResolvedValue(answer(config({ legal })));
    global.fetch = fetchMock as never;
    await expect(legalPageUrl('privacy')).resolves.toBe(legal.privacyUrl);
    await expect(legalPageUrl('terms')).resolves.toBe(legal.termsUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gives nothing when the server cannot be reached or has no link, never a made-up address', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as never;
    await expect(legalPageUrl('privacy')).resolves.toBeNull();
    global.fetch = jest.fn().mockResolvedValue(answer(config())) as never;
    await expect(legalPageUrl('terms')).resolves.toBeNull();
  });
});

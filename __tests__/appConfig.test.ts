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

/* eslint-disable import/first -- jest.mock() must come before the imports it replaces */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));
jest.mock('@/src/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('@/src/services/monitoring', () => ({ reportError: jest.fn() }));

import * as fs from 'fs';
import * as path from 'path';
import * as Notifications from 'expo-notifications';
import { apiFetch } from '@/src/services/api';
import { reportError } from '@/src/services/monitoring';
import { registerForPush } from '@/src/services/push';

const getToken = Notifications.getExpoPushTokenAsync as jest.Mock;
const getPermission = Notifications.getPermissionsAsync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getPermission.mockResolvedValue({ granted: true, canAskAgain: true });
});

describe('registerForPush', () => {
  it('sends this phone to the server', async () => {
    getToken.mockResolvedValue({ data: 'ExponentPushToken[abc]' });
    await expect(registerForPush()).resolves.toBe(true);
    expect(apiFetch).toHaveBeenCalledWith('/notifications/devices', expect.objectContaining({ method: 'POST' }));
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports why a phone could not register instead of hiding it', async () => {
    const error = new Error('Default FirebaseApp is not initialized');
    getToken.mockRejectedValue(error);
    await expect(registerForPush()).resolves.toBe(false);
    expect(reportError).toHaveBeenCalledWith(error, { where: 'registerForPush' });
  });

  it('does not report a partner who said no to notifications', async () => {
    getPermission.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(registerForPush()).resolves.toBe(false);
    expect(reportError).not.toHaveBeenCalled();
  });
});

describe('Firebase file for Android pushes', () => {
  it('is named in app.json and covers this app', () => {
    const root = path.join(__dirname, '..');
    const { android } = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
    expect(android.googleServicesFile).toBe('./google-services.json');
    const firebase = JSON.parse(fs.readFileSync(path.join(root, android.googleServicesFile), 'utf8'));
    const packages = firebase.client.map(
      (c: { client_info: { android_client_info: { package_name: string } } }) => c.client_info.android_client_info.package_name,
    );
    expect(packages).toContain(android.package);
  });
});

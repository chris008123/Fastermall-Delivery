import { Alert, Linking } from 'react-native';
import { legalPageUrl } from '@/src/services/appConfig';

const TITLE = { privacy: 'Privacy policy', terms: 'Terms of service' } as const;

/** Opens the privacy policy or the terms in the browser, at the address the
 * server gives (GET /app/config). Says so when it can't. */
export async function openLegalPage(kind: 'privacy' | 'terms'): Promise<void> {
  const url = await legalPageUrl(kind);
  if (!url) {
    Alert.alert(TITLE[kind], "We couldn't open this page right now. Check your connection and try again.");
    return;
  }
  Linking.openURL(url).catch(() => {
    Alert.alert(TITLE[kind], "We couldn't open this page on your phone.");
  });
}

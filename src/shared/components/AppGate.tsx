import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { APP_VERSION, fetchAppConfig, mustUpdate, storeUrl, type AppConfig } from '@/src/services/appConfig';
import { colors } from '@/src/theme';

// Asked again when the app comes back to the front, at most this often.
const RECHECK_MS = 5 * 60 * 1000;

/**
 * Checks GET /app/config on start and when the app comes back to the front.
 * Below the minimum version only "Update the app" is shown. Maintenance is a
 * notice, not a block: a partner carrying an order must still be able to
 * finish it. Without an answer (offline, old server) nothing changes.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const lastCheck = useRef(0);

  useEffect(() => {
    let alive = true;
    const check = () => {
      lastCheck.current = Date.now();
      void fetchAppConfig().then((c) => {
        if (alive && c) setConfig(c);
      });
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && Date.now() - lastCheck.current > RECHECK_MS) check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  if (mustUpdate(config, APP_VERSION)) return <UpdateRequired config={config} />;
  return (
    <>
      {children}
      {config?.maintenance.enabled ? <MaintenanceNotice message={config.maintenance.message} /> : null}
    </>
  );
}

function UpdateRequired({ config }: { config: AppConfig | null }) {
  const insets = useSafeAreaInsets();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const url = storeUrl(config, Platform.OS);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32, paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: theme.background }}>
      <Text className="text-h1 font-bold" style={{ color: theme.text, textAlign: 'center' }}>Update the app</Text>
      <Text className="text-body" style={{ color: theme.textSecondary, textAlign: 'center' }}>
        This version of Fastermall Partner is too old to keep working. Install the latest version to carry on; your account and earnings are safe.
      </Text>
      {url ? (
        <AnimatedPressable
          onPress={() => void Linking.openURL(url).catch(() => {})}
          scaleTo={0.96}
          accessibilityRole="button"
          accessibilityLabel="Update now"
          style={{ marginTop: 8, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 999, backgroundColor: colors.partner.orange }}
        >
          <Text className="text-body-lg font-semibold" style={{ color: '#ffffff' }}>Update now</Text>
        </AnimatedPressable>
      ) : (
        <Text className="text-body" style={{ color: theme.text, textAlign: 'center' }}>Get it from the app store, or ask Fastermall for the latest version.</Text>
      )}
      {APP_VERSION ? <Text className="text-caption" style={{ color: theme.textSecondary }}>This version: {APP_VERSION}</Text> : null}
    </View>
  );
}

function MaintenanceNotice({ message }: { message: string | null }) {
  const insets = useSafeAreaInsets();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  return (
    <View
      pointerEvents="none"
      accessibilityRole="alert"
      style={{ position: 'absolute', top: insets.top + 32, left: 16, right: 16, zIndex: 60, alignItems: 'center' }}
    >
      <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: theme.borderStrong, backgroundColor: theme.surfaceRaised }}>
        <Text className="text-caption font-medium" style={{ color: theme.text, textAlign: 'center' }}>
          {message ?? 'Fastermall is under maintenance. Some things may not work for a while.'}
        </Text>
      </View>
    </View>
  );
}

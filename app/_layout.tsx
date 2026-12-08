import '../global.css';

import {
  Fredoka_400Regular,
  Fredoka_500Medium,
  Fredoka_600SemiBold,
  Fredoka_700Bold,
  useFonts,
} from '@expo-google-fonts/fredoka';
// Money font. Deep imports so only the three weights we use are bundled.
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppGate } from '@/src/shared/components/AppGate';
import { BootErrorScreen } from '@/src/shared/components/BootErrorScreen';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useStoreHydrated } from '@/src/shared/hooks/useStoreHydrated';
import { ToastProvider } from '@/src/shared/toast/ToastProvider';
import { useAuthStore } from '@/src/stores/authStore';
import { useSettingsStore } from '@/src/stores/settingsStore';
import { colors } from '@/src/theme';

import { initMonitoring, reportError, wrapWithMonitoring } from '@/src/services/monitoring';

initMonitoring();

/** Catches an error thrown while a screen draws, reports it, and offers a retry. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  return <BootErrorScreen message={error.message} onRetry={() => void retry()} />;
}

try {
  SplashScreen.preventAutoHideAsync();
} catch {
  // no-op — splash screen may already be hidden on some platforms
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_400Regular,
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  const { isDark } = useResolvedTheme();

  const hydrate = useAuthStore(
    (state) => state.hydrate,
  );

  const isHydrating = useAuthStore(
    (state) => state.isHydrating,
  );

  const settingsHydrated = useStoreHydrated(useSettingsStore);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (fontError) {
      setBootError(String(fontError));
      setReady(true);
    }
  }, [fontError]);

  const initializeApp = useCallback(async () => {
    try {
      await hydrate();
    } catch (error) {
      setBootError(
        error instanceof Error
          ? error.message
          : 'Unable to initialize authentication.',
      );
    } finally {
      await SplashScreen.hideAsync().catch(() => {});
      setReady(true);
    }
  }, [hydrate]);

  useEffect(() => {
    if (!fontsLoaded) {
      return;
    }

    void initializeApp();
  }, [fontsLoaded, initializeApp]);

  if (!ready || isHydrating || !settingsHydrated) {
    return null;
  }

  if (bootError) {
    return (
      <BootErrorScreen
        message={bootError}
        onRetry={() => {
          setBootError(null);
          void initializeApp();
        }}
      />
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View
        className={`flex-1 ${isDark ? 'dark' : ''}`}
      >
        <SafeAreaProvider>
          <StatusBar
            style={isDark ? 'light' : 'dark'}
          />

          <ToastProvider>
            <AppGate>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: {
                    backgroundColor: isDark
                      ? colors.dark.background
                      : colors.light.background,
                  },
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="(auth)" />
                <Stack.Screen name="(partner)" />
              </Stack>
            </AppGate>
          </ToastProvider>
        </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}

export default wrapWithMonitoring(RootLayout);

import { router } from 'expo-router';
import { AlertTriangle, Database, Download, FileText, MapPin, ScrollText, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/src/shared/components/BackButton';
import { GlassView } from '@/src/shared/components/GlassView';
import { SettingsRow, SettingsRowSpacer } from '@/src/shared/components/SettingsRow';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { colors } from '@/src/theme';
import { exportMyData } from '@/src/services/account';
import { useScreenBottomPadding } from '@/src/shared/hooks/useScreenBottomPadding';

// Placeholder domain — swap for the real legal-pages URL once Fastermall
// publishes one; kept as a single constant so that's a one-line change.
const LEGAL_BASE_URL = 'https://fastermall.com';

export default function PrivacyScreen() {
  const insets = useSafeAreaInsets();
  const bottomPadding = useScreenBottomPadding();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;

  const openLegal = (path: string) => {
    Linking.openURL(`${LEGAL_BASE_URL}${path}`).catch(() => {});
  };

  const [exporting, setExporting] = useState(false);
  const requestDataExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportMyData();
    } catch (e) {
      Alert.alert('Download my data', e instanceof Error ? e.message : 'Could not get your data. Try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: bottomPadding, gap: 20 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>Privacy & data</Text>
      </View>

      <View style={{ gap: 8 }}>
        <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginLeft: 4 }}>
          POLICIES
        </Text>
        <GlassView radius="card" style={{ paddingHorizontal: 16, paddingVertical: 2 }}>
          <SettingsRow
            icon={FileText}
            iconColor={colors.accent.blue}
            iconBg="rgba(59, 130, 196, 0.14)"
            label="Privacy policy"
            onPress={() => openLegal('/privacy')}
          />
          <SettingsRowSpacer />
          <SettingsRow
            icon={ScrollText}
            iconColor={colors.accent.blue}
            iconBg="rgba(59, 130, 196, 0.14)"
            label="Terms of service"
            onPress={() => openLegal('/terms')}
          />
        </GlassView>
      </View>

      <View style={{ gap: 8 }}>
        <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginLeft: 4 }}>
          YOUR DATA
        </Text>
        <GlassView radius="card" style={{ paddingHorizontal: 16, paddingVertical: 2 }}>
          <SettingsRow
            icon={MapPin}
            iconColor={colors.laundry.blue}
            iconBg={colors.laundry.blueTint}
            label="Permissions"
            description="Camera and photo access on this phone"
            onPress={() => router.push('/settings/permissions')}
          />
          <SettingsRowSpacer />
          <SettingsRow
            icon={Database}
            iconColor={colors.accent.purple}
            iconBg="rgba(139, 92, 246, 0.14)"
            label="Data usage"
            description="See what account data is stored"
            onPress={() =>
              Alert.alert(
                'Data usage',
                'We store your account and partner profile, your application, deliveries and their stages, earnings, cash-outs and payouts, your documents, support tickets and notifications. "Download my data" gives you all of it.',
              )
            }
          />
          <SettingsRowSpacer />
          <SettingsRow
            icon={Download}
            iconColor={colors.accent.green}
            iconBg="rgba(26, 156, 92, 0.14)"
            label="Download my data"
            description={exporting ? 'Preparing your data…' : 'Save or send a copy of your account data'}
            onPress={() => void requestDataExport()}
          />
        </GlassView>
      </View>

      <View style={{ gap: 8 }}>
        <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginLeft: 4 }}>
          DANGER ZONE
        </Text>
        <GlassView radius="card" style={{ paddingHorizontal: 16, paddingVertical: 2 }}>
          <SettingsRow
            icon={Trash2}
            iconColor={colors.semantic.error}
            iconBg="rgba(214, 69, 69, 0.12)"
            label="Delete account"
            description="Deleted 48 hours after you ask; you can cancel"
            destructive
            onPress={() => router.push('/settings/delete-account')}
          />
        </GlassView>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginLeft: 4 }}>
          <AlertTriangle size={14} color={theme.textSecondary} style={{ marginTop: 2 }} />
          <Text className="text-caption" style={{ color: theme.textSecondary, flex: 1 }}>
            Your account is deleted 48 hours after you ask, and you can cancel until then. Cash out first: money still owed is lost.
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

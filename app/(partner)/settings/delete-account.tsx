import { router } from 'expo-router';
import { AlertTriangle, KeyRound } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/src/shared/components/BackButton';
import { Button } from '@/src/shared/components/Button';
import { GlassView } from '@/src/shared/components/GlassView';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useScreenBottomPadding } from '@/src/shared/hooks/useScreenBottomPadding';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { haptics } from '@/src/shared/utils/haptics';
import { deleteMyAccount } from '@/src/services/account';
import { useAuthStore } from '@/src/stores/authStore';
import { colors } from '@/src/theme';

/**
 * Settings > Privacy & data > Delete account. Deletes the partner account
 * straight away after the password is confirmed, then signs out. The server
 * refuses while a delivery is being carried, a cash-out is waiting or money
 * is still owed, and says which.
 */
export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const bottomPadding = useScreenBottomPadding();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const { show } = useToast();
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (!password) {
      setError('Enter your password to confirm.');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await deleteMyAccount(password);
      haptics.success();
      show('Your account has been deleted.', 'success');
      await useAuthStore.getState().signOut();
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete your account. Try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.background }}
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: bottomPadding, gap: 20 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <BackButton />
          <Text className="text-h1 font-bold" style={{ color: theme.text }}>Delete account</Text>
        </View>

        <GlassView radius="card" style={{ padding: 18, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <AlertTriangle size={20} color={colors.semantic.error} style={{ marginTop: 2 }} />
            <Text className="text-body font-semibold" style={{ color: theme.text, flex: 1 }}>This can’t be undone.</Text>
          </View>
          <Text className="text-body" style={{ color: theme.textSecondary }}>
            Your name, email, phone, payout number, documents and notifications are deleted, and you’re signed out on every phone. Completed deliveries and payment records are kept without your details, for accounting.
          </Text>
          <Text className="text-body" style={{ color: theme.textSecondary }}>
            Before you delete: finish any delivery you’re carrying and cash out what you’re owed. Download your data first if you want a copy.
          </Text>
        </GlassView>

        <View style={{ gap: 6 }}>
          <Text className="text-caption font-medium" style={{ color: theme.textSecondary }}>Your password</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: error ? colors.semantic.error : theme.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: theme.surface }}>
            <KeyRound size={18} color={theme.textSecondary} />
            <TextInput
              accessibilityLabel="Your password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              style={{ flex: 1, fontSize: 16, color: theme.text }}
            />
          </View>
        </View>

        {error ? (
          <Text accessibilityRole="alert" className="text-body" style={{ color: colors.semantic.error }}>{error}</Text>
        ) : null}

        <Button title="Delete my account" variant="destructive" fullWidth loading={deleting} disabled={deleting} onPress={() => void remove()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

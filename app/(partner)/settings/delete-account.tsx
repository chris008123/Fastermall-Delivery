import { AlertTriangle, Clock, KeyRound, Wallet } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/src/shared/components/BackButton';
import { Button } from '@/src/shared/components/Button';
import { GlassView } from '@/src/shared/components/GlassView';
import { PayoutDestinationForm } from '@/src/shared/components/PayoutDestinationForm';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useScreenBottomPadding } from '@/src/shared/hooks/useScreenBottomPadding';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { haptics } from '@/src/shared/utils/haptics';
import { cancelDeletion, getDeletionStatus, requestDeletion, type DeletionStatus } from '@/src/services/account';
import { colors } from '@/src/theme';
import { usePayoutStore } from '@/src/stores/payoutStore';
import { deletionMoneyNote } from '@/src/utils/deletionMoney';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * Settings > Privacy & data > Delete account. The account is deleted 48
 * hours after the request, so a change of mind (or a mistake) can be undone;
 * the partner can keep working meanwhile. Money still owed is paid to their
 * mobile money number first and the deletion waits for it, so a payout
 * number is needed before asking.
 */
export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const bottomPadding = useScreenBottomPadding();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const { show } = useToast();
  const [status, setStatus] = useState<DeletionStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const payout = usePayoutStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getDeletionStatus().then(
      (s) => {
        if (alive) setStatus(s);
      },
      (e: unknown) => {
        if (alive) setLoadError(e instanceof Error ? e.message : 'Could not load your account.');
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const owed = status?.balancePesewas ?? 0;
  // Where what they're owed goes; only needed while something is owed.
  useEffect(() => {
    if (owed > 0 && !payout.loaded && !payout.isLoading && !payout.error) void payout.load();
  }, [owed, payout]);
  const note = status ? deletionMoneyNote(status, payout.destination, status.finalCashOut?.amountPesewas) : null;
  const waitingForNumber = owed > 0 && !payout.loaded;

  const ask = async () => {
    if (!password) return setError('Enter your password to confirm.');
    if (note?.needsPayoutNumber) return setError('Add the mobile money number we should pay you on first.');
    setBusy(true);
    setError(null);
    try {
      const next = await requestDeletion(password);
      setStatus(next);
      setPassword('');
      haptics.success();
      show('Deletion requested. You can cancel it for 48 hours.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the request. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await cancelDeletion());
      haptics.success();
      show('Your account will not be deleted.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel. Try again.');
    } finally {
      setBusy(false);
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

        {!status && !loadError ? <ActivityIndicator color={colors.partner.orange} /> : null}
        {loadError ? (
          <Text accessibilityRole="alert" className="text-body" style={{ color: colors.semantic.error }}>{loadError}</Text>
        ) : null}

        {status?.requested && status.scheduledFor ? (
          <>
            <GlassView radius="card" style={{ padding: 18, gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Clock size={20} color={colors.partner.orange} style={{ marginTop: 2 }} />
                <Text className="text-body font-semibold" style={{ color: theme.text, flex: 1 }}>
                  Your account will be deleted on {when(status.scheduledFor)}.
                </Text>
              </View>
              <Text className="text-body" style={{ color: theme.textSecondary }}>
                Until then everything works as normal. Changed your mind? Cancel below and nothing is deleted.
              </Text>
              {note ? (
                <Text className="text-body" style={{ color: theme.textSecondary }}>{note.text}</Text>
              ) : null}
            </GlassView>
            {error ? <Text accessibilityRole="alert" className="text-body" style={{ color: colors.semantic.error }}>{error}</Text> : null}
            <Button title="Cancel deletion" variant="partner" fullWidth loading={busy} disabled={busy} onPress={() => void undo()} />
          </>
        ) : status ? (
          <>
            <GlassView radius="card" style={{ padding: 18, gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <AlertTriangle size={20} color={colors.semantic.error} style={{ marginTop: 2 }} />
                <Text className="text-body font-semibold" style={{ color: theme.text, flex: 1 }}>Deleting can’t be undone once it happens.</Text>
              </View>
              <Text className="text-body" style={{ color: theme.textSecondary }}>
                Your account is deleted 48 hours after you ask, so you can still cancel. Then your name, email, phone, payout number, documents and notifications are removed and you are signed out on every phone. Completed deliveries and payment records are kept without your details, for accounting.
              </Text>
              <Text className="text-body" style={{ color: theme.textSecondary }}>
                Finish any delivery you’re carrying first. Download your data if you want a copy.
              </Text>
            </GlassView>

            {note ? (
              <GlassView radius="card" style={{ padding: 18, gap: 12, borderWidth: 1.5, borderColor: colors.partner.orange }}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <Wallet size={20} color={colors.partner.orange} style={{ marginTop: 2 }} />
                  <Text className="text-body" style={{ color: theme.text, flex: 1 }}>{note.text}</Text>
                </View>
                {note.needsPayoutNumber ? (
                  <PayoutDestinationForm onSave={(network, number, pw) => payout.save(network, number, pw)} />
                ) : null}
              </GlassView>
            ) : waitingForNumber && payout.error ? (
              <Text accessibilityRole="alert" className="text-body" style={{ color: colors.semantic.error }}>{payout.error}</Text>
            ) : null}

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

            {error ? <Text accessibilityRole="alert" className="text-body" style={{ color: colors.semantic.error }}>{error}</Text> : null}

            <Button title="Delete my account in 48 hours" variant="destructive" fullWidth loading={busy} disabled={busy || waitingForNumber || !!note?.needsPayoutNumber} onPress={() => void ask()} />
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

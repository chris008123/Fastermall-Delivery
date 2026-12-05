import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { BackButton } from '@/src/shared/components/BackButton';
import { Button } from '@/src/shared/components/Button';
import { GlassView } from '@/src/shared/components/GlassView';
import { PayoutDestinationForm } from '@/src/shared/components/PayoutDestinationForm';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { usePayoutStore } from '@/src/stores/payoutStore';
import { colors } from '@/src/theme';

// The mobile money number cash-outs are sent to. Kept on the server (see
// payoutStore), so admins pay the number shown here, on any phone.
export default function PayoutDetailsScreen() {
  const insets = useSafeAreaInsets();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const { show } = useToast();

  const destination = usePayoutStore((s) => s.destination);
  const loaded = usePayoutStore((s) => s.loaded);
  const isLoading = usePayoutStore((s) => s.isLoading);
  const loadError = usePayoutStore((s) => s.error);
  const load = usePayoutStore((s) => s.load);
  const save = usePayoutStore((s) => s.save);
  const remove = usePayoutStore((s) => s.remove);

  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [password, setPassword] = useState('');
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmRemove = async () => {
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      await remove(password);
      setRemoving(false);
      setPassword('');
      show('Number removed', 'info');
    } catch (e) {
      setRemoveError(e instanceof Error ? e.message : 'Could not remove the number. Please try again.');
      setPassword('');
    } finally {
      setRemoveBusy(false);
    }
  };

  let body: ReactNode;
  if (!loaded) {
    body = loadError ? (
      <GlassView radius="card" style={{ padding: 18, gap: 12 }}>
        <Text className="text-body" style={{ color: theme.text }}>{loadError}</Text>
        <Button title="Try again" variant="secondary" fullWidth loading={isLoading} onPress={() => void load()} />
      </GlassView>
    ) : (
      <ActivityIndicator color={colors.partner.orange} style={{ marginTop: 24 }} />
    );
  } else if (editing || !destination) {
    body = (
      <GlassView radius="card" style={{ padding: 18, gap: 14 }}>
        <Text className="text-card-title font-semibold" style={{ color: theme.text }}>
          {destination ? 'Change your number' : 'Where should your cash-outs go?'}
        </Text>
        <PayoutDestinationForm
          initialNetwork={destination?.network}
          onSave={async (network, number, pw) => {
            await save(network, number, pw);
            setEditing(false);
            show('Payout number saved', 'success');
          }}
          onCancel={destination ? () => setEditing(false) : undefined}
        />
      </GlassView>
    );
  } else {
    body = (
      <>
        <GlassView radius="card" style={{ padding: 18, gap: 4 }}>
          <Text className="text-caption" style={{ color: theme.textSecondary }}>Cash-outs go to</Text>
          <Text className="text-h2 font-semibold" style={{ color: theme.text, fontVariant: ['tabular-nums'] }}>
            {destination.network} · {destination.numberMasked}
          </Text>
        </GlassView>
        <Button title="Change number" variant="secondary" fullWidth onPress={() => setEditing(true)} />
        {removing ? (
          <GlassView radius="card" style={{ padding: 18, gap: 12 }}>
            <Text className="text-body" style={{ color: theme.text }}>
              Enter your password to remove this number. You&apos;ll need to add one again before your next cash-out.
            </Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
              autoComplete="current-password"
              accessibilityLabel="Your password"
              style={{
                borderWidth: 1.5,
                borderColor: theme.border,
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: 12,
                fontSize: 16,
                color: theme.text,
                backgroundColor: theme.surface,
              }}
            />
            {removeError ? (
              <Text className="text-caption" style={{ color: colors.semantic.error }}>{removeError}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button title="Cancel" variant="secondary" fullWidth disabled={removeBusy} onPress={() => { setRemoving(false); setPassword(''); setRemoveError(null); }} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Remove" variant="partner" fullWidth disabled={!password || removeBusy} loading={removeBusy} onPress={confirmRemove} />
              </View>
            </View>
          </GlassView>
        ) : (
          <AnimatedPressable onPress={() => setRemoving(true)} scaleTo={0.97} style={{ alignSelf: 'center' }}>
            <Text className="text-body-lg font-semibold" style={{ color: colors.semantic.error, paddingVertical: 10 }}>
              Remove number
            </Text>
          </AnimatedPressable>
        )}
      </>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: insets.bottom + 48, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>Payout details</Text>
      </View>

      {body}

      <Text className="text-caption" style={{ color: theme.textSecondary }}>
        Saved to your Fastermall account, so it&apos;s the same on any phone. Fastermall sends your cash-outs to this number.
      </Text>
    </ScrollView>
  );
}

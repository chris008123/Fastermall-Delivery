import { Banknote } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { Button } from '@/src/shared/components/Button';
import { PayoutDestinationForm } from '@/src/shared/components/PayoutDestinationForm';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { usePayoutStore } from '@/src/stores/payoutStore';
import { colors, typography } from '@/src/theme';
import { formatCurrency } from '@/src/utils/money';

interface CashOutSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Sends the request. A thrown error's message is shown in the sheet. */
  onConfirm: () => Promise<void>;
  balancePesewas: number;
  feePesewas: number;
  /** What will be asked for: the balance less the fee. */
  amountPesewas: number;
  busy: boolean;
}

/** Confirms a cash-out: what you have, any fee, what you'll receive and the
 * number it goes to. Asking only sends a request: Fastermall sends the money
 * and the Wallet shows it as pending until then. */
export function CashOutSheet({ visible, onClose, onConfirm, balancePesewas, feePesewas, amountPesewas, busy }: CashOutSheetProps) {
  // Clear the phone's button/gesture bar, never less than the old 36.
  const sheetBottomPadding = Math.max(36, useSafeAreaInsets().bottom + 16);
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;

  const destination = usePayoutStore((s) => s.destination);
  const saveDestination = usePayoutStore((s) => s.save);

  const [editing, setEditing] = useState(!destination);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setEditing(!destination);
      setError(null);
    }
    // Only reset when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const canConfirm = !!destination && !editing && amountPesewas > 0 && !busy;

  const confirm = async () => {
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not request the cash-out. Please try again.');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={busy ? undefined : onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            accessible={false}
            style={{
              maxHeight: '92%',
              backgroundColor: theme.surface,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              paddingTop: 24,
              paddingHorizontal: 24,
              paddingBottom: sheetBottomPadding,
            }}
          >
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
              <View style={{ alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    backgroundColor: colors.partner.orangeTint,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Banknote size={26} color={colors.partner.orange} />
                </View>
                <Text className="text-h1 font-bold" style={{ color: theme.text }}>Cash out?</Text>
              </View>

              <View style={{ gap: 10 }}>
                <SheetRow label="Available balance" value={formatCurrency(balancePesewas / 100)} theme={theme} />
                {feePesewas > 0 ? (
                  <SheetRow label="Transfer fee" value={`− ${formatCurrency(feePesewas / 100)}`} theme={theme} muted />
                ) : null}
                <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
                <SheetRow label="You'll receive" value={formatCurrency(amountPesewas / 100)} theme={theme} bold />
              </View>

              <Text className="text-caption" style={{ color: theme.textSecondary }}>
                Fastermall sends it to your mobile money number. It shows as pending in your Wallet until it&apos;s sent.
              </Text>

              <View style={{ height: 1, backgroundColor: theme.border }} />

              {editing ? (
                <View style={{ gap: 12 }}>
                  <Text className="text-card-title font-semibold" style={{ color: theme.text }}>
                    {destination ? 'Change where it goes' : 'Where should we send it?'}
                  </Text>
                  <PayoutDestinationForm
                    initialNetwork={destination?.network}
                    onSave={async (network, number, password) => {
                      await saveDestination(network, number, password);
                      setEditing(false);
                    }}
                    onCancel={destination ? () => setEditing(false) : undefined}
                  />
                </View>
              ) : destination ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text className="text-caption" style={{ color: theme.textSecondary }}>Sending to</Text>
                    <Text className="text-body-lg font-semibold" style={{ color: theme.text, fontVariant: ['tabular-nums'] }}>
                      {destination.network} · {destination.numberMasked}
                    </Text>
                  </View>
                  <AnimatedPressable onPress={() => setEditing(true)} scaleTo={0.97} accessibilityRole="button" hitSlop={10} disabled={busy}>
                    <Text className="text-caption font-semibold" style={{ color: colors.partner.orange }}>Change</Text>
                  </AnimatedPressable>
                </View>
              ) : null}

              {error ? (
                <Text className="text-caption" style={{ color: colors.semantic.error }} accessibilityLiveRegion="polite">
                  {error}
                </Text>
              ) : null}

              <Button title="Cash out" variant="partner" fullWidth disabled={!canConfirm} loading={busy} onPress={confirm} />
              <AnimatedPressable onPress={onClose} disabled={busy} scaleTo={0.98} style={{ alignItems: 'center' }}>
                <Text className="text-body-lg font-medium" style={{ color: theme.textSecondary }}>
                  Not now
                </Text>
              </AnimatedPressable>
            </ScrollView>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

function SheetRow({
  label,
  value,
  theme,
  bold,
  muted,
}: {
  label: string;
  value: string;
  theme: { text: string; textSecondary: string };
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text className={bold ? 'text-body-lg font-bold' : 'text-body'} style={{ color: muted ? theme.textSecondary : theme.text }}>
        {label}
      </Text>
      <Text style={[bold ? typography.money.title : typography.money.body, { color: muted ? theme.textSecondary : theme.text, fontVariant: ['tabular-nums'] }]}>
        {value}
      </Text>
    </View>
  );
}

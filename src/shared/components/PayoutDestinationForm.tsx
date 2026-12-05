import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { Button } from '@/src/shared/components/Button';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import type { MomoNetwork } from '@/src/stores/payoutStore';
import { isValidMomoNumber, sanitizeMomoInput } from '@/src/utils/momo';
import { colors } from '@/src/theme';

const NETWORKS: MomoNetwork[] = ['MTN', 'Telecel', 'AirtelTigo'];

interface PayoutDestinationFormProps {
  initialNetwork?: MomoNetwork;
  /** Saves on the server. A thrown error's message is shown under the form. */
  onSave: (network: MomoNetwork, number: string, password: string) => Promise<void>;
  /** Shown as a secondary button next to Save when there's something to go back to. */
  onCancel?: () => void;
}

/** Network, 10-digit mobile money number and the partner's password (the
 * server asks for it, since this decides where their money goes). Shared by
 * the cash-out sheet and Settings > Payout details so both work the same way.
 * The server only ever sends the number back masked, so it is never prefilled. */
export function PayoutDestinationForm({ initialNetwork = 'MTN', onSave, onCancel }: PayoutDestinationFormProps) {
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const [number, setNumber] = useState('');
  const [network, setNetwork] = useState<MomoNetwork>(initialNetwork);
  const [password, setPassword] = useState('');
  const [focused, setFocused] = useState<'number' | 'password' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = isValidMomoNumber(number) && password.length > 0;

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(network, number, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your number. Please try again.');
      setPassword('');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = (field: 'number' | 'password') => ({
    borderWidth: 1.5,
    borderColor: focused === field ? colors.partner.orange : theme.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: theme.text,
    backgroundColor: theme.surface,
  });

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {NETWORKS.map((n) => {
          const active = network === n;
          return (
            <AnimatedPressable key={n} onPress={() => setNetwork(n)} scaleTo={0.97} style={{ flex: 1 }}>
              <View
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={n}
                style={{
                  alignItems: 'center',
                  paddingVertical: 12,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: active ? colors.partner.orange : theme.border,
                  backgroundColor: active ? colors.partner.orangeTint : 'transparent',
                }}
              >
                <Text
                  className="text-caption font-semibold"
                  style={{ color: active ? colors.partner.orange : theme.textSecondary }}
                >
                  {n}
                </Text>
              </View>
            </AnimatedPressable>
          );
        })}
      </View>

      <View style={{ gap: 6 }}>
        <Text className="text-caption font-medium" style={{ color: theme.textSecondary }}>
          Mobile money number
        </Text>
        <TextInput
          value={number}
          onChangeText={(v) => setNumber(sanitizeMomoInput(v))}
          placeholder="024 123 4567"
          placeholderTextColor={theme.textSecondary}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          maxLength={10}
          onFocus={() => setFocused('number')}
          onBlur={() => setFocused(null)}
          accessibilityLabel="Mobile money number"
          style={inputStyle('number')}
        />
        {number.length > 0 && !isValidMomoNumber(number) ? (
          <Text className="text-caption" style={{ color: colors.semantic.error }}>
            Enter the 10-digit number, starting with 0.
          </Text>
        ) : null}
      </View>

      <View style={{ gap: 6 }}>
        <Text className="text-caption font-medium" style={{ color: theme.textSecondary }}>
          Your password
        </Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="To confirm it's you"
          placeholderTextColor={theme.textSecondary}
          secureTextEntry
          textContentType="password"
          autoComplete="current-password"
          autoCapitalize="none"
          onFocus={() => setFocused('password')}
          onBlur={() => setFocused(null)}
          accessibilityLabel="Your password"
          style={inputStyle('password')}
        />
      </View>

      {error ? (
        <Text className="text-caption" style={{ color: colors.semantic.error }} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {onCancel ? (
          <View style={{ flex: 1 }}>
            <Button title="Cancel" variant="secondary" fullWidth disabled={saving} onPress={onCancel} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button title="Save number" variant="partner" fullWidth disabled={!valid || saving} loading={saving} onPress={submit} />
        </View>
      </View>
    </View>
  );
}

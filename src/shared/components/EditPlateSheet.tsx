import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, TextInput, View } from 'react-native';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { Button } from '@/src/shared/components/Button';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { colors } from '@/src/theme';
import { normalizePlate, plateProblem } from '@/src/utils/plate';

interface EditPlateSheetProps {
  visible: boolean;
  onClose: () => void;
  initialValue: string;
  /** Saves on the server. Throw to keep the sheet open and show the message. */
  onSave: (plate: string) => Promise<void>;
}

// Follows the same bottom-sheet Modal convention as FareBreakdownSheet /
// SafetySheet: transparent + fade Modal, backdrop Pressable to dismiss,
// inner Pressable stops propagation so taps on the sheet itself don't close it.
export function EditPlateSheet({ visible, onClose, initialValue, onSave }: EditPlateSheetProps) {
  // Clear the phone's button/gesture bar, never less than the old 36.
  const sheetBottomPadding = Math.max(36, useSafeAreaInsets().bottom + 16);
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the draft to the current plate each time the sheet opens, so a
  // prior unsaved edit doesn't linger if the partner reopens without saving.
  useEffect(() => {
    if (visible) {
      setValue(initialValue);
      setError(null);
    }
  }, [visible, initialValue]);

  const problem = plateProblem(value);
  const unchanged = normalizePlate(value) === normalizePlate(initialValue);

  const save = async () => {
    if (problem) {
      setError(problem);
      return;
    }
    if (unchanged) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(normalizePlate(value));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your plate number. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          accessible={false}
          style={{
            backgroundColor: theme.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            padding: 24,
            paddingBottom: sheetBottomPadding,
            gap: 16,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text className="text-h1 font-bold" style={{ color: theme.text }}>Edit plate number</Text>
            <AnimatedPressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} scaleTo={0.9}>
              <X size={22} color={theme.textSecondary} />
            </AnimatedPressable>
          </View>

          <TextInput accessibilityLabel="Plate number"
            value={value}
            onChangeText={(v) => {
              setValue(v);
              setError(null);
            }}
            maxLength={15}
            editable={!saving}
            autoCapitalize="characters"
            autoFocus
            placeholder="e.g. AS 4471-24"
            placeholderTextColor={theme.textSecondary}
            style={{
              borderWidth: 1.5,
              borderColor: theme.border,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingVertical: 14,
              fontSize: 16,
              fontFamily: 'Fredoka_500Medium',
              color: theme.text,
              backgroundColor: theme.background,
            }}
          />

          {error ? (
            <Text className="text-caption" accessibilityLiveRegion="polite" style={{ color: colors.semantic.error }}>
              {error}
            </Text>
          ) : null}

          <Text className="text-caption" style={{ color: theme.textSecondary }}>
            A new plate means a different motorcycle. You'll upload its vehicle registration and insurance again
            for approval. You can't change it during a delivery.
          </Text>

          <Button
            title={saving ? 'Saving…' : 'Save'}
            variant="partner"
            disabled={saving || normalizePlate(value).length === 0}
            onPress={() => void save()}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

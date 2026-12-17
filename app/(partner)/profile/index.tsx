import { router, useFocusEffect } from 'expo-router';
import { AlertTriangle, Bike, Check, ChevronRight, CreditCard, FileCheck2, Footprints, LifeBuoy, LogOut, Pencil, Settings, ShieldCheck, User } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { Badge } from '@/src/shared/components/Badge';
import { EditPlateSheet } from '@/src/shared/components/EditPlateSheet';
import { confirmSignOut } from '@/src/shared/utils/confirmSignOut';
import { GlassView } from '@/src/shared/components/GlassView';
import { IconCircle } from '@/src/shared/components/IconCircle';
import { useNavClearance } from '@/src/shared/components/AppNav';
import { StarRating } from '@/src/shared/components/StarRating';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { fetchMyRating, type MyRating } from '@/src/services/rating';
import { selectVerificationSummary, useDocumentsStore } from '@/src/stores/documentsStore';
import { usePartnerStore } from '@/src/stores/partnerStore';
import { colors } from '@/src/theme';
import type { PartnerMode } from '@/src/types/job';

const MODES: { value: PartnerMode; label: string; icon: typeof Bike }[] = [
  { value: 'WALKING', label: 'Walking', icon: Footprints },
  { value: 'MOTORCYCLE', label: 'Motorcycle', icon: Bike },
];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navClearance = useNavClearance();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const partner = usePartnerStore();
  const [editPlateVisible, setEditPlateVisible] = useState(false);
  const { show: showToast } = useToast();
  const [rating, setRating] = useState<MyRating | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchMyRating()
        .then((next) => {
          if (active) setRating(next);
        })
        // Not worth an error on this screen: keep what was shown.
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );
  const documents = useDocumentsStore((s) => s.documents);
  const loadDocuments = useDocumentsStore((s) => s.load);
  const verification = selectVerificationSummary(documents);
  const needsDocs = documents.some((d) => d.required && d.status === 'NOT_UPLOADED');
  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  return (
    // Switched from a fixed View to a ScrollView, matching the main app's
    // profile screen: this list only grows over time (more settings rows
    // are a near-certainty), and a fixed View risks the Sign out button
    // sitting under the floating nav on shorter screens. paddingBottom uses
    // the live nav clearance (it includes insets.bottom) so it stays correct if the nav's
    // own height ever changes, instead of a hardcoded magic number.
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: navClearance, gap: 16 }}
    >
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 12 }}>
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: colors.partner.orangeTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <User size={32} color={colors.partner.orange} />
          <View
            style={{
              position: 'absolute',
              bottom: 2,
              right: 2,
              width: 16,
              height: 16,
              borderRadius: 8,
              backgroundColor: colors.semantic.success,
              borderWidth: 2,
              borderColor: theme.background,
            }}
          />
        </View>
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>{partner.name}</Text>
        {rating && (
          <View
            accessible
            accessibilityLabel={`Rated ${rating.average.toFixed(1)} out of 5 from ${rating.count} ratings`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <StarRating rating={rating.average} size={16} />
            <Text className="text-caption font-medium" style={{ color: theme.textSecondary }}>
              {`${rating.average.toFixed(1)} \u00b7 ${rating.count} ratings`}
            </Text>
          </View>
        )}
        <Text className="text-caption font-medium" style={{ color: partner.isAvailable ? colors.semantic.success : theme.textSecondary }}>
          {partner.isAvailable ? 'Online \u2014 receiving jobs' : 'Offline'}
        </Text>
      </View>

      <GlassView radius="card" style={{ padding: 18, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Text className="text-card-title font-medium" style={{ color: theme.text }}>
            Travel mode
          </Text>
          <Text className="text-caption" style={{ color: theme.textSecondary }}>
            Choose how you want to move
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {MODES.map(({ value, label, icon: Icon }) => {
            const active = partner.mode === value;
            return (
              <View key={value} style={{ flex: 1 }}>
                <AnimatedPressable onPress={() => partner.setMode(value)} scaleTo={0.97}>
                  <View
                    style={{
                      alignItems: 'center',
                      gap: 6,
                      paddingVertical: 14,
                      borderRadius: 16,
                      borderWidth: 1.5,
                      borderColor: active ? colors.partner.orange : theme.border,
                      backgroundColor: active ? colors.partner.orangeTint : 'transparent',
                    }}
                  >
                    {active && (
                      <View
                        style={{
                          position: 'absolute',
                          top: -8,
                          right: -8,
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: colors.partner.orange,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={13} color={colors.onBrand} strokeWidth={3} />
                      </View>
                    )}
                    <Icon size={20} color={active ? colors.partner.orange : theme.textSecondary} />
                    <Text
                      className="text-caption font-semibold"
                      style={{ color: active ? colors.partner.orange : theme.textSecondary }}
                    >
                      {label}
                    </Text>
                  </View>
                </AnimatedPressable>
              </View>
            );
          })}
        </View>
        {partner.vehiclePlate && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <CreditCard size={18} color={theme.textSecondary} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text className="text-caption" style={{ color: theme.textSecondary }}>
                Plate number
              </Text>
              <Text className="text-body-lg font-semibold" style={{ color: theme.text }}>
                {partner.vehiclePlate}
              </Text>
            </View>
            <AnimatedPressable onPress={() => setEditPlateVisible(true)} scaleTo={0.95}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor: colors.partner.orangeTint,
                }}
              >
                <Pencil size={13} color={colors.partner.orange} />
                <Text className="text-caption font-semibold" style={{ color: colors.partner.orange }}>
                  Edit
                </Text>
              </View>
            </AnimatedPressable>
          </View>
        )}
      </GlassView>

      <EditPlateSheet
        visible={editPlateVisible}
        onClose={() => setEditPlateVisible(false)}
        initialValue={partner.vehiclePlate ?? ''}
        onSave={async (plate) => {
          const { documentsReset } = await partner.setVehiclePlate(plate);
          if (documentsReset.length) {
            // The server sent the old vehicle's papers back; show them as such.
            void useDocumentsStore.getState().load();
            showToast('Plate saved. Upload your vehicle registration and insurance again.', 'warning');
          } else {
            showToast('Plate number saved.');
          }
        }}
      />

      <AnimatedPressable onPress={() => router.push('/documents')} scaleTo={0.98}>
        <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconCircle tint={verification.isBlocked || verification.attentionCount > 0 ? colors.semantic.warning : colors.accent.green}>
            {verification.isBlocked || verification.attentionCount > 0 ? (
              <AlertTriangle size={18} color={colors.semantic.warning} />
            ) : (
              <FileCheck2 size={18} color={colors.accent.green} />
            )}
          </IconCircle>
          <View style={{ flex: 1, gap: 2 }}>
            <Text className="text-body-lg font-medium" style={{ color: theme.text }}>Documents</Text>
            <Text className="text-caption" style={{ color: theme.textSecondary }}>Manage your documents</Text>
          </View>
          {verification.isBlocked ? (
            <Badge label="Action needed" color={colors.semantic.error} tint="rgba(214, 69, 69, 0.12)" />
          ) : needsDocs ? (
            <Badge label="Upload needed" color={colors.semantic.warning} tint="rgba(224, 163, 0, 0.14)" />
          ) : verification.attentionCount > 0 ? (
            <Badge label="Expiring soon" color={colors.semantic.warning} tint="rgba(224, 163, 0, 0.14)" />
          ) : verification.isFullyVerified ? (
            <ShieldCheck size={16} color={colors.semantic.success} accessibilityLabel="Verified" />
          ) : verification.pendingCount > 0 ? (
            <Badge label="Under review" color={colors.semantic.info} tint="rgba(59, 130, 196, 0.12)" />
          ) : null}
          <ChevronRight size={18} color={theme.textSecondary} />
        </GlassView>
      </AnimatedPressable>

      <AnimatedPressable onPress={() => router.push('/settings')} scaleTo={0.98}>
        <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconCircle tint={colors.accent.purple}>
            <Settings size={18} color={colors.accent.purple} />
          </IconCircle>
          <View style={{ flex: 1, gap: 2 }}>
            <Text className="text-body-lg font-medium" style={{ color: theme.text }}>Settings</Text>
            <Text className="text-caption" style={{ color: theme.textSecondary }}>App preferences and account</Text>
          </View>
          <ChevronRight size={18} color={theme.textSecondary} />
        </GlassView>
      </AnimatedPressable>

      <AnimatedPressable onPress={() => router.push('/support')} scaleTo={0.98}>
        <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconCircle tint={colors.accent.blue}>
            <LifeBuoy size={18} color={colors.accent.blue} />
          </IconCircle>
          <View style={{ flex: 1, gap: 2 }}>
            <Text className="text-body-lg font-medium" style={{ color: theme.text }}>Support</Text>
            <Text className="text-caption" style={{ color: theme.textSecondary }}>Get help and contact us</Text>
          </View>
          <ChevronRight size={18} color={theme.textSecondary} />
        </GlassView>
      </AnimatedPressable>

      <AnimatedPressable
        onPress={confirmSignOut}
        scaleTo={0.98}
      >
        <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <LogOut size={18} color={colors.semantic.error} />
          <Text className="text-body-lg font-semibold" style={{ color: colors.semantic.error }}>Log out</Text>
        </GlassView>
      </AnimatedPressable>
    </ScrollView>
  );
}

import { Flame, MapPin, RefreshCcw, Store } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/src/shared/components/BackButton';
import { GlassView } from '@/src/shared/components/GlassView';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useScreenBottomPadding } from '@/src/shared/hooks/useScreenBottomPadding';
import { getDemand, peakLabel, type DemandBoard } from '@/src/services/demand';
import { colors } from '@/src/theme';

const REFRESH_MS = 60_000;

/**
 * Where it's busy: the restaurants with the most paid food orders in the
 * last hour, jobs waiting for a rider at each, and the usual busy hours.
 * A board rather than a map: restaurants have no map positions and live
 * location was removed.
 */
export default function DemandScreen() {
  const insets = useSafeAreaInsets();
  const bottomPadding = useScreenBottomPadding();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const [board, setBoard] = useState<DemandBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      getDemand().then(
        (b) => {
          setBoard(b);
          setError(null);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the demand board.'),
      ),
    [],
  );

  // On open, then every minute (the server caches it for a minute anyway).
  useEffect(() => {
    let alive = true;
    const tick = () => {
      getDemand().then(
        (b) => {
          if (!alive) return;
          setBoard(b);
          setError(null);
        },
        (e: unknown) => {
          if (alive) setError(e instanceof Error ? e.message : 'Could not load the demand board.');
        },
      );
    };
    tick();
    const timer = setInterval(tick, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const maxHour = Math.max(1, ...(board?.busyHours.map((h) => h.averageOrders) ?? [1]));
  const peak = board ? peakLabel(board.busyHours) : null;
  const nowHour = new Date().getUTCHours();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: bottomPadding, gap: 20 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.partner.orange} colors={[colors.partner.orange]} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>Where it’s busy</Text>
      </View>

      {error ? (
        <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <RefreshCcw size={18} color={colors.semantic.error} />
          <Text className="text-body" style={{ color: theme.text, flex: 1 }}>{error}</Text>
        </GlassView>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Stat label="Jobs waiting" value={board?.openJobs} theme={theme} />
        <Stat label="Orders, last hour" value={board?.ordersLastHour} theme={theme} />
      </View>

      <View style={{ gap: 8 }}>
        <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginLeft: 4 }}>
          BUSIEST RESTAURANTS NOW
        </Text>
        <GlassView radius="card" style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
          {board && !board.busiestVendors.length ? (
            <Text className="text-body" style={{ color: theme.textSecondary, paddingVertical: 12 }}>Quiet right now. Pull down to refresh.</Text>
          ) : null}
          {board?.busiestVendors.map((v, i) => (
            <View key={v.vendorId || v.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: theme.border }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 138, 61, 0.14)' }}>
                {v.waitingJobs > 0 ? <Flame size={20} color={colors.partner.orange} /> : <Store size={20} color={colors.partner.orange} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text className="text-body font-semibold" style={{ color: theme.text }} numberOfLines={1}>{v.name}</Text>
                {v.location ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <MapPin size={12} color={theme.textSecondary} />
                    <Text className="text-caption" style={{ color: theme.textSecondary }} numberOfLines={1}>{v.location}</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text className="text-body font-semibold" style={{ color: v.waitingJobs ? colors.partner.orange : theme.text }}>
                  {v.waitingJobs} waiting
                </Text>
                <Text className="text-caption" style={{ color: theme.textSecondary }}>{v.ordersLastHour} in the last hour</Text>
              </View>
            </View>
          ))}
        </GlassView>
      </View>

      <View style={{ gap: 8 }}>
        <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginLeft: 4 }}>
          USUAL BUSY HOURS
        </Text>
        <GlassView radius="card" style={{ padding: 16, gap: 10 }}>
          <Text className="text-body" style={{ color: theme.text }}>
            {peak ? `Busiest around ${peak}, on average over the last four weeks.` : 'Not enough orders yet to show a pattern.'}
          </Text>
          <View accessibilityLabel={`Food orders by hour. ${peak ? `Busiest around ${peak}.` : ''}`} style={{ flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 2 }}>
            {board?.busyHours.map((h) => (
              <View
                key={h.hour}
                style={{
                  flex: 1,
                  height: Math.max(3, (h.averageOrders / maxHour) * 80),
                  borderRadius: 3,
                  backgroundColor: h.hour === nowHour ? colors.partner.orange : isDark ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)',
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {['12 AM', '6 AM', '12 PM', '6 PM', '11 PM'].map((l) => (
              <Text key={l} className="text-caption" style={{ color: theme.textSecondary }}>{l}</Text>
            ))}
          </View>
        </GlassView>
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, theme }: { label: string; value: number | undefined; theme: { text: string; textSecondary: string } }) {
  return (
    <GlassView radius="card" style={{ flex: 1, padding: 16, gap: 4 }}>
      <Text className="text-h1 font-bold" style={{ color: theme.text }}>{value ?? '–'}</Text>
      <Text className="text-caption" style={{ color: theme.textSecondary }}>{label}</Text>
    </GlassView>
  );
}

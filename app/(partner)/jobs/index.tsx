import { router, useFocusEffect } from 'expo-router';
import { Bike, ChevronRight, CircleAlert, Flame, Footprints, History, MapPin, PackageSearch, Zap } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { Badge } from '@/src/shared/components/Badge';
import { JobListSkeleton } from '@/src/shared/components/Skeleton';
import { GlassView } from '@/src/shared/components/GlassView';
import { useNavClearance } from '@/src/shared/components/AppNav';
import { StarRating } from '@/src/shared/components/StarRating';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { haptics } from '@/src/shared/utils/haptics';
import { useJobsStore } from '@/src/stores/jobsStore';
import { usePartnerStore } from '@/src/stores/partnerStore';
import { colors } from '@/src/theme';
import type { Job } from '@/src/types/job';
import { findFreshJobIds, isAtFoodJobLimit, isOfferedOpenJob, MAX_ACTIVE_FOOD_JOBS, OFFERED_JOB_LABEL } from '@/src/utils/jobFilters';
import { MoneyText } from '@/src/shared/components/MoneyText';
import { tripSummary } from '@/src/utils/trip';

// Layout ported from the app's GlassView design system, same merge pattern
// as the Home screen: the real backend-connected data layer below
// (loadJobs(), isLoading/error, pull-to-refresh) is unchanged — only the
// presentation is new. Per the redesign brief's Jobs-list rules: job-type
// color reads as a left-edge accent/icon tint rather than a full-card wash,
// addresses truncate to one line, fare is right-aligned, and disabled
// (already-has-an-active-job) cards visually shade back.

// How often the Jobs tab checks for new work while it's open and the partner is online.
const POLL_INTERVAL_MS = 30_000;

type JobsView = 'available' | 'history';
type SortOption = 'HIGHEST_PAY' | 'CLOSEST' | 'SHORTEST';

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'HIGHEST_PAY', label: 'Highest pay' },
  { value: 'CLOSEST', label: 'Closest' },
  { value: 'SHORTEST', label: 'Shortest' },
];

function sortJobs(jobs: Job[], sortBy: SortOption): Job[] {
  const sorted = [...jobs];
  if (sortBy === 'HIGHEST_PAY') sorted.sort((a, b) => b.deliveryFee - a.deliveryFee);
  if (sortBy === 'CLOSEST') sorted.sort((a, b) => a.distanceKm - b.distanceKm);
  if (sortBy === 'SHORTEST') sorted.sort((a, b) => a.etaMinutes - b.etaMinutes);
  return sorted;
}

const HISTORY_PAGE_SIZE = 20;

export default function JobsScreen() {
  const insets = useSafeAreaInsets();
  const navClearance = useNavClearance();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;

  const [view, setView] = useState<JobsView>('available');
  const [sortBy, setSortBy] = useState<SortOption>('HIGHEST_PAY');
  const [refreshing, setRefreshing] = useState(false);
  // History can grow without limit, so it draws 20 deliveries at a time.
  const [historyCount, setHistoryCount] = useState(HISTORY_PAGE_SIZE);

  const isAvailable = usePartnerStore((s) => s.isAvailable);
  const jobs = useJobsStore((s) => s.jobs);
  const isLoading = useJobsStore((s) => s.isLoading);
  const error = useJobsStore((s) => s.error);
  const loadJobs = useJobsStore((s) => s.loadJobs);

  const { show } = useToast();

  // Jobs that showed up after this screen first loaded. They get a "New"
  // tag and one haptic + toast, so a refresh that brings in work is obvious.
  const seenRef = useRef<Set<string> | null>(null);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    void loadJobs().finally(() => {
      seenRef.current = new Set(
        useJobsStore.getState().jobs.filter(isOfferedOpenJob).map((j) => j.id),
      );
    });
  }, [loadJobs]);

  // While this tab is open and the partner is online, check for new work
  // every 30 seconds (paused when the app isn't in the foreground).
  useFocusEffect(
    useCallback(() => {
      if (!isAvailable) return undefined;
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void loadJobs();
      }, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [isAvailable, loadJobs]),
  );

  useEffect(() => {
    const seen = seenRef.current;
    if (!seen) return;
    const fresh = findFreshJobIds(jobs, seen);
    if (fresh.length === 0) return;
    fresh.forEach((id) => seen.add(id));
    setNewIds((prev) => new Set([...prev, ...fresh]));
    haptics.light();
    show(`${fresh.length} new job${fresh.length === 1 ? '' : 's'} available`, 'info');
  }, [jobs, show]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await loadJobs();
    } finally {
      setRefreshing(false);
    }
  };

  const atLimit = useMemo(() => isAtFoodJobLimit(jobs), [jobs]);


  const openJobs = useMemo(
    () =>
      sortJobs(
        jobs.filter(isOfferedOpenJob),
        sortBy,
      ),
    [jobs, sortBy],
  );

  // Distance and ETA are 0 until the backend sends them (no GPS in the MVP),
  // so only offer those sorts once some job actually has the data.
  const sortOptions = useMemo(
    () =>
      SORT_OPTIONS.filter(({ value }) => {
        if (value === 'CLOSEST') return openJobs.some((j) => j.distanceKm > 0);
        if (value === 'SHORTEST') return openJobs.some((j) => j.etaMinutes > 0);
        return true;
      }),
    [openJobs],
  );

  const history = useMemo(
    () =>
      jobs
        .filter((j) => j.stage === 'COMPLETED' || j.stage === 'FAILED')
        .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt)),
    [jobs],
  );

  const openJob = (id: string) => router.push(`/(partner)/jobs/${id}`);

  const segmented = (
    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 4 }}>
      <SegmentButton label="Available" active={view === 'available'} onPress={() => setView('available')} theme={theme} />
      <SegmentButton label="History" active={view === 'history'} onPress={() => setView('history')} theme={theme} />
    </View>
  );

  const errorBanner = error && (
    <GlassView radius="card" style={{ padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 4 }}>
      <CircleAlert size={19} color={colors.semantic.error} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text className="text-body-lg font-semibold" style={{ color: colors.semantic.error }}>
          Couldn't load jobs
        </Text>
        <Text className="text-caption" style={{ color: theme.textSecondary }}>{error}</Text>
        <AnimatedPressable onPress={() => void loadJobs()} scaleTo={0.97} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
          <Text className="text-caption font-semibold" style={{ color: colors.partner.orange }}>Try again</Text>
        </AnimatedPressable>
      </View>
    </GlassView>
  );

  if (view === 'available' && !isAvailable) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 16, paddingHorizontal: 20, gap: 16 }}>
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>Jobs</Text>
        {segmented}
        <GlassView radius="card" style={{ padding: 20, gap: 8, alignItems: 'flex-start' }}>
          <Zap size={22} color={colors.partner.orange} />
          <Text className="text-card-title font-semibold" style={{ color: theme.text }}>You're offline</Text>
          <Text className="text-body" style={{ color: theme.textSecondary }}>
            Go online from the Home tab to see food jobs near you.
          </Text>
        </GlassView>
      </View>
    );
  }

  // Only the first load takes over the screen; the 30s checks update quietly.
  if (view === 'available' && isLoading && jobs.length === 0 && seenRef.current === null) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top + 16, paddingHorizontal: 20, gap: 16 }}>
        <Text className="text-h1 font-bold" style={{ color: theme.text }}>Jobs</Text>
        {segmented}
        <JobListSkeleton count={3} />
      </View>
    );
  }

  if (view === 'history') {
    return (
      <FlatList<Job>
        style={{ flex: 1, backgroundColor: theme.background }}
        contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: navClearance, gap: 12 }}
        data={history.slice(0, historyCount)}
        onEndReached={() => setHistoryCount((n) => (n < history.length ? n + HISTORY_PAGE_SIZE : n))}
        onEndReachedThreshold={0.5}
        keyExtractor={(j) => j.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.partner.orange} colors={[colors.partner.orange]} />}
        ListHeaderComponent={
          <View style={{ gap: 4, marginBottom: 4 }}>
            <Text className="text-h1 font-bold" style={{ color: theme.text }}>Jobs</Text>
            {segmented}
            {errorBanner}
          </View>
        }
        ListEmptyComponent={
          <GlassView radius="card" style={{ padding: 20, alignItems: 'flex-start', gap: 8 }}>
            <History size={20} color={theme.textSecondary} />
            <Text className="text-body" style={{ color: theme.textSecondary }}>
              No completed deliveries yet — they'll show up here once you finish your first job.
            </Text>
          </GlassView>
        }
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => <HistoryCard job={item} />}
      />
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: navClearance, gap: 12 }}
      data={openJobs}
      keyExtractor={(j) => j.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.partner.orange} colors={[colors.partner.orange]} />}
      ListHeaderComponent={
        <View style={{ gap: 4, marginBottom: 4 }}>
          <Text className="text-h1 font-bold" style={{ color: theme.text }}>Jobs</Text>
          {segmented}
          {errorBanner}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
            <Badge jobType="FOOD" label={OFFERED_JOB_LABEL} />
            <AnimatedPressable onPress={() => router.push('/(partner)/demand')} accessibilityRole="link" accessibilityLabel="Where it's busy" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Flame size={16} color={colors.partner.orange} />
              <Text className="text-caption font-semibold" style={{ color: colors.partner.orange }}>Where it’s busy</Text>
            </AnimatedPressable>
          </View>

          {sortOptions.length > 1 && (
            <>
              <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8, marginTop: 10 }}>
                SORT BY
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {sortOptions.map(({ value, label }) => (
                  <FilterChip key={value} label={label} active={sortBy === value} onPress={() => setSortBy(value)} theme={theme} />
                ))}
              </View>
            </>
          )}

          <Text className="text-caption font-medium" style={{ color: theme.textSecondary, marginTop: 8 }}>
            {openJobs.length} job{openJobs.length === 1 ? '' : 's'} near you
          </Text>
        </View>
      }
      ListEmptyComponent={
        <GlassView radius="card" style={{ padding: 20, alignItems: 'flex-start', gap: 8 }}>
          <PackageSearch size={20} color={theme.textSecondary} />
          <Text className="text-body" style={{ color: theme.textSecondary }}>
            No open food jobs right now — check back in a bit.
          </Text>
        </GlassView>
      }
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      renderItem={({ item }) => (
        <JobCard job={item} disabled={atLimit && item.type === 'FOOD'} isNew={newIds.has(item.id)} onPress={() => openJob(item.id)} />
      )}
    />
  );
}

function SegmentButton({
  label,
  active,
  onPress,
  theme,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  theme: { border: string; textSecondary: string };
}) {
  return (
    <AnimatedPressable onPress={onPress} scaleTo={0.96}>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderRadius: 999,
          backgroundColor: active ? colors.partner.orangeTint : 'transparent',
          borderWidth: 1.5,
          borderColor: active ? colors.partner.orange : theme.border,
        }}
      >
        <Text className="text-caption font-semibold" style={{ color: active ? colors.partner.orange : theme.textSecondary }}>
          {label}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

function FilterChip({
  label,
  active,
  onPress,
  theme,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  theme: { border: string; textSecondary: string };
}) {
  return (
    <AnimatedPressable onPress={onPress} scaleTo={0.96}>
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 7,
          borderRadius: 999,
          backgroundColor: active ? colors.partner.orangeTint : 'transparent',
          borderWidth: 1.5,
          borderColor: active ? colors.partner.orange : theme.border,
        }}
      >
        <Text className="text-caption font-semibold" style={{ color: active ? colors.partner.orange : theme.textSecondary }}>
          {label}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

// job-type color reads as a left-edge accent, not a full-card wash — the
// bar sits inside the GlassView's rounded corners rather than the whole
// card being tinted.
function JobCard({ job, disabled, isNew, onPress }: { job: Job; disabled: boolean; isNew: boolean; onPress: () => void }) {
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  const ModeIcon = job.partnerMode === 'MOTORCYCLE' ? Bike : Footprints;
  const accent = colors.jobType[job.type].bright;

  return (
    <AnimatedPressable onPress={onPress} scaleTo={0.98} disabled={disabled}>
      <GlassView radius="card" style={{ padding: 0, opacity: disabled ? 0.5 : 1, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: 4, backgroundColor: accent }} />
          <View style={{ flex: 1, padding: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Badge jobType={job.type} label={job.type} />
                {isNew ? <Badge color={colors.accent.green} tint="rgba(62, 207, 142, 0.16)" label="New" /> : null}
              </View>
              <MoneyText amount={job.deliveryFee} size="title" color={theme.text} />
            </View>

            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MapPin size={14} color={theme.textSecondary} />
                <Text className="text-body font-medium" style={{ color: theme.text, flexShrink: 1 }} numberOfLines={1}>
                  {job.pickup.label}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ChevronRight size={14} color={theme.textSecondary} />
                <Text className="text-body" style={{ color: theme.textSecondary, flexShrink: 1 }} numberOfLines={1}>
                  {job.dropoff.label}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ModeIcon size={14} color={theme.textSecondary} />
                <Text className="text-caption" style={{ color: theme.textSecondary }}>
                  {tripSummary(job, [job.partnerMode === 'MOTORCYCLE' ? 'Motorcycle' : 'Walking'])}
                </Text>
              </View>
              {disabled && (
                <Text className="text-caption font-medium" style={{ color: theme.textSecondary }}>
                  At your {MAX_ACTIVE_FOOD_JOBS}-order limit
                </Text>
              )}
            </View>
          </View>
        </View>
      </GlassView>
    </AnimatedPressable>
  );
}

function HistoryCard({ job }: { job: Job }) {
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;
  // Only what came back to the partner: a failed job's fee isn't earned, and a
  // restaurant payment counts once it is paid back.
  const total = (job.stage === 'FAILED' ? 0 : job.deliveryFee) + (job.vendorReimbursed ? job.vendorPayoutAmount ?? 0 : 0);
  const isFailed = job.stage === 'FAILED';
  const accent = isFailed ? colors.semantic.error : colors.jobType[job.type].bright;

  return (
    <GlassView radius="card" style={{ padding: 0, overflow: 'hidden', opacity: isFailed ? 0.7 : 1 }}>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 4, backgroundColor: accent }} />
        <View style={{ flex: 1, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Badge jobType={job.type} label={job.type} />
            {isFailed ? (
              <Text className="text-caption font-semibold" style={{ color: colors.semantic.error }}>Failed</Text>
            ) : (
              <MoneyText amount={total} size="title" color={theme.text} />
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <MapPin size={14} color={theme.textSecondary} />
            <Text className="text-body font-medium" style={{ color: theme.text, flexShrink: 1 }} numberOfLines={1}>
              {`${job.pickup.label} \u2192 ${job.dropoff.label}`}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text className="text-caption" style={{ color: theme.textSecondary }}>
              {job.completedAt
                ? new Date(job.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                : '\u2014'}
              {'  \u00b7  '}
              {job.customerName}
            </Text>
            {job.rating != null && <StarRating rating={job.rating} size={13} />}
          </View>
        </View>
      </View>
    </GlassView>
  );
}

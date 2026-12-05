import { router } from 'expo-router';
import { ArrowDownCircle, Banknote, ChevronRight, History, PiggyBank, RefreshCcw, Smartphone } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { SectionList, Text, View } from 'react-native';
import { AnimatedPressable } from '@/src/shared/components/AnimatedPressable';
import { useNavClearance } from '@/src/shared/components/AppNav';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/src/shared/components/Button';
import { EarningsChart, sumLastSevenDays } from '@/src/shared/components/EarningsChart';
import { FareBreakdownSheet } from '@/src/shared/components/FareBreakdownSheet';
import { LedgerSkeleton } from '@/src/shared/components/Skeleton';
import { GlassView } from '@/src/shared/components/GlassView';
import { CashOutSheet } from '@/src/shared/components/CashOutSheet';
import { ProgressBar } from '@/src/shared/components/ProgressBar';
import { useResolvedTheme } from '@/src/shared/hooks/useResolvedTheme';
import { useToast } from '@/src/shared/toast/ToastProvider';
import { haptics } from '@/src/shared/utils/haptics';
import { useJobsStore } from '@/src/stores/jobsStore';
import { usePayoutStore } from '@/src/stores/payoutStore';
import { cashOutAmountPesewas, selectReimbursedTotal, useWalletStore } from '@/src/stores/walletStore';
import { colors } from '@/src/theme';
import type { LedgerEntry, LedgerEntryType, LedgerStatus } from '@/src/types/wallet';
import { formatCurrency } from '@/src/utils/money';
import { MoneyText } from '@/src/shared/components/MoneyText';

const ENTRY_META: Record<LedgerEntryType, { icon: typeof Banknote; label: string }> = {
  EARNING: { icon: Banknote, label: 'Earning' },
  REIMBURSEMENT: { icon: RefreshCcw, label: 'Reimbursement' },
  WITHDRAWAL: { icon: ArrowDownCircle, label: 'Cash-out' },
};

// A cash-out's state, as the admin who sends the money sets it.
const CASH_OUT_STATUS: Partial<Record<LedgerStatus, string>> = {
  PENDING: 'Pending',
  PAID: 'Sent',
  FAILED: 'Failed, back in your balance',
};

/** Groups ledger entries into Today / Yesterday / calendar-date sections,
 * preserving the ledger's existing order within each day. Assumes the
 * ledger already comes newest-first, same as before this grouping — this
 * only inserts headers, it doesn't re-sort. */
function groupLedgerByDate(ledger: LedgerEntry[]): { title: string; data: LedgerEntry[] }[] {
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();

  const sections: { title: string; data: LedgerEntry[] }[] = [];
  for (const entry of ledger) {
    const key = new Date(entry.createdAt).toDateString();
    const title =
      key === today ? 'Today' : key === yesterday ? 'Yesterday' : new Date(entry.createdAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
    const section = sections.find((s) => s.title === title);
    if (section) {
      section.data.push(entry);
    } else {
      sections.push({ title, data: [entry] });
    }
  }
  return sections;
}

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const navClearance = useNavClearance();
  const { isDark } = useResolvedTheme();
  const theme = isDark ? colors.dark : colors.light;

  const wallet = useWalletStore((s) => s.wallet);
  const ledger = useWalletStore((s) => s.ledger);
  const walletLoading = useWalletStore((s) => s.isLoading);
  const walletError = useWalletStore((s) => s.error);
  const loadWallet = useWalletStore((s) => s.loadWallet);
  const cashOut = useWalletStore((s) => s.cashOut);
  const cashingOut = useWalletStore((s) => s.cashingOut);
  const jobs = useJobsStore((s) => s.jobs);
  const destination = usePayoutStore((s) => s.destination);
  const { show } = useToast();

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const [cashoutVisible, setCashoutVisible] = useState(false);
  const [fareEntry, setFareEntry] = useState<LedgerEntry | null>(null);

  // Every figure is the server's; the app never works out a balance itself.
  const balance = (wallet?.balancePesewas ?? 0) / 100;
  const pending = (wallet?.pendingPesewas ?? 0) / 100;
  const minimum = (wallet?.minCashOutPesewas ?? 0) / 100;
  const amountPesewas = cashOutAmountPesewas(wallet);
  const canCashOut = amountPesewas > 0;
  const reimbursed = selectReimbursedTotal(ledger);
  const fareJob = fareEntry?.jobId ? jobs.find((j) => j.id === fareEntry.jobId) ?? null : null;
  const sections = groupLedgerByDate(ledger);
  const lastCashout = ledger.find((e) => e.type === 'WITHDRAWAL');
  const lastCashoutLabel = lastCashout
    ? new Date(lastCashout.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  return (
    <SectionList<LedgerEntry, { title: string }>
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 20, paddingBottom: navClearance }}
      sections={sections}
      keyExtractor={(e) => e.id}
      stickySectionHeadersEnabled={false}
      refreshing={walletLoading && !!wallet}
      onRefresh={() => void loadWallet()}
      ListHeaderComponent={
        <View style={{ gap: 16, marginBottom: 8 }}>
          <Text className="text-h1 font-bold" style={{ color: theme.text }}>Wallet</Text>

          {walletError ? (
            <GlassView radius="card" style={{ padding: 16, gap: 10 }}>
              <Text className="text-body" style={{ color: theme.text }}>
                {wallet ? `Couldn't refresh your wallet. ${walletError}` : walletError}
              </Text>
              <Button title="Try again" variant="secondary" fullWidth loading={walletLoading} onPress={() => void loadWallet()} />
            </GlassView>
          ) : null}

          <GlassView radius="card" intensity="strong" style={{ padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <PiggyBank size={18} color={colors.partner.orange} />
              <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8 }}>
                BALANCE
              </Text>
            </View>
            <MoneyText amount={balance} size="display" color={theme.text} numberOfLines={1} adjustsFontSizeToFit />
            {wallet && !canCashOut ? (
              <ProgressBar progress={minimum > 0 ? balance / minimum : 0} color={colors.partner.orange} />
            ) : null}
            <Text className="text-caption" style={{ color: theme.textSecondary }}>
              {!wallet
                ? 'Loading your balance…'
                : canCashOut
                  ? 'Ready to cash out.'
                  : `${formatCurrency(Math.max(minimum - balance, 0))} more to reach the ${formatCurrency(minimum)} minimum cash-out.`}
              {pending > 0 ? ` ${formatCurrency(pending)} is on its way to you.` : ''}
              {lastCashoutLabel ? ` Last cash-out: ${lastCashoutLabel}.` : ''}
            </Text>
            <Button
              title="Cash out"
              variant="partner"
              size="lg"
              fullWidth
              disabled={!canCashOut}
              onPress={() => setCashoutVisible(true)}
            />
            <AnimatedPressable
              onPress={() => router.push('/settings/payout')}
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel="Payout details"
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                }}
              >
                <Smartphone size={18} color={colors.partner.orange} />
                <View style={{ flex: 1 }}>
                  <Text className="text-body font-medium" style={{ color: theme.text }}>Payout details</Text>
                  <Text className="text-caption" style={{ color: theme.textSecondary }}>
                    {destination ? `${destination.network} · ${destination.numberMasked}` : 'Add the number your cash-outs go to'}
                  </Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </View>
            </AnimatedPressable>
          </GlassView>

          {/* Shown once the server reports reimbursements as their own entries. */}
          {reimbursed > 0 ? (
            <GlassView radius="card" style={{ padding: 18, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <RefreshCcw size={16} color={colors.brand.teal} />
                <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8 }}>
                  REIMBURSED
                </Text>
              </View>
              <MoneyText amount={reimbursed} size="h2" color={colors.brand.teal} />
              <Text className="text-caption" style={{ color: theme.textSecondary }}>
                Money you paid for orders, added back to your balance.
              </Text>
            </GlassView>
          ) : null}

          <GlassView radius="card" style={{ padding: 18, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text className="text-overline font-semibold" style={{ color: theme.textSecondary, letterSpacing: 0.8 }}>
                EARNINGS
              </Text>
              <Text style={{ color: colors.partner.orange }}>
                <MoneyText amount={sumLastSevenDays(ledger)} size="body" color={colors.partner.orange} />
                <Text className="text-caption font-medium"> / 7 days</Text>
              </Text>
            </View>
            <EarningsChart ledger={ledger} />
          </GlassView>

          {sections.length > 0 && (
            <Text className="text-card-title font-semibold" style={{ color: theme.text, marginTop: 4 }}>
              Activity
            </Text>
          )}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <Text
          className="text-overline font-semibold"
          style={{ color: theme.textSecondary, letterSpacing: 0.8, marginTop: 16, marginBottom: 8 }}
        >
          {section.title.toUpperCase()}
        </Text>
      )}
      ListEmptyComponent={
        // First load: rows in the shape of transactions, not "No transactions yet".
        walletLoading ? <LedgerSkeleton /> :
        <GlassView radius="card" style={{ padding: 20, alignItems: 'flex-start', gap: 8, marginTop: 16 }}>
          <History size={20} color={theme.textSecondary} />
          <Text className="text-body" style={{ color: theme.textSecondary }}>
            No transactions yet — earnings and reimbursements will show up here once you complete your first job.
          </Text>
        </GlassView>
      }
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />}
      renderItem={({ item }) => (
        <LedgerRow
          entry={item}
          theme={theme}
          onPress={item.type === 'EARNING' && item.jobId ? () => setFareEntry(item) : undefined}
        />
      )}
      ListFooterComponent={
        <>
          <CashOutSheet
            visible={cashoutVisible}
            onClose={() => setCashoutVisible(false)}
            onConfirm={async () => {
              const asked = await cashOut();
              setCashoutVisible(false);
              haptics.success();
              show(`${formatCurrency(asked / 100)} requested. Fastermall will send it to your mobile money.`, 'success');
            }}
            balancePesewas={wallet?.balancePesewas ?? 0}
            feePesewas={wallet?.cashOutFeePesewas ?? 0}
            amountPesewas={amountPesewas}
            busy={cashingOut}
          />
          <FareBreakdownSheet visible={!!fareEntry} onClose={() => setFareEntry(null)} job={fareJob} />
        </>
      }
    />
  );
}

function LedgerRow({
  entry,
  theme,
  onPress,
}: {
  entry: LedgerEntry;
  theme: { text: string; textSecondary: string };
  onPress?: () => void;
}) {
  const meta = ENTRY_META[entry.type];
  const Icon = meta.icon;
  const failed = entry.status === 'FAILED';
  const positive = entry.amount >= 0;
  const statusLabel = entry.type === 'WITHDRAWAL' && entry.status ? CASH_OUT_STATUS[entry.status] : undefined;
  const label = statusLabel ? `${meta.label} · ${statusLabel}` : meta.label;
  const accent =
    entry.type === 'EARNING' ? colors.partner.orange : entry.type === 'REIMBURSEMENT' ? colors.brand.teal : theme.textSecondary;
  // Amount color follows entry type, not sign — a withdrawal's negative
  // amount is a routine, deliberate cash-out, not an error. A failed one
  // took nothing, so it is greyed out.
  const amountColor = failed ? theme.textSecondary : entry.type === 'WITHDRAWAL' ? theme.text : accent;

  const Row = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 56 }}>
      <Icon size={20} color={accent} />
      <View style={{ flex: 1 }}>
        <Text className="text-body font-medium" style={{ color: theme.text }} numberOfLines={1}>
          {entry.note}
        </Text>
        <Text className="text-caption" style={{ color: failed ? colors.semantic.error : theme.textSecondary }}>
          {label}
        </Text>
      </View>
      <MoneyText amount={Math.abs(entry.amount)} sign={failed ? '' : positive ? '+' : entry.amount < 0 ? '−' : ''} size="body" color={amountColor} />
      {onPress ? <ChevronRight size={16} color={theme.textSecondary} /> : null}
    </View>
  );

  if (!onPress) return Row;

  return (
    <AnimatedPressable
      onPress={onPress}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${entry.note}, see how this was calculated`}
    >
      {Row}
    </AnimatedPressable>
  );
}

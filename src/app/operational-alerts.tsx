import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperTheme } from '@/constants/theme';
import {
  getOperationalAlertSubject, listOperationalAlerts, readOperationalAlert,
} from '@/services/bommsV1Service';
import type { OperationalAlert } from '@/services/bommsV1Service';

const labels: Record<OperationalAlert['kind'], string> = {
  SLA_RESPONSE: 'SLA respons komplain',
  SLA_RESOLUTION: 'SLA penyelesaian komplain',
  CHECKLIST_OVERDUE: 'Checklist lewat tenggat',
  PM_OVERDUE: 'Jadwal PM lewat tenggat',
};
const severity: Record<OperationalAlert['severity'], string> = {
  WARNING: 'Mendekati tenggat', BREACH: 'SLA terlewati', OVERDUE: 'Lewat tenggat',
};

export default function OperationalAlertsScreen() {
  const { alertId } = useLocalSearchParams<{ alertId?: string }>();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<OperationalAlert[]>([]);
  const [selected, setSelected] = useState<OperationalAlert | null>(null);
  const [subject, setSubject] = useState<Awaited<ReturnType<typeof getOperationalAlertSubject>>>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    const isCurrent = () => version === requestVersion.current;
    setError('');
    setSelected(null);
    setSubject(null);
    setLoading(true);
    setLoadingMore(false);
    try {
      if (alertId) {
        if (!/^\d+$/.test(alertId)) throw new Error('Peringatan tidak ditemukan.');
        const alert = await readOperationalAlert(alertId);
        if (!isCurrent()) return;
        setSelected(alert);
        const detail = await getOperationalAlertSubject(alert);
        if (isCurrent()) setSubject(detail);
      } else {
        setItems([]);
        setNext(null);
        const page = await listOperationalAlerts();
        if (!isCurrent()) return;
        setItems(page.items);
        setNext(page.nextBeforeId);
      }
    } catch (err) {
      if (isCurrent()) setError(err instanceof Error ? err.message : 'Gagal memuat peringatan.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [alertId]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { requestVersion.current += 1; };
  }, [load]));

  const loadMore = async () => {
    if (next === null || loadingMore) return;
    const version = requestVersion.current;
    setLoadingMore(true);
    setError('');
    try {
      const page = await listOperationalAlerts(next);
      if (version !== requestVersion.current) return;
      setItems((current) => [...current, ...page.items]);
      setNext(page.nextBeforeId);
    } catch (err) {
      if (version === requestVersion.current) {
        setError(err instanceof Error ? err.message : 'Gagal memuat peringatan.');
      }
    } finally {
      if (version === requestVersion.current) setLoadingMore(false);
    }
  };

  const openChecklist = (alert: OperationalAlert) => {
    if (alert.mobileScreen === 'checklist-run') {
      router.push({ pathname: '/checklist-run', params: { runId: alert.mobileTarget } });
    } else {
      router.push({
        pathname: '/checklists',
        params: {
          scheduleId: alert.mobileTarget,
          buildingId: String(alert.buildingId),
          date: alert.targetDate ?? undefined,
        },
      });
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Kembali" hitSlop={10}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else if (alertId) router.replace('/operational-alerts');
            else router.replace('/');
          }}>
          <Ionicons name="chevron-back" size={24} color={PaperTheme.textPrimary} />
        </Pressable>
        <Text style={styles.heading}>Peringatan Operasional</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {loading ? <ActivityIndicator color={PaperTheme.accentColor} accessibilityLabel="Memuat peringatan" /> : null}
        {error ? (
          <View style={styles.card}>
            <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={() => void load()}>
              <Text style={styles.action}>Coba lagi</Text>
            </Pressable>
          </View>
        ) : null}
        {selected ? (
          <View style={styles.card}>
            <Text style={styles.title}>{labels[selected.kind]}</Text>
            <Text style={styles.meta}>{severity[selected.severity]} · {selected.buildingName}</Text>
            {selected.targetDate ? <Text style={styles.meta}>Tanggal tenggat {selected.targetDate}</Text> : null}
            {subject ? (
              <>
                <Text style={styles.title}>{subject.title}</Text>
                <Text style={styles.meta}>{subject.status}</Text>
                {subject.description ? <Text style={styles.body}>{subject.description}</Text> : null}
              </>
            ) : null}
            {selected.mobileScreen === 'checklist-run' || selected.mobileScreen === 'checklist-schedule' ? (
              <Pressable accessibilityRole="button" onPress={() => openChecklist(selected)}>
                <Text style={styles.action}>Buka checklist</Text>
              </Pressable>
            ) : null}
            {selected.mobileScreen === 'pm-schedule' && subject && 'assetId' in subject ? (
              <Pressable accessibilityRole="button" onPress={() => router.push({
                pathname: '/log-book',
                params: { assetId: subject.assetId, tab: 'preventive', scheduleId: selected.mobileTarget },
              })}>
                <Text style={styles.action}>Buka jadwal di Log Book</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => router.replace('/operational-alerts')}>
              <Text style={styles.action}>Lihat semua peringatan</Text>
            </Pressable>
          </View>
        ) : null}
        {!alertId && !loading ? (
          <>
            {items.length === 0 && !error ? <Text style={styles.meta}>Belum ada peringatan.</Text> : null}
            {items.map((alert) => (
              <Pressable key={alert.alertId} style={styles.card} accessibilityRole="button"
                onPress={() => router.push({ pathname: '/operational-alerts', params: { alertId: String(alert.alertId) } })}>
                <Text style={styles.title}>{labels[alert.kind]}</Text>
                <Text style={styles.meta}>{severity[alert.severity]} · {alert.buildingName}</Text>
                <Text style={styles.meta}>
                  {new Date(alert.createdAt).toLocaleString('id-ID')}{alert.readAt ? '' : ' · Belum dibaca'}
                </Text>
              </Pressable>
            ))}
            {next !== null ? (
              <Pressable disabled={loadingMore} accessibilityRole="button" onPress={() => void loadMore()}>
                <Text style={styles.action}>{loadingMore ? 'Memuat…' : 'Muat peringatan lama'}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PaperTheme.screenBg },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16,
    backgroundColor: PaperTheme.topBarBg, borderBottomWidth: 1, borderBottomColor: PaperTheme.borderColor,
  },
  heading: { flex: 1, fontSize: 19, fontWeight: '700', color: PaperTheme.textPrimary },
  content: { gap: 12, padding: 16 },
  card: {
    padding: 16, gap: 8, borderRadius: 12, backgroundColor: PaperTheme.cardBg,
    borderWidth: 1, borderColor: PaperTheme.borderColor,
  },
  title: { color: PaperTheme.textPrimary, fontSize: 17, fontWeight: '700' },
  body: { color: PaperTheme.textPrimary, fontSize: 15 },
  meta: { color: PaperTheme.textSecondary, fontSize: 14 },
  action: { color: PaperTheme.accentColor, fontSize: 15, fontWeight: '700', paddingVertical: 12 },
  error: { color: PaperTheme.danger, fontSize: 15 },
});

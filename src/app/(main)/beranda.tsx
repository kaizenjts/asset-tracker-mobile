import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { fetchLogBookDue, LogBookDueItem } from '../../services/logBookService';
import { usePermissions } from '@/hooks/use-permissions';
import { useQrScanner } from '@/hooks/use-qr-scanner';
import { useOfflineSync } from '@/services/offline/offlineContext';

interface DashboardSummary {
  totalAsset: number;
  totalCost: number;
  totalCostFormatted: string;
  totalQty: number;
  totalCategory: number;
  opnameCompleted: number;
  opnamePending: number;
  opnameProgressPercentage: number;
  barcodeCompleted: number;
  barcodePending: number;
  barcodeProgressPercentage: number;
  totalMaintenance: number;
  activePmSchedules?: number;
  duePmSchedules?: number;
  openCorrectiveTickets?: number;
  onHoldTickets?: number;
  preventiveCount?: number;
  correctiveCount?: number;
}

interface DashboardCategory {
  category: string;
  totalAsset: number;
  totalCost: number;
  totalCostFormatted: string;
  opnameCompleted: number;
  barcodeCompleted: number;
}

interface DashboardTrend {
  tahun: string;
  bulan: string;
  totalAsset: number;
  totalCost: number;
  totalCostFormatted: string;
}

interface DashboardRecent {
  rowId: string;
  assetId: string;
  descs: string;
  category: string;
  acqDate: string;
  cost: number;
  costFormatted: string;
  isOpname: string;
  isBarcode: string;
  region: string;
  businessUnit: string;
  location: string;
  pic: string;
  PO: string;
}

type CategoryIconName = keyof typeof Ionicons.glyphMap;

const getCategoryMeta = (
  categoryName: string
): { icon: CategoryIconName; color: string; tintBg: string } => {
  const cat = (categoryName || '').toLowerCase();
  if (cat.includes('build')) {
    return {
      icon: 'business-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }
  if (cat.includes('infra') || cat.includes('it') || cat.includes('comput')) {
    return {
      icon: 'hardware-chip-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }
  if (cat.includes('furn') || cat.includes('meub')) {
    return {
      icon: 'cube-outline',
      color: PaperTheme.warning,
      tintBg: PaperTheme.warningLight,
    };
  }
  if (cat.includes('oper') || cat.includes('equip') || cat.includes('alat')) {
    return {
      icon: 'construct-outline',
      color: PaperTheme.danger,
      tintBg: PaperTheme.dangerLight,
    };
  }
  if (
    cat.includes('vehic') ||
    cat.includes('kendaraan') ||
    cat.includes('mobil') ||
    cat.includes('motor')
  ) {
    return {
      icon: 'car-outline',
      color: PaperTheme.textSecondary,
      tintBg: PaperTheme.pillBg,
    };
  }
  return {
    icon: 'layers-outline',
    color: PaperTheme.accentColor,
    tintBg: PaperTheme.accentLight,
  };
};

const getInitials = (name: string) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'AT';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const isItemClosed = (status?: string) => {
  const s = (status || '').toUpperCase();
  return s === 'CLOSED' || s === 'SOLVED' || s === 'SELESAI';
};

export default function BerandaScreen() {
  const { openScanner } = useQrScanner();
  const hasLoadedOnce = useRef(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [summary, setSummary] = useState<DashboardSummary>({
    totalAsset: 0,
    totalCost: 0,
    totalCostFormatted: '0',
    totalQty: 0,
    totalCategory: 0,
    opnameCompleted: 0,
    opnamePending: 0,
    opnameProgressPercentage: 0,
    barcodeCompleted: 0,
    barcodePending: 0,
    barcodeProgressPercentage: 0,
    totalMaintenance: 0,
  });

  const { can, refreshPermissions, clearPermissions } = usePermissions();
  const {
    isOnline,
    isSyncing,
    authExpired,
    queueSummary,
    onUserLoggedOut,
    refreshQueueSummary,
  } = useOfflineSync();
  const canViewOpname = can(PERMISSIONS.STOCK_OPNAME_VIEW);
  const canViewMaintenance = can(PERMISSIONS.MAINTENANCE_VIEW);
  const canManageEscalation = can(PERMISSIONS.MAINTENANCE_ESCALATION_MANAGE);
  const canViewChecklist = can(PERMISSIONS.CHECKLIST_VIEW);
  const canCreateFinding = can(PERMISSIONS.FINDING_CREATE);

  const [categories, setCategories] = useState<DashboardCategory[]>([]);
  const [trends, setTrends] = useState<DashboardTrend[]>([]);
  const [recentList, setRecentList] = useState<DashboardRecent[]>([]);
  const [dueItems, setDueItems] = useState<LogBookDueItem[]>([]);
  const [userName, setUserName] = useState('Pengguna');

  const fetchDashboardData = useCallback(async (isSilentFocus = false) => {
    if (!isSilentFocus && hasLoadedOnce.current) {
      setIsRefreshing(true);
    }
    setErrorMessage(null);

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        setIsInitialLoading(false);
        setIsRefreshing(false);
        Alert.alert(
          'Sesi Belum Aktif',
          'Silakan masuk terlebih dahulu untuk mengakses data aset.',
          [{ text: 'Masuk', onPress: () => router.replace('/') }]
        );
        return;
      }

      const storedUser = await SecureStore.getItemAsync('user_id');
      if (storedUser) {
        setUserName(storedUser);
      }
      refreshQueueSummary().catch(() => {});
      if (!isOnline) {
        hasLoadedOnce.current = true;
        return;
      }
      refreshPermissions().catch(() => {});

      const formData = new FormData();
      const response = await fetch(`${API_BASE_URL}/dashboardall`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const rawText = await response.text();

      const isUnauthorized =
        response.status === 401 ||
        (response.status === 500 &&
          (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

      if (isUnauthorized) {
        console.warn('[Beranda] Token kedaluwarsa / unauthorized, mengarahkan ke halaman login...');
        await SecureStore.deleteItemAsync('user_token');
        Alert.alert(
          'Sesi Telah Berakhir',
          'Sesi login Anda telah habis masa berlakunya. Silakan masuk kembali dengan password Anda.',
          [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }]
        );
        return;
      }

      if (response.ok) {
        let data: any = null;
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        if (Array.isArray(data) && data.length > 0) {
          const payload = data[0];

          if (payload.summary) {
            setSummary({
              totalAsset: Number(payload.summary.totalAsset) || 0,
              totalCost: Number(payload.summary.totalCost) || 0,
              totalCostFormatted: payload.summary.totalCostFormatted || '0',
              totalQty: Number(payload.summary.totalQty) || 0,
              totalCategory: Number(payload.summary.totalCategory) || 0,
              opnameCompleted: Number(payload.summary.opnameCompleted) || 0,
              opnamePending: Number(payload.summary.opnamePending) || 0,
              opnameProgressPercentage: Number(payload.summary.opnameProgressPercentage) || 0,
              barcodeCompleted: Number(payload.summary.barcodeCompleted) || 0,
              barcodePending: Number(payload.summary.barcodePending) || 0,
              barcodeProgressPercentage: Number(payload.summary.barcodeProgressPercentage) || 0,
              totalMaintenance: Number(payload.summary.totalMaintenance) || 0,
              activePmSchedules: Number(payload.summary.activePmSchedules) || 0,
              duePmSchedules: Number(payload.summary.duePmSchedules) || 0,
              openCorrectiveTickets: Number(payload.summary.openCorrectiveTickets) || 0,
              onHoldTickets: Number(payload.summary.onHoldTickets) || 0,
              preventiveCount: Number(payload.summary.preventiveCount) || 0,
              correctiveCount: Number(payload.summary.correctiveCount) || 0,
            });
          }

          if (Array.isArray(payload.categories)) {
            setCategories(payload.categories);
          }

          if (Array.isArray(payload.trends)) {
            setTrends(payload.trends);
          }

          if (Array.isArray(payload.recent)) {
            setRecentList(payload.recent);
          }
        }
      } else {
        const fallbackRes = await fetch(`${API_BASE_URL}/dashboardsummary`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });

        const fallbackText = await fallbackRes.text();
        const isFallbackUnauthorized =
          fallbackRes.status === 401 ||
          (fallbackRes.status === 500 &&
            (fallbackText.includes('unauthorized') ||
              fallbackText.includes('Token has expired')));

        if (isFallbackUnauthorized) {
          await SecureStore.deleteItemAsync('user_token');
          Alert.alert(
            'Sesi Telah Berakhir',
            'Sesi login Anda telah habis masa berlakunya. Silakan masuk kembali.',
            [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }]
          );
          return;
        }

        if (fallbackRes.ok) {
          let data: any = null;
          try {
            data = JSON.parse(fallbackText);
          } catch {
            data = null;
          }
          if (Array.isArray(data) && data.length > 0) {
            const s = data[0];
            setSummary(prev => ({
              ...prev,
              totalAsset: Number(s.totalAsset) || 0,
              totalCost: Number(s.totalCost) || 0,
              totalCostFormatted: s.totalCostFormatted || '0',
              totalQty: Number(s.totalQty) || 0,
              totalCategory: Number(s.totalCategory) || 0,
              opnameCompleted: Number(s.opnameCompleted) || 0,
              opnamePending: Number(s.opnamePending) || 0,
              opnameProgressPercentage: Number(s.opnameProgressPercentage) || 0,
              barcodeCompleted: Number(s.barcodeCompleted) || 0,
              barcodePending: Number(s.barcodePending) || 0,
              barcodeProgressPercentage: Number(s.barcodeProgressPercentage) || 0,
              totalMaintenance: Number(s.totalMaintenance) || 0,
              onHoldTickets: Number(s.onHoldTickets) || 0,
            }));
          }
        } else {
          setErrorMessage('Data dashboard tidak dapat dimuat dari server.');
        }
      }

      try {
        const dues = await fetchLogBookDue();
        setDueItems(dues);
      } catch (err) {
        console.log('Error fetchLogBookDue:', err);
      }

      hasLoadedOnce.current = true;
    } catch (error) {
      if (isOnline) {
        console.error('Gagal memuat data dashboard dari server:', error);
        setErrorMessage('Koneksi ke server gagal. Periksa jaringan lalu coba lagi.');
      } else {
        setErrorMessage(null);
      }
    } finally {
      setIsInitialLoading(false);
      setIsRefreshing(false);
    }
  }, [isOnline, refreshPermissions, refreshQueueSummary]);

  useFocusEffect(
    useCallback(() => {
      fetchDashboardData(true);

      const backAction = () => {
        Alert.alert(
          'Keluar Aplikasi?',
          'Apakah Anda yakin ingin keluar dari aplikasi AssetTracker?',
          [
            { text: 'Tidak', onPress: () => null, style: 'cancel' },
            { text: 'Ya, Keluar', onPress: () => BackHandler.exitApp() },
          ]
        );
        return true;
      };

      const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
      return () => backHandler.remove();
    }, [fetchDashboardData])
  );

  const onRefresh = useCallback(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  const urgentPmDues = useMemo(
    () =>
      dueItems.filter(
        d =>
          d.itemType !== 'CM_TICKET' &&
          (d.statusDue === 'OVERDUE' || d.statusDue === 'TODAY') &&
          !isItemClosed(d.status)
      ),
    [dueItems]
  );

  const upcomingPmDues = useMemo(
    () =>
      dueItems.filter(
        d =>
          d.itemType !== 'CM_TICKET' &&
          d.statusDue === 'UPCOMING_7D' &&
          !isItemClosed(d.status)
      ),
    [dueItems]
  );

  const openCmTickets = useMemo(
    () => dueItems.filter(d => d.itemType === 'CM_TICKET' && !isItemClosed(d.status)),
    [dueItems]
  );

  const urgentDues = urgentPmDues;
  const upcomingDues = upcomingPmDues;

  const visibleTrends = useMemo(() => {
    if (trends.length === 0) return [];
    const sliced = trends.slice(0, 8).reverse();
    const maxVal = Math.max(...sliced.map(x => x.totalAsset), 1);
    return sliced.map((item, idx) => ({
      ...item,
      height: Math.max(6, Math.round((item.totalAsset / maxVal) * 32)),
      isLatest: idx === sliced.length - 1,
    }));
  }, [trends]);

  const opnamePercent = Math.min(Math.max(Math.round(summary.opnameProgressPercentage), 0), 100);
  const opnameBarWidth =
    summary.opnameCompleted > 0 ? Math.max(opnamePercent, 5) : opnamePercent;

  const handleNotificationPress = () => {
    if (urgentPmDues.length > 0) {
      router.push({ pathname: '/log-book', params: { filter: 'urgent', tab: 'preventive' } });
    } else if (openCmTickets.length > 0) {
      router.push({ pathname: '/log-book', params: { tab: 'corrective' } });
    } else if (upcomingPmDues.length > 0) {
      router.push({ pathname: '/log-book', params: { filter: 'upcoming', tab: 'preventive' } });
    } else {
      Alert.alert(
        'Notifikasi',
        'Semua jadwal pemeliharaan aman. Tidak ada jadwal PM jatuh tempo maupun tiket CM aktif saat ini.'
      );
    }
  };

  const performLogout = async (purgeUnsynced: boolean) => {
    await onUserLoggedOut({ purgeUnsynced });
    await Promise.all([
      SecureStore.deleteItemAsync('user_token'),
      SecureStore.deleteItemAsync('user_role'),
      SecureStore.deleteItemAsync('user_permissions'),
    ]);
    clearPermissions();
    router.replace('/');
  };

  const handleLogoutPress = () => {
    if (queueSummary.pendingTotal > 0) {
      Alert.alert(
        'Masih Ada Antrean Offline',
        `Terdapat ${queueSummary.pendingTotal} checklist/temuan yang belum tersinkronisasi untuk akun ini.\n\n• Simpan Terisolasi: antrean tetap aman dan hanya dapat dilihat saat akun ini login kembali.\n• Hapus & Keluar: hapus seluruh draft, antrean, dan foto lokal akun ini dari perangkat.`,
        [
          { text: 'Batal', style: 'cancel' },
          {
            text: 'Simpan Terisolasi & Keluar',
            onPress: () => {
              performLogout(false);
            },
          },
          {
            text: 'Hapus Antrean & Keluar',
            style: 'destructive',
            onPress: () => {
              performLogout(true);
            },
          },
        ],
      );
      return;
    }

    Alert.alert('Keluar Akun', 'Apakah Anda yakin ingin logout dari akun AssetTracker?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => {
          performLogout(false);
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={PaperTheme.accentColor}
          colors={[PaperTheme.accentColor]}
        />
      }
    >
      {/* 1. Profile & Utility Bar */}
      <View style={styles.header}>
        <View style={styles.headerProfile}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitials}>{getInitials(userName)}</Text>
          </View>
          <View style={styles.headerTextContainer}>
            <Text style={styles.greetingText} numberOfLines={1}>
              Halo, {userName}
            </Text>
            <Text style={styles.roleText}>Master • AssetTracker</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.headerIconButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={handleNotificationPress}
            accessibilityRole="button"
            accessibilityLabel={
              urgentDues.length > 0
                ? `Notifikasi, ${urgentDues.length} perawatan mendesak`
                : upcomingDues.length > 0
                  ? `Notifikasi, ${upcomingDues.length} perawatan terjadwal`
                  : 'Notifikasi pemeliharaan'
            }
          >
            <Ionicons
              name="notifications-outline"
              size={21}
              color={PaperTheme.textPrimary}
            />
            {urgentPmDues.length > 0 || openCmTickets.length > 0 || upcomingPmDues.length > 0 ? (
              <View
                style={[
                  styles.notificationDot,
                  {
                    backgroundColor:
                      urgentPmDues.length > 0 || openCmTickets.length > 0
                        ? PaperTheme.danger
                        : PaperTheme.warning,
                  },
                ]}
              />
            ) : null}
          </Pressable>

          {canManageEscalation ? (
            <Pressable
              style={({ pressed }) => [
                styles.headerIconButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => router.push('/escalation-config')}
              accessibilityRole="button"
              accessibilityLabel="Konfigurasi Eskalasi Admin"
            >
              <Ionicons
                name="shield-checkmark-outline"
                size={20}
                color={PaperTheme.accentColor}
              />
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.headerIconButton,
              styles.logoutButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={handleLogoutPress}
            accessibilityRole="button"
            accessibilityLabel="Keluar akun"
          >
            <Ionicons name="log-out-outline" size={20} color={PaperTheme.danger} />
          </Pressable>
        </View>
      </View>

      {/* 1b. Offline / Sync Queue Status Banner */}
      {!isOnline || queueSummary.pendingTotal > 0 || authExpired || isSyncing ? (
        <Pressable
          style={({ pressed }) => [
            styles.offlineStatusBanner,
            authExpired || queueSummary.conflictCount > 0 || queueSummary.errorCount > 0
              ? styles.offlineStatusBannerDanger
              : !isOnline
                ? styles.offlineStatusBannerWarning
                : styles.offlineStatusBannerInfo,
            pressed && styles.cardPressed,
          ]}
          onPress={() => router.push('/offline-queue')}
          accessibilityRole="button"
          accessibilityLabel="Buka status antrean sinkronisasi offline"
        >
          <Ionicons
            name={
              authExpired
                ? 'key-outline'
                : !isOnline
                  ? 'cloud-offline-outline'
                  : isSyncing
                    ? 'sync-outline'
                    : queueSummary.conflictCount > 0 || queueSummary.errorCount > 0
                      ? 'alert-circle-outline'
                      : 'cloud-upload-outline'
            }
            size={18}
            color={
              authExpired || queueSummary.conflictCount > 0 || queueSummary.errorCount > 0
                ? PaperTheme.danger
                : !isOnline
                  ? PaperTheme.warning
                  : PaperTheme.accentColor
            }
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.offlineStatusTitle} numberOfLines={1}>
              {authExpired
                ? 'Sesi Berakhir — Login untuk Sinkronisasi'
                : !isOnline
                  ? 'Mode Offline Aktif'
                  : isSyncing
                    ? 'Menyinkronkan Antrean Offline...'
                    : queueSummary.conflictCount > 0
                      ? `${queueSummary.conflictCount} Konflik Sinkronisasi`
                      : queueSummary.errorCount > 0
                        ? `${queueSummary.errorCount} Antrean Gagal Sinkron`
                        : `${queueSummary.pendingTotal} Antrean Menunggu Sinkronisasi`}
            </Text>
            <Text style={styles.offlineStatusSub} numberOfLines={1}>
              {!isOnline
                ? queueSummary.pendingTotal > 0
                  ? `${queueSummary.pendingTotal} item tersimpan aman di perangkat • Ketuk untuk lihat`
                  : 'Checklist & Temuan tetap bisa diisi dari cache lokal'
                : 'Ketuk untuk melihat antrean, detail error, atau sinkronisasi manual'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={PaperTheme.textMuted} />
        </Pressable>
      ) : null}

      {/* 2. Inline Error Recovery Banner */}
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={20} color={PaperTheme.danger} />
          <Text style={styles.errorBannerText}>{errorMessage}</Text>
          <Pressable
            style={({ pressed }) => [styles.retryButton, pressed && styles.buttonPressed]}
            onPress={() => fetchDashboardData(false)}
            accessibilityRole="button"
            accessibilityLabel="Muat ulang data dashboard"
          >
            <Text style={styles.retryButtonText}>Coba Lagi</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 3. Maintenance Alert Banners (PM Jatuh Tempo & Tiket CM Aktif) */}
      {urgentPmDues.length > 0 ? (
        <Pressable
          style={({ pressed }) => [
            styles.alertBanner,
            styles.alertBannerDanger,
            pressed && styles.cardPressed,
          ]}
          onPress={() =>
            router.push({ pathname: '/log-book', params: { filter: 'urgent', tab: 'preventive' } })
          }
          accessibilityRole="button"
          accessibilityLabel={`${urgentPmDues.length} jadwal preventive jatuh tempo. Ketuk untuk memeriksa.`}
        >
          <View style={[styles.alertIconBox, styles.alertIconDanger]}>
            <Ionicons name="warning-outline" size={20} color={PaperTheme.danger} />
          </View>
          <View style={styles.alertContent}>
            <Text style={styles.alertTitleDanger} numberOfLines={1}>
              {urgentPmDues.length} Jadwal PM Jatuh Tempo
            </Text>
            <Text style={styles.alertSubtitleDanger} numberOfLines={1}>
              {urgentPmDues[0]?.descs || 'Aset'} — {urgentPmDues[0]?.title || 'PM'}
              {urgentPmDues.length > 1 ? ` (+${urgentPmDues.length - 1} lainnya)` : ''}
            </Text>
          </View>
          <View style={styles.alertAction}>
            <Text style={styles.alertActionTextDanger}>Periksa</Text>
            <Ionicons name="chevron-forward" size={14} color={PaperTheme.danger} />
          </View>
        </Pressable>
      ) : null}

      {openCmTickets.length > 0 ? (
        <Pressable
          style={({ pressed }) => [
            styles.alertBanner,
            styles.alertBannerWarning,
            pressed && styles.cardPressed,
          ]}
          onPress={() => router.push({ pathname: '/log-book', params: { tab: 'corrective' } })}
          accessibilityRole="button"
          accessibilityLabel={`${openCmTickets.length} tiket corrective aktif. Ketuk untuk menangani.`}
        >
          <View style={[styles.alertIconBox, styles.alertIconWarning]}>
            <Ionicons name="construct-outline" size={20} color={PaperTheme.warning} />
          </View>
          <View style={styles.alertContent}>
            <Text style={styles.alertTitleWarning} numberOfLines={1}>
              {openCmTickets.length} Tiket Corrective Aktif
            </Text>
            <Text style={styles.alertSubtitleWarning} numberOfLines={1}>
              {openCmTickets[0]?.descs || 'Aset'}: {openCmTickets[0]?.title || 'Laporan kerusakan'}
              {openCmTickets.length > 1 ? ` (+${openCmTickets.length - 1} lainnya)` : ''}
            </Text>
          </View>
          <View style={styles.alertAction}>
            <Text style={styles.alertActionTextWarning}>Tangani</Text>
            <Ionicons name="chevron-forward" size={14} color={PaperTheme.warning} />
          </View>
        </Pressable>
      ) : null}

      {(summary.onHoldTickets || 0) > 0 ? (
        <Pressable
          style={({ pressed }) => [
            styles.alertBanner,
            styles.alertBannerWarning,
            pressed && styles.cardPressed,
          ]}
          onPress={() => router.push({ pathname: '/log-book', params: { filter: 'on_hold' } })}
          accessibilityRole="button"
          accessibilityLabel={`${summary.onHoldTickets} tiket sedang on hold. Ketuk untuk melihat.`}
        >
          <View style={[styles.alertIconBox, styles.alertIconWarning]}>
            <Ionicons name="pause-circle-outline" size={20} color={PaperTheme.warning} />
          </View>
          <View style={styles.alertContent}>
            <Text style={styles.alertTitleWarning} numberOfLines={1}>
              {summary.onHoldTickets} Pekerjaan Sedang ON HOLD
            </Text>
            <Text style={styles.alertSubtitleWarning} numberOfLines={1}>
              Menunggu spare part, alat, atau vendor — ketuk untuk memantau
            </Text>
          </View>
          <View style={styles.alertAction}>
            <Text style={styles.alertActionTextWarning}>Pantau</Text>
            <Ionicons name="chevron-forward" size={14} color={PaperTheme.warning} />
          </View>
        </Pressable>
      ) : null}

      {urgentPmDues.length === 0 && upcomingPmDues.length > 0 ? (
        <Pressable
          style={({ pressed }) => [
            styles.alertBanner,
            styles.alertBannerWarning,
            pressed && styles.cardPressed,
          ]}
          onPress={() =>
            router.push({ pathname: '/log-book', params: { filter: 'upcoming', tab: 'preventive' } })
          }
          accessibilityRole="button"
          accessibilityLabel={`${upcomingPmDues.length} jadwal PM dalam 7 hari ke depan. Ketuk untuk melihat.`}
        >
          <View style={[styles.alertIconBox, styles.alertIconWarning]}>
            <Ionicons name="calendar-outline" size={20} color={PaperTheme.warning} />
          </View>
          <View style={styles.alertContent}>
            <Text style={styles.alertTitleWarning} numberOfLines={1}>
              {upcomingPmDues.length} Jadwal PM Pekan Ini
            </Text>
            <Text style={styles.alertSubtitleWarning} numberOfLines={1}>
              Jadwal preventive maintenance dalam 7 hari ke depan
            </Text>
          </View>
          <View style={styles.alertAction}>
            <Text style={styles.alertActionTextWarning}>Lihat</Text>
            <Ionicons name="chevron-forward" size={14} color={PaperTheme.warning} />
          </View>
        </Pressable>
      ) : null}

      {/* 4. Hero Overview & Secondary Metrics */}
      {isInitialLoading ? (
        <View style={styles.metricsSection}>
          <View style={[styles.heroCard, styles.skeletonCard]}>
            <View style={[styles.skeletonLine, { width: 110, height: 12 }]} />
            <View style={[styles.skeletonLine, { width: 150, height: 34, marginTop: 10 }]} />
            <View style={[styles.skeletonLine, { width: '65%', height: 14, marginTop: 12 }]} />
          </View>
          <View style={styles.metricPairRow}>
            <View style={[styles.metricCard, styles.skeletonCard]}>
              <View style={[styles.skeletonLine, { width: 84, height: 12 }]} />
              <View style={[styles.skeletonLine, { width: 96, height: 22, marginTop: 12 }]} />
              <View style={[styles.skeletonLine, { width: '100%', height: 8, marginTop: 14 }]} />
            </View>
            <View style={[styles.metricCard, styles.skeletonCard]}>
              <View style={[styles.skeletonLine, { width: 84, height: 12 }]} />
              <View style={[styles.skeletonLine, { width: 64, height: 28, marginTop: 12 }]} />
              <View style={[styles.skeletonLine, { width: '80%', height: 12, marginTop: 12 }]} />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.metricsSection}>
          {/* Hero Card: Total Aset */}
          <Pressable
            style={({ pressed }) => [styles.heroCard, pressed && styles.cardPressed]}
            onPress={() => router.push('/(main)/list-asset')}
            accessibilityRole="button"
            accessibilityLabel={`Total aset terdaftar ${summary.totalAsset}. Ketuk untuk melihat daftar aset.`}
          >
            <View style={styles.heroTopRow}>
              <Text style={styles.cardEyebrow}>TOTAL ASET TERDAFTAR</Text>
              <View style={styles.qtyPill}>
                <Ionicons name="cube-outline" size={12} color={PaperTheme.success} />
                <Text style={styles.qtyPillText}>
                  {summary.totalQty > 0
                    ? `${Math.round(summary.totalQty).toLocaleString('id-ID')} Qty`
                    : 'Aktif'}
                </Text>
              </View>
            </View>

            <View style={styles.heroValueRow}>
              <View style={styles.heroPrimaryStat}>
                <Text style={styles.heroValue}>
                  {summary.totalAsset.toLocaleString('id-ID')}
                </Text>
                <Text style={styles.heroUnitLabel}>aset</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={PaperTheme.textMuted}
              />
            </View>

            <View style={styles.heroMetaRow}>
              <View style={styles.heroMetaItem}>
                <Text style={styles.heroMetaLabel}>Kategori</Text>
                <Text style={styles.heroMetaValue}>
                  {summary.totalCategory || categories.length} kelompok
                </Text>
              </View>
            </View>

            {/* Real Acquisition Trend (only rendered when backend trend data exists) */}
            {visibleTrends.length > 0 ? (
              <View style={styles.trendSection}>
                <View style={styles.trendHeader}>
                  <Text style={styles.trendCaption}>
                    Tren penambahan ({visibleTrends.length} periode)
                  </Text>
                  <Text style={styles.trendLatestPeriod}>
                    {visibleTrends[visibleTrends.length - 1]?.bulan}/
                    {visibleTrends[visibleTrends.length - 1]?.tahun}
                  </Text>
                </View>
                <View style={styles.sparklineContainer}>
                  {visibleTrends.map((t, idx) => (
                    <View
                      key={`${t.tahun}-${t.bulan}-${idx}`}
                      style={[
                        styles.sparklineBar,
                        {
                          height: t.height,
                          backgroundColor: t.isLatest
                            ? PaperTheme.accentColor
                            : PaperTheme.accentBorder,
                        },
                      ]}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </Pressable>

          {/* Secondary Metric Pair: Kertas Kerja Opname & Maintenance */}
          {canViewOpname || canViewMaintenance ? (
            <View style={styles.metricPairRow}>
              {/* Kertas Kerja Opname */}
              {canViewOpname ? (
                <Pressable
                  style={({ pressed }) => [styles.metricCard, pressed && styles.cardPressed]}
                  onPress={() => router.push('/(main)/stock-opname')}
                  accessibilityRole="button"
                  accessibilityLabel={`Kertas kerja opname, ${summary.opnameCompleted} dari ${summary.totalAsset} aset selesai, ${opnamePercent} persen.`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text style={styles.cardEyebrow}>KERTAS KERJA</Text>
                    <View
                      style={[
                        styles.statusBadge,
                        summary.opnamePending > 0
                          ? styles.statusBadgeActive
                          : styles.statusBadgeComplete,
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          summary.opnamePending > 0
                            ? styles.statusDotActive
                            : styles.statusDotComplete,
                        ]}
                      />
                      <Text
                        style={[
                          styles.statusText,
                          summary.opnamePending > 0
                            ? styles.statusTextActive
                            : styles.statusTextComplete,
                        ]}
                      >
                        {summary.opnamePending > 0 ? 'OPNAME' : 'TUNTAS'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.metricBody}>
                    <Text style={styles.opnameFraction} numberOfLines={1}>
                      {summary.opnameCompleted.toLocaleString('id-ID')}
                      <Text style={styles.opnameDenominator}>
                        {' '}
                        / {summary.totalAsset.toLocaleString('id-ID')}
                      </Text>
                    </Text>
                    <Text style={styles.metricSubtitle} numberOfLines={1}>
                      {summary.opnamePending > 0
                        ? `${summary.opnamePending.toLocaleString('id-ID')} belum selesai`
                        : 'Semua opname tuntas'}
                    </Text>
                  </View>

                  <View style={styles.progressBarWrapper}>
                    <View style={styles.progressBarTrack}>
                      <View
                        style={[styles.progressBarFill, { width: `${opnameBarWidth}%` }]}
                      />
                    </View>
                    <Text style={styles.progressPercentText}>{opnamePercent}%</Text>
                  </View>
                </Pressable>
              ) : null}

              {/* Maintenance / Log Book */}
              {canViewMaintenance ? (
                <Pressable
                  style={({ pressed }) => [styles.metricCard, pressed && styles.cardPressed]}
                  onPress={() => router.push('/log-book')}
                  accessibilityRole="button"
                  accessibilityLabel={`Maintenance, ${summary.totalMaintenance} aset perlu servis atau review. Ketuk untuk membuka Log Book.`}
                >
                  <View style={styles.metricCardHeader}>
                    <Text style={styles.cardEyebrow}>MAINTENANCE</Text>
                    <View style={styles.logBookBadge}>
                      <Text style={styles.logBookBadgeText}>Log Book</Text>
                    </View>
                  </View>

                  <View style={styles.metricBody}>
                    <Text
                      style={[
                        styles.maintenanceValue,
                        summary.totalMaintenance === 0 && styles.maintenanceValueCalm,
                      ]}
                    >
                      {summary.totalMaintenance.toLocaleString('id-ID')}
                    </Text>
                    <Text style={styles.metricSubtitle} numberOfLines={1}>
                      {(summary.activePmSchedules || 0) > 0 ||
                      (summary.openCorrectiveTickets || 0) > 0 ||
                      (summary.onHoldTickets || 0) > 0
                        ? `${summary.activePmSchedules || 0} PM • ${summary.openCorrectiveTickets || 0} CM${
                            (summary.onHoldTickets || 0) > 0 ? ` • ${summary.onHoldTickets} Hold` : ' aktif'
                          }`
                        : 'PM & Tiket CM'}
                    </Text>
                  </View>

                  <View style={styles.metricFooterLink}>
                    <Text style={styles.metricFooterLinkText}>Catatan teknis</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={13}
                      color={PaperTheme.accentColor}
                    />
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      )}

      {/* 5. Quick Actions */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>AKSI CEPAT</Text>
      </View>

      <View style={styles.quickActionsGrid}>
        <Pressable
          style={({ pressed }) => [
            styles.quickActionItem,
            pressed && styles.buttonPressed,
          ]}
          onPress={openScanner}
          accessibilityRole="button"
          accessibilityLabel="Scan QR"
        >
          <View style={[styles.quickActionTile, styles.quickActionTilePrimary]}>
            <Ionicons
              name="qr-code-outline"
              size={24}
              color={PaperTheme.accentColor}
            />
          </View>
          <Text style={styles.quickActionLabel} numberOfLines={2}>
            Scan QR
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.quickActionItem,
            pressed && styles.buttonPressed,
          ]}
          onPress={() => router.push('/(main)/list-asset')}
          accessibilityRole="button"
          accessibilityLabel="Cari Aset"
        >
          <View style={styles.quickActionTile}>
            <Ionicons
              name="search-outline"
              size={23}
              color={PaperTheme.textPrimary}
            />
          </View>
          <Text style={styles.quickActionLabel} numberOfLines={2}>
            Cari Aset
          </Text>
        </Pressable>

        {canViewChecklist ? (
          <Pressable
            style={({ pressed }) => [
              styles.quickActionItem,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => router.push('/checklists')}
            accessibilityRole="button"
            accessibilityLabel="Checklist Operasional"
          >
            <View style={[styles.quickActionTile, styles.quickActionTileSuccess]}>
              <Ionicons
                name="checkbox-outline"
                size={23}
                color={PaperTheme.success}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              Checklist
            </Text>
          </Pressable>
        ) : null}

        {canCreateFinding ? (
          <Pressable
            style={({ pressed }) => [
              styles.quickActionItem,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => router.push('/create-finding')}
            accessibilityRole="button"
            accessibilityLabel="Lapor Temuan Lapangan"
          >
            <View style={[styles.quickActionTile, styles.quickActionTileWarning]}>
              <Ionicons
                name="warning-outline"
                size={23}
                color={PaperTheme.warning}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              Lapor Temuan
            </Text>
          </Pressable>
        ) : null}

        {canViewOpname ? (
          <Pressable
            style={({ pressed }) => [
              styles.quickActionItem,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => router.push('/(main)/stock-opname')}
            accessibilityRole="button"
            accessibilityLabel="Stock Opname"
          >
            <View style={styles.quickActionTile}>
              <Ionicons
                name="clipboard-outline"
                size={23}
                color={PaperTheme.textPrimary}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              Stock Opname
            </Text>
          </Pressable>
        ) : null}

        {canViewMaintenance ? (
          <Pressable
            style={({ pressed }) => [
              styles.quickActionItem,
              pressed && styles.buttonPressed,
            ]}
            onPress={() => router.push('/log-book')}
            accessibilityRole="button"
            accessibilityLabel="Log Book"
          >
            <View style={styles.quickActionTile}>
              <Ionicons
                name="book-outline"
                size={23}
                color={PaperTheme.textPrimary}
              />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={2}>
              Log Book
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* 6. Distribusi Kategori (Inset Grouped) */}
      {!isInitialLoading && categories.length > 0 ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>KATEGORI ASET</Text>
            <Pressable
              onPress={() => router.push('/(main)/list-asset')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Lihat semua kategori aset"
            >
              <Text style={styles.seeAllText}>
                {summary.totalCategory || categories.length} Kategori
              </Text>
            </Pressable>
          </View>

          <View style={styles.groupedCard}>
            {categories.slice(0, 4).map((cat, idx, arr) => {
              const meta = getCategoryMeta(cat.category);
              const isLast = idx === arr.length - 1;
              return (
                <Pressable
                  key={`${cat.category}-${idx}`}
                  style={({ pressed }) => [
                    styles.categoryRow,
                    !isLast && styles.rowDivider,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() => router.push('/(main)/list-asset')}
                  accessibilityRole="button"
                  accessibilityLabel={`Kategori ${cat.category}, ${cat.totalAsset} aset`}
                >
                  <View
                    style={[styles.categoryIconTile, { backgroundColor: meta.tintBg }]}
                  >
                    <Ionicons name={meta.icon} size={18} color={meta.color} />
                  </View>
                  <Text style={styles.categoryName} numberOfLines={1}>
                    {cat.category}
                  </Text>
                  <Text style={styles.categoryCount}>
                    {cat.totalAsset.toLocaleString('id-ID')}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={PaperTheme.textMuted}
                  />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {/* 7. Aktivitas Terkini (iOS Inset Grouped List) */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>AKTIVITAS TERKINI</Text>
        <Pressable
          onPress={() => router.push('/(main)/list-asset')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Lihat semua aktivitas aset"
        >
          <Text style={styles.seeAllText}>Lihat Semua</Text>
        </Pressable>
      </View>

      {isInitialLoading ? (
        <View style={styles.groupedCard}>
          {[0, 1, 2].map(idx => (
            <View
              key={idx}
              style={[styles.activityRow, idx < 2 && styles.rowDivider]}
            >
              <View style={[styles.activityIconTile, styles.skeletonTile]} />
              <View style={styles.activityContent}>
                <View style={[styles.skeletonLine, { width: '70%', height: 14 }]} />
                <View
                  style={[
                    styles.skeletonLine,
                    { width: '50%', height: 12, marginTop: 6 },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      ) : recentList.length > 0 ? (
        <View style={styles.groupedCard}>
          {recentList.map((act, idx) => {
            const meta = getCategoryMeta(act.category);
            const isLast = idx === recentList.length - 1;
            const locationLabel = act.region
              ? `${act.region} (${act.businessUnit || '-'})`
              : act.location || 'Aktif';

            return (
              <Pressable
                key={act.rowId}
                style={({ pressed }) => [
                  styles.activityRow,
                  !isLast && styles.rowDivider,
                  pressed && styles.rowPressed,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/asset-detail',
                    params: { rowId: act.rowId },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${act.descs || act.assetId}, kategori ${act.category || 'Asset'}`}
              >
                <View
                  style={[styles.activityIconTile, { backgroundColor: meta.tintBg }]}
                >
                  <Ionicons name={meta.icon} size={19} color={meta.color} />
                </View>

                <View style={styles.activityContent}>
                  <View style={styles.activityTopRow}>
                    <Text style={styles.activityAssetName} numberOfLines={1}>
                      {act.descs || act.assetId}
                    </Text>
                    <View style={styles.categoryBadge}>
                      <Text style={styles.categoryBadgeText} numberOfLines={1}>
                        {act.category || 'Asset'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.activityDescription} numberOfLines={1}>
                    {act.assetId} • {locationLabel}
                  </Text>
                  <Text style={styles.activityTime}>{act.acqDate || '-'}</Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={PaperTheme.textMuted}
                />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyStateBox}>
          <View style={styles.emptyStateIconBox}>
            <Ionicons
              name="file-tray-outline"
              size={24}
              color={PaperTheme.textMuted}
            />
          </View>
          <Text style={styles.emptyStateTitle}>Belum ada aktivitas terbaru</Text>
          <Text style={styles.emptyStateSubtitle}>
            Tarik ke bawah untuk memuat ulang atau buka Daftar Aset.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
  },

  // 1. Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingVertical: 4,
  },
  headerProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: PaperTheme.accentLight,
    borderWidth: 1,
    borderColor: PaperTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: PaperTheme.accentColor,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headerTextContainer: {
    flex: 1,
    gap: 2,
  },
  greetingText: {
    color: PaperTheme.textPrimary,
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  roleText: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconButton: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  logoutButton: {
    backgroundColor: PaperTheme.dangerLight,
    borderColor: PaperTheme.dangerBorder,
  },
  notificationDot: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PaperTheme.cardBg,
  },

  // Feedback states
  buttonPressed: {
    opacity: 0.7,
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  rowPressed: {
    backgroundColor: PaperTheme.pillBg,
  },

  // 2. Inline Error Banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.dangerBorder,
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    color: PaperTheme.textPrimary,
    fontSize: 13,
    lineHeight: 18,
  },
  retryButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: PaperTheme.accentLight,
  },
  retryButtonText: {
    color: PaperTheme.accentColor,
    fontSize: 12,
    fontWeight: '700',
  },

  // 3. Maintenance Alert Banner
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    gap: 10,
  },
  alertBannerDanger: {
    backgroundColor: PaperTheme.dangerLight,
    borderColor: PaperTheme.dangerBorder,
  },
  alertBannerWarning: {
    backgroundColor: PaperTheme.warningLight,
    borderColor: PaperTheme.warningBorder,
  },
  alertIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertIconDanger: {
    backgroundColor: PaperTheme.dangerLight,
  },
  alertIconWarning: {
    backgroundColor: PaperTheme.warningLight,
  },
  alertContent: {
    flex: 1,
    gap: 2,
  },
  alertTitleDanger: {
    color: PaperTheme.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  alertSubtitleDanger: {
    color: PaperTheme.danger,
    fontSize: 12,
  },
  alertTitleWarning: {
    color: PaperTheme.warning,
    fontSize: 13,
    fontWeight: '700',
  },
  alertSubtitleWarning: {
    color: PaperTheme.warning,
    fontSize: 12,
  },
  alertAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  alertActionTextDanger: {
    color: PaperTheme.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  alertActionTextWarning: {
    color: PaperTheme.warning,
    fontSize: 12,
    fontWeight: '700',
  },

  // 4. Hero & Metric Pair
  metricsSection: {
    gap: 12,
    marginBottom: 24,
  },
  heroCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardEyebrow: {
    color: PaperTheme.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  qtyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.successLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  qtyPillText: {
    color: PaperTheme.success,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroPrimaryStat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  heroValue: {
    color: PaperTheme.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  heroUnitLabel: {
    color: PaperTheme.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderLight,
  },
  heroMetaItem: {
    flex: 1,
    gap: 2,
  },
  heroMetaLabel: {
    color: PaperTheme.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  heroMetaValue: {
    color: PaperTheme.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  trendSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderLight,
  },
  trendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  trendCaption: {
    color: PaperTheme.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  trendLatestPeriod: {
    color: PaperTheme.accentColor,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sparklineContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 32,
  },
  sparklineBar: {
    flex: 1,
    borderRadius: 4,
  },

  metricPairRow: {
    flexDirection: 'row',
    gap: 12,
  },
  metricCard: {
    flex: 1,
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    minHeight: 138,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  metricCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  metricBody: {
    marginVertical: 10,
    gap: 3,
  },
  opnameFraction: {
    color: PaperTheme.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  opnameDenominator: {
    color: PaperTheme.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  metricSubtitle: {
    color: PaperTheme.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeActive: {
    backgroundColor: PaperTheme.accentLight,
  },
  statusBadgeComplete: {
    backgroundColor: PaperTheme.successLight,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  statusDotActive: {
    backgroundColor: PaperTheme.accentColor,
  },
  statusDotComplete: {
    backgroundColor: PaperTheme.success,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  statusTextActive: {
    color: PaperTheme.accentColor,
  },
  statusTextComplete: {
    color: PaperTheme.success,
  },
  progressBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBarTrack: {
    flex: 1,
    height: 6,
    backgroundColor: PaperTheme.borderColor,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: PaperTheme.accentColor,
    borderRadius: 999,
  },
  progressPercentText: {
    color: PaperTheme.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 28,
    textAlign: 'right',
  },
  logBookBadge: {
    backgroundColor: PaperTheme.dangerLight,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  logBookBadgeText: {
    color: PaperTheme.danger,
    fontSize: 10,
    fontWeight: '700',
  },
  maintenanceValue: {
    color: PaperTheme.danger,
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  maintenanceValueCalm: {
    color: PaperTheme.textPrimary,
  },
  metricFooterLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  metricFooterLinkText: {
    color: PaperTheme.accentColor,
    fontSize: 12,
    fontWeight: '600',
  },

  // Skeletons
  skeletonCard: {
    justifyContent: 'flex-start',
  },
  skeletonLine: {
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 8,
  },
  skeletonTile: {
    backgroundColor: PaperTheme.inputBg,
  },

  // Section Headers
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  seeAllText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '600',
  },

  // 5. Quick Actions
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
    columnGap: 10,
    marginBottom: 24,
  },
  quickActionItem: {
    width: '30%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 8,
  },
  quickActionTile: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  quickActionTilePrimary: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentBorder,
  },
  quickActionTileSuccess: {
    backgroundColor: PaperTheme.successLight,
    borderColor: PaperTheme.successBorder,
  },
  quickActionTileWarning: {
    backgroundColor: PaperTheme.warningLight,
    borderColor: PaperTheme.warningBorder,
  },
  quickActionLabel: {
    color: PaperTheme.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 14,
  },

  // 6 & 7. Inset Grouped Lists
  groupedCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    overflow: 'hidden',
    marginBottom: 24,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderLight,
  },

  // Category Row
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  categoryIconTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: {
    flex: 1,
    color: PaperTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  categoryCount: {
    color: PaperTheme.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },

  // Activity Row
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  activityIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityContent: {
    flex: 1,
    gap: 2,
  },
  activityTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  activityAssetName: {
    color: PaperTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  categoryBadge: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    maxWidth: 110,
  },
  categoryBadgeText: {
    color: PaperTheme.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  activityDescription: {
    color: PaperTheme.textSecondary,
    fontSize: 12,
  },
  activityTime: {
    color: PaperTheme.textMuted,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },

  // Empty State
  emptyStateBox: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    gap: 6,
  },
  emptyStateIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PaperTheme.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyStateTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyStateSubtitle: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  offlineStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  offlineStatusBannerWarning: {
    backgroundColor: PaperTheme.warningLight,
    borderColor: PaperTheme.warning,
  },
  offlineStatusBannerDanger: {
    backgroundColor: PaperTheme.dangerLight,
    borderColor: PaperTheme.danger,
  },
  offlineStatusBannerInfo: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentBorder,
  },
  offlineStatusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  offlineStatusSub: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginTop: 1,
  },
});

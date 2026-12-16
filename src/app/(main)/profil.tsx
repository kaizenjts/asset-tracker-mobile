import { useCallback, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { ALL_PERMISSIONS, PERMISSIONS, Permission } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import { fetchCurrentUserInfo } from '@/services/escalationService';
import { useOfflineSync } from '@/services/offline/offlineContext';

const getInitials = (name: string) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'AT';
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const PERMISSION_LABELS: Record<Permission, string> = {
  [PERMISSIONS.STOCK_OPNAME_VIEW]: 'Lihat Stock Opname',
  [PERMISSIONS.STOCK_OPNAME_CREATE]: 'Buat Sesi Opname',
  [PERMISSIONS.STOCK_OPNAME_ASSIGN]: 'Tugaskan PIC Opname',
  [PERMISSIONS.STOCK_OPNAME_COUNT]: 'Input Hasil Hitung',
  [PERMISSIONS.STOCK_OPNAME_SUBMIT]: 'Submit Kertas Kerja',
  [PERMISSIONS.STOCK_OPNAME_VERIFY]: 'Verifikasi Opname',
  [PERMISSIONS.STOCK_OPNAME_APPROVE]: 'Approve Opname',
  [PERMISSIONS.STOCK_OPNAME_POST]: 'Posting Opname',
  [PERMISSIONS.MAINTENANCE_VIEW]: 'Lihat Maintenance',
  [PERMISSIONS.MAINTENANCE_CREATE]: 'Buat Laporan Maintenance',
  [PERMISSIONS.MAINTENANCE_EXECUTE]: 'Eksekusi Maintenance',
  [PERMISSIONS.MAINTENANCE_HOLD]: 'Hold Pekerjaan',
  [PERMISSIONS.MAINTENANCE_VERIFY]: 'Verifikasi Maintenance',
  [PERMISSIONS.MAINTENANCE_APPROVE]: 'Approve Maintenance',
  [PERMISSIONS.MAINTENANCE_CLOSE]: 'Tutup Tiket Maintenance',
  [PERMISSIONS.MAINTENANCE_REOPEN]: 'Buka Ulang Tiket',
  [PERMISSIONS.MAINTENANCE_SCHEDULE_MANAGE]: 'Kelola Jadwal PM',
  [PERMISSIONS.MAINTENANCE_ESCALATION_MANAGE]: 'Kelola Eskalasi',
  [PERMISSIONS.USER_PERMISSION_MANAGE]: 'Kelola Hak Akses User',
  [PERMISSIONS.MASTER_LOCATION_MANAGE]: 'Kelola Master Gedung & Lokasi',
  [PERMISSIONS.PROPERTY_SCOPE_ALL]: 'Akses Semua Gedung',
  [PERMISSIONS.CHECKLIST_VIEW]: 'Lihat Checklist Operasional',
  [PERMISSIONS.CHECKLIST_TEMPLATE_MANAGE]: 'Kelola Template Checklist',
  [PERMISSIONS.CHECKLIST_EXECUTE]: 'Jalankan Checklist',
  [PERMISSIONS.CHECKLIST_VERIFY]: 'Verifikasi Checklist',
  [PERMISSIONS.FINDING_VIEW]: 'Lihat Temuan Lapangan',
  [PERMISSIONS.FINDING_CREATE]: 'Lapor Temuan Lapangan',
  [PERMISSIONS.FINDING_ASSIGN]: 'Tugaskan Temuan Lapangan',
  [PERMISSIONS.COMPLAINT_VIEW]: 'Lihat Komplain Tenant',
  [PERMISSIONS.COMPLAINT_CREATE]: 'Buat Komplain Tenant',
  [PERMISSIONS.COMPLAINT_TRIAGE]: 'Triage Komplain Tenant',
  [PERMISSIONS.COMPLAINT_CLOSE]: 'Tutup Komplain Tenant',
  [PERMISSIONS.SLA_MANAGE]: 'Kelola Kebijakan SLA',
  [PERMISSIONS.REPORT_VIEW]: 'Lihat Laporan Operasional Bulanan',
};

export default function ProfilScreen() {
  const { permissions, isAdmin, can, refreshPermissions, clearPermissions } = usePermissions();
  const { isOnline, queueSummary, onUserLoggedOut, refreshQueueSummary } = useOfflineSync();
  const [userName, setUserName] = useState('Pengguna');
  const [roleLabel, setRoleLabel] = useState<'ADMIN' | 'USER'>('USER');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAllPermissions, setShowAllPermissions] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const canViewOpname = can(PERMISSIONS.STOCK_OPNAME_VIEW);
  const canViewMaintenance = can(PERMISSIONS.MAINTENANCE_VIEW);
  const canManageEscalation = can(PERMISSIONS.MAINTENANCE_ESCALATION_MANAGE);

  const loadProfile = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setIsRefreshing(true);
      try {
        const [storedUser, storedRole] = await Promise.all([
          SecureStore.getItemAsync('user_id'),
          SecureStore.getItemAsync('user_role'),
        ]);
        if (storedUser) {
          setUserName(storedUser);
        }
        if (storedRole) {
          setRoleLabel(storedRole.toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER');
        }

        const me = await fetchCurrentUserInfo();
        if (me) {
          if (me.userId) setUserName(me.userId);
          setRoleLabel(me.role);
        }
        await refreshPermissions();
        await refreshQueueSummary();
      } catch {
        // Fallback to cached user info already loaded
      } finally {
        setIsRefreshing(false);
      }
    },
    [refreshPermissions, refreshQueueSummary],
  );

  useFocusEffect(
    useCallback(() => {
      loadProfile(false);
    }, [loadProfile]),
  );

  const handleRefreshAccess = async () => {
    await loadProfile(true);
    Alert.alert('Hak Akses Diperbarui', 'Data profil dan izin akun Anda telah disinkronkan.');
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
        `Terdapat ${queueSummary.pendingTotal} draft/antrean offline yang belum tersinkron. Pilih cara keluar akun:`,
        [
          { text: 'Batal', style: 'cancel' },
          {
            text: 'Simpan Terisolasi & Keluar',
            onPress: () => performLogout(false),
          },
          {
            text: 'Hapus Antrean & Keluar',
            style: 'destructive',
            onPress: () => performLogout(true),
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
        onPress: () => performLogout(true),
      },
    ]);
  };

  const effectiveAdmin = isAdmin || roleLabel === 'ADMIN';
  const platformName =
    Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Web';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => loadProfile(true)}
          tintColor={PaperTheme.accentColor}
          colors={[PaperTheme.accentColor]}
        />
      }
    >
      {/* 1. Profile Identity Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarInitials}>{getInitials(userName)}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.userName} numberOfLines={1}>
            {userName}
          </Text>
          <Text style={styles.orgText}>AKR Land • AssetTracker</Text>
          <View style={styles.badgeRow}>
            <View style={[styles.roleBadge, effectiveAdmin && styles.roleBadgeAdmin]}>
              <Ionicons
                name={effectiveAdmin ? 'shield-checkmark-outline' : 'person-outline'}
                size={12}
                color={effectiveAdmin ? PaperTheme.accentColor : PaperTheme.textSecondary}
              />
              <Text style={[styles.roleBadgeText, effectiveAdmin && styles.roleBadgeTextAdmin]}>
                {effectiveAdmin ? 'Administrator' : 'Pengguna'}
              </Text>
            </View>
            <View style={styles.statusBadge}>
              <View style={styles.statusDot} />
              <Text style={styles.statusBadgeText}>Sesi Aktif</Text>
            </View>
          </View>
        </View>
      </View>

      {/* 2. Quick Access Menu */}
      <Text style={styles.sectionTitle}>MENU & PENGATURAN</Text>
      <View style={styles.menuCard}>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/offline-queue')}
        >
          <View
            style={[
              styles.menuIconBox,
              {
                backgroundColor:
                  queueSummary.errorCount + queueSummary.conflictCount > 0
                    ? PaperTheme.dangerLight
                    : !isOnline || queueSummary.pendingTotal > 0
                      ? PaperTheme.warningLight
                      : PaperTheme.accentLight,
              },
            ]}
          >
            <Ionicons
              name={isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
              size={20}
              color={
                queueSummary.errorCount + queueSummary.conflictCount > 0
                  ? PaperTheme.danger
                  : !isOnline || queueSummary.pendingTotal > 0
                    ? PaperTheme.warning
                    : PaperTheme.accentColor
              }
            />
          </View>
          <View style={styles.menuTextGroup}>
            <Text style={styles.menuTitle}>Antrean & Mode Offline</Text>
            <Text style={styles.menuSubtitle}>
              {isOnline ? 'Online' : 'Offline'} •{' '}
              {queueSummary.pendingTotal > 0
                ? `${queueSummary.pendingTotal} antrean/draft menunggu`
                : 'Semua data tersinkron'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={PaperTheme.textMuted} />
        </Pressable>
        <View style={styles.divider} />
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/operational-alerts')}
        >
          <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.warningLight }]}>
            <Ionicons name="notifications-outline" size={20} color={PaperTheme.warning} />
          </View>
          <View style={styles.menuTextGroup}>
            <Text style={styles.menuTitle}>Peringatan Operasional</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={PaperTheme.textMuted} />
        </Pressable>
        {canManageEscalation ? (
          <>
            <Pressable
              style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
              onPress={() => router.push('/escalation-config')}
              accessibilityRole="button"
              accessibilityLabel="Konfigurasi Eskalasi"
            >
              <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.accentLight }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={PaperTheme.accentColor} />
              </View>
              <View style={styles.menuTextGroup}>
                <Text style={styles.menuTitle}>Konfigurasi Eskalasi</Text>
                <Text style={styles.menuSubtitle}>Atur policy & level eskalasi maintenance</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={PaperTheme.textMuted} />
            </Pressable>
            <View style={styles.divider} />
          </>
        ) : null}

        {canViewMaintenance ? (
          <>
            <Pressable
              style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
              onPress={() => router.push('/log-book')}
              accessibilityRole="button"
              accessibilityLabel="Log Book Maintenance"
            >
              <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.warningLight }]}>
                <Ionicons name="construct-outline" size={18} color={PaperTheme.warning} />
              </View>
              <View style={styles.menuTextGroup}>
                <Text style={styles.menuTitle}>Log Book Maintenance</Text>
                <Text style={styles.menuSubtitle}>Pantau jadwal PM & tiket corrective</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={PaperTheme.textMuted} />
            </Pressable>
            <View style={styles.divider} />
          </>
        ) : null}

        {canViewOpname ? (
          <>
            <Pressable
              style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
              onPress={() => router.push('/(main)/stock-opname')}
              accessibilityRole="button"
              accessibilityLabel="Proses Stock Opname"
            >
              <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.accentLight }]}>
                <Ionicons name="clipboard-outline" size={18} color={PaperTheme.accentColor} />
              </View>
              <View style={styles.menuTextGroup}>
                <Text style={styles.menuTitle}>Stock Opname</Text>
                <Text style={styles.menuSubtitle}>Lakukan penghitungan & verifikasi aset</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={PaperTheme.textMuted} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable
              style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
              onPress={() => router.push('/report-kertas-kerja')}
              accessibilityRole="button"
              accessibilityLabel="Laporan Kertas Kerja"
            >
              <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.successLight }]}>
                <Ionicons name="document-text-outline" size={18} color={PaperTheme.success} />
              </View>
              <View style={styles.menuTextGroup}>
                <Text style={styles.menuTitle}>Laporan Kertas Kerja</Text>
                <Text style={styles.menuSubtitle}>Ringkasan hasil stock opname aset</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={PaperTheme.textMuted} />
            </Pressable>
            <View style={styles.divider} />
          </>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.menuRow, pressed && styles.rowPressed]}
          onPress={handleRefreshAccess}
          accessibilityRole="button"
          accessibilityLabel="Sinkronkan Hak Akses"
        >
          <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.pillBg }]}>
            <Ionicons name="sync-outline" size={18} color={PaperTheme.textPrimary} />
          </View>
          <View style={styles.menuTextGroup}>
            <Text style={styles.menuTitle}>Sinkronkan Hak Akses</Text>
            <Text style={styles.menuSubtitle}>Muat ulang izin akun terbaru dari server</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={PaperTheme.textMuted} />
        </Pressable>
      </View>

      {/* 3. Permissions Summary Card */}
      <Text style={styles.sectionTitle}>HAK AKSES AKUN</Text>
      <View style={styles.card}>
        <Pressable
          style={({ pressed }) => [styles.permissionHeader, pressed && styles.rowPressed]}
          onPress={() => setShowAllPermissions((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel="Tampilkan detail hak akses"
        >
          <View style={styles.permissionHeaderLeft}>
            <View style={[styles.menuIconBox, { backgroundColor: PaperTheme.accentLight }]}>
              <Ionicons name="key-outline" size={18} color={PaperTheme.accentColor} />
            </View>
            <View style={styles.menuTextGroup}>
              <Text style={styles.menuTitle}>Izin Aktif</Text>
              <Text style={styles.menuSubtitle}>
                {permissions.length} dari {ALL_PERMISSIONS.length} izin diberikan
              </Text>
            </View>
          </View>
          <Ionicons
            name={showAllPermissions ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={PaperTheme.textMuted}
          />
        </Pressable>

        {showAllPermissions ? (
          <View style={styles.permissionList}>
            {permissions.length === 0 ? (
              <Text style={styles.emptyPermissionText}>Belum ada izin aktif pada akun ini.</Text>
            ) : (
              permissions.map((perm) => (
                <View key={perm} style={styles.permissionChip}>
                  <Ionicons name="checkmark-circle" size={14} color={PaperTheme.success} />
                  <Text style={styles.permissionChipText}>
                    {PERMISSION_LABELS[perm] || perm}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : null}
      </View>

      {/* 4. App Info Card */}
      <Text style={styles.sectionTitle}>INFORMASI APLIKASI</Text>
      <View style={styles.menuCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Aplikasi</Text>
          <Text style={styles.infoValue}>AssetTracker Mobile</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Versi</Text>
          <Text style={styles.infoValue}>v{appVersion}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Platform</Text>
          <Text style={styles.infoValue}>{platformName}</Text>
        </View>
      </View>

      {/* 5. Logout Button */}
      <Pressable
        style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
        onPress={handleLogoutPress}
        accessibilityRole="button"
        accessibilityLabel="Keluar dari akun"
      >
        <Ionicons name="log-out-outline" size={19} color={PaperTheme.danger} />
        <Text style={styles.logoutButtonText}>Keluar Akun</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    marginBottom: 20,
    gap: 14,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: PaperTheme.accentLight,
    borderWidth: 1.5,
    borderColor: PaperTheme.accentColor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 20,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  profileInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  orgText: {
    fontSize: 12.5,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.pillBorder,
  },
  roleBadgeAdmin: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: '#B6D4FE',
  },
  roleBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  roleBadgeTextAdmin: {
    color: PaperTheme.accentColor,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: PaperTheme.successLight,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PaperTheme.success,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: PaperTheme.success,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: PaperTheme.textMuted,
    marginBottom: 8,
    marginLeft: 4,
  },
  menuCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    marginBottom: 20,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    marginBottom: 20,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  rowPressed: {
    backgroundColor: PaperTheme.zebraBg,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextGroup: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  menuSubtitle: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: PaperTheme.borderColor,
    marginLeft: 62,
  },
  permissionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  permissionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  permissionList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderLight,
  },
  permissionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  permissionChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: PaperTheme.textPrimary,
  },
  emptyPermissionText: {
    fontSize: 12.5,
    color: PaperTheme.textMuted,
    paddingVertical: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoLabel: {
    fontSize: 13.5,
    color: PaperTheme.textSecondary,
  },
  infoValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: PaperTheme.dangerLight,
    borderWidth: 1,
    borderColor: '#FFCECB',
    marginTop: 4,
  },
  logoutButtonPressed: {
    opacity: 0.82,
  },
  logoutButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.danger,
  },
});

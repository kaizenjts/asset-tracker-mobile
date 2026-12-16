import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE_URL } from '@/constants/api';
import {
  formatAcqDate,
  formatRupiah,
  getAssetCategoryMeta,
} from '@/constants/assetCategory';
import { PaperTheme } from '@/constants/theme';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermissions } from '@/hooks/use-permissions';
import {
  fetchPmSchedules,
  formatIntervalLabel,
  PmScheduleItem,
} from '../services/logBookService';
import {
  formatScopeLabel,
  resolveAssetEscalation,
  ResolvedAssetAccess,
} from '../services/escalationService';

interface AssetDetail {
  rowId: string;
  assetId: string;
  descs: string;
  category: string;
  acqDate: string;
  cost: string;
  isOpname: string;
  isBarcode: string;
  PO: string;
  GRN: string;
  region: string;
  businessUnit: string;
  noBarang: string;
  bulan?: string;
  tahun?: string;
  jmlBarangPO?: string;
  umur?: string;
  location?: string;
  PIC?: string;
}

interface DetailRowProps {
  label: string;
  value: string;
  tabular?: boolean;
  isLast?: boolean;
}

function DetailRow({ label, value, tabular = false, isLast = false }: DetailRowProps) {
  return (
    <View style={[styles.detailRow, !isLast && styles.rowDivider]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text
        style={[styles.fieldValue, tabular && styles.tabularText]}
        selectable
      >
        {value}
      </Text>
    </View>
  );
}

export default function AssetDetailScreen() {
  const insets = useSafeAreaInsets();
  const { can } = usePermissions();
  const canViewOpname = can(PERMISSIONS.STOCK_OPNAME_VIEW);
  const canViewMaintenance = can(PERMISSIONS.MAINTENANCE_VIEW);
  const canCreateMaintenance = can(PERMISSIONS.MAINTENANCE_CREATE);
  const canManageEscalation = can(PERMISSIONS.MAINTENANCE_ESCALATION_MANAGE);
  const { rowId, assetId } = useLocalSearchParams<{ rowId?: string; assetId?: string }>();

  const [detail, setDetail] = useState<AssetDetail | null>(null);
  const [pmSchedules, setPmSchedules] = useState<PmScheduleItem[]>([]);
  const [escalationAccess, setEscalationAccess] = useState<ResolvedAssetAccess | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchDetail = useCallback(
    async (options?: { isRefresh?: boolean }) => {
      setErrorMessage(null);

      try {
        const token = await SecureStore.getItemAsync('user_token');
        if (!token) {
          Alert.alert('Sesi Habis', 'Silakan login ulang.', [
            { text: 'Masuk Kembali', onPress: () => router.replace('/') },
          ]);
          return;
        }

        const formData = new FormData();
        if (rowId) {
          formData.append('rowId', rowId);
        } else if (assetId) {
          formData.append('assetId', assetId);
        }

        const response = await fetch(`${API_BASE_URL}/assetdetail`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        const rawText = await response.text();
        const isUnauthorized =
          response.status === 401 ||
          (response.status === 500 &&
            (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

        if (isUnauthorized) {
          await SecureStore.deleteItemAsync('user_token');
          Alert.alert(
            'Sesi Telah Berakhir',
            'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.',
            [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }]
          );
          return;
        }

        let data: unknown = null;
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        if (
          response.ok &&
          Array.isArray(data) &&
          data.length > 0 &&
          data[0]?.status !== 'error'
        ) {
          const loaded = data[0] as AssetDetail;
          setDetail(loaded);
          if (loaded.assetId) {
            fetchPmSchedules(loaded.assetId, false)
              .then(setPmSchedules)
              .catch(() => setPmSchedules([]));
            resolveAssetEscalation(loaded.assetId)
              .then(setEscalationAccess)
              .catch(() => setEscalationAccess(null));
          }
        } else {
          const errMsg =
            Array.isArray(data) && data[0]?.message
              ? String(data[0].message)
              : 'Data detail aset tidak ditemukan.';
          setErrorMessage(errMsg);
        }
      } catch (error) {
        console.error(error);
        setErrorMessage('Gagal memuat detail aset. Periksa koneksi jaringan Anda.');
      } finally {
        setIsLoading(false);
        if (options?.isRefresh) {
          setIsRefreshing(false);
        }
      }
    },
    [rowId, assetId]
  );

  useEffect(() => {
    setIsLoading(true);
    fetchDetail();
  }, [fetchDetail]);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchDetail({ isRefresh: true });
  }, [fetchDetail]);

  const handleRetry = useCallback(() => {
    setIsLoading(true);
    fetchDetail();
  }, [fetchDetail]);

  const handleOpenLogBook = (extraParams?: { tab?: string; action?: string }) => {
    if (!detail) return;
    router.push({
      pathname: '/log-book',
      params: {
        rowId: detail.rowId,
        assetId: detail.assetId,
        descs: detail.descs,
        ...(extraParams || {}),
      },
    });
  };

  const renderTopBar = () => (
    <View style={[styles.topBar, { paddingTop: insets.top }]}>
      <View style={styles.topBarInner}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={8}
          style={({ pressed }) => [
            styles.navBackButton,
            pressed && { opacity: 0.55 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Kembali ke daftar aset"
        >
          <Ionicons name="chevron-back" size={22} color={PaperTheme.accentColor} />
          <Text style={styles.navBackText}>Kembali</Text>
        </Pressable>

        <Text style={styles.topBarTitle} numberOfLines={1}>
          Detail Aset
        </Text>

        <View style={styles.topBarRightSpacer} />
      </View>
    </View>
  );

  if (isLoading) {
    return (
      <View style={styles.screen}>
        {renderTopBar()}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
        >
          <View style={styles.heroCard} accessibilityLabel="Memuat detail aset">
            <View style={styles.skeletonHeroHeader}>
              <View style={styles.skeletonIcon} />
              <View style={[styles.skeletonPill, { width: 96 }]} />
            </View>
            <View style={[styles.skeletonLine, { width: '85%', height: 20, marginTop: 14 }]} />
            <View style={[styles.skeletonLine, { width: '48%', height: 14, marginTop: 8 }]} />
            <View style={styles.heroDivider} />
            <View style={[styles.skeletonLine, { width: '40%', height: 12 }]} />
            <View style={[styles.skeletonLine, { width: '58%', height: 22, marginTop: 8 }]} />
            <View style={styles.skeletonChipRow}>
              <View style={[styles.skeletonPill, { flex: 1, height: 34 }]} />
              <View style={[styles.skeletonPill, { flex: 1, height: 34 }]} />
            </View>
          </View>

          <View style={[styles.skeletonLine, { width: 140, height: 11, marginBottom: 10, marginLeft: 4 }]} />
          <View style={styles.groupedCard}>
            {[0, 1, 2, 3].map((idx) => (
              <View
                key={idx}
                style={[styles.detailRow, idx < 3 && styles.rowDivider]}
              >
                <View style={[styles.skeletonLine, { width: 104, height: 13 }]} />
                <View style={[styles.skeletonLine, { width: 120, height: 13 }]} />
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  if (errorMessage || !detail) {
    return (
      <View style={styles.screen}>
        {renderTopBar()}
        <View style={styles.errorContainer}>
          <View style={styles.stateCard}>
            <View style={[styles.stateIconTile, { backgroundColor: PaperTheme.dangerLight }]}>
              <Ionicons name="alert-circle-outline" size={26} color={PaperTheme.danger} />
            </View>
            <Text style={styles.stateTitle}>Detail Aset Tidak Tersedia</Text>
            <Text style={styles.stateSubtitle}>
              {errorMessage || `Data aset #${rowId || '-'} tidak ditemukan.`}
            </Text>
            <View style={styles.errorActions}>
              <Pressable
                onPress={handleRetry}
                style={({ pressed }) => [
                  styles.primaryButton,
                  styles.errorActionBtn,
                  pressed && styles.primaryButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Coba muat ulang detail aset"
              >
                <Ionicons name="refresh-outline" size={16} color={PaperTheme.onAccent} />
                <Text style={styles.primaryButtonText}>Coba Lagi</Text>
              </Pressable>
              <Pressable
                onPress={() => router.back()}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  styles.errorActionBtn,
                  pressed && styles.secondaryButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Kembali ke halaman sebelumnya"
              >
                <Text style={styles.secondaryButtonText}>Kembali</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    );
  }

  const catMeta = getAssetCategoryMeta(detail.category);
  const isOpnameDone = (detail.isOpname || '').trim().toUpperCase() === 'Y';
  const isBarcodeDone = (detail.isBarcode || '').trim().toUpperCase() === 'Y';

  return (
    <View style={styles.screen}>
      {renderTopBar()}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={PaperTheme.accentColor}
            colors={[PaperTheme.accentColor]}
          />
        }
      >
        {/* Hero Identity & Verification Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={[styles.categoryIconTile, { backgroundColor: catMeta.tintBg }]}>
              <Ionicons name={catMeta.icon} size={22} color={catMeta.color} />
            </View>
            <View style={styles.heroTopMeta}>
              <View style={styles.categoryBadge}>
                <Text style={styles.categoryBadgeText} numberOfLines={1}>
                  {detail.category || 'Umum'}
                </Text>
              </View>
              <Text style={styles.rowIdCaption}>Row #{detail.rowId}</Text>
            </View>
          </View>

          <Text style={styles.assetTitle} selectable>
            {detail.descs || 'Tidak ada deskripsi'}
          </Text>
          <Text style={styles.assetIdText} selectable>
            {detail.assetId || 'NO ID'}
          </Text>

          <View style={styles.heroDivider} />

          {/* Cost Highlight */}
          <View style={styles.costBlock}>
            <Text style={styles.costLabel}>Biaya Perolehan</Text>
            <Text style={styles.costValue} selectable>
              {formatRupiah(detail.cost)}
            </Text>
          </View>

          {/* Status Verification Pills (icon + text, never color alone) */}
          <View style={styles.statusRow}>
            {canViewOpname ? (
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: isOpnameDone
                      ? PaperTheme.successLight
                      : PaperTheme.warningLight,
                  },
                ]}
              >
                <Ionicons
                  name={isOpnameDone ? 'checkmark-circle' : 'time-outline'}
                  size={15}
                  color={isOpnameDone ? PaperTheme.success : PaperTheme.warning}
                />
                <Text
                  style={[
                    styles.statusPillText,
                    { color: isOpnameDone ? PaperTheme.success : PaperTheme.warning },
                  ]}
                  numberOfLines={1}
                >
                  {isOpnameDone ? 'Sudah Opname' : 'Belum Opname'}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: isBarcodeDone
                    ? PaperTheme.successLight
                    : PaperTheme.pillBg,
                },
              ]}
            >
              <Ionicons
                name={isBarcodeDone ? 'barcode-outline' : 'alert-circle-outline'}
                size={15}
                color={isBarcodeDone ? PaperTheme.success : PaperTheme.textSecondary}
              />
              <Text
                style={[
                  styles.statusPillText,
                  {
                    color: isBarcodeDone
                      ? PaperTheme.success
                      : PaperTheme.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                {isBarcodeDone ? 'Barcode Terpasang' : 'Belum Barcode'}
              </Text>
            </View>
          </View>
        </View>

        {/* Section: Lokasi & Penanggung Jawab */}
        <Text style={styles.sectionHeader}>LOKASI & PENANGGUNG JAWAB</Text>
        <View style={styles.groupedCard}>
          <DetailRow label="Wilayah (Region)" value={detail.region || '-'} />
          <DetailRow label="Unit Bisnis" value={detail.businessUnit || '-'} />
          <DetailRow label="Lokasi" value={detail.location || '-'} />
          <DetailRow label="PIC" value={detail.PIC || '-'} isLast />
        </View>

        {/* Section: Spesifikasi & Logistik */}
        <Text style={styles.sectionHeader}>SPESIFIKASI & LOGISTIK</Text>
        <View style={styles.groupedCard}>
          <DetailRow label="PO Number" value={detail.PO || '-'} tabular />
          <DetailRow label="GRN Number" value={detail.GRN || '-'} tabular />
          <DetailRow label="No Barang" value={detail.noBarang || '-'} tabular />
          <DetailRow
            label="Jumlah Barang PO"
            value={detail.jmlBarangPO || '-'}
            tabular
          />
          <DetailRow
            label="Tanggal Perolehan"
            value={formatAcqDate(detail.acqDate)}
            tabular
          />
          <DetailRow
            label="Umur Aset"
            value={detail.umur ? `${detail.umur} tahun` : '-'}
            tabular
            isLast
          />
        </View>

        {/* Section: Policy Eskalasi Maintenance */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeader}>POLICY ESKALASI</Text>
          {canManageEscalation ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/escalation-config',
                  params: { assetId: detail.assetId },
                })
              }
            >
              <Text style={styles.sectionActionLink}>Atur Policy</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.groupedCard}>
          <DetailRow
            label="Policy Aktif"
            value={escalationAccess?.policyName || 'Belum diatur'}
          />
          {escalationAccess?.matchedScopeType ? (
            <DetailRow
              label="Sumber Aturan"
              value={formatScopeLabel(
                escalationAccess.matchedScopeType,
                escalationAccess.matchedScopeValue,
              )}
            />
          ) : null}
          <DetailRow
            label="Level Anda"
            value={
              escalationAccess?.isAdmin
                ? 'ADMIN (Boleh Close)'
                : escalationAccess?.userLevel
                  ? `Level ${escalationAccess.userLevel} (${escalationAccess.canClose ? 'Boleh Close' : 'Tidak Boleh Close'})`
                  : 'Tidak terdaftar di level'
            }
            isLast
          />
        </View>

        {/* Section: Jadwal Preventive Maintenance */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeader}>JADWAL PREVENTIVE ({pmSchedules.length})</Text>
          <Pressable onPress={() => handleOpenLogBook({ tab: 'preventive' })}>
            <Text style={styles.sectionActionLink}>Kelola</Text>
          </Pressable>
        </View>
        <View style={styles.groupedCard}>
          {pmSchedules.length === 0 ? (
            <View style={styles.pmEmptyRow}>
              <Text style={styles.pmEmptyText}>
                Belum ada jadwal PM rutin untuk aset ini.
              </Text>
              <Pressable
                onPress={() => handleOpenLogBook({ tab: 'preventive', action: 'new_pm' })}
                style={styles.pmAddInlineBtn}
              >
                <Ionicons name="add-circle-outline" size={16} color={PaperTheme.accentColor} />
                <Text style={styles.pmAddInlineText}>Tambah Jadwal PM</Text>
              </Pressable>
            </View>
          ) : (
            pmSchedules.slice(0, 4).map((sched, idx) => {
              const isUrgent = sched.statusDue === 'OVERDUE' || sched.statusDue === 'TODAY';
              return (
                <Pressable
                  key={sched.scheduleId}
                  onPress={() => handleOpenLogBook({ tab: 'preventive' })}
                  style={[
                    styles.pmRow,
                    idx < Math.min(pmSchedules.length, 4) - 1 && styles.rowDivider,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pmTitle} numberOfLines={1}>
                      {sched.title}
                    </Text>
                    <Text style={styles.pmMeta}>
                      {formatIntervalLabel(sched.intervalValue, sched.intervalUnit)} • PIC: {sched.pic || '-'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.pmDuePill,
                      {
                        backgroundColor: isUrgent
                          ? PaperTheme.dangerLight
                          : sched.statusDue === 'UPCOMING_7D'
                            ? PaperTheme.warningLight
                            : PaperTheme.successLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pmDueText,
                        {
                          color: isUrgent
                            ? PaperTheme.danger
                            : sched.statusDue === 'UPCOMING_7D'
                              ? PaperTheme.warning
                              : PaperTheme.success,
                        },
                      ]}
                    >
                      {sched.nextDueDate || '-'}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Docked Bottom Action Bar */}
      {canViewMaintenance || canCreateMaintenance ? (
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, 14) },
          ]}
        >
          <View style={styles.bottomActionsRow}>
            {canViewMaintenance ? (
              <Pressable
                onPress={() => handleOpenLogBook()}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { flex: 1.2 },
                  pressed && styles.primaryButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Lihat Maintenance & Log Book untuk aset ${detail.assetId}`}
              >
                <Ionicons name="book-outline" size={18} color={PaperTheme.onAccent} />
                <Text style={styles.primaryButtonText}>Maintenance</Text>
              </Pressable>
            ) : null}
            {canCreateMaintenance ? (
              <Pressable
                onPress={() => handleOpenLogBook({ tab: 'corrective', action: 'new_cm' })}
                style={({ pressed }) => [
                  styles.dangerOutlineButton,
                  { flex: 1 },
                  pressed && { opacity: 0.8 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Lapor kerusakan untuk aset ${detail.assetId}`}
              >
                <Ionicons name="warning-outline" size={18} color={PaperTheme.danger} />
                <Text style={styles.dangerOutlineButtonText}>Lapor Rusak</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },

  // Top Navigation Bar
  topBar: {
    backgroundColor: PaperTheme.topBarBg,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  topBarInner: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  navBackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 88,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  navBackText: {
    color: PaperTheme.accentColor,
    fontSize: 16,
    fontWeight: '500',
    marginLeft: 1,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    color: PaperTheme.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  topBarRightSpacer: {
    minWidth: 88,
  },

  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },

  // Hero Identity Card
  heroCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 16,
    marginBottom: 22,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  categoryIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  categoryBadge: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    maxWidth: 170,
  },
  categoryBadgeText: {
    color: PaperTheme.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  rowIdCaption: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  assetTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 26,
    marginBottom: 4,
  },
  assetIdText: {
    color: PaperTheme.accentColor,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroDivider: {
    height: 1,
    backgroundColor: PaperTheme.borderLight,
    marginVertical: 14,
  },
  costBlock: {
    marginBottom: 12,
  },
  costLabel: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 2,
  },
  costValue: {
    color: PaperTheme.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // Inset Grouped Sections
  sectionHeader: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  groupedCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    overflow: 'hidden',
    marginBottom: 22,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderColor,
  },
  fieldLabel: {
    color: PaperTheme.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 0,
  },
  fieldValue: {
    color: PaperTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
    textAlign: 'right',
    flex: 1,
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },

  // Docked Bottom Bar
  bottomBar: {
    backgroundColor: PaperTheme.topBarBg,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderColor,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 20,
  },
  primaryButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  primaryButtonText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 20,
  },
  secondaryButtonPressed: {
    backgroundColor: PaperTheme.inputBg,
  },
  secondaryButtonText: {
    color: PaperTheme.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },

  // Skeleton
  skeletonHeroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skeletonIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PaperTheme.inputBg,
  },
  skeletonLine: {
    borderRadius: 6,
    backgroundColor: PaperTheme.inputBg,
  },
  skeletonPill: {
    height: 24,
    borderRadius: 8,
    backgroundColor: PaperTheme.inputBg,
  },
  skeletonChipRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },

  // Error State
  errorContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  stateCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 8,
  },
  stateIconTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateSubtitle: {
    color: PaperTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 10,
  },
  errorActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  errorActionBtn: {
    flex: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 4,
  },
  sectionActionLink: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.accentColor,
    marginBottom: 8,
  },
  pmEmptyRow: {
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  pmEmptyText: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
  },
  pmAddInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: PaperTheme.accentLight,
  },
  pmAddInlineText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.accentColor,
  },
  pmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  pmTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  pmMeta: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
  pmDuePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pmDueText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  bottomActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dangerOutlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.dangerLight,
    borderWidth: 1,
    borderColor: PaperTheme.dangerBorder,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  dangerOutlineButtonText: {
    color: PaperTheme.danger,
    fontSize: 14,
    fontWeight: '700',
  },
});

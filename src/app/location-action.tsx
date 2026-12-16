import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import {
  ChecklistRunSummary,
  ChecklistScheduleItem,
  getWorkOrderSourceMeta,
  listChecklistRuns,
  listChecklistSchedules,
  listWorkOrdersV1,
  startChecklistRun,
  WorkOrderV1Item,
} from '@/services/bommsV1Service';

const LOCATION_TYPE_LABEL: Record<string, string> = {
  ZONE: 'Zona',
  FLOOR: 'Lantai',
  AREA: 'Area',
  ROOM: 'Ruangan',
  UNIT: 'Unit',
};

const ACTIVE_RUN_STATUSES = new Set(['SCHEDULED', 'IN_PROGRESS', 'OVERDUE']);

export default function LocationActionScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    locationId?: string;
    buildingId?: string;
    locationName?: string;
    locationType?: string;
    buildingName?: string;
    fullPath?: string;
    qrCode?: string;
  }>();

  const locationId = Number(params.locationId || 0);
  const buildingId = Number(params.buildingId || 0);
  const locationName = String(params.locationName || 'Lokasi');
  const locationType = String(params.locationType || 'AREA').toUpperCase();
  const buildingName = String(params.buildingName || '');
  const fullPath = String(params.fullPath || locationName);
  const qrCode = String(params.qrCode || '');

  const { can } = usePermissions();
  const canViewChecklist = can(PERMISSIONS.CHECKLIST_VIEW);
  const canExecuteChecklist = can(PERMISSIONS.CHECKLIST_EXECUTE);
  const canCreateFinding = can(PERMISSIONS.FINDING_CREATE);
  const canViewFindings =
    can(PERMISSIONS.FINDING_VIEW) ||
    can(PERMISSIONS.MAINTENANCE_VIEW) ||
    can(PERMISSIONS.COMPLAINT_VIEW);

  const [schedules, setSchedules] = useState<ChecklistScheduleItem[]>([]);
  const [activeRuns, setActiveRuns] = useState<ChecklistRunSummary[]>([]);
  const [openFindings, setOpenFindings] = useState<WorkOrderV1Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [startingScheduleId, setStartingScheduleId] = useState<number | null>(null);

  const loadLocationData = useCallback(
    async (refresh = false) => {
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);

      try {
        const tasks: Array<Promise<void>> = [];

        if (canViewChecklist && buildingId > 0) {
          tasks.push(
            listChecklistSchedules(buildingId)
              .then((all) => {
                const matching = all.filter(
                  (s) => s.isActive === 'Y' && s.locationId === locationId,
                );
                setSchedules(matching);
              })
              .catch(() => setSchedules([])),
          );

          tasks.push(
            listChecklistRuns({ buildingId, locationId })
              .then((runs) => {
                setActiveRuns(runs.filter((r) => ACTIVE_RUN_STATUSES.has(r.status)));
              })
              .catch(() => setActiveRuns([])),
          );
        }

        if (canViewFindings && buildingId > 0) {
          tasks.push(
            listWorkOrdersV1({ buildingId, locationId, limit: 10 })
              .then((orders) => {
                setOpenFindings(
                  orders.filter((w) => String(w.status).toUpperCase() !== 'CLOSED'),
                );
              })
              .catch(() => setOpenFindings([])),
          );
        }

        await Promise.all(tasks);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [buildingId, locationId, canViewChecklist, canViewFindings],
  );

  useEffect(() => {
    loadLocationData(false);
  }, [loadLocationData]);

  const handleStartSchedule = async (schedule: ChecklistScheduleItem) => {
    if (!canExecuteChecklist) {
      Alert.alert('Akses Ditolak', 'Anda tidak memiliki izin untuk menjalankan checklist.');
      return;
    }

    setStartingScheduleId(schedule.scheduleId);
    try {
      const run = await startChecklistRun({
        scheduleId: schedule.scheduleId,
        buildingId: schedule.buildingId || buildingId,
        locationId: schedule.locationId || locationId,
        scannedQr: qrCode || undefined,
      });
      router.push({
        pathname: '/checklist-run',
        params: { runId: String(run.runId) },
      });
    } catch (error: any) {
      Alert.alert('Gagal Memulai Checklist', error?.message || 'Tidak dapat memulai checklist.');
    } finally {
      setStartingScheduleId(null);
    }
  };

  const handleReportFinding = () => {
    router.push({
      pathname: '/create-finding',
      params: {
        mode: 'location',
        buildingId: buildingId > 0 ? String(buildingId) : '',
        locationId: locationId > 0 ? String(locationId) : '',
        locationName,
        fullPath,
      },
    });
  };

  return (
    <View style={styles.screen}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
        </Pressable>
        <View style={styles.topBarTitleWrap}>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            Aksi Lokasi
          </Text>
          <Text style={styles.topBarSubtitle} numberOfLines={1}>
            {buildingName || 'Hasil Scan QR Lokasi'}
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadLocationData(true)}
            tintColor={PaperTheme.accentColor}
            colors={[PaperTheme.accentColor]}
          />
        }
      >
        {/* Location Summary Card */}
        <View style={styles.locationCard}>
          <View style={styles.locationCardTop}>
            <View style={styles.locationIconBox}>
              <Ionicons name="location" size={24} color={PaperTheme.accentColor} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.badgeRow}>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeBadgeText}>
                    {LOCATION_TYPE_LABEL[locationType] || locationType}
                  </Text>
                </View>
                {qrCode ? (
                  <View style={styles.qrBadge}>
                    <Ionicons name="qr-code-outline" size={12} color={PaperTheme.success} />
                    <Text style={styles.qrBadgeText} numberOfLines={1}>
                      {qrCode}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.locationName}>{locationName}</Text>
              <Text style={styles.locationPath}>{fullPath}</Text>
            </View>
          </View>

          {canCreateFinding ? (
            <Pressable
              style={({ pressed }) => [styles.findingPrimaryBtn, pressed && styles.pressed]}
              onPress={handleReportFinding}
              accessibilityRole="button"
              accessibilityLabel="Laporkan Temuan Lapangan di lokasi ini"
            >
              <Ionicons name="warning-outline" size={19} color="#FFFFFF" />
              <Text style={styles.findingPrimaryBtnText}>Laporkan Temuan Lapangan</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Active Checklist Runs at this Location */}
        {canViewChecklist && activeRuns.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>CHECKLIST AKTIF DI LOKASI INI</Text>
            {activeRuns.map((run) => (
              <Pressable
                key={run.runId}
                style={({ pressed }) => [styles.itemCard, pressed && styles.pressed]}
                onPress={() =>
                  router.push({ pathname: '/checklist-run', params: { runId: String(run.runId) } })
                }
              >
                <View style={styles.itemCardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{run.templateName}</Text>
                    <Text style={styles.itemMeta}>
                      {run.runCode} • {run.department}
                    </Text>
                  </View>
                  <View style={styles.continueChip}>
                    <Text style={styles.continueChipText}>Lanjutkan</Text>
                    <Ionicons name="chevron-forward" size={14} color={PaperTheme.accentColor} />
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* Matching Checklist Schedules */}
        {canViewChecklist ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>JADWAL CHECKLIST LOKASI</Text>
              <Pressable onPress={() => router.push('/checklists')}>
                <Text style={styles.sectionLink}>Semua Checklist</Text>
              </Pressable>
            </View>

            {isLoading ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator size="small" color={PaperTheme.accentColor} />
                <Text style={styles.loadingText}>Memuat jadwal checklist lokasi...</Text>
              </View>
            ) : schedules.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkbox-outline" size={24} color={PaperTheme.textMuted} />
                <Text style={styles.emptyTitle}>Belum Ada Jadwal Checklist</Text>
                <Text style={styles.emptySubtitle}>
                  Tidak ditemukan jadwal checklist rutin yang terhubung langsung ke lokasi ini.
                </Text>
              </View>
            ) : (
              schedules.map((sched) => {
                const isStarting = startingScheduleId === sched.scheduleId;
                return (
                  <View key={sched.scheduleId} style={styles.itemCard}>
                    <View style={styles.itemCardRow}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.itemTitle}>{sched.templateName}</Text>
                        <Text style={styles.itemMeta}>
                          {sched.department} • {sched.frequency}
                          {sched.shiftName ? ` (${sched.shiftName})` : ''} • Batas {sched.dueTime}
                        </Text>
                        {sched.assignedPic ? (
                          <Text style={styles.itemSubMeta}>PIC: {sched.assignedPic}</Text>
                        ) : null}
                      </View>
                    </View>

                    {canExecuteChecklist ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.startChecklistBtn,
                          isStarting && styles.btnDisabled,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => handleStartSchedule(sched)}
                        disabled={isStarting}
                      >
                        {isStarting ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <Ionicons name="play-circle-outline" size={18} color="#FFFFFF" />
                            <Text style={styles.startChecklistBtnText}>
                              Mulai Checklist (QR Terverifikasi)
                            </Text>
                          </>
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {/* Open Work Orders / Findings at this location */}
        {canViewFindings && openFindings.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>TEMUAN / TIKET AKTIF ({openFindings.length})</Text>
            {openFindings.map((wo) => {
              const sourceMeta = getWorkOrderSourceMeta(wo.sourceType);
              const locationLabel = wo.locationFullPath || fullPath;
              const showUnitLocationPrefix =
                locationType === 'UNIT' || sourceMeta.isTenantComplaint;
              return (
                <View
                  key={wo.rowId}
                  style={[
                    styles.itemCard,
                    styles.woCard,
                    sourceMeta.isTenantComplaint && styles.tenantComplaintCard,
                  ]}
                >
                  <View style={styles.woBadgeHeaderRow}>
                    <View
                      style={[
                        styles.sourceBadge,
                        { backgroundColor: sourceMeta.badgeBg },
                        sourceMeta.isTenantComplaint && styles.tenantComplaintBadge,
                      ]}
                    >
                      {sourceMeta.isTenantComplaint ? (
                        <Ionicons
                          name="chatbubble-ellipses-outline"
                          size={12}
                          color={sourceMeta.badgeText}
                        />
                      ) : null}
                      <Text style={[styles.sourceBadgeText, { color: sourceMeta.badgeText }]}>
                        {sourceMeta.label}
                      </Text>
                    </View>
                    <View style={styles.statusPill}>
                      <Text style={styles.statusPillText}>{wo.status}</Text>
                    </View>
                  </View>

                  <View style={styles.woContentWrap}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {wo.title || wo.description || `Tiket #${wo.rowId}`}
                    </Text>
                    {locationLabel ? (
                      <View style={styles.woLocationRow}>
                        <Ionicons
                          name={showUnitLocationPrefix ? 'home-outline' : 'location-outline'}
                          size={13}
                          color={
                            sourceMeta.isTenantComplaint
                              ? sourceMeta.badgeText
                              : PaperTheme.textMuted
                          }
                        />
                        <Text style={styles.woLocationText} numberOfLines={2}>
                          {showUnitLocationPrefix
                            ? `Unit / Lokasi: ${locationLabel}`
                            : locationLabel}
                        </Text>
                      </View>
                    ) : null}
                    <Text style={styles.itemMeta} numberOfLines={2}>
                      {wo.noTransaksi ? `${wo.noTransaksi} • ` : ''}
                      {wo.department || sourceMeta.label} • Prioritas {wo.priority}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PaperTheme.topBarBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderColor,
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitleWrap: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  topBarSubtitle: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    marginTop: 1,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 18,
  },
  locationCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 16,
    gap: 14,
  },
  locationCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  locationIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: PaperTheme.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  typeBadge: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  qrBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.successLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: 190,
  },
  qrBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.success,
  },
  locationName: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  locationPath: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
    marginTop: 2,
    lineHeight: 18,
  },
  findingPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.warning,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  findingPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    letterSpacing: 0.4,
  },
  sectionLink: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.accentColor,
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 16,
  },
  loadingText: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 20,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  itemCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 12,
  },
  woCard: {
    gap: 8,
  },
  tenantComplaintCard: {
    borderColor: PaperTheme.accentBorder,
  },
  woBadgeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tenantComplaintBadge: {
    borderWidth: 1,
    borderColor: PaperTheme.accentBorder,
  },
  sourceBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  woContentWrap: {
    gap: 4,
  },
  woLocationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 1,
  },
  woLocationText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
    lineHeight: 17,
  },
  itemCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  itemMeta: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  itemSubMeta: {
    fontSize: 11,
    color: PaperTheme.textMuted,
  },
  startChecklistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.accentColor,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  startChecklistBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  continueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  continueChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  statusPill: {
    backgroundColor: PaperTheme.warningLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: PaperTheme.warning,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
});

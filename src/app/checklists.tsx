import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssetQrScannerModal } from '@/components/asset-qr-scanner-modal';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import {
  BuildingItem,
  ChecklistRunStatus,
  ChecklistRunSummary,
  ChecklistScheduleItem,
  listBuildings,
  listChecklistRuns,
  listChecklistSchedules,
  startChecklistRun,
} from '@/services/bommsV1Service';

type ActiveTab = 'runs' | 'schedules';
type StatusFilter = 'ALL' | 'SCHEDULED' | 'IN_PROGRESS' | 'SUBMITTED' | 'VERIFIED' | 'OVERDUE';

const STATUS_FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'SCHEDULED', label: 'Terjadwal' },
  { value: 'IN_PROGRESS', label: 'Dikerjakan' },
  { value: 'SUBMITTED', label: 'Diajukan' },
  { value: 'VERIFIED', label: 'Terverifikasi' },
  { value: 'OVERDUE', label: 'Terlambat' },
];

const getTodayIsoLocal = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getRunStatusMeta = (status: ChecklistRunStatus) => {
  switch (status) {
    case 'VERIFIED':
      return { bg: PaperTheme.successLight, text: PaperTheme.success, label: 'VERIFIED' };
    case 'SUBMITTED':
      return { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'SUBMITTED' };
    case 'IN_PROGRESS':
      return { bg: PaperTheme.accentLight, text: PaperTheme.accentColor, label: 'IN PROGRESS' };
    case 'OVERDUE':
      return { bg: PaperTheme.dangerLight, text: PaperTheme.danger, label: 'OVERDUE' };
    case 'REJECTED':
      return { bg: PaperTheme.dangerLight, text: PaperTheme.danger, label: 'REJECTED' };
    default:
      return { bg: PaperTheme.inputBg, text: PaperTheme.textSecondary, label: 'SCHEDULED' };
  }
};

const formatDueTime = (raw: string): string => {
  if (!raw) return '-';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
};

export default function ChecklistsScreen() {
  const insets = useSafeAreaInsets();
  const { can } = usePermissions();
  const canViewChecklist = can(PERMISSIONS.CHECKLIST_VIEW);
  const canExecuteChecklist = can(PERMISSIONS.CHECKLIST_EXECUTE);

  const [activeTab, setActiveTab] = useState<ActiveTab>('runs');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [buildings, setBuildings] = useState<BuildingItem[]>([]);
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | undefined>(undefined);

  const [runs, setRuns] = useState<ChecklistRunSummary[]>([]);
  const [schedules, setSchedules] = useState<ChecklistScheduleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Start checklist flow state
  const [startingScheduleId, setStartingScheduleId] = useState<number | null>(null);
  const [qrModalSchedule, setQrModalSchedule] = useState<ChecklistScheduleItem | null>(null);
  const [showOverrideInput, setShowOverrideInput] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [isQrScannerVisible, setIsQrScannerVisible] = useState(false);

  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  const loadData = useCallback(
    async (refresh = false, buildingIdOverride?: number) => {
      if (!canViewChecklist) {
        setIsLoading(false);
        return;
      }

      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const buildingList = await listBuildings().catch(() => []);
        setBuildings(buildingList);

        const activeBuildingId =
          buildingIdOverride !== undefined ? buildingIdOverride : selectedBuildingId;

        const [runsData, schedulesData] = await Promise.all([
          listChecklistRuns({
            buildingId: activeBuildingId,
            dateFrom: todayIso,
            dateTo: todayIso,
          }),
          listChecklistSchedules(activeBuildingId),
        ]);

        setRuns(runsData);
        setSchedules(schedulesData.filter((s) => s.isActive === 'Y'));
      } catch (err: any) {
        setErrorMessage(err?.message || 'Gagal memuat data checklist operasional.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canViewChecklist, selectedBuildingId, todayIso],
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData]),
  );

  const filteredRuns = useMemo(() => {
    if (statusFilter === 'ALL') return runs;
    return runs.filter((r) => r.status === statusFilter);
  }, [runs, statusFilter]);

  const handleSelectBuilding = (bId?: number) => {
    setSelectedBuildingId(bId);
    loadData(true, bId);
  };

  const executeStartRun = async (
    schedule: ChecklistScheduleItem,
    extra: { scannedQr?: string; qrOverrideReason?: string },
  ) => {
    setStartingScheduleId(schedule.scheduleId);
    try {
      const created = await startChecklistRun({
        scheduleId: schedule.scheduleId,
        templateId: schedule.templateId,
        buildingId: schedule.buildingId,
        locationId: schedule.locationId ?? undefined,
        assetId: schedule.assetId ?? undefined,
        scannedQr: extra.scannedQr,
        qrOverrideReason: extra.qrOverrideReason,
      });
      setQrModalSchedule(null);
      setShowOverrideInput(false);
      setOverrideReason('');
      router.push({
        pathname: '/checklist-run',
        params: { runId: String(created.runId) },
      });
    } catch (err: any) {
      Alert.alert(
        'Gagal Memulai Checklist',
        err?.message || 'Tidak dapat memulai checklist saat ini.',
      );
    } finally {
      setStartingScheduleId(null);
    }
  };

  const handleStartSchedulePress = (schedule: ChecklistScheduleItem) => {
    if (!canExecuteChecklist) {
      Alert.alert('Akses Ditolak', 'Anda tidak memiliki izin untuk mengeksekusi checklist.');
      return;
    }
    if (schedule.requireQrScan === 'Y') {
      setQrModalSchedule(schedule);
      setShowOverrideInput(false);
      setOverrideReason('');
      return;
    }
    executeStartRun(schedule, {});
  };

  const handleQrCapturedForSchedule = (code: string) => {
    if (!qrModalSchedule) return;
    executeStartRun(qrModalSchedule, { scannedQr: code });
  };

  const handleSubmitOverride = () => {
    if (!qrModalSchedule) return;
    const cleanReason = overrideReason.trim();
    if (cleanReason.length < 5) {
      Alert.alert(
        'Alasan Wajib Diisi',
        'Masukkan alasan override QR minimal 5 karakter untuk catatan audit.',
      );
      return;
    }
    executeStartRun(qrModalSchedule, { qrOverrideReason: cleanReason });
  };

  if (!canViewChecklist) {
    return (
      <View style={styles.screen}>
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
          </Pressable>
          <View style={styles.topBarTitleWrap}>
            <Text style={styles.topBarTitle}>Checklist Operasional</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.deniedBox}>
          <Ionicons name="lock-closed-outline" size={36} color={PaperTheme.textMuted} />
          <Text style={styles.deniedTitle}>Akses Tidak Tersedia</Text>
          <Text style={styles.deniedText}>
            Akun Anda tidak memiliki izin checklist.view untuk melihat checklist operasional.
          </Text>
        </View>
      </View>
    );
  }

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
          <Text style={styles.topBarTitle}>Checklist Operasional</Text>
          <Text style={styles.topBarSubtitle}>Hari ini • {todayIso}</Text>
        </View>
        <Pressable
          onPress={() => loadData(true)}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Muat ulang"
        >
          <Ionicons name="refresh-outline" size={21} color={PaperTheme.accentColor} />
        </Pressable>
      </View>

      {/* Building Scope Filter */}
      {buildings.length > 1 ? (
        <View style={styles.filterBarWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            <Pressable
              style={[
                styles.buildingPill,
                selectedBuildingId === undefined && styles.buildingPillActive,
              ]}
              onPress={() => handleSelectBuilding(undefined)}
            >
              <Text
                style={[
                  styles.buildingPillText,
                  selectedBuildingId === undefined && styles.buildingPillTextActive,
                ]}
              >
                Semua Gedung
              </Text>
            </Pressable>
            {buildings.map((b) => {
              const active = selectedBuildingId === b.buildingId;
              return (
                <Pressable
                  key={b.buildingId}
                  style={[styles.buildingPill, active && styles.buildingPillActive]}
                  onPress={() => handleSelectBuilding(b.buildingId)}
                >
                  <Text style={[styles.buildingPillText, active && styles.buildingPillTextActive]}>
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Top Mode Tabs: Run Hari Ini | Jadwal Checklist */}
      <View style={styles.segmentWrap}>
        <View style={styles.segmentContainer}>
          <Pressable
            style={[styles.segmentBtn, activeTab === 'runs' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('runs')}
          >
            <Ionicons
              name="checkbox-outline"
              size={16}
              color={activeTab === 'runs' ? PaperTheme.onAccent : PaperTheme.textSecondary}
            />
            <Text style={[styles.segmentText, activeTab === 'runs' && styles.segmentTextActive]}>
              Run Hari Ini ({runs.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segmentBtn, activeTab === 'schedules' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('schedules')}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={activeTab === 'schedules' ? PaperTheme.onAccent : PaperTheme.textSecondary}
            />
            <Text
              style={[styles.segmentText, activeTab === 'schedules' && styles.segmentTextActive]}
            >
              Mulai Jadwal ({schedules.length})
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Status Filter Row (Runs tab only) */}
      {activeTab === 'runs' ? (
        <View style={styles.statusFilterWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}
          >
            {STATUS_FILTERS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.statusChip, active && styles.statusChipActive]}
                  onPress={() => setStatusFilter(opt.value)}
                >
                  <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Content */}
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadData(true)}
            tintColor={PaperTheme.accentColor}
            colors={[PaperTheme.accentColor]}
          />
        }
      >
        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={18} color={PaperTheme.danger} />
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
            <Pressable onPress={() => loadData(true)} style={styles.retryPill}>
              <Text style={styles.retryPillText}>Coba Lagi</Text>
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.centerLoading}>
            <ActivityIndicator size="large" color={PaperTheme.accentColor} />
            <Text style={styles.loadingText}>Memuat checklist operasional...</Text>
          </View>
        ) : activeTab === 'runs' ? (
          filteredRuns.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconBox}>
                <Ionicons name="clipboard-outline" size={26} color={PaperTheme.textMuted} />
              </View>
              <Text style={styles.emptyTitle}>Belum Ada Checklist Run</Text>
              <Text style={styles.emptySubtitle}>
                {statusFilter === 'ALL'
                  ? 'Belum ada checklist yang berjalan hari ini. Buka tab Mulai Jadwal untuk memulai pemeriksaan.'
                  : `Tidak ada run dengan status ${statusFilter} hari ini.`}
              </Text>
              {schedules.length > 0 && canExecuteChecklist ? (
                <Pressable
                  style={({ pressed }) => [styles.emptyCtaBtn, pressed && styles.pressed]}
                  onPress={() => setActiveTab('schedules')}
                >
                  <Text style={styles.emptyCtaText}>Lihat Jadwal Tersedia</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            filteredRuns.map((run) => {
              const statusMeta = getRunStatusMeta(run.status);
              const targetLabel =
                run.locationFullPath || run.assetName || run.assetId || run.buildingName || '-';
              return (
                <Pressable
                  key={run.runId}
                  style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                  onPress={() =>
                    router.push({
                      pathname: '/checklist-run',
                      params: { runId: String(run.runId) },
                    })
                  }
                >
                  <View style={styles.cardHeader}>
                    <Text style={styles.runCode}>{run.runCode}</Text>
                    <View style={[styles.badge, { backgroundColor: statusMeta.bg }]}>
                      <Text style={[styles.badgeText, { color: statusMeta.text }]}>
                        {statusMeta.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.cardTitle}>{run.templateName}</Text>

                  <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={14} color={PaperTheme.textMuted} />
                    <Text style={styles.metaText} numberOfLines={1}>
                      {targetLabel}
                    </Text>
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={styles.footerPills}>
                      <View style={styles.neutralPill}>
                        <Text style={styles.neutralPillText}>{run.department}</Text>
                      </View>
                      <View
                        style={[
                          styles.neutralPill,
                          run.qrVerified === 'Y' ? styles.qrOkPill : styles.qrOverridePill,
                        ]}
                      >
                        <Ionicons
                          name={
                            run.qrVerified === 'Y'
                              ? 'qr-code-outline'
                              : 'shield-half-outline'
                          }
                          size={11}
                          color={
                            run.qrVerified === 'Y' ? PaperTheme.success : PaperTheme.warning
                          }
                        />
                        <Text
                          style={[
                            styles.neutralPillText,
                            {
                              color:
                                run.qrVerified === 'Y'
                                  ? PaperTheme.success
                                  : PaperTheme.warning,
                            },
                          ]}
                        >
                          {run.qrVerified === 'Y' ? 'QR OK' : 'Override'}
                        </Text>
                      </View>
                      {run.passCount > 0 || run.failCount > 0 ? (
                        <Text style={styles.scoreText}>
                          {run.passCount} Pass • {run.failCount} Fail
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.dueText}>Batas {formatDueTime(run.dueAt)}</Text>
                  </View>
                </Pressable>
              );
            })
          )
        ) : schedules.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="calendar-clear-outline" size={26} color={PaperTheme.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>Belum Ada Jadwal Checklist</Text>
            <Text style={styles.emptySubtitle}>
              Admin dapat menambahkan template & jadwal checklist melalui Portal Manajemen Gedung.
            </Text>
          </View>
        ) : (
          schedules.map((sched) => {
            const isStarting = startingScheduleId === sched.scheduleId;
            const targetLabel =
              sched.locationFullPath || sched.assetName || sched.assetId || sched.buildingName;
            return (
              <View key={sched.scheduleId} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.neutralPill}>
                    <Text style={styles.neutralPillText}>
                      {sched.department} • {sched.frequency}
                      {sched.shiftName ? ` (${sched.shiftName})` : ''}
                    </Text>
                  </View>
                  {sched.requireQrScan === 'Y' ? (
                    <View style={styles.qrReqBadge}>
                      <Ionicons name="qr-code-outline" size={12} color={PaperTheme.accentColor} />
                      <Text style={styles.qrReqText}>Wajib QR</Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.cardTitle}>{sched.templateName}</Text>

                <View style={styles.metaRow}>
                  <Ionicons
                    name={sched.targetType === 'ASSET' ? 'cube-outline' : 'location-outline'}
                    size={14}
                    color={PaperTheme.textMuted}
                  />
                  <Text style={styles.metaText} numberOfLines={2}>
                    {targetLabel}
                  </Text>
                </View>

                <View style={styles.scheduleMetaRow}>
                  <Text style={styles.dueText}>Batas waktu: {sched.dueTime}</Text>
                  {sched.assignedPic ? (
                    <Text style={styles.dueText}>PIC: {sched.assignedPic}</Text>
                  ) : null}
                </View>

                {canExecuteChecklist ? (
                  <Pressable
                    style={({ pressed }) => [
                      styles.startBtn,
                      isStarting && styles.btnDisabled,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => handleStartSchedulePress(sched)}
                    disabled={isStarting}
                  >
                    {isStarting ? (
                      <ActivityIndicator size="small" color={PaperTheme.onAccent} />
                    ) : (
                      <>
                        <Ionicons
                          name={
                            sched.requireQrScan === 'Y' ? 'qr-code-outline' : 'play-circle-outline'
                          }
                          size={17}
                          color={PaperTheme.onAccent}
                        />
                        <Text style={styles.startBtnText}>
                          {sched.requireQrScan === 'Y'
                            ? 'Mulai dengan Verifikasi QR'
                            : 'Mulai Checklist'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* QR Start / Audited Override Modal */}
      <Modal
        visible={Boolean(qrModalSchedule)}
        transparent
        animationType="slide"
        onRequestClose={() => setQrModalSchedule(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Verifikasi QR Checklist</Text>
              <Pressable onPress={() => setQrModalSchedule(null)} hitSlop={8}>
                <Ionicons name="close" size={22} color={PaperTheme.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.modalSubtitle}>
              {qrModalSchedule?.templateName}
              {'\n'}
              Target:{' '}
              {qrModalSchedule?.locationFullPath ||
                qrModalSchedule?.assetName ||
                qrModalSchedule?.assetId ||
                '-'}
            </Text>

            {!showOverrideInput ? (
              <View style={styles.modalActions}>
                <Pressable
                  style={({ pressed }) => [styles.modalPrimaryBtn, pressed && styles.pressed]}
                  onPress={() => setIsQrScannerVisible(true)}
                >
                  <Ionicons name="qr-code-outline" size={20} color={PaperTheme.onAccent} />
                  <Text style={styles.modalPrimaryBtnText}>Scan QR Sekarang</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.modalOverrideBtn, pressed && styles.pressed]}
                  onPress={() => setShowOverrideInput(true)}
                >
                  <Ionicons name="shield-half-outline" size={18} color={PaperTheme.warning} />
                  <Text style={styles.modalOverrideBtnText}>
                    Override QR (Tercatat Audit)
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.overrideForm}>
                <View style={styles.overrideWarningBox}>
                  <Ionicons name="information-circle-outline" size={18} color={PaperTheme.warning} />
                  <Text style={styles.overrideWarningText}>
                    Override QR akan tercatat pada laporan verifikasi dan mewajibkan minimal 1 foto
                    bukti lokasi saat submit.
                  </Text>
                </View>

                <Text style={styles.inputLabel}>Alasan Override QR *</Text>
                <TextInput
                  style={styles.textArea}
                  value={overrideReason}
                  onChangeText={setOverrideReason}
                  placeholder="Contoh: Stiker QR rusak / pudar, menunggu cetak ulang"
                  placeholderTextColor={PaperTheme.textMuted}
                  multiline
                  numberOfLines={3}
                />

                <View style={styles.overrideBtnRow}>
                  <Pressable
                    style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                    onPress={() => setShowOverrideInput(false)}
                  >
                    <Text style={styles.cancelBtnText}>Kembali</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.confirmOverrideBtn,
                      startingScheduleId !== null && styles.btnDisabled,
                      pressed && styles.pressed,
                    ]}
                    onPress={handleSubmitOverride}
                    disabled={startingScheduleId !== null}
                  >
                    {startingScheduleId !== null ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.confirmOverrideBtnText}>Mulai dengan Override</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reusable QR Capture Scanner Modal */}
      <AssetQrScannerModal
        visible={isQrScannerVisible}
        onClose={() => setIsQrScannerVisible(false)}
        onCodeCaptured={handleQrCapturedForSchedule}
        title="Verifikasi QR Checklist"
        helperText="Pindai stiker QR di lokasi atau aset target checklist"
      />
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
  filterBarWrap: {
    backgroundColor: PaperTheme.topBarBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderColor,
    paddingVertical: 8,
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  buildingPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  buildingPillActive: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentColor,
  },
  buildingPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  buildingPillTextActive: {
    color: PaperTheme.accentColor,
  },
  segmentWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  segmentBtnActive: {
    backgroundColor: PaperTheme.accentFill,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  segmentTextActive: {
    color: PaperTheme.onAccent,
  },
  statusFilterWrap: {
    paddingVertical: 6,
  },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  statusChipActive: {
    backgroundColor: PaperTheme.textPrimary,
    borderColor: PaperTheme.textPrimary,
  },
  statusChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  statusChipTextActive: {
    color: '#FFFFFF',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PaperTheme.dangerLight,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: PaperTheme.dangerBorder,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.danger,
    fontWeight: '600',
  },
  retryPill: {
    backgroundColor: PaperTheme.danger,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  retryPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  centerLoading: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
  },
  emptyCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: PaperTheme.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyCtaBtn: {
    marginTop: 6,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  emptyCtaText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  runCode: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderLight,
  },
  footerPills: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  neutralPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  neutralPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  qrOkPill: {
    backgroundColor: PaperTheme.successLight,
    borderColor: PaperTheme.successBorder,
  },
  qrOverridePill: {
    backgroundColor: PaperTheme.warningLight,
    borderColor: PaperTheme.warningBorder,
  },
  qrReqBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  qrReqText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  scoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  dueText: {
    fontSize: 11,
    color: PaperTheme.textMuted,
    fontWeight: '600',
  },
  scheduleMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  startBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 10,
    paddingVertical: 11,
  },
  startBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 13,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(44, 45, 49, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: PaperTheme.cardBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  modalSubtitle: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
    lineHeight: 19,
  },
  modalActions: {
    gap: 10,
    marginTop: 4,
  },
  modalPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 12,
    paddingVertical: 14,
  },
  modalPrimaryBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
    fontWeight: '700',
  },
  modalOverrideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.warningLight,
    borderWidth: 1,
    borderColor: PaperTheme.warningBorder,
    borderRadius: 12,
    paddingVertical: 13,
  },
  modalOverrideBtnText: {
    color: PaperTheme.warning,
    fontSize: 14,
    fontWeight: '700',
  },
  overrideForm: {
    gap: 10,
  },
  overrideWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: PaperTheme.warningLight,
    borderRadius: 10,
    padding: 10,
  },
  overrideWarningText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.warning,
    lineHeight: 17,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  textArea: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    padding: 12,
    minHeight: 80,
    textAlignVertical: 'top',
    fontSize: 14,
    color: PaperTheme.textPrimary,
  },
  overrideBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  confirmOverrideBtn: {
    flex: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.warning,
  },
  confirmOverrideBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  deniedBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  deniedTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  deniedText: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
});

import React, { useCallback, useState } from 'react';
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
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperTheme } from '@/constants/theme';
import { useOfflineSync } from '@/services/offline/offlineContext';
import {
  clearSyncedQueueItems,
  deleteOfflineChecklist,
  deleteOfflineFinding,
  listOfflineChecklists,
  listOfflineFindings,
  listOfflinePhotos,
  saveOfflineChecklist,
  saveOfflineFinding,
} from '@/services/offline/offlineStorage';
import type {
  OfflineChecklistRecord,
  OfflineFindingRecord,
  OfflinePhotoRecord,
  OfflineQueueState,
} from '@/services/offline/offlineTypes';

interface ChecklistWithPhotos {
  record: OfflineChecklistRecord;
  photos: OfflinePhotoRecord[];
}

interface FindingWithPhotos {
  record: OfflineFindingRecord;
  photos: OfflinePhotoRecord[];
}

function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
}

function getStateMeta(state: OfflineQueueState): {
  label: string;
  bg: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  switch (state) {
    case 'DRAFT':
      return {
        label: 'DRAFT LOKAL',
        bg: PaperTheme.inputBg,
        text: PaperTheme.textSecondary,
        icon: 'document-outline',
      };
    case 'QUEUED':
      return {
        label: 'MENUNGGU SYNC',
        bg: PaperTheme.warningLight,
        text: PaperTheme.warning,
        icon: 'cloud-upload-outline',
      };
    case 'SYNCING':
      return {
        label: 'MENYINKRONKAN',
        bg: PaperTheme.accentLight,
        text: PaperTheme.accentColor,
        icon: 'sync-outline',
      };
    case 'SYNCED':
      return {
        label: 'TERSINKRON',
        bg: PaperTheme.successLight,
        text: PaperTheme.success,
        icon: 'checkmark-circle-outline',
      };
    case 'CONFLICT':
      return {
        label: 'KONFLIK SERVER (409)',
        bg: PaperTheme.dangerLight,
        text: PaperTheme.danger,
        icon: 'git-compare-outline',
      };
    case 'ERROR':
      return {
        label: 'GAGAL SYNC',
        bg: PaperTheme.dangerLight,
        text: PaperTheme.danger,
        icon: 'alert-circle-outline',
      };
  }
}

export default function OfflineQueueScreen() {
  const insets = useSafeAreaInsets();
  const {
    activeUserId,
    isOnline,
    isSyncing,
    authExpired,
    queueSummary,
    lastSyncedAt,
    lastMasterCacheAt,
    syncNow,
    refreshMasterCache,
    refreshQueueSummary,
  } = useOfflineSync();

  const [checklists, setChecklists] = useState<ChecklistWithPhotos[]>([]);
  const [findings, setFindings] = useState<FindingWithPhotos[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCaching, setIsCaching] = useState(false);

  const loadQueue = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);
      try {
        if (!activeUserId) {
          setChecklists([]);
          setFindings([]);
          return;
        }
        const [rawChecklists, rawFindings] = await Promise.all([
          listOfflineChecklists(activeUserId),
          listOfflineFindings(activeUserId),
        ]);

        const [chkWithPhotos, fndWithPhotos] = await Promise.all([
          Promise.all(
            rawChecklists.map(async (record) => ({
              record,
              photos: await listOfflinePhotos(activeUserId, 'CHECKLIST', record.localId),
            })),
          ),
          Promise.all(
            rawFindings.map(async (record) => ({
              record,
              photos: await listOfflinePhotos(activeUserId, 'FINDING', record.localId),
            })),
          ),
        ]);

        setChecklists(chkWithPhotos);
        setFindings(fndWithPhotos);
        await refreshQueueSummary();
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [activeUserId, refreshQueueSummary],
  );

  useFocusEffect(
    useCallback(() => {
      loadQueue(false);
    }, [loadQueue]),
  );

  const handleSyncAll = async () => {
    const res = await syncNow();
    await loadQueue(true);

    if (res.authExpired) {
      Alert.alert(
        'Sesi Berakhir',
        'Token login Anda kedaluwarsa. Masuk kembali untuk melanjutkan sinkronisasi antrean.',
        [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }],
      );
      return;
    }

    if (!res.online) {
      Alert.alert(
        'Perangkat Offline',
        'Koneksi ke server belum tersedia. Antrean tetap aman dan akan otomatis terkirim saat online.',
      );
      return;
    }

    const totalSynced = res.syncedChecklists + res.syncedFindings;
    if (totalSynced > 0 || res.failedCount > 0 || res.conflictCount > 0) {
      const parts: string[] = [];
      if (totalSynced > 0) parts.push(`${totalSynced} item berhasil disinkronkan.`);
      if (res.conflictCount > 0) parts.push(`${res.conflictCount} item mengalami konflik server (409).`);
      if (res.failedCount > 0) parts.push(`${res.failedCount} item gagal disinkronkan — periksa detail error.`);
      Alert.alert('Hasil Sinkronisasi', parts.join('\n'));
    } else {
      Alert.alert('Sinkronisasi Selesai', 'Tidak ada item antrean yang siap dikirim.');
    }
  };

  const handleRefreshMasterCache = async () => {
    setIsCaching(true);
    try {
      const ok = await refreshMasterCache();
      if (ok) {
        Alert.alert(
          'Cache Master Diperbarui',
          'Daftar gedung, lokasi, template, dan jadwal checklist siap digunakan secara offline.',
        );
      } else {
        Alert.alert(
          'Gagal Memperbarui Cache',
          'Pastikan perangkat online untuk mengunduh data master terbaru.',
        );
      }
    } finally {
      setIsCaching(false);
    }
  };

  const handleRetryChecklist = async (record: OfflineChecklistRecord) => {
    await saveOfflineChecklist({
      ...record,
      state: 'QUEUED',
      lastError: null,
      httpStatus: null,
      updatedAt: new Date().toISOString(),
    });
    await handleSyncAll();
  };

  const handleRetryFinding = async (record: OfflineFindingRecord) => {
    await saveOfflineFinding({
      ...record,
      state: 'QUEUED',
      lastError: null,
      httpStatus: null,
      updatedAt: new Date().toISOString(),
    });
    await handleSyncAll();
  };

  const handleDeleteChecklist = (record: OfflineChecklistRecord) => {
    Alert.alert(
      'Hapus Item Antrean?',
      `Draft/antrean checklist "${record.templateName}" beserta foto lokalnya akan dihapus dari perangkat.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await deleteOfflineChecklist(activeUserId, record.localId);
            await loadQueue(true);
          },
        },
      ],
    );
  };

  const handleDeleteFinding = (record: OfflineFindingRecord) => {
    Alert.alert(
      'Hapus Temuan dari Antrean?',
      `Laporan temuan "${record.title || record.description.slice(0, 40)}" beserta foto lokalnya akan dihapus.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            await deleteOfflineFinding(activeUserId, record.localId);
            await loadQueue(true);
          },
        },
      ],
    );
  };

  const handleClearSynced = async () => {
    if (!activeUserId) return;
    await clearSyncedQueueItems(activeUserId);
    await loadQueue(true);
  };

  const totalItems = checklists.length + findings.length;

  return (
    <View style={styles.screen}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Kembali"
        >
          <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
        </Pressable>
        <View style={styles.topBarTitleWrap}>
          <Text style={styles.topBarTitle}>Antrean & Mode Offline</Text>
          <Text style={styles.topBarSubtitle}>
            {activeUserId ? `Akun: ${activeUserId}` : 'Sinkronisasi Checklist & Temuan'}
          </Text>
        </View>
        <View
          style={[
            styles.netPill,
            { backgroundColor: isOnline ? PaperTheme.successLight : PaperTheme.warningLight },
          ]}
        >
          <View
            style={[
              styles.netDot,
              { backgroundColor: isOnline ? PaperTheme.success : PaperTheme.warning },
            ]}
          />
          <Text
            style={[
              styles.netPillText,
              { color: isOnline ? PaperTheme.success : PaperTheme.warning },
            ]}
          >
            {isOnline ? 'Online' : 'Offline'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadQueue(true)}
            tintColor={PaperTheme.accentColor}
            colors={[PaperTheme.accentColor]}
          />
        }
      >
        {/* Auth Expired Warning */}
        {authExpired ? (
          <View style={styles.dangerBanner}>
            <Ionicons name="lock-closed-outline" size={18} color={PaperTheme.danger} />
            <View style={{ flex: 1 }}>
              <Text style={styles.dangerTitle}>Sesi Login Kedaluwarsa</Text>
              <Text style={styles.dangerText}>
                Antrean Anda tetap tersimpan aman di perangkat. Login ulang untuk melanjutkan sinkronisasi.
              </Text>
            </View>
            <Pressable style={styles.reloginBtn} onPress={() => router.replace('/')}>
              <Text style={styles.reloginBtnText}>Login</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Status Summary Card */}
        <View style={styles.summaryCard}>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{queueSummary.queuedCount + queueSummary.syncingCount}</Text>
              <Text style={styles.statLbl}>Menunggu</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{queueSummary.draftCount}</Text>
              <Text style={styles.statLbl}>Draft</Text>
            </View>
            <View style={styles.statBox}>
              <Text
                style={[
                  styles.statVal,
                  (queueSummary.errorCount + queueSummary.conflictCount) > 0 && {
                    color: PaperTheme.danger,
                  },
                ]}
              >
                {queueSummary.errorCount + queueSummary.conflictCount}
              </Text>
              <Text style={styles.statLbl}>Gagal/Konflik</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statVal, { color: PaperTheme.success }]}>
                {queueSummary.syncedCount}
              </Text>
              <Text style={styles.statLbl}>Tersinkron</Text>
            </View>
          </View>

          <View style={styles.metaInfoRow}>
            <Text style={styles.metaInfoText}>
              Cache master: {formatDateTimeShort(lastMasterCacheAt)}
            </Text>
            <Text style={styles.metaInfoText}>
              Sync terakhir: {formatDateTimeShort(lastSyncedAt)}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                (isSyncing || !isOnline) && styles.btnDisabled,
                pressed && styles.pressed,
              ]}
              onPress={handleSyncAll}
              disabled={isSyncing}
            >
              {isSyncing ? (
                <ActivityIndicator size="small" color={PaperTheme.onAccent} />
              ) : (
                <Ionicons name="cloud-upload-outline" size={17} color={PaperTheme.onAccent} />
              )}
              <Text style={styles.primaryBtnText}>
                {isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.secondaryBtn,
                isCaching && styles.btnDisabled,
                pressed && styles.pressed,
              ]}
              onPress={handleRefreshMasterCache}
              disabled={isCaching}
            >
              {isCaching ? (
                <ActivityIndicator size="small" color={PaperTheme.accentColor} />
              ) : (
                <Ionicons name="download-outline" size={16} color={PaperTheme.accentColor} />
              )}
              <Text style={styles.secondaryBtnText}>Perbarui Cache</Text>
            </Pressable>
          </View>

          {queueSummary.syncedCount > 0 ? (
            <Pressable style={styles.clearLinkBtn} onPress={handleClearSynced}>
              <Ionicons name="trash-outline" size={14} color={PaperTheme.textSecondary} />
              <Text style={styles.clearLinkText}>
                Bersihkan {queueSummary.syncedCount} riwayat tersinkron
              </Text>
            </Pressable>
          ) : null}
        </View>

        {isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={PaperTheme.accentColor} />
            <Text style={styles.emptySub}>Memuat antrean offline...</Text>
          </View>
        ) : totalItems === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="checkmark-done-circle-outline" size={38} color={PaperTheme.success} />
            <Text style={styles.emptyTitle}>Antrean Bersih</Text>
            <Text style={styles.emptySub}>
              Semua checklist dan temuan lapangan telah tersinkron. Anda tetap dapat mengisi
              checklist atau melaporkan temuan saat berada di area tanpa sinyal (basement).
            </Text>
          </View>
        ) : (
          <>
            {/* Offline Checklists Section */}
            {checklists.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>CHECKLIST OFFLINE ({checklists.length})</Text>
                {checklists.map(({ record, photos }) => {
                  const meta = getStateMeta(record.state);
                  const answeredCount = record.items.filter((it) => Boolean(it.result)).length;
                  const uploadedPhotos = photos.filter((p) => p.state === 'UPLOADED').length;
                  const target =
                    record.locationFullPath || record.assetName || record.assetId || record.buildingName;
                  return (
                    <View key={record.localId} style={styles.itemCard}>
                      <View style={styles.itemTopRow}>
                        <View style={[styles.stateBadge, { backgroundColor: meta.bg }]}>
                          <Ionicons name={meta.icon} size={13} color={meta.text} />
                          <Text style={[styles.stateBadgeText, { color: meta.text }]}>
                            {meta.label}
                          </Text>
                        </View>
                        <Text style={styles.timeText}>{formatDateTimeShort(record.updatedAt)}</Text>
                      </View>

                      <Text style={styles.itemTitle}>{record.templateName}</Text>
                      <Text style={styles.itemSub} numberOfLines={2}>
                        {target} • {record.scheduledDate}
                      </Text>

                      <View style={styles.progressRow}>
                        <Text style={styles.progressChip}>
                          Item: {answeredCount}/{record.items.length}
                        </Text>
                        {photos.length > 0 ? (
                          <Text style={styles.progressChip}>
                            Foto: {uploadedPhotos}/{photos.length}
                          </Text>
                        ) : null}
                        <Text style={styles.progressChip}>
                          {record.qrVerified === 'Y' ? 'QR OK' : 'QR Override'}
                        </Text>
                        {record.serverRunCode ? (
                          <Text style={styles.progressChip}>{record.serverRunCode}</Text>
                        ) : null}
                      </View>

                      {record.spawnedFindings.length > 0 ? (
                        <View style={styles.infoBox}>
                          <Ionicons name="construct-outline" size={14} color={PaperTheme.accentColor} />
                          <Text style={styles.infoBoxText}>
                            Temuan otomatis:{' '}
                            {record.spawnedFindings
                              .map((f) => f.noTransaksi || `#${f.rowId}`)
                              .join(', ')}
                          </Text>
                        </View>
                      ) : null}

                      {record.lastError ? (
                        <View style={styles.errorBox}>
                          <Ionicons name="warning-outline" size={14} color={PaperTheme.danger} />
                          <Text style={styles.errorBoxText}>{record.lastError}</Text>
                        </View>
                      ) : null}

                      <View style={styles.cardActions}>
                        {record.state === 'DRAFT' ||
                        record.state === 'QUEUED' ||
                        record.state === 'ERROR' ? (
                          <Pressable
                            style={styles.cardBtnSecondary}
                            onPress={() =>
                              router.push({
                                pathname: '/checklist-run',
                                params: { localId: record.localId },
                              })
                            }
                          >
                            <Text style={styles.cardBtnSecondaryText}>
                              {record.state === 'DRAFT' ? 'Lanjutkan Draft' : 'Lihat Draft'}
                            </Text>
                          </Pressable>
                        ) : null}

                        {record.state === 'SYNCED' && record.serverRunId ? (
                          <Pressable
                            style={styles.cardBtnSecondary}
                            onPress={() =>
                              router.push({
                                pathname: '/checklist-run',
                                params: { runId: String(record.serverRunId) },
                              })
                            }
                          >
                            <Text style={styles.cardBtnSecondaryText}>Buka di Server</Text>
                          </Pressable>
                        ) : null}

                        {record.state === 'ERROR' || record.state === 'QUEUED' ? (
                          <Pressable
                            style={styles.cardBtnPrimary}
                            onPress={() => handleRetryChecklist(record)}
                            disabled={isSyncing}
                          >
                            <Text style={styles.cardBtnPrimaryText}>Coba Sync</Text>
                          </Pressable>
                        ) : null}

                        {record.state !== 'SYNCING' ? (
                          <Pressable
                            style={styles.cardBtnDanger}
                            onPress={() => handleDeleteChecklist(record)}
                          >
                            <Ionicons name="trash-outline" size={14} color={PaperTheme.danger} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {/* Offline Field Findings Section */}
            {findings.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>TEMUAN LAPANGAN OFFLINE ({findings.length})</Text>
                {findings.map(({ record, photos }) => {
                  const meta = getStateMeta(record.state);
                  const uploadedPhotos = photos.filter((p) => p.state === 'UPLOADED').length;
                  return (
                    <View key={record.localId} style={styles.itemCard}>
                      <View style={styles.itemTopRow}>
                        <View style={[styles.stateBadge, { backgroundColor: meta.bg }]}>
                          <Ionicons name={meta.icon} size={13} color={meta.text} />
                          <Text style={[styles.stateBadgeText, { color: meta.text }]}>
                            {meta.label}
                          </Text>
                        </View>
                        <Text style={styles.timeText}>{formatDateTimeShort(record.updatedAt)}</Text>
                      </View>

                      <Text style={styles.itemTitle}>
                        {record.title || record.description.slice(0, 80)}
                      </Text>
                      <Text style={styles.itemSub} numberOfLines={2}>
                        {record.targetLabel} • {record.department} • {record.priority}
                      </Text>

                      <View style={styles.progressRow}>
                        {photos.length > 0 ? (
                          <Text style={styles.progressChip}>
                            Foto: {uploadedPhotos}/{photos.length}
                          </Text>
                        ) : (
                          <Text style={styles.progressChip}>Tanpa foto</Text>
                        )}
                        {record.serverTicketNo ? (
                          <Text style={styles.progressChip}>Tiket: {record.serverTicketNo}</Text>
                        ) : null}
                      </View>

                      {record.lastError ? (
                        <View style={styles.errorBox}>
                          <Ionicons name="warning-outline" size={14} color={PaperTheme.danger} />
                          <Text style={styles.errorBoxText}>{record.lastError}</Text>
                        </View>
                      ) : null}

                      <View style={styles.cardActions}>
                        {record.state === 'ERROR' || record.state === 'QUEUED' ? (
                          <Pressable
                            style={styles.cardBtnPrimary}
                            onPress={() => handleRetryFinding(record)}
                            disabled={isSyncing}
                          >
                            <Text style={styles.cardBtnPrimaryText}>Coba Sync</Text>
                          </Pressable>
                        ) : null}

                        {record.state !== 'SYNCING' ? (
                          <Pressable
                            style={styles.cardBtnDanger}
                            onPress={() => handleDeleteFinding(record)}
                          >
                            <Ionicons name="trash-outline" size={14} color={PaperTheme.danger} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        )}

        <View style={styles.privacyNote}>
          <Ionicons name="shield-checkmark-outline" size={15} color={PaperTheme.textMuted} />
          <Text style={styles.privacyNoteText}>
            Data cache, draft, dan foto offline tersimpan terisolasi khusus untuk akun{' '}
            {activeUserId || 'aktif'} dan menggunakan kunci idempotensi agar retry tidak membuat
            duplikasi di server.
          </Text>
        </View>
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
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: PaperTheme.cardBg,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
    gap: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitleWrap: {
    flex: 1,
  },
  topBarTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  topBarSubtitle: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    marginTop: 1,
  },
  netPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  netDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  netPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 36,
    gap: 14,
  },
  dangerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.dangerLight,
    borderWidth: 1,
    borderColor: PaperTheme.dangerBorder,
    borderRadius: 12,
    padding: 12,
  },
  dangerTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: PaperTheme.danger,
  },
  dangerText: {
    fontSize: 12,
    color: PaperTheme.textPrimary,
    marginTop: 2,
  },
  reloginBtn: {
    backgroundColor: PaperTheme.danger,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  reloginBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  summaryCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 12,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: PaperTheme.zebraBg,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  statLbl: {
    fontSize: 11,
    color: PaperTheme.textMuted,
    marginTop: 2,
  },
  metaInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metaInfoText: {
    fontSize: 11.5,
    color: PaperTheme.textMuted,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    backgroundColor: PaperTheme.accentFill,
  },
  primaryBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    borderRadius: 10,
    backgroundColor: PaperTheme.accentLight,
    borderWidth: 1,
    borderColor: '#B6D4FE',
  },
  secondaryBtnText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '700',
  },
  clearLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  clearLinkText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.8,
  },
  centerBox: {
    paddingVertical: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  emptySub: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: PaperTheme.textMuted,
    marginLeft: 2,
  },
  itemCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 8,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 11.5,
    color: PaperTheme.textMuted,
  },
  itemTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  itemSub: {
    fontSize: 12.5,
    color: PaperTheme.textSecondary,
  },
  progressRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  progressChip: {
    fontSize: 11.5,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
    backgroundColor: PaperTheme.pillBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentLight,
    borderRadius: 8,
    padding: 8,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.accentColor,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: PaperTheme.dangerLight,
    borderRadius: 8,
    padding: 8,
  },
  errorBoxText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.danger,
    lineHeight: 17,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 2,
  },
  cardBtnPrimary: {
    backgroundColor: PaperTheme.accentFill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cardBtnPrimaryText: {
    color: PaperTheme.onAccent,
    fontSize: 12,
    fontWeight: '700',
  },
  cardBtnSecondary: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  cardBtnSecondaryText: {
    color: PaperTheme.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  cardBtnDanger: {
    backgroundColor: PaperTheme.dangerLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  privacyNoteText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 17,
    color: PaperTheme.textMuted,
  },
});

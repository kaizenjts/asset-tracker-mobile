import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE_URL } from '@/constants/api';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import {
  ChecklistItemResult,
  ChecklistPhotoItem,
  ChecklistRunDetail,
  ChecklistRunItem,
  getChecklistRun,
  isOfflineNetworkError,
  saveChecklistRunItems,
  SaveChecklistRunItemInput,
  submitChecklistRun,
  uploadChecklistRunPhotos,
} from '@/services/bommsV1Service';
import { useOfflineSync } from '@/services/offline/offlineContext';
import {
  cacheChecklistRunDetail,
  getActiveOfflineUserId,
  getCachedChecklistRunDetail,
} from '@/services/offline/offlineMasterCache';
import { generateOfflineId, persistOfflinePhoto } from '@/services/offline/offlinePhotoStore';
import {
  getOfflineChecklist,
  getOfflineChecklistByServerRunId,
  listOfflinePhotos,
  saveOfflineChecklist,
  saveOfflinePhoto,
} from '@/services/offline/offlineStorage';
import { buildOfflineChecklistDetail } from '@/services/offline/offlineSyncCore';
import type { OfflineChecklistRecord, OfflinePhotoRecord } from '@/services/offline/offlineTypes';
import { capturePhotoFromCamera, pickPhotosFromGallery } from '@/utils/photoHelper';

interface ItemDraft {
  result: ChecklistItemResult | null;
  numericText: string;
  textValue: string;
  remark: string;
}

const EDITABLE_STATUSES = new Set(['SCHEDULED', 'IN_PROGRESS', 'REJECTED', 'OVERDUE']);

function evaluateNumericRange(
  rawText: string,
  minValue: number | null,
  maxValue: number | null,
): { numericValue: number | null; result: ChecklistItemResult | null } {
  const clean = rawText.trim().replace(',', '.');
  if (!clean) return { numericValue: null, result: null };
  const parsed = Number(clean);
  if (!Number.isFinite(parsed)) return { numericValue: null, result: null };
  const belowMin = minValue !== null && parsed < minValue;
  const aboveMax = maxValue !== null && parsed > maxValue;
  return {
    numericValue: parsed,
    result: belowMin || aboveMax ? 'FAIL' : 'PASS',
  };
}

function formatRangeLabel(item: ChecklistRunItem): string {
  const unit = item.unit ? ` ${item.unit}` : '';
  if (item.minValue !== null && item.maxValue !== null) {
    return `Normal: ${item.minValue} – ${item.maxValue}${unit}`;
  }
  if (item.minValue !== null) {
    return `Min: ${item.minValue}${unit}`;
  }
  if (item.maxValue !== null) {
    return `Maks: ${item.maxValue}${unit}`;
  }
  return item.unit ? `Satuan: ${item.unit}` : 'Nilai numerik';
}

export default function ChecklistRunScreen() {
  const insets = useSafeAreaInsets();
  const { runId: runIdParam, localId: localIdParam } = useLocalSearchParams<{
    runId?: string;
    localId?: string;
  }>();
  const runId = Number(runIdParam || 0);
  const localId = localIdParam ? String(localIdParam) : '';

  const { can } = usePermissions();
  const { activeUserId, isOnline, refreshQueueSummary, syncNow } = useOfflineSync();
  const canExecute = can(PERMISSIONS.CHECKLIST_EXECUTE);

  const [run, setRun] = useState<ChecklistRunDetail | null>(null);
  const [localRecord, setLocalRecord] = useState<OfflineChecklistRecord | null>(null);
  const [localPhotos, setLocalPhotos] = useState<OfflinePhotoRecord[]>([]);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, ItemDraft>>({});
  const [token, setToken] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hydrateDrafts = (detail: ChecklistRunDetail) => {
    const next: Record<number, ItemDraft> = {};
    for (const item of detail.items) {
      next[item.templateItemId] = {
        result: item.result,
        numericText: item.numericValue !== null ? String(item.numericValue) : '',
        textValue: item.textValue ?? '',
        remark: item.remark ?? '',
      };
    }
    setDrafts(next);
  };

  const resolveOwner = useCallback(async (): Promise<string> => {
    return activeUserId || (await getActiveOfflineUserId());
  }, [activeUserId]);

  const loadRun = useCallback(async () => {
    if (!runId && !localId) {
      setErrorMessage('ID Checklist Run tidak valid.');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [storedToken, owner] = await Promise.all([
        SecureStore.getItemAsync('user_token'),
        resolveOwner(),
      ]);
      setToken(storedToken || '');

      if (localId) {
        const rec = owner ? await getOfflineChecklist(owner, localId) : null;
        if (!rec) {
          setErrorMessage('Checklist lokal tidak ditemukan atau dimiliki akun lain.');
          return;
        }
        const photos = await listOfflinePhotos(owner, 'CHECKLIST', rec.localId);
        const detail = buildOfflineChecklistDetail(rec, photos);
        setLocalRecord(rec);
        setLocalPhotos(photos);
        setRun(detail);
        setIsOfflineMode(true);
        hydrateDrafts(detail);
        return;
      }

      const loadCachedServerRun = async () => {
        if (!owner) {
          setErrorMessage('Data checklist tidak tersedia secara offline.');
          return;
        }
        const existingLocal = await getOfflineChecklistByServerRunId(owner, runId);
        if (existingLocal) {
          const photos = await listOfflinePhotos(owner, 'CHECKLIST', existingLocal.localId);
          const detail = buildOfflineChecklistDetail(existingLocal, photos);
          setLocalRecord(existingLocal);
          setLocalPhotos(photos);
          setRun(detail);
          setIsOfflineMode(true);
          hydrateDrafts(detail);
          return;
        }
        const cachedDetail = await getCachedChecklistRunDetail(owner, runId);
        if (cachedDetail) {
          setLocalRecord(null);
          setLocalPhotos([]);
          setRun(cachedDetail);
          setIsOfflineMode(true);
          hydrateDrafts(cachedDetail);
          return;
        }
        setErrorMessage(
          'Perangkat sedang offline dan detail checklist ini belum pernah dibuka saat online.',
        );
      };

      if (!isOnline) {
        await loadCachedServerRun();
        return;
      }

      try {
        const detail = await getChecklistRun(runId);
        if (owner) {
          cacheChecklistRunDetail(owner, detail).catch(() => {});
          const existingLocal = await getOfflineChecklistByServerRunId(owner, runId);
          if (
            existingLocal &&
            existingLocal.state !== 'SYNCED' &&
            EDITABLE_STATUSES.has(detail.status)
          ) {
            const photos = await listOfflinePhotos(owner, 'CHECKLIST', existingLocal.localId);
            const mergedRecord: OfflineChecklistRecord = {
              ...existingLocal,
              baseRunSnapshot: detail,
            };
            const mergedDetail = buildOfflineChecklistDetail(mergedRecord, photos);
            setLocalRecord(mergedRecord);
            setLocalPhotos(photos);
            setRun(mergedDetail);
            setIsOfflineMode(true);
            hydrateDrafts(mergedDetail);
            return;
          }
        }
        setLocalRecord(null);
        setLocalPhotos([]);
        setRun(detail);
        setIsOfflineMode(false);
        hydrateDrafts(detail);
      } catch (err: any) {
        if (!isOnline || isOfflineNetworkError(err)) {
          await loadCachedServerRun();
        } else {
          setErrorMessage(err?.message || 'Gagal memuat detail checklist.');
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal memuat detail checklist.');
    } finally {
      setIsLoading(false);
    }
  }, [runId, localId, isOnline, resolveOwner]);

  useEffect(() => {
    loadRun();
  }, [loadRun]);

  const isEditable = Boolean(
    run &&
      canExecute &&
      EDITABLE_STATUSES.has(run.status) &&
      localRecord?.state !== 'SYNCING' &&
      localRecord?.state !== 'SYNCED',
  );

  const photosByItemId = useMemo(() => {
    const map = new Map<number, ChecklistPhotoItem[]>();
    if (!run) return map;
    for (const photo of run.photos) {
      if (photo.runItemId !== null) {
        const list = map.get(photo.runItemId) ?? [];
        list.push(photo);
        map.set(photo.runItemId, list);
      }
    }
    return map;
  }, [run]);

  const generalRunPhotos = useMemo(() => {
    if (!run) return [];
    return run.photos.filter((p) => p.runItemId === null);
  }, [run]);

  const liveCounts = useMemo(() => {
    if (!run) return { answered: 0, total: 0, pass: 0, fail: 0 };
    let answered = 0;
    let pass = 0;
    let fail = 0;
    for (const item of run.items) {
      const d = drafts[item.templateItemId];
      if (!d?.result) continue;
      answered += 1;
      if (d.result === 'PASS') pass += 1;
      if (d.result === 'FAIL') fail += 1;
    }
    return { answered, total: run.items.length, pass, fail };
  }, [run, drafts]);

  const updateDraft = (templateItemId: number, patch: Partial<ItemDraft>) => {
    setDrafts((prev) => {
      const current = prev[templateItemId] ?? {
        result: null,
        numericText: '',
        textValue: '',
        remark: '',
      };
      return {
        ...prev,
        [templateItemId]: { ...current, ...patch },
      };
    });
  };

  const handleNumericChange = (item: ChecklistRunItem, text: string) => {
    const evaluated = evaluateNumericRange(text, item.minValue, item.maxValue);
    updateDraft(item.templateItemId, {
      numericText: text,
      result: evaluated.result,
    });
  };

  const handleTextChange = (item: ChecklistRunItem, text: string) => {
    const current = drafts[item.templateItemId];
    const nextResult: ChecklistItemResult | null =
      text.trim().length > 0 ? current?.result || 'PASS' : current?.result ?? null;
    updateDraft(item.templateItemId, {
      textValue: text,
      result: nextResult,
    });
  };

  const buildItemsPayload = (): SaveChecklistRunItemInput[] => {
    if (!run) return [];
    return run.items.map((item) => {
      const d = drafts[item.templateItemId];
      const numericEval =
        item.inputType === 'NUMERIC_RANGE'
          ? evaluateNumericRange(d?.numericText ?? '', item.minValue, item.maxValue)
          : { numericValue: null, result: d?.result ?? null };
      return {
        templateItemId: item.templateItemId,
        runItemId: item.runItemId || undefined,
        result: item.inputType === 'NUMERIC_RANGE' ? numericEval.result : (d?.result ?? null),
        numericValue: item.inputType === 'NUMERIC_RANGE' ? numericEval.numericValue : null,
        textValue: item.inputType === 'TEXT' ? (d?.textValue.trim() || null) : null,
        remark: d?.remark.trim() || null,
      };
    });
  };

  const ensureLocalRecord = async (
    currentRun: ChecklistRunDetail,
    itemsPayload: SaveChecklistRunItemInput[],
    nextState?: OfflineChecklistRecord['state'],
  ): Promise<OfflineChecklistRecord> => {
    const owner = await resolveOwner();
    if (!owner) {
      throw new Error('Akun aktif tidak ditemukan untuk penyimpanan offline.');
    }
    const nowIso = new Date().toISOString();
    const mappedItems = itemsPayload.map((p) => ({
      templateItemId: p.templateItemId,
      runItemId: p.runItemId && p.runItemId > 0 ? p.runItemId : null,
      result: p.result ?? null,
      numericValue: p.numericValue ?? null,
      textValue: p.textValue ?? null,
      remark: p.remark ?? null,
    }));

    const record: OfflineChecklistRecord = localRecord
      ? {
          ...localRecord,
          items: mappedItems,
          state: nextState ?? localRecord.state,
          lastError: nextState === 'QUEUED' || nextState === 'DRAFT' ? null : localRecord.lastError,
          httpStatus: nextState === 'QUEUED' || nextState === 'DRAFT' ? null : localRecord.httpStatus,
          updatedAt: nowIso,
        }
      : {
          localId: generateOfflineId('local-chk'),
          ownerUserId: owner,
          serverRunId: currentRun.runId > 0 ? currentRun.runId : null,
          serverRunCode: currentRun.runId > 0 ? currentRun.runCode : null,
          clientRequestId: generateOfflineId('chk'),
          clientSubmitId: generateOfflineId('sub'),
          scheduleId: currentRun.scheduleId,
          templateId: currentRun.templateId,
          templateName: currentRun.templateName,
          department: currentRun.department,
          buildingId: currentRun.buildingId,
          buildingName: currentRun.buildingName,
          locationId: currentRun.locationId,
          locationFullPath: currentRun.locationFullPath || '',
          assetId: currentRun.assetId,
          assetName: currentRun.assetName || '',
          scheduledDate: currentRun.scheduledDate,
          dueAt: currentRun.dueAt,
          requireQrScan: currentRun.requireQrScan,
          autoVerifyOnPass: currentRun.autoVerifyOnPass,
          autoCreateFinding: currentRun.autoCreateFinding,
          scannedQr: null,
          qrVerified: currentRun.qrVerified,
          qrOverrideReason: currentRun.qrOverrideReason,
          templateSnapshot: null,
          baseRunSnapshot: currentRun.runId > 0 ? currentRun : null,
          items: mappedItems,
          spawnedFindings: [],
          state: nextState ?? 'DRAFT',
          lastError: null,
          httpStatus: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    await saveOfflineChecklist(record);
    setLocalRecord(record);
    setIsOfflineMode(true);
    return record;
  };

  const handleUploadPhoto = async (
    source: 'camera' | 'gallery',
    targetRunItemId?: number,
    targetTemplateItemId?: number,
  ) => {
    if (!run || !isEditable) return;
    const key = targetTemplateItemId !== undefined ? `tpl-${targetTemplateItemId}` : 'run-general';
    try {
      setUploadingKey(key);
      const picked =
        source === 'camera'
          ? await capturePhotoFromCamera().then((f) => (f ? [f] : []))
          : await pickPhotosFromGallery(3);

      if (picked.length === 0) {
        return;
      }

      const persistPhotosLocally = async () => {
        const owner = await resolveOwner();
        if (!owner) {
          throw new Error('Akun aktif tidak ditemukan untuk menyimpan foto lokal.');
        }
        const rec = await ensureLocalRecord(run, buildItemsPayload());
        const nowIso = new Date().toISOString();
        for (const file of picked) {
          const saved = await persistOfflinePhoto(owner, file);
          await saveOfflinePhoto({
            clientPhotoId: saved.clientPhotoId,
            ownerUserId: owner,
            parentType: 'CHECKLIST',
            parentLocalId: rec.localId,
            templateItemId: targetTemplateItemId ?? null,
            runItemId: targetRunItemId && targetRunItemId > 0 ? targetRunItemId : null,
            phase: 'CHECKLIST',
            localUri: saved.localUri,
            fileName: saved.fileName,
            mimeType: saved.mimeType,
            uploadedPhotoId: null,
            state: 'PENDING',
            lastError: null,
            createdAt: nowIso,
          });
        }
        const updatedPhotos = await listOfflinePhotos(owner, 'CHECKLIST', rec.localId);
        setLocalPhotos(updatedPhotos);
        setRun(buildOfflineChecklistDetail(rec, updatedPhotos));
        await refreshQueueSummary();
      };

      if (!isOnline || run.runId <= 0 || localRecord) {
        await persistPhotosLocally();
        return;
      }

      try {
        const clientPhotoIds = picked.map(() => generateOfflineId('ph'));
        const uploaded = await uploadChecklistRunPhotos(
          run.runId,
          picked,
          targetRunItemId ?? null,
          {
            templateItemId: targetTemplateItemId ?? null,
            clientPhotoIds,
          },
        );
        setRun((prev) =>
          prev
            ? {
                ...prev,
                photos: [...prev.photos, ...uploaded],
              }
            : prev,
        );
      } catch (err: any) {
        if (!isOnline || isOfflineNetworkError(err)) {
          await persistPhotosLocally();
          return;
        }
        throw err;
      }
    } catch (err: any) {
      Alert.alert('Upload Foto Gagal', err?.message || 'Tidak dapat mengunggah foto bukti.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!run || !isEditable) return;
    setIsSaving(true);
    const payload = buildItemsPayload();
    try {
      if (!isOnline || run.runId <= 0 || localRecord || localPhotos.length > 0) {
        const rec = await ensureLocalRecord(run, payload, 'DRAFT');
        const owner = await resolveOwner();
        const photos = owner ? await listOfflinePhotos(owner, 'CHECKLIST', rec.localId) : [];
        setLocalPhotos(photos);
        setRun(buildOfflineChecklistDetail(rec, photos));
        await refreshQueueSummary();
        Alert.alert(
          'Draft Tersimpan di Perangkat',
          'Jawaban dan foto checklist tersimpan aman secara lokal dan bertahan meskipun aplikasi ditutup.',
        );
        return;
      }

      try {
        const updated = await saveChecklistRunItems(run.runId, payload);
        setRun(updated);
        hydrateDrafts(updated);
        const owner = await resolveOwner();
        if (owner) cacheChecklistRunDetail(owner, updated).catch(() => {});
        Alert.alert('Draft Tersimpan', 'Jawaban checklist berhasil disimpan sebagai draft.');
      } catch (err: any) {
        if (!isOnline || isOfflineNetworkError(err)) {
          await ensureLocalRecord(run, payload, 'DRAFT');
          await refreshQueueSummary();
          Alert.alert(
            'Draft Tersimpan di Perangkat',
            'Koneksi terputus. Draft checklist disimpan lokal dan dapat dilanjutkan kapan saja.',
          );
          return;
        }
        throw err;
      }
    } catch (err: any) {
      Alert.alert('Gagal Menyimpan Draft', err?.message || 'Tidak dapat menyimpan draft.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!run || !isEditable) return;

    const payload = buildItemsPayload();
    const unanswered = run.items.filter((item) => {
      const entry = payload.find((p) => p.templateItemId === item.templateItemId);
      return !entry?.result;
    });

    if (unanswered.length > 0) {
      Alert.alert(
        'Checklist Belum Lengkap',
        `Masih ada ${unanswered.length} item yang belum diisi (contoh: "${unanswered[0].label}").`,
      );
      return;
    }

    for (const item of run.items) {
      const entry = payload.find((p) => p.templateItemId === item.templateItemId);
      if (entry?.result === 'FAIL' && !(entry.remark && entry.remark.trim().length > 0)) {
        Alert.alert(
          'Catatan Temuan Wajib',
          `Item "${item.label}" berstatus FAIL. Isi catatan kondisi abnormal sebelum submit.`,
        );
        return;
      }
      const itemPhotos = photosByItemId.get(item.runItemId) ?? [];
      const mustHavePhoto =
        item.requirePhotoAlways === 'Y' ||
        (entry?.result === 'FAIL' && item.requirePhotoOnFail === 'Y');
      if (mustHavePhoto && itemPhotos.length === 0) {
        Alert.alert(
          'Foto Bukti Wajib',
          `Item "${item.label}" memerlukan minimal 1 foto bukti sebelum checklist disubmit.`,
        );
        return;
      }
    }

    if (run.qrVerified === 'N' && run.requireQrScan === 'Y' && generalRunPhotos.length === 0) {
      Alert.alert(
        'Foto Override QR Wajib',
        'Checklist dimulai dengan Override QR. Lampirkan minimal 1 foto bukti lokasi pada bagian Override QR sebelum submit.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const queueLocallyAndMaybeSync = async () => {
        const queuedRec = await ensureLocalRecord(run, payload, 'QUEUED');
        await refreshQueueSummary();

        if (!isOnline) {
          Alert.alert(
            'Checklist Masuk Antrean Offline',
            'Seluruh jawaban dan foto bukti tersimpan aman di perangkat dan akan otomatis dikirim saat kembali online.',
            [
              { text: 'Lihat Antrean', onPress: () => router.replace('/offline-queue') },
              { text: 'Selesai', onPress: () => router.back() },
            ],
          );
          return;
        }

        await syncNow();
        const owner = await resolveOwner();
        const afterSync = owner ? await getOfflineChecklist(owner, queuedRec.localId) : null;
        if (afterSync?.state === 'SYNCED') {
          const findingsLine =
            afterSync.spawnedFindings.length > 0
              ? `\n\nTemuan Lapangan otomatis dibuat (${afterSync.spawnedFindings.length}):\n` +
                afterSync.spawnedFindings
                  .map(
                    (f) => `• ${f.noTransaksi || `#${f.rowId}`}${f.title ? ` — ${f.title}` : ''}`,
                  )
                  .join('\n')
              : '';
          Alert.alert(
            'Checklist Berhasil Disinkronkan',
            `Run ${afterSync.serverRunCode || `#${afterSync.serverRunId}`} berhasil dikirim ke server.${findingsLine}`,
            [{ text: 'OK', onPress: () => router.back() }],
          );
          return;
        }

        if (afterSync?.state === 'CONFLICT' || afterSync?.state === 'ERROR') {
          setLocalRecord(afterSync);
          Alert.alert(
            afterSync.state === 'CONFLICT' ? 'Konflik Sinkronisasi (409)' : 'Sinkronisasi Tertunda',
            afterSync.lastError || 'Periksa antrean sinkronisasi untuk menindaklanjuti.',
            [
              { text: 'Buka Antrean', onPress: () => router.push('/offline-queue') },
              { text: 'Tutup' },
            ],
          );
          return;
        }

        Alert.alert(
          'Checklist Masuk Antrean Offline',
          'Koneksi sedang tidak stabil. Checklist tersimpan di antrean dan akan otomatis disinkronkan ulang.',
          [
            { text: 'Lihat Antrean', onPress: () => router.replace('/offline-queue') },
            { text: 'OK', onPress: () => router.back() },
          ],
        );
      };

      if (!isOnline || run.runId <= 0 || localRecord || localPhotos.length > 0) {
        await queueLocallyAndMaybeSync();
        return;
      }

      try {
        const res = await submitChecklistRun(run.runId, payload, generateOfflineId('sub'));
        await loadRun();

        const statusLine =
          res.status === 'VERIFIED'
            ? 'Status: VERIFIED (terverifikasi otomatis)'
            : `Status: ${res.status} (menunggu verifikasi supervisor)`;

        const findingsLine =
          res.spawnedFindings.length > 0
            ? `\n\nTemuan Lapangan otomatis dibuat (${res.spawnedFindings.length}):\n` +
              res.spawnedFindings
                .map((f) => `• ${f.noTransaksi || `#${f.rowId}`}${f.title ? ` — ${f.title}` : ''}`)
                .join('\n')
            : '';

        Alert.alert(
          'Checklist Berhasil Disubmit',
          `${statusLine}\nHasil: ${res.passCount} PASS • ${res.failCount} FAIL${findingsLine}`,
          [{ text: 'OK' }],
        );
      } catch (err: any) {
        if (!isOnline || isOfflineNetworkError(err)) {
          await queueLocallyAndMaybeSync();
          return;
        }
        throw err;
      }
    } catch (err: any) {
      Alert.alert('Gagal Submit Checklist', err?.message || 'Tidak dapat mengirim checklist.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderPhotoThumbStrip = (photos: ChecklistPhotoItem[]) => {
    if (photos.length === 0) return null;
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.photoRow}
      >
        {photos.map((photo) => {
          const isLocalFile =
            photo.contentUrl.startsWith('file://') || photo.contentUrl.startsWith('content://');
          return (
            <View key={photo.id} style={styles.photoCard}>
              <Image
                source={
                  isLocalFile
                    ? { uri: photo.contentUrl }
                    : {
                        uri: photo.contentUrl.startsWith('http')
                          ? photo.contentUrl
                          : `${API_BASE_URL}${photo.contentUrl}`,
                        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                      }
                }
                style={styles.photoThumb}
                contentFit="cover"
              />
            </View>
          );
        })}
      </ScrollView>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
        </Pressable>
        <View style={styles.topBarTitleWrap}>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {run?.templateName || 'Pelaksanaan Checklist'}
          </Text>
          <Text style={styles.topBarSubtitle} numberOfLines={1}>
            {run ? `${run.runCode} • ${run.status}` : `Run #${runId}`}
          </Text>
        </View>
        <Pressable
          onPress={loadRun}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <Ionicons name="refresh-outline" size={20} color={PaperTheme.accentColor} />
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={PaperTheme.accentColor} />
          <Text style={styles.loadingText}>Memuat item checklist...</Text>
        </View>
      ) : errorMessage || !run ? (
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={34} color={PaperTheme.danger} />
          <Text style={styles.errorTitle}>{errorMessage || 'Checklist tidak ditemukan'}</Text>
          <Pressable style={styles.retryBtn} onPress={loadRun}>
            <Text style={styles.retryBtnText}>Muat Ulang</Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Offline / Local Queue Banner */}
            {isOfflineMode || !isOnline || localRecord ? (
              <Pressable
                style={({ pressed }) => [
                  styles.offlineRunBanner,
                  localRecord?.state === 'CONFLICT' || localRecord?.state === 'ERROR'
                    ? styles.offlineRunBannerDanger
                    : !isOnline
                      ? styles.offlineRunBannerWarning
                      : styles.offlineRunBannerInfo,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.push('/offline-queue')}
              >
                <Ionicons
                  name={
                    localRecord?.state === 'CONFLICT' || localRecord?.state === 'ERROR'
                      ? 'alert-circle-outline'
                      : !isOnline
                        ? 'cloud-offline-outline'
                        : 'cloud-upload-outline'
                  }
                  size={18}
                  color={
                    localRecord?.state === 'CONFLICT' || localRecord?.state === 'ERROR'
                      ? PaperTheme.danger
                      : !isOnline
                        ? PaperTheme.warning
                        : PaperTheme.accentColor
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.offlineRunBannerTitle}>
                    {localRecord?.state === 'CONFLICT'
                      ? 'Konflik Sinkronisasi (409)'
                      : localRecord?.state === 'ERROR'
                        ? 'Sinkronisasi Gagal'
                        : localRecord?.state === 'QUEUED'
                          ? 'Dalam Antrean Sinkronisasi Offline'
                          : !isOnline
                            ? 'Mode Offline • Tersimpan di Perangkat'
                            : 'Draft Lokal Perangkat'}
                  </Text>
                  <Text style={styles.offlineRunBannerSub}>
                    {localRecord?.lastError
                      ? localRecord.lastError
                      : 'Foto dan jawaban tersimpan aman secara lokal sampai tersinkronisasi.'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={PaperTheme.textMuted} />
              </Pressable>
            ) : null}

            {/* Header Summary Card */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryTopRow}>
                <View style={styles.deptBadge}>
                  <Text style={styles.deptBadgeText}>{run.department}</Text>
                </View>
                <View
                  style={[
                    styles.qrPill,
                    run.qrVerified === 'Y' ? styles.qrOkPill : styles.qrOverridePill,
                  ]}
                >
                  <Ionicons
                    name={run.qrVerified === 'Y' ? 'qr-code-outline' : 'shield-half-outline'}
                    size={12}
                    color={run.qrVerified === 'Y' ? PaperTheme.success : PaperTheme.warning}
                  />
                  <Text
                    style={[
                      styles.qrPillText,
                      {
                        color: run.qrVerified === 'Y' ? PaperTheme.success : PaperTheme.warning,
                      },
                    ]}
                  >
                    {run.qrVerified === 'Y' ? 'QR Terverifikasi' : 'QR Override'}
                  </Text>
                </View>
              </View>

              <Text style={styles.summaryTarget}>
                {run.locationFullPath || run.assetName || run.assetId || run.buildingName}
              </Text>

              {run.qrOverrideReason ? (
                <Text style={styles.overrideNote}>
                  Alasan Override QR: {run.qrOverrideReason}
                </Text>
              ) : null}

              {run.verifyNotes ? (
                <View style={styles.verifyNotesBox}>
                  <Text style={styles.verifyNotesLabel}>Catatan Verifikasi:</Text>
                  <Text style={styles.verifyNotesText}>{run.verifyNotes}</Text>
                </View>
              ) : null}

              <View style={styles.progressStatsRow}>
                <Text style={styles.progressText}>
                  Terisi: {liveCounts.answered}/{liveCounts.total} item
                </Text>
                <View style={styles.scorePills}>
                  <Text style={styles.passStatText}>{liveCounts.pass} PASS</Text>
                  <Text style={styles.failStatText}>{liveCounts.fail} FAIL</Text>
                </View>
              </View>
            </View>

            {/* QR Override General Photo Evidence Box */}
            {run.qrVerified === 'N' && run.requireQrScan === 'Y' ? (
              <View style={styles.overridePhotoCard}>
                <View style={styles.overridePhotoHeader}>
                  <Ionicons name="camera-outline" size={18} color={PaperTheme.warning} />
                  <Text style={styles.overridePhotoTitle}>
                    Foto Bukti Lokasi (Wajib Override QR)
                  </Text>
                </View>
                <Text style={styles.overridePhotoSub}>
                  Lampirkan minimal 1 foto area/aset sebagai bukti kehadiran pengganti scan QR.
                </Text>
                {renderPhotoThumbStrip(generalRunPhotos)}
                {isEditable ? (
                  <View style={styles.photoActionRow}>
                    <Pressable
                      style={({ pressed }) => [styles.cameraMiniBtn, pressed && styles.pressed]}
                      onPress={() => handleUploadPhoto('camera', undefined, undefined)}
                      disabled={uploadingKey === 'run-general'}
                    >
                      {uploadingKey === 'run-general' ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="camera" size={15} color="#FFFFFF" />
                          <Text style={styles.cameraMiniText}>Kamera</Text>
                        </>
                      )}
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [styles.galleryMiniBtn, pressed && styles.pressed]}
                      onPress={() => handleUploadPhoto('gallery', undefined, undefined)}
                      disabled={uploadingKey === 'run-general'}
                    >
                      <Ionicons name="images-outline" size={15} color={PaperTheme.accentColor} />
                      <Text style={styles.galleryMiniText}>Galeri</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Checklist Items */}
            {run.items.map((item, idx) => {
              const draft = drafts[item.templateItemId] ?? {
                result: item.result,
                numericText: item.numericValue !== null ? String(item.numericValue) : '',
                textValue: item.textValue ?? '',
                remark: item.remark ?? '',
              };
              const itemPhotos = photosByItemId.get(item.runItemId) ?? [];
              const isFail = draft.result === 'FAIL';
              const showEvidenceSection =
                isFail ||
                item.requirePhotoAlways === 'Y' ||
                itemPhotos.length > 0 ||
                draft.remark.trim().length > 0;
              const isUploadingThis = uploadingKey === `tpl-${item.templateItemId}`;

              return (
                <View
                  key={item.templateItemId}
                  style={[styles.itemCard, isFail && styles.itemCardFail]}
                >
                  <View style={styles.itemHeaderRow}>
                    <View style={styles.itemNumCircle}>
                      <Text style={styles.itemNumText}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemLabel}>{item.label}</Text>
                      <View style={styles.itemSubRow}>
                        {item.requirePhotoAlways === 'Y' ? (
                          <Text style={styles.photoReqTag}>Wajib Foto</Text>
                        ) : item.requirePhotoOnFail === 'Y' ? (
                          <Text style={styles.photoHintTag}>Foto wajib jika FAIL</Text>
                        ) : null}
                        {item.linkedLogbookId ? (
                          <Text style={styles.linkedFindingTag}>
                            Temuan {item.linkedTicketNo || `#${item.linkedLogbookId}`}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {/* Input Control by Type */}
                  {item.inputType === 'PASS_FAIL' ? (
                    <View style={styles.segmentedRow}>
                      {(['PASS', 'FAIL', 'NA'] as ChecklistItemResult[]).map((opt) => {
                        const active = draft.result === opt;
                        const activeStyle =
                          opt === 'PASS'
                            ? styles.segPassActive
                            : opt === 'FAIL'
                              ? styles.segFailActive
                              : styles.segNaActive;
                        const activeTextStyle =
                          opt === 'PASS'
                            ? styles.segPassText
                            : opt === 'FAIL'
                              ? styles.segFailText
                              : styles.segNaText;
                        return (
                          <Pressable
                            key={opt}
                            style={[styles.segBtn, active && activeStyle]}
                            onPress={() =>
                              isEditable && updateDraft(item.templateItemId, { result: opt })
                            }
                            disabled={!isEditable}
                          >
                            <Text style={[styles.segText, active && activeTextStyle]}>{opt}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : item.inputType === 'NUMERIC_RANGE' ? (
                    <View style={styles.numericSection}>
                      <View style={styles.rangeBadgeRow}>
                        <View style={styles.rangeBadge}>
                          <Ionicons
                            name="speedometer-outline"
                            size={13}
                            color={PaperTheme.accentColor}
                          />
                          <Text style={styles.rangeBadgeText}>{formatRangeLabel(item)}</Text>
                        </View>
                        {draft.result ? (
                          <View
                            style={[
                              styles.liveResultPill,
                              draft.result === 'PASS'
                                ? styles.livePassPill
                                : styles.liveFailPill,
                            ]}
                          >
                            <Text
                              style={[
                                styles.liveResultText,
                                draft.result === 'PASS'
                                  ? styles.livePassText
                                  : styles.liveFailText,
                              ]}
                            >
                              {draft.result === 'PASS' ? 'DALAM RENTANG (PASS)' : 'DI LUAR RENTANG (FAIL)'}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.numericInputRow}>
                        <TextInput
                          style={[styles.numericInput, !isEditable && styles.inputReadOnly]}
                          value={draft.numericText}
                          onChangeText={(txt) => handleNumericChange(item, txt)}
                          keyboardType="decimal-pad"
                          placeholder="Masukkan hasil pengukuran..."
                          placeholderTextColor={PaperTheme.textMuted}
                          editable={isEditable}
                        />
                        {item.unit ? (
                          <View style={styles.unitBox}>
                            <Text style={styles.unitText}>{item.unit}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    <View style={styles.textSection}>
                      <TextInput
                        style={[styles.textInput, !isEditable && styles.inputReadOnly]}
                        value={draft.textValue}
                        onChangeText={(txt) => handleTextChange(item, txt)}
                        placeholder="Isi catatan pemeriksaan..."
                        placeholderTextColor={PaperTheme.textMuted}
                        multiline
                        editable={isEditable}
                      />
                      <View style={styles.segmentedRow}>
                        {(['PASS', 'FAIL', 'NA'] as ChecklistItemResult[]).map((opt) => {
                          const active = draft.result === opt;
                          const activeStyle =
                            opt === 'PASS'
                              ? styles.segPassActive
                              : opt === 'FAIL'
                                ? styles.segFailActive
                                : styles.segNaActive;
                          const activeTextStyle =
                            opt === 'PASS'
                              ? styles.segPassText
                              : opt === 'FAIL'
                                ? styles.segFailText
                                : styles.segNaText;
                          return (
                            <Pressable
                              key={opt}
                              style={[styles.segBtn, active && activeStyle]}
                              onPress={() =>
                                isEditable && updateDraft(item.templateItemId, { result: opt })
                              }
                              disabled={!isEditable}
                            >
                              <Text style={[styles.segText, active && activeTextStyle]}>{opt}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* Inline Remark + Photo Evidence when FAIL or requirePhotoAlways */}
                  {showEvidenceSection ? (
                    <View style={styles.evidenceBox}>
                      <Text style={styles.evidenceTitle}>
                        {isFail
                          ? 'Catatan Temuan & Foto Bukti (FAIL)'
                          : 'Foto Bukti & Catatan Item'}
                      </Text>
                      <TextInput
                        style={[styles.remarkInput, !isEditable && styles.inputReadOnly]}
                        value={draft.remark}
                        onChangeText={(txt) =>
                          updateDraft(item.templateItemId, { remark: txt })
                        }
                        placeholder={
                          isFail
                            ? 'Jelaskan kondisi abnormal / kerusakan yang ditemukan...'
                            : 'Catatan tambahan (opsional)...'
                        }
                        placeholderTextColor={PaperTheme.textMuted}
                        multiline
                        editable={isEditable}
                      />

                      {renderPhotoThumbStrip(itemPhotos)}

                      {isEditable ? (
                        <View style={styles.photoActionRow}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.cameraMiniBtn,
                              isUploadingThis && styles.btnDisabled,
                              pressed && styles.pressed,
                            ]}
                            onPress={() =>
                              handleUploadPhoto('camera', item.runItemId, item.templateItemId)
                            }
                            disabled={isUploadingThis}
                          >
                            {isUploadingThis ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons name="camera" size={15} color="#FFFFFF" />
                                <Text style={styles.cameraMiniText}>
                                  Ambil Foto ({itemPhotos.length})
                                </Text>
                              </>
                            )}
                          </Pressable>
                          <Pressable
                            style={({ pressed }) => [
                              styles.galleryMiniBtn,
                              isUploadingThis && styles.btnDisabled,
                              pressed && styles.pressed,
                            ]}
                            onPress={() =>
                              handleUploadPhoto('gallery', item.runItemId, item.templateItemId)
                            }
                            disabled={isUploadingThis}
                          >
                            <Ionicons
                              name="images-outline"
                              size={15}
                              color={PaperTheme.accentColor}
                            />
                            <Text style={styles.galleryMiniText}>Galeri</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>

          {/* Sticky Bottom Footer */}
          {isEditable ? (
            <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
              <Pressable
                style={({ pressed }) => [
                  styles.draftBtn,
                  (isSaving || isSubmitting) && styles.btnDisabled,
                  pressed && styles.pressed,
                ]}
                onPress={handleSaveDraft}
                disabled={isSaving || isSubmitting}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={PaperTheme.accentColor} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={17} color={PaperTheme.accentColor} />
                    <Text style={styles.draftBtnText}>Simpan Draft</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.submitBtn,
                  (isSaving || isSubmitting) && styles.btnDisabled,
                  pressed && styles.pressed,
                ]}
                onPress={handleSubmit}
                disabled={isSaving || isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>
                      {isOnline ? 'Submit Checklist' : 'Antrekan Offline'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}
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
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  topBarSubtitle: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    marginTop: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.danger,
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: PaperTheme.accentColor,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  summaryCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 8,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  deptBadge: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  deptBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  qrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  qrOkPill: {
    backgroundColor: PaperTheme.successLight,
  },
  qrOverridePill: {
    backgroundColor: PaperTheme.warningLight,
  },
  qrPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  summaryTarget: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  overrideNote: {
    fontSize: 12,
    color: PaperTheme.warning,
    backgroundColor: PaperTheme.warningLight,
    padding: 8,
    borderRadius: 8,
  },
  verifyNotesBox: {
    backgroundColor: PaperTheme.accentLight,
    padding: 10,
    borderRadius: 8,
    gap: 2,
  },
  verifyNotesLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  verifyNotesText: {
    fontSize: 12,
    color: PaperTheme.textPrimary,
  },
  progressStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderLight,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  scorePills: {
    flexDirection: 'row',
    gap: 10,
  },
  passStatText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.success,
  },
  failStatText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.danger,
  },
  overridePhotoCard: {
    backgroundColor: PaperTheme.warningLight,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.warningBorder,
    padding: 14,
    gap: 8,
  },
  overridePhotoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  overridePhotoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.warning,
  },
  overridePhotoSub: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    lineHeight: 17,
  },
  itemCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 12,
  },
  itemCardFail: {
    borderColor: PaperTheme.dangerBorder,
    backgroundColor: '#FFFDFD',
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  itemNumCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: PaperTheme.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemNumText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  itemLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    lineHeight: 20,
  },
  itemSubRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  photoReqTag: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  photoHintTag: {
    fontSize: 11,
    color: PaperTheme.textMuted,
  },
  linkedFindingTag: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.danger,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  segPassActive: {
    backgroundColor: PaperTheme.successLight,
    borderColor: PaperTheme.success,
  },
  segFailActive: {
    backgroundColor: PaperTheme.dangerLight,
    borderColor: PaperTheme.danger,
  },
  segNaActive: {
    backgroundColor: PaperTheme.subTotalBg,
    borderColor: PaperTheme.textSecondary,
  },
  segText: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  segPassText: {
    color: PaperTheme.success,
  },
  segFailText: {
    color: PaperTheme.danger,
  },
  segNaText: {
    color: PaperTheme.textPrimary,
  },
  numericSection: {
    gap: 8,
  },
  rangeBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rangeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  rangeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  liveResultPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  livePassPill: {
    backgroundColor: PaperTheme.successLight,
  },
  liveFailPill: {
    backgroundColor: PaperTheme.dangerLight,
  },
  liveResultText: {
    fontSize: 10,
    fontWeight: '700',
  },
  livePassText: {
    color: PaperTheme.success,
  },
  liveFailText: {
    color: PaperTheme.danger,
  },
  numericInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  numericInput: {
    flex: 1,
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  unitBox: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  unitText: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  textSection: {
    gap: 8,
  },
  textInput: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    padding: 10,
    minHeight: 60,
    textAlignVertical: 'top',
    fontSize: 13,
    color: PaperTheme.textPrimary,
  },
  inputReadOnly: {
    opacity: 0.7,
  },
  evidenceBox: {
    backgroundColor: PaperTheme.zebraBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 10,
    gap: 8,
  },
  evidenceTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  remarkInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 8,
    padding: 10,
    minHeight: 56,
    textAlignVertical: 'top',
    fontSize: 13,
    color: PaperTheme.textPrimary,
  },
  photoRow: {
    gap: 8,
    paddingVertical: 2,
  },
  photoCard: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: PaperTheme.borderColor,
  },
  photoThumb: {
    width: '100%',
    height: '100%',
  },
  photoActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cameraMiniBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentColor,
    borderRadius: 9,
    paddingVertical: 9,
  },
  cameraMiniText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  galleryMiniBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.accentColor,
    borderRadius: 9,
    paddingVertical: 9,
  },
  galleryMiniText: {
    color: PaperTheme.accentColor,
    fontSize: 12,
    fontWeight: '700',
  },
  footerBar: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: PaperTheme.topBarBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderColor,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  draftBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentLight,
    borderWidth: 1,
    borderColor: PaperTheme.accentColor,
    borderRadius: 12,
    paddingVertical: 13,
  },
  draftBtnText: {
    color: PaperTheme.accentColor,
    fontSize: 14,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.success,
    borderRadius: 12,
    paddingVertical: 13,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
  offlineRunBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  offlineRunBannerInfo: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentBorder,
  },
  offlineRunBannerWarning: {
    backgroundColor: PaperTheme.warningLight,
    borderColor: PaperTheme.warning,
  },
  offlineRunBannerDanger: {
    backgroundColor: PaperTheme.dangerLight,
    borderColor: PaperTheme.danger,
  },
  offlineRunBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  offlineRunBannerSub: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
});

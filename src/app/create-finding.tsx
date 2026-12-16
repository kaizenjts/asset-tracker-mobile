import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhotoStagePicker } from '@/components/photo-stage-picker';
import { API_BASE_URL } from '@/constants/api';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import {
  BOMMS_DEPARTMENTS,
  BommsDepartment,
  BuildingItem,
  createWorkOrderV1,
  isOfflineNetworkError,
  ISSUE_CATEGORIES,
  IssueCategory,
  listBuildings,
  listLocations,
  LocationItem,
  uploadWorkOrderPhotosV1,
  WORK_ORDER_PRIORITIES,
  WorkOrderPriority,
} from '@/services/bommsV1Service';
import type { LocalPhotoFile } from '@/services/logBookService';
import { useOfflineSync } from '@/services/offline/offlineContext';
import {
  cacheAssets,
  cacheBuildings,
  cacheLocations,
  getActiveOfflineUserId,
  getCachedAssets,
  getCachedBuildings,
  getCachedLocations,
} from '@/services/offline/offlineMasterCache';
import { generateOfflineId, persistOfflinePhoto } from '@/services/offline/offlinePhotoStore';
import { saveOfflineFinding, saveOfflinePhoto } from '@/services/offline/offlineStorage';
import type { OfflineFindingRecord } from '@/services/offline/offlineTypes';

type TargetMode = 'location' | 'asset';

interface AssetOption {
  assetId: string;
  descs: string;
  category: string;
  location: string;
}

const PRIORITY_COLORS: Record<WorkOrderPriority, { bg: string; text: string; border: string }> = {
  LOW: { bg: PaperTheme.inputBg, text: PaperTheme.textSecondary, border: PaperTheme.paperBorder },
  MEDIUM: { bg: PaperTheme.infoLight, text: PaperTheme.info, border: PaperTheme.infoBorder },
  HIGH: { bg: PaperTheme.warningLight, text: PaperTheme.warning, border: PaperTheme.warning },
  CRITICAL: { bg: PaperTheme.dangerLight, text: PaperTheme.danger, border: PaperTheme.danger },
};

export default function CreateFindingScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    mode?: string;
    buildingId?: string;
    locationId?: string;
    locationName?: string;
    fullPath?: string;
    assetId?: string;
    assetDescs?: string;
  }>();

  const { can } = usePermissions();
  const { activeUserId, isOnline, refreshQueueSummary } = useOfflineSync();
  const canCreateFinding = can(PERMISSIONS.FINDING_CREATE);
  const [usingCachedMaster, setUsingCachedMaster] = useState(false);

  const initialMode: TargetMode =
    params.mode === 'asset' || (params.assetId && !params.locationId) ? 'asset' : 'location';

  const [targetMode, setTargetMode] = useState<TargetMode>(initialMode);
  const [buildings, setBuildings] = useState<BuildingItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [isLoadingBuildings, setIsLoadingBuildings] = useState(true);
  const [isLoadingLocations, setIsLoadingLocations] = useState(false);

  const [selectedBuildingId, setSelectedBuildingId] = useState<number | null>(
    params.buildingId ? Number(params.buildingId) || null : null,
  );
  const [selectedLocation, setSelectedLocation] = useState<{
    locationId: number;
    name: string;
    fullPath: string;
  } | null>(
    params.locationId && Number(params.locationId) > 0
      ? {
          locationId: Number(params.locationId),
          name: String(params.locationName || 'Lokasi'),
          fullPath: String(params.fullPath || params.locationName || 'Lokasi'),
        }
      : null,
  );

  const [selectedAsset, setSelectedAsset] = useState<AssetOption | null>(
    params.assetId
      ? {
          assetId: String(params.assetId),
          descs: String(params.assetDescs || params.assetId),
          category: '',
          location: '',
        }
      : null,
  );

  // Picker modals
  const [showBuildingModal, setShowBuildingModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locationSearch, setLocationSearch] = useState('');

  const [showAssetModal, setShowAssetModal] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetOptions, setAssetOptions] = useState<AssetOption[]>([]);
  const [isLoadingAssets, setIsLoadingAssets] = useState(false);

  // Form fields
  const [department, setDepartment] = useState<BommsDepartment>('ENGINEERING');
  const [issueCategory, setIssueCategory] = useState<IssueCategory>('ELECTRICAL');
  const [priority, setPriority] = useState<WorkOrderPriority>('MEDIUM');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<LocalPhotoFile[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoadingBuildings(true);
    (async () => {
      const owner = activeUserId || (await getActiveOfflineUserId());
      const loadCached = async () => {
        const cached = owner ? await getCachedBuildings(owner) : [];
        if (!active) return;
        setBuildings(cached);
        setUsingCachedMaster(true);
        if (!selectedBuildingId && cached.length === 1) {
          setSelectedBuildingId(cached[0].buildingId);
        }
      };

      if (!isOnline) {
        await loadCached();
        return;
      }

      try {
        const list = await listBuildings();
        if (!active) return;
        setBuildings(list);
        setUsingCachedMaster(false);
        if (owner) cacheBuildings(owner, list).catch(() => {});
        if (!selectedBuildingId && list.length === 1) {
          setSelectedBuildingId(list[0].buildingId);
        }
      } catch {
        await loadCached();
      }
    })().finally(() => {
      if (active) setIsLoadingBuildings(false);
    });
    return () => {
      active = false;
    };
  }, [selectedBuildingId, activeUserId, isOnline]);

  useEffect(() => {
    if (!selectedBuildingId) {
      setLocations([]);
      return;
    }
    let active = true;
    setIsLoadingLocations(true);
    (async () => {
      const owner = activeUserId || (await getActiveOfflineUserId());
      const loadCached = async () => {
        const cached = owner ? await getCachedLocations(owner, selectedBuildingId) : [];
        if (!active) return;
        setLocations(cached.filter((l) => l.isActive === 'Y'));
        setUsingCachedMaster(true);
      };

      if (!isOnline) {
        await loadCached();
        return;
      }

      try {
        const list = await listLocations(selectedBuildingId);
        if (!active) return;
        const activeList = list.filter((l) => l.isActive === 'Y');
        setLocations(activeList);
        if (owner) cacheLocations(owner, list, selectedBuildingId).catch(() => {});
      } catch {
        await loadCached();
      }
    })().finally(() => {
      if (active) setIsLoadingLocations(false);
    });
    return () => {
      active = false;
    };
  }, [selectedBuildingId, activeUserId, isOnline]);

  const fetchAssets = useCallback(
    async (query: string) => {
      setIsLoadingAssets(true);
      const owner = activeUserId || (await getActiveOfflineUserId());
      const loadCached = async () => {
        const cached = owner ? await getCachedAssets(owner) : [];
        const q = query.trim().toLowerCase();
        const filtered = q
          ? cached.filter(
              (a) =>
                a.assetId.toLowerCase().includes(q) ||
                a.descs.toLowerCase().includes(q) ||
                a.location.toLowerCase().includes(q),
            )
          : cached;
        setAssetOptions(filtered);
      };

      try {
        if (!isOnline) {
          await loadCached();
          return;
        }

        const token = await SecureStore.getItemAsync('user_token');
        if (!token) {
          await loadCached();
          return;
        }
        const formData = new FormData();
        formData.append('page', '1');
        formData.append('limit', '30');
        formData.append('search', query.trim());

        const res = await fetch(`${API_BASE_URL}/assetinfo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        const data = await res.json().catch(() => []);
        if (res.ok && Array.isArray(data)) {
          const mapped = data
            .filter((item: any) => item?.assetId)
            .map((item: any) => ({
              assetId: String(item.assetId),
              descs: String(item.descs || item.assetId),
              category: String(item.category || ''),
              location: String(item.location || ''),
            }));
          setAssetOptions(mapped);
          if (owner && !query.trim() && mapped.length > 0) {
            cacheAssets(owner, mapped).catch(() => {});
          }
        } else {
          await loadCached();
        }
      } catch {
        await loadCached();
      } finally {
        setIsLoadingAssets(false);
      }
    },
    [activeUserId, isOnline],
  );

  useEffect(() => {
    if (showAssetModal) {
      fetchAssets(assetSearch);
    }
  }, [showAssetModal, assetSearch, fetchAssets]);

  const selectedBuilding = useMemo(
    () => buildings.find((b) => b.buildingId === selectedBuildingId) ?? null,
    [buildings, selectedBuildingId],
  );

  const filteredLocations = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.fullPath.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [locations, locationSearch]);

  const handleSubmit = async () => {
    if (!canCreateFinding) {
      Alert.alert('Akses Ditolak', 'Anda tidak memiliki izin finding.create.');
      return;
    }

    if (!selectedBuildingId) {
      Alert.alert('Gedung Wajib Dipilih', 'Pilih gedung tempat temuan lapangan berada.');
      return;
    }

    if (targetMode === 'location' && !selectedLocation) {
      Alert.alert('Lokasi Wajib Dipilih', 'Pilih area atau ruangan tempat temuan terjadi.');
      return;
    }

    if (targetMode === 'asset' && !selectedAsset) {
      Alert.alert('Aset Wajib Dipilih', 'Pilih aset terdaftar yang berkaitan dengan temuan ini.');
      return;
    }

    const cleanDesc = description.trim();
    if (cleanDesc.length < 5) {
      Alert.alert(
        'Deskripsi Diperlukan',
        'Tuliskan deskripsi temuan lapangan minimal 5 karakter agar mudah ditindaklanjuti.',
      );
      return;
    }

    setIsSubmitting(true);
    const clientRequestId = generateOfflineId('fnd');

    const queueFindingOffline = async (existingServer?: {
      rowId: number;
      noTransaksi: string;
    }) => {
      const owner = activeUserId || (await getActiveOfflineUserId());
      if (!owner) {
        throw new Error('Akun aktif tidak ditemukan untuk menyimpan antrean offline.');
      }

      const nowIso = new Date().toISOString();
      const localId = generateOfflineId('local-fnd');
      const targetLabel =
        targetMode === 'location'
          ? selectedLocation?.fullPath || selectedLocation?.name || selectedBuilding?.name || '-'
          : `${selectedAsset?.assetId || ''} — ${selectedAsset?.descs || ''}`.trim();

      const record: OfflineFindingRecord = {
        localId,
        ownerUserId: owner,
        serverRowId: existingServer?.rowId ?? null,
        serverTicketNo: existingServer?.noTransaksi ?? null,
        clientRequestId,
        buildingId: selectedBuildingId,
        buildingName: selectedBuilding?.name || `Gedung #${selectedBuildingId}`,
        locationId: targetMode === 'location' ? (selectedLocation?.locationId ?? null) : null,
        assetId: targetMode === 'asset' ? (selectedAsset?.assetId ?? null) : null,
        targetLabel,
        department,
        issueCategory,
        priority,
        title: title.trim() || null,
        description: cleanDesc,
        state: 'QUEUED',
        lastError: null,
        httpStatus: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveOfflineFinding(record);

      for (const file of photos) {
        const persisted = await persistOfflinePhoto(owner, file);
        await saveOfflinePhoto({
          clientPhotoId: persisted.clientPhotoId,
          ownerUserId: owner,
          parentType: 'FINDING',
          parentLocalId: localId,
          templateItemId: null,
          runItemId: null,
          phase: 'BEFORE',
          localUri: persisted.localUri,
          fileName: persisted.fileName,
          mimeType: persisted.mimeType,
          uploadedPhotoId: null,
          state: 'PENDING',
          lastError: null,
          createdAt: nowIso,
        });
      }

      await refreshQueueSummary();
      Alert.alert(
        existingServer ? 'Tiket Terbuat, Foto Masuk Antrean' : 'Temuan Disimpan di Antrean Offline',
        existingServer
          ? `Tiket ${existingServer.noTransaksi} berhasil dibuat, namun unggah ${photos.length} foto tertunda karena jaringan. Foto tersimpan aman di perangkat dan akan diunggah otomatis tanpa membuat tiket duplikat.`
          : `Laporan temuan${photos.length > 0 ? ` beserta ${photos.length} foto` : ''} tersimpan aman di perangkat dan akan otomatis dikirim saat kembali online.`,
        [
          { text: 'Lihat Antrean', onPress: () => router.replace('/offline-queue') },
          { text: 'OK', onPress: () => router.back() },
        ],
      );
    };

    try {
      if (!isOnline) {
        await queueFindingOffline();
        return;
      }

      const created = await createWorkOrderV1({
        buildingId: selectedBuildingId,
        locationId: targetMode === 'location' ? selectedLocation?.locationId : undefined,
        assetId: targetMode === 'asset' ? selectedAsset?.assetId : undefined,
        sourceType: 'FIELD_FINDING',
        department,
        issueCategory,
        priority,
        title: title.trim() || undefined,
        description: cleanDesc,
        clientRequestId,
      });

      let photoNotice = '';
      if (photos.length > 0 && created.rowId > 0) {
        try {
          const clientPhotoIds = photos.map(() => generateOfflineId('ph'));
          await uploadWorkOrderPhotosV1(created.rowId, 'BEFORE', photos, clientPhotoIds);
          photoNotice = `\n${photos.length} foto bukti awal berhasil diunggah.`;
        } catch (photoErr: any) {
          if (!isOnline || isOfflineNetworkError(photoErr)) {
            await queueFindingOffline({
              rowId: created.rowId,
              noTransaksi: created.noTransaksi || `#${created.rowId}`,
            });
            return;
          }
          photoNotice = `\nCatatan: Tiket terbuat, tetapi upload foto gagal (${photoErr?.message || 'error'}).`;
        }
      }

      Alert.alert(
        'Temuan Lapangan Terkirim',
        `Tiket ${created.noTransaksi || `#${created.rowId}`} berhasil dibuat.${photoNotice}`,
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (err: any) {
      if (!isOnline || isOfflineNetworkError(err)) {
        try {
          await queueFindingOffline();
          return;
        } catch (queueErr: any) {
          Alert.alert(
            'Gagal Menyimpan Antrean Offline',
            queueErr?.message || 'Tidak dapat menyimpan temuan ke perangkat.',
          );
          return;
        }
      }
      Alert.alert(
        'Gagal Mengirim Temuan',
        err?.message || 'Tidak dapat membuat laporan temuan lapangan.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!canCreateFinding) {
    return (
      <View style={styles.screen}>
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
          </Pressable>
          <View style={styles.topBarTitleWrap}>
            <Text style={styles.topBarTitle}>Lapor Temuan Lapangan</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.deniedBox}>
          <Ionicons name="lock-closed-outline" size={36} color={PaperTheme.textMuted} />
          <Text style={styles.deniedTitle}>Akses Tidak Tersedia</Text>
          <Text style={styles.deniedText}>
            Akun Anda tidak memiliki izin finding.create untuk melaporkan temuan lapangan.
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
          <Text style={styles.topBarTitle}>Lapor Temuan Lapangan</Text>
          <Text style={styles.topBarSubtitle}>Work Order • Field Finding</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          keyboardShouldPersistTaps="handled"
        >
          {!isOnline || usingCachedMaster ? (
            <Pressable
              style={({ pressed }) => [styles.offlineBanner, pressed && styles.pressed]}
              onPress={() => router.push('/offline-queue')}
            >
              <Ionicons name="cloud-offline-outline" size={18} color={PaperTheme.warning} />
              <View style={{ flex: 1 }}>
                <Text style={styles.offlineBannerTitle}>
                  Mode Offline • Data Master dari Cache Perangkat
                </Text>
                <Text style={styles.offlineBannerSub}>
                  Temuan dan foto akan disimpan aman di perangkat lalu otomatis dikirim saat online.
                </Text>
              </View>
            </Pressable>
          ) : null}

          {/* Target Mode Toggle */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>TARGET TEMUAN</Text>
            <View style={styles.segmentContainer}>
              <Pressable
                style={[styles.segmentBtn, targetMode === 'location' && styles.segmentBtnActive]}
                onPress={() => setTargetMode('location')}
              >
                <Ionicons
                  name="location-outline"
                  size={16}
                  color={targetMode === 'location' ? PaperTheme.onAccent : PaperTheme.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    targetMode === 'location' && styles.segmentTextActive,
                  ]}
                >
                  Area / Lokasi
                </Text>
              </Pressable>
              <Pressable
                style={[styles.segmentBtn, targetMode === 'asset' && styles.segmentBtnActive]}
                onPress={() => setTargetMode('asset')}
              >
                <Ionicons
                  name="cube-outline"
                  size={16}
                  color={targetMode === 'asset' ? PaperTheme.onAccent : PaperTheme.textSecondary}
                />
                <Text
                  style={[styles.segmentText, targetMode === 'asset' && styles.segmentTextActive]}
                >
                  Aset Terdaftar
                </Text>
              </Pressable>
            </View>

            {/* Building Picker */}
            <Text style={styles.fieldLabel}>Gedung / Properti *</Text>
            <Pressable
              style={styles.pickerBox}
              onPress={() => setShowBuildingModal(true)}
              disabled={isLoadingBuildings}
            >
              <Ionicons name="business-outline" size={18} color={PaperTheme.accentColor} />
              <Text
                style={[styles.pickerText, !selectedBuilding && styles.pickerPlaceholder]}
                numberOfLines={1}
              >
                {isLoadingBuildings
                  ? 'Memuat daftar gedung...'
                  : selectedBuilding
                    ? `${selectedBuilding.name} (${selectedBuilding.code})`
                    : 'Pilih gedung...'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={PaperTheme.textMuted} />
            </Pressable>

            {/* Location Picker OR Asset Picker */}
            {targetMode === 'location' ? (
              <>
                <Text style={styles.fieldLabel}>Area / Lokasi *</Text>
                <Pressable
                  style={[styles.pickerBox, !selectedBuildingId && styles.pickerDisabled]}
                  onPress={() => {
                    if (!selectedBuildingId) {
                      Alert.alert('Pilih Gedung', 'Pilih gedung terlebih dahulu.');
                      return;
                    }
                    setLocationSearch('');
                    setShowLocationModal(true);
                  }}
                >
                  <Ionicons name="map-outline" size={18} color={PaperTheme.accentColor} />
                  <Text
                    style={[styles.pickerText, !selectedLocation && styles.pickerPlaceholder]}
                    numberOfLines={2}
                  >
                    {isLoadingLocations
                      ? 'Memuat daftar lokasi...'
                      : selectedLocation
                        ? selectedLocation.fullPath
                        : 'Pilih area / ruangan...'}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color={PaperTheme.textMuted} />
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Aset Terdaftar *</Text>
                <Pressable
                  style={styles.pickerBox}
                  onPress={() => {
                    setAssetSearch('');
                    setShowAssetModal(true);
                  }}
                >
                  <Ionicons name="cube-outline" size={18} color={PaperTheme.accentColor} />
                  <Text
                    style={[styles.pickerText, !selectedAsset && styles.pickerPlaceholder]}
                    numberOfLines={2}
                  >
                    {selectedAsset
                      ? `${selectedAsset.assetId} — ${selectedAsset.descs}`
                      : 'Cari & pilih aset terdaftar...'}
                  </Text>
                  <Ionicons name="search-outline" size={18} color={PaperTheme.textMuted} />
                </Pressable>
              </>
            )}
          </View>

          {/* Classification Card */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>KLASIFIKASI & PRIORITAS</Text>

            <Text style={styles.fieldLabel}>Departemen Penanggung Jawab *</Text>
            <View style={styles.pillWrap}>
              {BOMMS_DEPARTMENTS.map((opt) => {
                const active = department === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.choicePill, active && styles.choicePillActive]}
                    onPress={() => setDepartment(opt.value)}
                  >
                    <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>Kategori Masalah *</Text>
            <View style={styles.pillWrap}>
              {ISSUE_CATEGORIES.map((opt) => {
                const active = issueCategory === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.choicePill, active && styles.choicePillActive]}
                    onPress={() => setIssueCategory(opt.value)}
                  >
                    <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>Tingkat Prioritas *</Text>
            <View style={styles.priorityRow}>
              {WORK_ORDER_PRIORITIES.map((opt) => {
                const active = priority === opt.value;
                const tone = PRIORITY_COLORS[opt.value];
                return (
                  <Pressable
                    key={opt.value}
                    style={[
                      styles.priorityBtn,
                      active && { backgroundColor: tone.bg, borderColor: tone.border },
                    ]}
                    onPress={() => setPriority(opt.value)}
                  >
                    <Text
                      style={[
                        styles.priorityBtnText,
                        active && { color: tone.text, fontWeight: '700' },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Description & Photos Card */}
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>DETAIL TEMUAN</Text>

            <Text style={styles.fieldLabel}>Ringkasan Judul (Opsional)</Text>
            <TextInput
              style={styles.textInput}
              value={title}
              onChangeText={setTitle}
              placeholder="Contoh: Pipa bocor di koridor lantai 2"
              placeholderTextColor={PaperTheme.textMuted}
            />

            <Text style={styles.fieldLabel}>Deskripsi Temuan *</Text>
            <TextInput
              style={styles.textArea}
              value={description}
              onChangeText={setDescription}
              placeholder="Jelaskan lokasi spesifik, kondisi kerusakan, dan dampak operasional..."
              placeholderTextColor={PaperTheme.textMuted}
              multiline
              numberOfLines={4}
            />

            <PhotoStagePicker
              mode="local"
              title="Foto Bukti Awal (Opsional)"
              helperText="Lampirkan foto kondisi lapangan (maks. 5 foto) untuk mempercepat penanganan."
              files={photos}
              onChangeFiles={setPhotos}
              disabled={isSubmitting}
            />
          </View>
        </ScrollView>

        {/* Submit Footer */}
        <View style={[styles.footerBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <Pressable
            style={({ pressed }) => [
              styles.submitBtn,
              isSubmitting && styles.btnDisabled,
              pressed && styles.pressed,
            ]}
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={PaperTheme.onAccent} />
            ) : (
              <>
                <Ionicons
                  name={isOnline ? 'send-outline' : 'cloud-upload-outline'}
                  size={18}
                  color={PaperTheme.onAccent}
                />
                <Text style={styles.submitBtnText}>
                  {isOnline ? 'Kirim Laporan Temuan' : 'Simpan ke Antrean Offline'}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Building Picker Modal */}
      <Modal
        visible={showBuildingModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowBuildingModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pilih Gedung</Text>
              <Pressable onPress={() => setShowBuildingModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={PaperTheme.textSecondary} />
              </Pressable>
            </View>
            <FlatList
              data={buildings}
              keyExtractor={(item) => String(item.buildingId)}
              style={{ maxHeight: 360 }}
              ListEmptyComponent={
                <Text style={styles.modalEmptyText}>
                  Tidak ada gedung dalam cakupan akses Anda.
                </Text>
              }
              renderItem={({ item }) => {
                const selected = item.buildingId === selectedBuildingId;
                return (
                  <Pressable
                    style={[styles.modalRow, selected && styles.modalRowActive]}
                    onPress={() => {
                      if (item.buildingId !== selectedBuildingId) {
                        setSelectedLocation(null);
                      }
                      setSelectedBuildingId(item.buildingId);
                      setShowBuildingModal(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalRowTitle}>{item.name}</Text>
                      <Text style={styles.modalRowSub}>
                        {item.code}
                        {item.region ? ` • ${item.region}` : ''}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={PaperTheme.accentColor} />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Location Picker Modal */}
      <Modal
        visible={showLocationModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLocationModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pilih Area / Lokasi</Text>
              <Pressable onPress={() => setShowLocationModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={PaperTheme.textSecondary} />
              </Pressable>
            </View>
            <TextInput
              style={styles.modalSearchInput}
              value={locationSearch}
              onChangeText={setLocationSearch}
              placeholder="Cari nama area, lantai, atau ruangan..."
              placeholderTextColor={PaperTheme.textMuted}
            />
            <FlatList
              data={filteredLocations}
              keyExtractor={(item) => String(item.locationId)}
              style={{ maxHeight: 360 }}
              ListEmptyComponent={
                <Text style={styles.modalEmptyText}>Lokasi tidak ditemukan.</Text>
              }
              renderItem={({ item }) => {
                const selected = selectedLocation?.locationId === item.locationId;
                return (
                  <Pressable
                    style={[styles.modalRow, selected && styles.modalRowActive]}
                    onPress={() => {
                      setSelectedLocation({
                        locationId: item.locationId,
                        name: item.name,
                        fullPath: item.fullPath,
                      });
                      setShowLocationModal(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalRowTitle}>{item.name}</Text>
                      <Text style={styles.modalRowSub}>
                        {item.locationType} • {item.fullPath}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={20} color={PaperTheme.accentColor} />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Asset Picker Modal */}
      <Modal
        visible={showAssetModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAssetModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pilih Aset Terdaftar</Text>
              <Pressable onPress={() => setShowAssetModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={PaperTheme.textSecondary} />
              </Pressable>
            </View>
            <TextInput
              style={styles.modalSearchInput}
              value={assetSearch}
              onChangeText={setAssetSearch}
              placeholder="Ketik kode aset atau deskripsi aset..."
              placeholderTextColor={PaperTheme.textMuted}
            />
            {isLoadingAssets ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={PaperTheme.accentColor} />
              </View>
            ) : (
              <FlatList
                data={assetOptions}
                keyExtractor={(item) => item.assetId}
                style={{ maxHeight: 360 }}
                ListEmptyComponent={
                  <Text style={styles.modalEmptyText}>Aset tidak ditemukan.</Text>
                }
                renderItem={({ item }) => {
                  const selected = selectedAsset?.assetId === item.assetId;
                  return (
                    <Pressable
                      style={[styles.modalRow, selected && styles.modalRowActive]}
                      onPress={() => {
                        setSelectedAsset(item);
                        setShowAssetModal(false);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.modalRowTitle}>{item.descs}</Text>
                        <Text style={styles.modalRowSub}>
                          {item.assetId}
                          {item.category ? ` • ${item.category}` : ''}
                          {item.location ? ` • ${item.location}` : ''}
                        </Text>
                      </View>
                      {selected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={PaperTheme.accentColor}
                        />
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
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
    paddingBottom: 28,
    gap: 14,
  },
  card: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    letterSpacing: 0.5,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 10,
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
    borderRadius: 8,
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
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    marginTop: 4,
  },
  pickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  pickerDisabled: {
    opacity: 0.55,
  },
  pickerText: {
    flex: 1,
    fontSize: 14,
    color: PaperTheme.textPrimary,
    fontWeight: '500',
  },
  pickerPlaceholder: {
    color: PaperTheme.textMuted,
    fontWeight: '400',
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  choicePillActive: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentColor,
  },
  choicePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  choicePillTextActive: {
    color: PaperTheme.accentColor,
    fontWeight: '700',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  priorityBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  textInput: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: PaperTheme.textPrimary,
  },
  textArea: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    padding: 12,
    minHeight: 96,
    textAlignVertical: 'top',
    fontSize: 14,
    color: PaperTheme.textPrimary,
  },
  footerBar: {
    backgroundColor: PaperTheme.topBarBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderColor,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 12,
    paddingVertical: 14,
  },
  submitBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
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
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  modalSearchInput: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: PaperTheme.textPrimary,
  },
  modalEmptyText: {
    fontSize: 13,
    color: PaperTheme.textMuted,
    textAlign: 'center',
    paddingVertical: 24,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderLight,
    borderRadius: 8,
  },
  modalRowActive: {
    backgroundColor: PaperTheme.accentLight,
  },
  modalRowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  modalRowSub: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    marginTop: 2,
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
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.warningLight,
    borderWidth: 1,
    borderColor: PaperTheme.warning,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  offlineBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  offlineBannerSub: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
});

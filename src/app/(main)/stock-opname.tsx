import { PaperTheme } from '@/constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermissions } from '@/hooks/use-permissions';
import {
  fetchSoHeaders,
  fetchSoItems,
  fetchSoLocations,
  formatDateDisplay,
  getSoSessionStatus,
  isSoSessionActive,
  saveSoItem,
  scanSoItem,
  SoDetailItem,
  SoHeader,
  SoLocation,
  UnauthorizedError,
} from '../../services/stockOpnameService';

type FilterStatus = 'all' | 'pending' | 'completed';

interface ConditionOption {
  label: string;
  shortLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
  border: string;
}

const CONDITION_OPTIONS: ConditionOption[] = [
  {
    label: 'Baik',
    shortLabel: 'Baik',
    icon: 'checkmark-circle-outline',
    color: PaperTheme.success,
    bg: PaperTheme.successLight,
    border: PaperTheme.success,
  },
  {
    label: 'Rusak Ringan',
    shortLabel: 'Rusak Ringan',
    icon: 'warning-outline',
    color: PaperTheme.warning,
    bg: PaperTheme.warningLight,
    border: PaperTheme.warningBorder,
  },
  {
    label: 'Rusak Berat',
    shortLabel: 'Rusak Berat',
    icon: 'alert-circle-outline',
    color: PaperTheme.danger,
    bg: PaperTheme.dangerLight,
    border: PaperTheme.danger,
  },
  {
    label: 'Hilang / Tidak Ditemukan',
    shortLabel: 'Hilang',
    icon: 'help-circle-outline',
    color: PaperTheme.textSecondary,
    bg: PaperTheme.borderColor,
    border: PaperTheme.textMuted,
  },
];

function getConditionVisual(kondisi?: string) {
  const val = (kondisi || '').toLowerCase();
  if (val.includes('baik')) {
    return { color: PaperTheme.success, bg: PaperTheme.successLight, border: PaperTheme.successBorder };
  }
  if (val.includes('ringan')) {
    return { color: PaperTheme.warning, bg: PaperTheme.warningLight, border: PaperTheme.warningBorder };
  }
  if (val.includes('berat') || val.includes('rusak')) {
    return { color: PaperTheme.danger, bg: PaperTheme.dangerLight, border: PaperTheme.dangerBorder };
  }
  if (val.includes('hilang')) {
    return { color: PaperTheme.textSecondary, bg: PaperTheme.borderColor, border: PaperTheme.paperBorder };
  }
  return { color: PaperTheme.textSecondary, bg: PaperTheme.inputBg, border: PaperTheme.paperBorder };
}

export default function StockOpnameScreen() {
  const insets = useSafeAreaInsets();
  const { can, canAny } = usePermissions();
  const canViewOpname = can(PERMISSIONS.STOCK_OPNAME_VIEW);
  const canWriteOpname = canAny([
    PERMISSIONS.STOCK_OPNAME_COUNT,
    PERMISSIONS.STOCK_OPNAME_SUBMIT,
    PERMISSIONS.STOCK_OPNAME_VERIFY,
  ]);

  // State Sesi & Lokasi
  const [headers, setHeaders] = useState<SoHeader[]>([]);
  const [selectedHeader, setSelectedHeader] = useState<SoHeader | null>(null);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [locations, setLocations] = useState<SoLocation[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<SoLocation | null>(null);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  // State Daftar Aset
  const [items, setItems] = useState<SoDetailItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');

  const handleUnauthorized = (message?: string) => {
    setIsScannerOpen(false);
    setIsVerifyModalOpen(false);
    setIsSessionModalOpen(false);
    setIsLocationModalOpen(false);
    Alert.alert('Sesi Habis', message || 'Sesi login telah berakhir. Silakan login kembali.');
    router.replace('/');
  };

  // State Kamera Scanner
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [isProcessingBarcode, setIsProcessingBarcode] = useState(false);

  // State Modal Verifikasi Aset
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [activeItem, setActiveItem] = useState<SoDetailItem | null>(null);
  const [inputQty, setInputQty] = useState('1');
  const [qtyError, setQtyError] = useState('');
  const [inputKondisi, setInputKondisi] = useState('Baik');
  const [inputCatatan, setInputCatatan] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // 1. Inisialisasi: Ambil daftar Transaksi Header (soH)
  const loadHeaders = async (preferredTxnId?: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const dataHeaders = await fetchSoHeaders();
      setHeaders(dataHeaders);

      if (dataHeaders.length > 0) {
        const activeHeaders = dataHeaders.filter(h => isSoSessionActive(h));

        let targetHeader: SoHeader | null = null;
        const targetTxn = preferredTxnId || selectedHeader?.txnId;
        if (targetTxn) {
          targetHeader = dataHeaders.find(h => h.txnId === targetTxn) || null;
        }
        if (!targetHeader && activeHeaders.length > 0) {
          targetHeader = activeHeaders[0];
        }
        if (!targetHeader) {
          targetHeader = dataHeaders[0];
        }

        if (targetHeader && isSoSessionActive(targetHeader)) {
          setSelectedHeader(targetHeader);
          const dataLocations = await fetchSoLocations(targetHeader.txnId);
          setLocations(dataLocations);
          if (dataLocations.length > 0) {
            const existingLoc = dataLocations.find(
              l => l.location === selectedLocation?.location
            );
            const targetLoc = existingLoc || dataLocations[0];
            setSelectedLocation(targetLoc);
            await loadItems(targetHeader.txnId, targetLoc.location);
          } else {
            setSelectedLocation(null);
            setItems([]);
          }
        } else {
          setSelectedHeader(targetHeader || dataHeaders[0]);
          setLocations([]);
          setItems([]);
        }
      } else {
        setSelectedHeader(null);
        setLocations([]);
        setItems([]);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized(err.message);
        return;
      }
      console.error('Error loadHeaders:', err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memuat data stock opname dari server. Periksa koneksi jaringan Anda.';
      setErrorMessage(msg);
      setHeaders([]);
      setSelectedHeader(null);
      setLocations([]);
      setSelectedLocation(null);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Handler Buka Modal Pemilihan Sesi (dengan auto-refresh data dari server)
  const openSessionModal = async () => {
    setIsSessionModalOpen(true);
    try {
      const dataHeaders = await fetchSoHeaders();
      setHeaders(dataHeaders);
      setErrorMessage(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized(err.message);
        return;
      }
      console.warn('Error refresh headers on modal open:', err);
    }
  };

  // Handler Ganti Sesi Opname (Header)
  const handleSelectSession = async (header: SoHeader) => {
    const status = getSoSessionStatus(header);
    if (!status.isActive) {
      const reason =
        status.status === 'upcoming'
          ? `Periode baru dimulai pada tanggal ${formatDateDisplay(header.startDate)}.`
          : `Periode telah berakhir pada tanggal ${formatDateDisplay(header.endDate)}.`;

      Alert.alert(
        'Sesi Tidak Aktif',
        `Sesi ${header.txnId} (${header.descs}) tidak dapat digunakan untuk input lapangan karena statusnya ${status.label}.\n\n${reason}`
      );
      return;
    }

    setSelectedHeader(header);
    setIsSessionModalOpen(false);
    setSearchQuery('');
    setFilterStatus('all');
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const dataLocations = await fetchSoLocations(header.txnId);
      setLocations(dataLocations);
      if (dataLocations.length > 0) {
        const firstL = dataLocations[0];
        setSelectedLocation(firstL);
        await loadItems(header.txnId, firstL.location, false, '', 'all');
      } else {
        setSelectedLocation(null);
        setItems([]);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized(err.message);
        return;
      }
      console.error('Error loading locations for session:', err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memuat daftar lokasi untuk sesi terpilih.';
      setErrorMessage(msg);
      setLocations([]);
      setSelectedLocation(null);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Ambil daftar Aset di Lokasi Terpilih (soD)
  const loadItems = async (
    txnId: string,
    location: string,
    isManualRefresh = false,
    overrideSearch?: string,
    overrideStatus?: FilterStatus
  ) => {
    if (isManualRefresh) setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const activeSearch = overrideSearch !== undefined ? overrideSearch : searchQuery;
      const activeStatus = overrideStatus !== undefined ? overrideStatus : filterStatus;
      const dataItems = await fetchSoItems(txnId, location, activeSearch, activeStatus);
      setItems(dataItems);

      const updatedLocations = await fetchSoLocations(txnId);
      setLocations(updatedLocations);
      const currentLoc = updatedLocations.find(l => l.location === location);
      if (currentLoc) setSelectedLocation(currentLoc);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized(err.message);
        return;
      }
      console.error('Error loadItems:', err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memuat daftar aset kertas kerja dari server.';
      setErrorMessage(msg);
      setItems([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  // Auto-refresh saat layar Stock Opname difokuskan / dibuka
  useFocusEffect(
    useCallback(() => {
      loadHeaders();
    }, [])
  );

  // Trigger ulang saat filter/search berubah
  useEffect(() => {
    if (selectedHeader && selectedLocation) {
      const timer = setTimeout(() => {
        loadItems(selectedHeader.txnId, selectedLocation.location);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [searchQuery, filterStatus]);

  // Handler Ganti Lokasi
  const handleSelectLocation = (loc: SoLocation) => {
    setSelectedLocation(loc);
    setIsLocationModalOpen(false);
    setSearchQuery('');
    setFilterStatus('all');
    if (selectedHeader) {
      setIsLoading(true);
      loadItems(selectedHeader.txnId, loc.location, false, '', 'all');
    }
  };

  // Handler Buka Scanner
  const handleOpenScanner = async () => {
    if (!selectedHeader || !isSoSessionActive(selectedHeader)) {
      Alert.alert(
        'Sesi Tidak Aktif',
        'Pilih sesi stock opname yang periodenya masih aktif untuk dapat memindai barcode aset.'
      );
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert(
          'Izin Kamera Dibutuhkan',
          'Harap berikan izin akses kamera untuk memindai barcode aset.'
        );
        return;
      }
    }
    setTorchEnabled(false);
    setIsProcessingBarcode(false);
    setIsScannerOpen(true);
  };

  // Handler Hasil Scan Barcode
  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (isProcessingBarcode) return;
    setIsProcessingBarcode(true);

    const scannedId = data.trim();
    if (!selectedHeader) {
      setIsProcessingBarcode(false);
      return;
    }

    try {
      const res = await scanSoItem(scannedId, selectedHeader.txnId);

      if (res.unauthorized) {
        setIsProcessingBarcode(false);
        handleUnauthorized(res.message);
        return;
      }

      if (res.success && res.data) {
        setIsScannerOpen(false);
        openVerifyModal(res.data);
      } else {
        Alert.alert('Barcode Tidak Dikenal', res.message || `Aset ${scannedId} tidak ditemukan.`, [
          { text: 'Lanjut Scan', onPress: () => setIsProcessingBarcode(false) },
        ]);
      }
    } catch (err) {
      Alert.alert('Error Scan', 'Terjadi kesalahan saat memproses barcode.');
      setIsProcessingBarcode(false);
    }
  };

  // Handler Buka Form Verifikasi
  const openVerifyModal = (item: SoDetailItem) => {
    setActiveItem(item);
    setInputQty(item.opnameQty > 0 ? String(item.opnameQty) : '1');
    setQtyError('');
    setInputKondisi(item.kondisi && item.kondisi.trim() !== '' ? item.kondisi : 'Baik');
    setInputCatatan(item.catatan || '');
    setIsVerifyModalOpen(true);
  };

  const handleQtyChange = (text: string) => {
    setInputQty(text);
    if (qtyError) {
      const parsed = parseFloat(text);
      if (!isNaN(parsed) && parsed >= 0) {
        setQtyError('');
      }
    }
  };

  // Handler Simpan Verifikasi Hasil Opname
  const handleSaveVerification = async () => {
    if (!activeItem || !selectedHeader) return;
    if (!isSoSessionActive(selectedHeader)) {
      Alert.alert('Gagal Simpan', 'Sesi stock opname ini sudah tidak aktif.');
      return;
    }

    const qtyNumber = parseFloat(inputQty);
    if (isNaN(qtyNumber) || qtyNumber < 0) {
      setQtyError('Masukkan kuantitas fisik berupa angka 0 atau lebih.');
      return;
    }

    setQtyError('');
    setIsSaving(true);
    try {
      const res = await saveSoItem({
        txnId: selectedHeader.txnId,
        assetId: activeItem.assetId,
        opnameQty: qtyNumber,
        kondisi: inputKondisi,
        catatan: inputCatatan,
        location: selectedLocation?.location || activeItem.location,
        kkNo: activeItem.kkNo,
      });

      if (res.unauthorized) {
        handleUnauthorized(res.message);
        return;
      }

      if (res.success) {
        setIsVerifyModalOpen(false);
        if (selectedLocation) {
          loadItems(selectedHeader.txnId, selectedLocation.location);
        }
      } else {
        Alert.alert('Gagal Simpan', res.message || 'Gagal memperbarui hasil opname.');
      }
    } catch (err) {
      Alert.alert('Error', 'Terjadi kesalahan saat menyimpan data opname.');
    } finally {
      setIsSaving(false);
    }
  };

  // Hitung Metrik Progres
  const sessionActive = selectedHeader ? isSoSessionActive(selectedHeader) : false;
  const sessionStatus = selectedHeader ? getSoSessionStatus(selectedHeader) : null;
  const totalInLoc = selectedLocation?.totalAssets ?? items.length;
  const completedInLoc =
    selectedLocation?.completedAssets ?? items.filter(i => i.opnameQty > 0).length;
  const pendingInLoc = Math.max(0, totalInLoc - completedInLoc);
  const progressPercent = totalInLoc > 0 ? Math.round((completedInLoc / totalInLoc) * 100) : 0;
  const isAllDone = totalInLoc > 0 && pendingInLoc === 0;

  // Render Kartu Aset
  const renderAssetCard = ({ item }: { item: SoDetailItem }) => {
    const isCompleted = item.opnameQty > 0;
    const condVisual = getConditionVisual(item.kondisi);

    return (
      <TouchableOpacity
        style={[styles.assetCard, isCompleted && styles.assetCardCompleted]}
        activeOpacity={0.72}
        onPress={() => openVerifyModal(item)}
        accessibilityRole="button"
        accessibilityLabel={`Aset ${item.assetId}, ${item.descs || 'Tanpa nama'}, status ${
          isCompleted ? 'sudah diverifikasi' : 'belum diverifikasi'
        }`}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.assetIdGroup}>
            <Ionicons
              name={isCompleted ? 'checkmark-circle' : 'ellipse-outline'}
              size={18}
              color={isCompleted ? PaperTheme.success : PaperTheme.textMuted}
            />
            <Text style={styles.assetIdText} numberOfLines={1}>
              {item.assetId}
            </Text>
          </View>

          <View
            style={[
              styles.statusPill,
              isCompleted ? styles.statusPillCompleted : styles.statusPillPending,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                isCompleted ? styles.statusPillTextCompleted : styles.statusPillTextPending,
              ]}
            >
              {isCompleted ? 'Terverifikasi' : 'Belum Scan'}
            </Text>
          </View>
        </View>

        <Text style={styles.assetNameText} numberOfLines={2}>
          {item.descs || 'Aset Tanpa Nama'}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaTag}>
            <Ionicons name="cube-outline" size={13} color={PaperTheme.accentColor} />
            <Text style={styles.metaTagPrimaryText} numberOfLines={1}>
              {item.category || 'Aset'}
            </Text>
          </View>
          <View style={styles.metaTagNeutral}>
            <Ionicons name="document-text-outline" size={13} color={PaperTheme.textMuted} />
            <Text style={styles.metaTagNeutralText} numberOfLines={1}>
              {item.kkNo || '-'}
            </Text>
          </View>
        </View>

        {isCompleted && (
          <View style={styles.resultStrip}>
            <View style={styles.resultStripRow}>
              <View style={styles.resultMetric}>
                <Text style={styles.resultLabel}>Qty Fisik</Text>
                <Text style={styles.resultValue}>{item.opnameQty}</Text>
              </View>

              <View
                style={[
                  styles.kondisiBadge,
                  {
                    backgroundColor: condVisual.bg,
                    borderColor: condVisual.border,
                  },
                ]}
              >
                <Text style={[styles.kondisiBadgeText, { color: condVisual.color }]}>
                  {item.kondisi || 'Baik'}
                </Text>
              </View>
            </View>

            {item.catatan ? (
              <View style={styles.noteRow}>
                <Ionicons name="chatbubble-ellipses-outline" size={13} color={PaperTheme.textMuted} />
                <Text style={styles.noteText} numberOfLines={2}>
                  {item.catatan}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </TouchableOpacity>
    );
  };

  // Header di dalam FlatList agar metrik & filter ikut scroll secara natural
  const renderListHeader = () => (
    <View style={styles.listHeaderWrap}>
      {/* Banner Peringatan jika Sesi Tidak Aktif */}
      {selectedHeader && !sessionActive && (
        <View style={styles.inactiveBanner}>
          <Ionicons name="alert-circle" size={18} color={PaperTheme.warning} />
          <View style={styles.inactiveBannerBody}>
            <Text style={styles.inactiveBannerTitle}>Sesi {sessionStatus?.label}</Text>
            <Text style={styles.inactiveBannerText}>
              Periode {formatDateDisplay(selectedHeader.startDate)} –{' '}
              {formatDateDisplay(selectedHeader.endDate)} tidak aktif untuk input.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.inactiveBannerBtn}
            onPress={openSessionModal}
            activeOpacity={0.75}
          >
            <Text style={styles.inactiveBannerBtnText}>Ganti</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Kartu Ringkasan Progres Lokasi */}
      {selectedHeader && sessionActive && (
        <View style={styles.progressCard}>
          <View style={styles.progressCardHeader}>
            <View style={styles.progressTitleWrap}>
              <Text style={styles.progressEyebrow}>PROGRES LOKASI</Text>
              <Text style={styles.progressLocationName} numberOfLines={1}>
                {selectedLocation?.location || 'Belum Ada Lokasi'}
              </Text>
            </View>
            <View style={styles.progressPercentBadge}>
              <Text
                style={[
                  styles.progressPercentText,
                  isAllDone && { color: PaperTheme.success },
                ]}
              >
                {progressPercent}%
              </Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, progressPercent)}%`,
                  backgroundColor: isAllDone ? PaperTheme.success : PaperTheme.accentColor,
                },
              ]}
            />
          </View>

          <View style={styles.metricRow}>
            <View style={styles.metricCell}>
              <Text style={styles.metricNumber}>{totalInLoc}</Text>
              <Text style={styles.metricLabel}>Total Aset</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricCell}>
              <Text style={[styles.metricNumber, { color: PaperTheme.success }]}>{completedInLoc}</Text>
              <Text style={styles.metricLabel}>Terverifikasi</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricCell}>
              <Text style={[styles.metricNumber, { color: pendingInLoc > 0 ? PaperTheme.warning : PaperTheme.textMuted }]}>
                {pendingInLoc}
              </Text>
              <Text style={styles.metricLabel}>Tersisa</Text>
            </View>
          </View>
        </View>
      )}

      {/* Pencarian & Segmented Control iOS */}
      <View style={styles.controlsSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={17} color={PaperTheme.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari ID Aset, nama, atau no. KK"
            placeholderTextColor={PaperTheme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            clearButtonMode="never"
            accessibilityLabel="Cari aset stock opname"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <Ionicons name="close-circle" size={18} color={PaperTheme.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.segmentedControl} accessibilityRole="tablist">
          {(
            [
              { key: 'all', label: 'Semua', count: totalInLoc },
              { key: 'pending', label: 'Belum', count: pendingInLoc },
              { key: 'completed', label: 'Selesai', count: completedInLoc },
            ] as const
          ).map(tab => {
            const active = filterStatus === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setFilterStatus(tab.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
                {selectedLocation ? (
                  <View style={[styles.segmentCountPill, active && styles.segmentCountPillActive]}>
                    <Text
                      style={[styles.segmentCountText, active && styles.segmentCountTextActive]}
                    >
                      {tab.count}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );

  if (!canViewOpname) {
    return (
      <View
        style={[
          styles.container,
          { alignItems: 'center', justifyContent: 'center', padding: 24 },
        ]}
      >
        <Ionicons name="lock-closed-outline" size={44} color={PaperTheme.textMuted} />
        <Text
          style={{
            marginTop: 12,
            fontSize: 16,
            fontWeight: '700',
            color: PaperTheme.textPrimary,
            textAlign: 'center',
          }}
        >
          Akses Dibatasi
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: 13,
            color: PaperTheme.textSecondary,
            textAlign: 'center',
            lineHeight: 19,
          }}
        >
          Akun Anda tidak memiliki izin untuk mengakses menu Stock Opname.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* 1. Compact Context Bar: Sesi Opname, Lokasi, dan Akses Report */}
      <View style={styles.contextHeader}>
        <View style={styles.contextTopRow}>
          <TouchableOpacity
            style={styles.sessionSelector}
            onPress={openSessionModal}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Pilih sesi stock opname"
          >
            <View style={styles.sessionTitleLine}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: sessionActive ? PaperTheme.success : PaperTheme.danger },
                ]}
              />
              <Text style={styles.sessionTitleText} numberOfLines={1}>
                {selectedHeader
                  ? `${selectedHeader.txnId} · ${selectedHeader.descs}`
                  : 'Pilih Sesi Opname'}
              </Text>
              <Ionicons name="chevron-down" size={15} color={PaperTheme.textSecondary} />
            </View>
            {selectedHeader ? (
              <Text style={styles.sessionPeriodText} numberOfLines={1}>
                {formatDateDisplay(selectedHeader.startDate)} –{' '}
                {formatDateDisplay(selectedHeader.endDate)}
              </Text>
            ) : (
              <Text style={styles.sessionPeriodText}>Ketuk untuk memilih sesi aktif</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.reportBtn}
            onPress={() =>
              router.push({
                pathname: '/report-kertas-kerja' as any,
                params: selectedHeader?.txnId ? { txnId: selectedHeader.txnId } : undefined,
              })
            }
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Buka laporan kertas kerja"
          >
            <Ionicons name="document-text-outline" size={16} color={PaperTheme.accentColor} />
            <Text style={styles.reportBtnText}>Report</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.contextBottomRow}>
          <TouchableOpacity
            style={[
              styles.locationChip,
              (!selectedHeader || locations.length === 0) && styles.locationChipDisabled,
            ]}
            onPress={() => {
              if (locations.length === 0) {
                Alert.alert(
                  'Pemberitahuan',
                  'Pilih sesi stock opname yang memiliki lokasi terlebih dahulu.'
                );
                return;
              }
              setIsLocationModalOpen(true);
            }}
            disabled={!selectedHeader || locations.length === 0}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Pilih lokasi opname, saat ini ${
              selectedLocation?.location || 'belum dipilih'
            }`}
          >
            <Ionicons name="location-sharp" size={14} color={PaperTheme.accentColor} />
            <Text style={styles.locationChipText} numberOfLines={1}>
              {selectedLocation?.location || 'Pilih Lokasi'}
            </Text>
            <Ionicons name="chevron-down" size={13} color={PaperTheme.accentColor} />
          </TouchableOpacity>

          {sessionStatus ? (
            <View
              style={[
                styles.headerStatusPill,
                sessionActive ? styles.headerStatusPillActive : styles.headerStatusPillInactive,
              ]}
            >
              <Text
                style={[
                  styles.headerStatusText,
                  { color: sessionActive ? PaperTheme.success : PaperTheme.danger },
                ]}
              >
                {sessionStatus.label}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* 2. Daftar Aset (Content-Driven Scroll) */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={PaperTheme.accentColor} />
          <Text style={styles.loadingText}>Memuat kertas kerja aset...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => `${item.txnId}_${item.assetId}_${item.rowId}`}
          renderItem={renderAssetCard}
          ListHeaderComponent={renderListHeader}
          contentContainerStyle={styles.listContainer}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={async () => {
                setIsRefreshing(true);
                await loadHeaders(selectedHeader?.txnId);
                setIsRefreshing(false);
              }}
              tintColor={PaperTheme.accentColor}
              colors={[PaperTheme.accentColor]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <Ionicons
                  name={
                    errorMessage
                      ? 'cloud-offline-outline'
                      : !selectedHeader || !sessionActive
                        ? 'calendar-outline'
                        : filterStatus === 'pending' && isAllDone
                          ? 'checkmark-done-outline'
                          : 'file-tray-outline'
                  }
                  size={28}
                  color={
                    errorMessage
                      ? PaperTheme.danger
                      : filterStatus === 'pending' && isAllDone
                        ? PaperTheme.success
                        : PaperTheme.textMuted
                  }
                />
              </View>
              <Text style={styles.emptyTitle}>
                {errorMessage
                  ? 'Gagal Memuat Data'
                  : !selectedHeader
                    ? 'Belum Ada Sesi Dipilih'
                    : !sessionActive
                      ? 'Sesi Opname Tidak Aktif'
                      : filterStatus === 'pending' && isAllDone && !searchQuery
                        ? 'Semua Aset Sudah Diverifikasi'
                        : 'Tidak Ada Aset Ditemukan'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {errorMessage
                  ? errorMessage
                  : !selectedHeader
                    ? 'Ketuk pemilih sesi di bagian atas untuk memulai stock opname.'
                    : !sessionActive
                      ? `Periode ${formatDateDisplay(selectedHeader.startDate)} s/d ${formatDateDisplay(
                          selectedHeader.endDate
                        )} berada di luar tanggal hari ini.`
                      : searchQuery
                        ? `Tidak ada aset yang cocok dengan "${searchQuery}".`
                        : filterStatus === 'pending' && isAllDone
                          ? `Seluruh ${totalInLoc} aset di lokasi ${selectedLocation?.location} telah selesai dipindai.`
                          : 'Belum ada data aset pada filter atau lokasi ini.'}
              </Text>

              {errorMessage ? (
                <TouchableOpacity
                  style={styles.emptyActionBtn}
                  onPress={() => loadHeaders(selectedHeader?.txnId)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="refresh" size={16} color={PaperTheme.onAccent} />
                  <Text style={styles.emptyActionBtnText}>Coba Lagi</Text>
                </TouchableOpacity>
              ) : (!selectedHeader || !sessionActive) && (
                <TouchableOpacity
                  style={styles.emptyActionBtn}
                  onPress={openSessionModal}
                  activeOpacity={0.8}
                >
                  <Ionicons name="swap-horizontal" size={16} color={PaperTheme.onAccent} />
                  <Text style={styles.emptyActionBtnText}>Pilih Sesi Lain</Text>
                </TouchableOpacity>
              )}

              {!errorMessage && searchQuery.length > 0 && sessionActive && (
                <TouchableOpacity
                  style={styles.emptySecondaryBtn}
                  onPress={() => setSearchQuery('')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.emptySecondaryBtnText}>Hapus Pencarian</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}

      {/* 3. Thumb-Zone Primary Action: Floating Scan Barcode CTA */}
      <View style={styles.floatingCtaWrap} pointerEvents="box-none">
        <TouchableOpacity
          style={[styles.scanFloatingBtn, !sessionActive && styles.scanFloatingBtnDisabled]}
          activeOpacity={0.85}
          onPress={handleOpenScanner}
          accessibilityRole="button"
          accessibilityLabel="Pindai barcode aset dengan kamera"
        >
          <Ionicons name="barcode-outline" size={22} color={PaperTheme.onAccent} />
          <Text style={styles.scanFloatingBtnText}>Pindai Barcode</Text>
          <Ionicons name="scan-outline" size={18} color={PaperTheme.onAccent} />
        </TouchableOpacity>
      </View>

      {/* SHEET 0: PEMILIHAN SESI STOCK OPNAME (soH) */}
      <Modal
        visible={isSessionModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsSessionModalOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsSessionModalOpen(false)}
          />
          <View
            style={[
              styles.sheetContainer,
              { maxHeight: '82%', paddingBottom: Math.max(insets.bottom + 16, 24) },
            ]}
          >
            <View style={styles.sheetGrabber} />
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderTextWrap}>
                <Text style={styles.sheetTitle}>Pilih Sesi Stock Opname</Text>
                <Text style={styles.sheetSubtitle}>
                  Sesi aktif dapat digunakan untuk pemindaian lapangan.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsSessionModalOpen(false)}
                style={styles.sheetCloseBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Tutup pilihan sesi"
              >
                <Ionicons name="close" size={20} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={headers}
              keyExtractor={item => item.txnId}
              contentContainerStyle={styles.sheetListContent}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const isSelected = selectedHeader?.txnId === item.txnId;
                const status = getSoSessionStatus(item);
                const isActive = status.isActive;

                return (
                  <TouchableOpacity
                    style={[
                      styles.sessionOptionCard,
                      isSelected && styles.sessionOptionCardSelected,
                      !isActive && styles.sessionOptionCardInactive,
                    ]}
                    onPress={() => handleSelectSession(item)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.sessionOptionTop}>
                      <View style={styles.sessionTxnPill}>
                        <Text style={styles.sessionTxnPillText}>{item.txnId}</Text>
                      </View>

                      <View
                        style={[
                          styles.statusTag,
                          isActive ? styles.statusTagActive : styles.statusTagInactive,
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDotSmall,
                            { backgroundColor: isActive ? PaperTheme.success : PaperTheme.danger },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusTagText,
                            { color: isActive ? PaperTheme.success : PaperTheme.danger },
                          ]}
                        >
                          {status.label}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.sessionOptionTitle} numberOfLines={2}>
                      {item.descs || 'Tanpa Keterangan'}
                    </Text>

                    <View style={styles.sessionDateRow}>
                      <Ionicons name="calendar-outline" size={13} color={PaperTheme.textMuted} />
                      <Text style={styles.sessionDateText}>
                        {formatDateDisplay(item.startDate)} – {formatDateDisplay(item.endDate)}
                      </Text>
                    </View>

                    {(item.region || item.businessUnit || item.totalAssets > 0) && (
                      <View style={styles.sessionMetaChips}>
                        {item.region ? (
                          <View style={styles.sessionSubChip}>
                            <Text style={styles.sessionSubChipText}>{item.region}</Text>
                          </View>
                        ) : null}
                        {item.businessUnit ? (
                          <View style={styles.sessionSubChip}>
                            <Text style={styles.sessionSubChipText}>{item.businessUnit}</Text>
                          </View>
                        ) : null}
                        {item.totalAssets > 0 ? (
                          <View style={styles.sessionSubChip}>
                            <Text style={styles.sessionSubChipText}>
                              {item.completedAssets}/{item.totalAssets} aset
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    )}

                    {isSelected && (
                      <View style={styles.sessionSelectedFooter}>
                        <Ionicons name="checkmark-circle" size={16} color={PaperTheme.accentColor} />
                        <Text style={styles.sessionSelectedText}>Sedang Digunakan</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.sheetEmpty}>
                  <Ionicons name="file-tray-outline" size={32} color={PaperTheme.textMuted} />
                  <Text style={styles.sheetEmptyText}>
                    Tidak ada sesi stock opname yang tersedia.
                  </Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      {/* SHEET 1: PEMILIHAN LOKASI */}
      <Modal
        visible={isLocationModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsLocationModalOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsLocationModalOpen(false)}
          />
          <View
            style={[
              styles.sheetContainer,
              { maxHeight: '75%', paddingBottom: Math.max(insets.bottom + 16, 24) },
            ]}
          >
            <View style={styles.sheetGrabber} />
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderTextWrap}>
                <Text style={styles.sheetTitle}>Pilih Lokasi Opname</Text>
                <Text style={styles.sheetSubtitle}>
                  Pilih area fisik yang sedang Anda periksa.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setIsLocationModalOpen(false)}
                style={styles.sheetCloseBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Tutup pilihan lokasi"
              >
                <Ionicons name="close" size={20} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.sheetListContent}
              showsVerticalScrollIndicator={false}
            >
              {locations.map(loc => {
                const isSelected = selectedLocation?.location === loc.location;
                const locPct =
                  loc.totalAssets > 0
                    ? Math.round((loc.completedAssets / loc.totalAssets) * 100)
                    : 0;

                return (
                  <TouchableOpacity
                    key={loc.location}
                    style={[styles.locOptionCard, isSelected && styles.locOptionCardSelected]}
                    onPress={() => handleSelectLocation(loc)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.locIconWrap,
                        isSelected && { backgroundColor: PaperTheme.accentLight, borderColor: PaperTheme.accentBorder },
                      ]}
                    >
                      <Ionicons
                        name="business-outline"
                        size={19}
                        color={isSelected ? PaperTheme.accentColor : PaperTheme.textSecondary}
                      />
                    </View>

                    <View style={styles.locOptionBody}>
                      <View style={styles.locOptionTitleRow}>
                        <Text
                          style={[styles.locOptionTitle, isSelected && { color: PaperTheme.accentColor }]}
                          numberOfLines={1}
                        >
                          {loc.location}
                        </Text>
                        <Text style={styles.locOptionPct}>{locPct}%</Text>
                      </View>
                      <Text style={styles.locOptionSub}>
                        {loc.completedAssets} dari {loc.totalAssets} aset terverifikasi
                      </Text>
                      <View style={styles.locMiniTrack}>
                        <View
                          style={[
                            styles.locMiniFill,
                            {
                              width: `${Math.min(100, locPct)}%`,
                              backgroundColor: locPct >= 100 ? PaperTheme.success : PaperTheme.accentColor,
                            },
                          ]}
                        />
                      </View>
                    </View>

                    {isSelected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={PaperTheme.accentColor}
                        style={{ marginLeft: 10 }}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: KAMERA SCANNER BARCODE */}
      <Modal
        visible={isScannerOpen}
        animationType="slide"
        onRequestClose={() => setIsScannerOpen(false)}
      >
        <View style={styles.scannerFullscreen}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchEnabled}
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e'],
            }}
            onBarcodeScanned={isProcessingBarcode ? undefined : handleBarcodeScanned}
          />

          <View
            style={[
              styles.viewfinderOverlay,
              {
                paddingTop: Math.max(insets.top + 12, 24),
                paddingBottom: Math.max(insets.bottom + 20, 28),
              },
            ]}
          >
            <View style={styles.scannerTopBar}>
              <TouchableOpacity
                style={styles.scannerIconBtn}
                onPress={() => setIsScannerOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Tutup pemindai barcode"
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>

              <View style={styles.scannerTitleWrap}>
                <Text style={styles.scannerTitleText}>Pindai Barcode</Text>
                {selectedLocation?.location ? (
                  <Text style={styles.scannerSubtitleText} numberOfLines={1}>
                    {selectedLocation.location}
                  </Text>
                ) : null}
              </View>

              <TouchableOpacity
                style={[styles.scannerIconBtn, torchEnabled && styles.scannerTorchActive]}
                onPress={() => setTorchEnabled(prev => !prev)}
                accessibilityRole="button"
                accessibilityLabel={torchEnabled ? 'Matikan lampu kilat' : 'Nyalakan lampu kilat'}
              >
                <Ionicons
                  name={torchEnabled ? 'flash' : 'flash-off'}
                  size={21}
                  color="#FFFFFF"
                />
              </TouchableOpacity>
            </View>

            <View style={styles.targetFrame}>
              <View style={[styles.cornerTL, styles.corner]} />
              <View style={[styles.cornerTR, styles.corner]} />
              <View style={[styles.cornerBL, styles.corner]} />
              <View style={[styles.cornerBR, styles.corner]} />

              {isProcessingBarcode && (
                <View style={styles.scanningIndicatorBox}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                  <Text style={styles.scanningText}>Memeriksa aset...</Text>
                </View>
              )}
            </View>

            <View style={styles.scannerBottomBanner}>
              <Ionicons name="scan-outline" size={18} color="#FFFFFF" />
              <Text style={styles.scannerBannerText}>
                Arahkan barcode atau QR code aset ke dalam kotak
              </Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* SHEET 3: VERIFIKASI HASIL OPNAME (KEYBOARD-SAFE) */}
      <Modal
        visible={isVerifyModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isSaving) setIsVerifyModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            style={[
              styles.sheetContainer,
              { maxHeight: '90%', paddingBottom: Math.max(insets.bottom + 16, 24) },
            ]}
          >
            <View style={styles.sheetGrabber} />
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderTextWrap}>
                <Text style={styles.verifyKkLabel}>
                  KERTAS KERJA · {activeItem?.kkNo || '-'}
                </Text>
                <Text style={styles.verifyAssetId} numberOfLines={1}>
                  {activeItem?.assetId}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (!isSaving) setIsVerifyModalOpen(false);
                }}
                style={styles.sheetCloseBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Tutup form verifikasi"
              >
                <Ionicons name="close" size={20} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.verifyScrollContent}
            >
              {/* Ringkasan Info Aset */}
              <View style={styles.verifySummaryBox}>
                <Text style={styles.verifyAssetName} numberOfLines={2}>
                  {activeItem?.descs || 'Aset Tanpa Deskripsi'}
                </Text>
                <View style={styles.verifyMetaRow}>
                  <View style={styles.verifyMetaItem}>
                    <Ionicons name="location-outline" size={14} color={PaperTheme.textSecondary} />
                    <Text style={styles.verifyMetaText} numberOfLines={1}>
                      {activeItem?.location || '-'}
                    </Text>
                  </View>
                  <View style={styles.verifyMetaItem}>
                    <Ionicons name="cube-outline" size={14} color={PaperTheme.textSecondary} />
                    <Text style={styles.verifyMetaText} numberOfLines={1}>
                      {activeItem?.category || '-'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Form Kuantitas Fisik */}
              <Text style={styles.fieldLabel}>Kuantitas Fisik (Qty)</Text>
              <View style={styles.qtyStepperRow}>
                <TouchableOpacity
                  style={styles.qtyStepBtn}
                  onPress={() => {
                    const val = Math.max(0, (parseFloat(inputQty) || 0) - 1);
                    handleQtyChange(String(val));
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Kurangi kuantitas"
                >
                  <Ionicons name="remove" size={22} color={PaperTheme.textPrimary} />
                </TouchableOpacity>

                <TextInput
                  style={[styles.qtyInput, qtyError ? styles.inputErrorBorder : null]}
                  keyboardType="decimal-pad"
                  value={inputQty}
                  onChangeText={handleQtyChange}
                  selectTextOnFocus
                  accessibilityLabel="Kuantitas fisik"
                />

                <TouchableOpacity
                  style={styles.qtyStepBtn}
                  onPress={() => {
                    const val = (parseFloat(inputQty) || 0) + 1;
                    handleQtyChange(String(val));
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Tambah kuantitas"
                >
                  <Ionicons name="add" size={22} color={PaperTheme.textPrimary} />
                </TouchableOpacity>
              </View>
              {qtyError ? <Text style={styles.inlineErrorText}>{qtyError}</Text> : null}

              {/* Form Kondisi Fisik */}
              <Text style={styles.fieldLabel}>Kondisi Fisik Aset</Text>
              <View style={styles.conditionGrid}>
                {CONDITION_OPTIONS.map(cond => {
                  const isSelected = inputKondisi === cond.label;
                  return (
                    <TouchableOpacity
                      key={cond.label}
                      style={[
                        styles.condOptionBtn,
                        isSelected && {
                          backgroundColor: cond.bg,
                          borderColor: cond.border,
                        },
                      ]}
                      onPress={() => setInputKondisi(cond.label)}
                      activeOpacity={0.75}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Ionicons
                        name={isSelected ? 'checkmark-circle' : cond.icon}
                        size={17}
                        color={isSelected ? cond.color : PaperTheme.textMuted}
                      />
                      <Text
                        style={[
                          styles.condOptionText,
                          isSelected && { color: cond.color, fontWeight: '700' },
                        ]}
                        numberOfLines={1}
                      >
                        {cond.shortLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Form Catatan */}
              <Text style={styles.fieldLabel}>Catatan Pemeriksaan (Opsional)</Text>
              <TextInput
                style={styles.catatanInput}
                placeholder="Tambahkan keterangan temuan fisik..."
                placeholderTextColor={PaperTheme.textMuted}
                multiline
                numberOfLines={3}
                value={inputCatatan}
                onChangeText={setInputCatatan}
                textAlignVertical="top"
                accessibilityLabel="Catatan pemeriksaan"
              />

              {/* Tombol Simpan */}
              {canWriteOpname ? (
                <TouchableOpacity
                  style={[styles.saveOpnameBtn, isSaving && styles.saveOpnameBtnDisabled]}
                  onPress={handleSaveVerification}
                  disabled={isSaving}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Simpan hasil verifikasi opname"
                >
                  {isSaving ? (
                    <ActivityIndicator color={PaperTheme.onAccent} />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={20} color={PaperTheme.onAccent} />
                      <Text style={styles.saveOpnameBtnText}>Simpan Hasil Opname</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <Text
                  style={{
                    marginTop: 12,
                    fontSize: 12,
                    color: PaperTheme.textSecondary,
                    textAlign: 'center',
                  }}
                >
                  Mode lihat saja — akun Anda tidak memiliki izin untuk menyimpan hasil opname.
                </Text>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },

  /* 1. Context Header */
  contextHeader: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.paperBorder,
    gap: 10,
  },
  contextTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sessionSelector: {
    flex: 1,
    paddingVertical: 2,
  },
  sessionTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusDotSmall: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sessionTitleText: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    letterSpacing: -0.2,
  },
  sessionPeriodText: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    marginTop: 2,
    marginLeft: 14,
  },
  reportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
  },
  reportBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.accentColor,
  },
  contextBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    maxWidth: '72%',
  },
  locationChipDisabled: {
    opacity: 0.5,
  },
  locationChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    flexShrink: 1,
  },
  headerStatusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  headerStatusPillActive: {
    backgroundColor: PaperTheme.successLight,
  },
  headerStatusPillInactive: {
    backgroundColor: PaperTheme.dangerLight,
  },
  headerStatusText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  /* 2. List Header: Banner, Progress Card, Search & Segmented Control */
  listHeaderWrap: {
    gap: 12,
    marginBottom: 12,
  },
  inactiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.warningLight,
    borderWidth: 1,
    borderColor: PaperTheme.warningBorder,
    borderRadius: 14,
    padding: 12,
  },
  inactiveBannerBody: {
    flex: 1,
  },
  inactiveBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.warning,
  },
  inactiveBannerText: {
    fontSize: 12,
    color: PaperTheme.warning,
    marginTop: 2,
    lineHeight: 16,
  },
  inactiveBannerBtn: {
    backgroundColor: PaperTheme.warning,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  inactiveBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  progressCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  progressTitleWrap: {
    flex: 1,
  },
  progressEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    letterSpacing: 0.6,
  },
  progressLocationName: {
    fontSize: 17,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    marginTop: 2,
  },
  progressPercentBadge: {
    backgroundColor: PaperTheme.screenBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  progressPercentText: {
    fontSize: 17,
    fontWeight: '700',
    color: PaperTheme.accentColor,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 4,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.borderColor,
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricNumber: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    marginTop: 2,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: PaperTheme.paperBorder,
  },

  /* Search & iOS Segmented Control */
  controlsSection: {
    gap: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: PaperTheme.textPrimary,
    paddingVertical: 0,
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: 8,
    paddingHorizontal: 6,
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  segmentTextActive: {
    color: PaperTheme.textPrimary,
    fontWeight: '700',
  },
  segmentCountPill: {
    backgroundColor: 'rgba(101, 109, 118, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  segmentCountPillActive: {
    backgroundColor: PaperTheme.accentLight,
  },
  segmentCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  segmentCountTextActive: {
    color: PaperTheme.accentColor,
  },

  /* 3. Asset List & Cards */
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 96,
  },
  assetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  assetCardCompleted: {
    borderColor: PaperTheme.successBorder,
    backgroundColor: PaperTheme.zebraBg,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  assetIdGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assetIdText: {
    flexShrink: 1,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPillPending: {
    backgroundColor: PaperTheme.inputBg,
  },
  statusPillCompleted: {
    backgroundColor: PaperTheme.successLight,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusPillTextPending: {
    color: PaperTheme.textSecondary,
  },
  statusPillTextCompleted: {
    color: PaperTheme.success,
  },
  assetNameText: {
    fontSize: 15,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    lineHeight: 21,
    marginTop: 8,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: '60%',
  },
  metaTagPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.accentColor,
  },
  metaTagNeutral: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PaperTheme.paperBorder,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  metaTagNeutralText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  resultStrip: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.paperBorder,
    gap: 6,
  },
  resultStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  resultMetric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resultLabel: {
    fontSize: 12,
    color: PaperTheme.textMuted,
  },
  resultValue: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kondisiBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kondisiBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: PaperTheme.pillBg,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.textSecondary,
    lineHeight: 16,
  },

  /* Loading & Empty States */
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    color: PaperTheme.textMuted,
    fontSize: 14,
    marginTop: 12,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    marginTop: 4,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: PaperTheme.screenBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 14,
    textAlign: 'center',
  },
  emptySubtitle: {
    color: PaperTheme.textMuted,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  emptyActionBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentFill,
    paddingHorizontal: 18,
    height: 44,
    borderRadius: 10,
  },
  emptyActionBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 14,
    fontWeight: '700',
  },
  emptySecondaryBtn: {
    marginTop: 14,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
  },
  emptySecondaryBtnText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '700',
  },

  /* 4. Thumb-Zone Floating Scan Button */
  floatingCtaWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    alignItems: 'center',
  },
  scanFloatingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: PaperTheme.accentFill,
    height: 52,
    paddingHorizontal: 24,
    borderRadius: 26,
    width: '100%',
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  scanFloatingBtnDisabled: {
    backgroundColor: PaperTheme.inputBg,
    shadowOpacity: 0.1,
  },
  scanFloatingBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  /* 5. Shared iOS Bottom Sheet Chrome */
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(44, 45, 49, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetGrabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: PaperTheme.paperBorder,
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  sheetHeaderTextWrap: {
    flex: 1,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    letterSpacing: -0.2,
  },
  sheetSubtitle: {
    fontSize: 13,
    color: PaperTheme.textMuted,
    marginTop: 3,
    lineHeight: 18,
  },
  sheetCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PaperTheme.inputBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetListContent: {
    paddingBottom: 8,
    gap: 10,
  },
  sheetEmpty: {
    paddingVertical: 32,
    alignItems: 'center',
    gap: 8,
  },
  sheetEmptyText: {
    fontSize: 14,
    color: PaperTheme.textMuted,
    textAlign: 'center',
  },

  /* Session Sheet Cards */
  sessionOptionCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 14,
    padding: 14,
  },
  sessionOptionCardSelected: {
    borderColor: PaperTheme.accentColor,
    borderWidth: 1.5,
    backgroundColor: PaperTheme.accentLight,
  },
  sessionOptionCardInactive: {
    backgroundColor: PaperTheme.pillBg,
    opacity: 0.82,
  },
  sessionOptionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  sessionTxnPill: {
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sessionTxnPillText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusTagActive: {
    backgroundColor: PaperTheme.successLight,
  },
  statusTagInactive: {
    backgroundColor: PaperTheme.dangerLight,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sessionOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    lineHeight: 20,
  },
  sessionDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  sessionDateText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  sessionMetaChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  sessionSubChip: {
    backgroundColor: PaperTheme.borderColor,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sessionSubChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  sessionSelectedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PaperTheme.paperBorder,
  },
  sessionSelectedText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },

  /* Location Sheet Cards */
  locOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 14,
    padding: 14,
  },
  locOptionCardSelected: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentColor,
    borderWidth: 1.5,
  },
  locIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locOptionBody: {
    flex: 1,
    marginLeft: 12,
  },
  locOptionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locOptionTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  locOptionPct: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  locOptionSub: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    marginTop: 2,
  },
  locMiniTrack: {
    height: 5,
    backgroundColor: PaperTheme.borderColor,
    borderRadius: 3,
    marginTop: 8,
    overflow: 'hidden',
  },
  locMiniFill: {
    height: '100%',
    borderRadius: 3,
  },

  /* Camera Scanner */
  scannerFullscreen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  viewfinderOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'space-between',
  },
  scannerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  scannerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(44, 45, 49, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scannerTorchActive: {
    backgroundColor: PaperTheme.accentColor,
  },
  scannerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  scannerTitleText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  scannerSubtitleText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    marginTop: 2,
  },
  targetFrame: {
    alignSelf: 'center',
    width: 260,
    height: 260,
    justifyContent: 'center',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 12,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 12,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 12,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 12,
  },
  scanningIndicatorBox: {
    alignItems: 'center',
    backgroundColor: 'rgba(44, 45, 49, 0.85)',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 14,
  },
  scanningText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
  },
  scannerBottomBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(44, 45, 49, 0.8)',
    marginHorizontal: 24,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
  scannerBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    flexShrink: 1,
  },

  /* Verify Sheet Form */
  verifyScrollContent: {
    paddingBottom: 8,
  },
  verifyKkLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
    letterSpacing: 0.5,
  },
  verifyAssetId: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    marginTop: 2,
  },
  verifySummaryBox: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 12,
    padding: 12,
  },
  verifyAssetName: {
    fontSize: 15,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    lineHeight: 21,
  },
  verifyMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  verifyMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '48%',
  },
  verifyMetaText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    marginTop: 18,
    marginBottom: 8,
  },
  qtyStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  qtyStepBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyInput: {
    flex: 1,
    height: 48,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    color: PaperTheme.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  inputErrorBorder: {
    borderColor: PaperTheme.danger,
  },
  inlineErrorText: {
    fontSize: 12,
    color: PaperTheme.danger,
    marginTop: 6,
    fontWeight: '500',
  },
  conditionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  condOptionBtn: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    backgroundColor: PaperTheme.pillBg,
  },
  condOptionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  catatanInput: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: PaperTheme.textPrimary,
    fontSize: 14,
    minHeight: 80,
  },
  saveOpnameBtn: {
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 12,
    height: 50,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  saveOpnameBtnDisabled: {
    opacity: 0.65,
  },
  saveOpnameBtnText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
    fontWeight: '700',
  },
});

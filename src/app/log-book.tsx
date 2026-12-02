import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  Alert,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { API_BASE_URL } from '@/constants/api';

// Tipe data ringkasan / Header transaksi
interface LogBookHeader {
  rowId: string;
  assetId: string;
  descs: string;
  noTransaksi: string;
  tglTransaksi: string;
  hasilPemeriksaan: string;
  pic: string;
  nextMaintenance: string;
  status?: string;
}

// Tipe data rincian lengkap 1 transaksi
interface LogBookDetail {
  rowId: string;
  assetId: string;
  descs: string;
  noTransaksi: string;
  tglTransaksi: string;
  jadwalPerawatan: string;
  hasilPemeriksaan: string;
  logMasalah: string;
  perijinanSertifikasi: string;
  catatanTeknis: string;
  nextMaintenance: string;
  pic: string;
  status?: string;
}

// Normalisasi format tanggal apapun (DD/MM/YYYY atau DD-MM-YYYY) menjadi ISO YYYY-MM-DD untuk SQL Server
const normalizeDateToISO = (val: string): string => {
  const clean = val.trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (match) {
    const [, d, m, y] = match;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return clean;
};

export default function LogBookScreen() {
  const insets = useSafeAreaInsets();
  const { rowId, assetId, descs, filter: initialFilter } = useLocalSearchParams<{
    rowId: string;
    assetId?: string;
    descs?: string;
    filter?: string;
  }>();

  type DueFilter = 'all' | 'urgent' | 'upcoming';
  const [selectedFilter, setSelectedFilter] = useState<DueFilter>(
    initialFilter === 'urgent' ? 'urgent' : initialFilter === 'upcoming' ? 'upcoming' : 'all'
  );

  const isGlobalMode = !assetId && !rowId;

  // State daftar header transaksi
  const [headers, setHeaders] = useState<LogBookHeader[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // State Modal Detail Transaksi
  const [selectedDetail, setSelectedDetail] = useState<LogBookDetail | null>(null);
  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // State Modal Form Tambah / Edit Log Book
  const [isFormModalVisible, setIsFormModalVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingNoTransaksi, setEditingNoTransaksi] = useState<string>('');

  // Form input states
  const [formHasilPemeriksaan, setFormHasilPemeriksaan] = useState('');
  const [formNextMaintenance, setFormNextMaintenance] = useState('');
  const [formJadwalPerawatan, setFormJadwalPerawatan] = useState('');
  const [formLogMasalah, setFormLogMasalah] = useState('');
  const [formPerijinanSertifikasi, setFormPerijinanSertifikasi] = useState('');
  const [formCatatanTeknis, setFormCatatanTeknis] = useState('');
  const [formPic, setFormPic] = useState('');

  // State Modal Selesaikan / Solve Log Book (Solved & Closed)
  const [isSolveModalVisible, setIsSolveModalVisible] = useState(false);
  const [isSubmittingSolve, setIsSubmittingSolve] = useState(false);
  const [solveHasilPemeriksaan, setSolveHasilPemeriksaan] = useState('');
  const [solveCatatanTeknis, setSolveCatatanTeknis] = useState('');
  const [solvePic, setSolvePic] = useState('');
  const [solveNeedNextSchedule, setSolveNeedNextSchedule] = useState(false);
  const [solveNextMaintenance, setSolveNextMaintenance] = useState('');
  const [solveCloseRelated, setSolveCloseRelated] = useState(true);
  const [showSolveDatePicker, setShowSolveDatePicker] = useState(false);
  const [solvePickerDate, setSolvePickerDate] = useState(new Date());

  // State untuk komponen kalender (mirip TDateEdit Lazarus)
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerDate, setPickerDate] = useState(new Date());

  const handleDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (event.type === 'set' && selectedDate) {
      setPickerDate(selectedDate);
      const d = String(selectedDate.getDate()).padStart(2, '0');
      const m = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const y = selectedDate.getFullYear();
      setFormNextMaintenance(`${d}-${m}-${y}`);
    }
  };

  const applyDatePreset = (monthsToAdd: number) => {
    const target = new Date();
    target.setMonth(target.getMonth() + monthsToAdd);
    setPickerDate(target);
    const d = String(target.getDate()).padStart(2, '0');
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const y = target.getFullYear();
    setFormNextMaintenance(`${d}-${m}-${y}`);
  };

  const handleSolveDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    setShowSolveDatePicker(false);
    if (event.type === 'set' && selectedDate) {
      setSolvePickerDate(selectedDate);
      const d = String(selectedDate.getDate()).padStart(2, '0');
      const m = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const y = selectedDate.getFullYear();
      setSolveNextMaintenance(`${d}-${m}-${y}`);
    }
  };

  const applySolveDatePreset = (monthsToAdd: number) => {
    const target = new Date();
    target.setMonth(target.getMonth() + monthsToAdd);
    setSolvePickerDate(target);
    const d = String(target.getDate()).padStart(2, '0');
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const y = target.getFullYear();
    setSolveNextMaintenance(`${d}-${m}-${y}`);
  };

  // 1. Fetch seluruh daftar header transaksi logbook
  const fetchLogBookHeaders = async (showLoadingIndicator = true) => {
    if (showLoadingIndicator) setIsLoading(true);

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.');
        return;
      }

      const endpoint = isGlobalMode
        ? `${API_BASE_URL}/readlogbookrecent`
        : `${API_BASE_URL}/readlogbook`;

      const formData = new FormData();
      if (!isGlobalMode) {
        formData.append('assetId', assetId || '');
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!response.ok) {
        if (response.status === 401) {
          Alert.alert('Sesi Habis', 'Sesi login telah berakhir. Silakan login kembali.');
          await SecureStore.deleteItemAsync('user_token');
          router.replace('/');
          return;
        }
        throw new Error(`Server returned status ${response.status}`);
      }

      const rawText = await response.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Respon server bukan format JSON');
      }

      if (Array.isArray(data)) {
        // Filter agar rowId bernilai '0' tanpa nomor transaksi tidak dianggap sebagai transaksi valid
        const validHeaders = data.filter(
          (item: LogBookHeader) =>
            (Boolean(item.rowId) && item.rowId !== '0') ||
            Boolean(item.noTransaksi && item.noTransaksi.trim() !== '')
        );
        setHeaders(validHeaders);
      } else {
        setHeaders([]);
      }
    } catch (error) {
      Alert.alert('Pemberitahuan', 'Gagal memuat riwayat log book dari server. Silakan periksa jaringan Anda.');
      console.error(error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchLogBookHeaders();
  }, [assetId, rowId]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchLogBookHeaders(false);
  }, [assetId, rowId]);

  // Helper untuk menentukan status jatuh tempo pemeliharaan
  const getDueStatus = useCallback((dateStr: string) => {
    if (!dateStr || !dateStr.includes('-')) return { status: 'NORMAL', diffDays: 999 };
    const parts = dateStr.trim().split('-');
    if (parts.length !== 3) return { status: 'NORMAL', diffDays: 999 };
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    if (isNaN(d) || isNaN(m) || isNaN(y)) return { status: 'NORMAL', diffDays: 999 };
    const targetDate = new Date(y, m, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const diffTime = targetDate.getTime() - today.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return { status: 'OVERDUE', diffDays };
    if (diffDays === 0) return { status: 'TODAY', diffDays };
    if (diffDays <= 7) return { status: 'UPCOMING_7D', diffDays };
    return { status: 'NORMAL', diffDays };
  }, []);

  // Helper cek status closed
  const isItemClosed = useCallback((status?: string) => {
    const s = (status || '').toUpperCase();
    return s === 'CLOSED' || s === 'SOLVED' || s === 'SELESAI';
  }, []);

  const urgentCount = useMemo(() => {
    return headers.filter(h => {
      if (isItemClosed(h.status)) return false;
      const { status } = getDueStatus(h.nextMaintenance);
      return status === 'OVERDUE' || status === 'TODAY';
    }).length;
  }, [headers, getDueStatus, isItemClosed]);

  const upcomingCount = useMemo(() => {
    return headers.filter(h => {
      if (isItemClosed(h.status)) return false;
      const { status } = getDueStatus(h.nextMaintenance);
      return status === 'UPCOMING_7D';
    }).length;
  }, [headers, getDueStatus, isItemClosed]);

  const displayedHeaders = useMemo(() => {
    return headers.filter(h => {
      if (selectedFilter === 'all') return true;
      if (isItemClosed(h.status)) return false;
      const { status } = getDueStatus(h.nextMaintenance);
      if (selectedFilter === 'urgent') return status === 'OVERDUE' || status === 'TODAY';
      if (selectedFilter === 'upcoming') return status === 'UPCOMING_7D';
      return true;
    });
  }, [headers, selectedFilter, getDueStatus, isItemClosed]);

  // Transaksi terbuka lainnya yang terkait untuk aset yang sama
  const relatedOpenHeaders = useMemo(() => {
    if (!selectedDetail) return [];
    return headers.filter(
      h =>
        h.rowId !== selectedDetail.rowId &&
        h.assetId === selectedDetail.assetId &&
        !isItemClosed(h.status)
    );
  }, [selectedDetail, headers, isItemClosed]);

  // 2. Fetch detail lengkap saat user memilih kartu transaksi
  const handleSelectHeader = async (headerItem: LogBookHeader) => {
    setIsDetailModalVisible(true);
    setIsDetailLoading(true);

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.');
        setIsDetailLoading(false);
        return;
      }

      const formData = new FormData();
      formData.append('rowId', headerItem.rowId || '');

      const response = await fetch(`${API_BASE_URL}/readlogbookdetail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const rawText = await response.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }

      if (Array.isArray(data) && data.length > 0) {
        setSelectedDetail({
          ...data[0],
          status: data[0].status || headerItem.status || 'OPEN',
        });
      } else {
        // Fallback jika endpoint detail belum dideploy, tampilkan data yang sudah ada di header
        setSelectedDetail({
          rowId: headerItem.rowId,
          assetId: headerItem.assetId,
          descs: headerItem.descs,
          noTransaksi: headerItem.noTransaksi,
          tglTransaksi: headerItem.tglTransaksi,
          jadwalPerawatan: '-',
          hasilPemeriksaan: headerItem.hasilPemeriksaan,
          logMasalah: '-',
          perijinanSertifikasi: '-',
          catatanTeknis: '-',
          nextMaintenance: headerItem.nextMaintenance,
          pic: headerItem.pic,
          status: headerItem.status || 'OPEN',
        });
      }
    } catch (error) {
      console.error('Gagal mengambil detail:', error);
      // Tetap tampilkan data dasar dari header agar tidak stuck
      setSelectedDetail({
        rowId: headerItem.rowId,
        assetId: headerItem.assetId,
        descs: headerItem.descs,
        noTransaksi: headerItem.noTransaksi,
        tglTransaksi: headerItem.tglTransaksi,
        jadwalPerawatan: '-',
        hasilPemeriksaan: headerItem.hasilPemeriksaan,
        logMasalah: '-',
        perijinanSertifikasi: '-',
        catatanTeknis: '-',
        nextMaintenance: headerItem.nextMaintenance,
        pic: headerItem.pic,
        status: headerItem.status || 'OPEN',
      });
    } finally {
      setIsDetailLoading(false);
    }
  };

  // Helper buka modal catat baru
  const openNewFormModal = () => {
    setEditingRowId(null);
    setEditingNoTransaksi('');
    setFormHasilPemeriksaan('');
    setFormNextMaintenance('');
    setFormJadwalPerawatan('');
    setFormLogMasalah('');
    setFormPerijinanSertifikasi('');
    setFormCatatanTeknis('');
    setFormPic('');
    setIsFormModalVisible(true);
  };

  // Helper buka modal edit transaksi yang ada
  const openEditModal = (detail: LogBookDetail) => {
    setEditingRowId(detail.rowId);
    setEditingNoTransaksi(detail.noTransaksi || '');
    setFormHasilPemeriksaan(detail.hasilPemeriksaan || '');
    setFormNextMaintenance(detail.nextMaintenance || '');
    setFormJadwalPerawatan(detail.jadwalPerawatan && detail.jadwalPerawatan !== '-' ? detail.jadwalPerawatan : '');
    setFormLogMasalah(detail.logMasalah && detail.logMasalah !== '-' ? detail.logMasalah : '');
    setFormPerijinanSertifikasi(detail.perijinanSertifikasi && detail.perijinanSertifikasi !== '-' ? detail.perijinanSertifikasi : '');
    setFormCatatanTeknis(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setFormPic(detail.pic && detail.pic !== 'Umum' ? detail.pic : '');

    setIsDetailModalVisible(false);
    setIsFormModalVisible(true);
  };

  // 3. Simpan transaksi logbook (Baru / Edit) ke server
  const handleSaveLogBook = async () => {
    if (!formHasilPemeriksaan.trim()) {
      Alert.alert('Perhatian', 'Hasil Pemeriksaan wajib diisi!');
      return;
    }

    setIsSaving(true);

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.');
        setIsSaving(false);
        return;
      }

      const currentAssetId = assetId || (headers.length > 0 ? headers[0].assetId : (selectedDetail?.assetId ?? ''));
      const currentDescs = descs || (headers.length > 0 ? headers[0].descs : (selectedDetail?.descs ?? ''));
      const currentRowId = editingRowId || '0';

      const normalizedNextMaintenance = normalizeDateToISO(formNextMaintenance);

      const formData = new FormData();
      formData.append('assetId', currentAssetId);
      formData.append('descs', currentDescs);
      formData.append('jadwalPerawatan', formJadwalPerawatan);
      formData.append('hasilPemeriksaan', formHasilPemeriksaan);
      formData.append('logMasalah', formLogMasalah);
      formData.append('perijinanSertifikasi', formPerijinanSertifikasi);
      formData.append('catatanTeknis', formCatatanTeknis);
      formData.append('nextMaintenance', normalizedNextMaintenance);
      formData.append('pic', formPic);
      formData.append('rowId', currentRowId);
      if (editingNoTransaksi) {
        formData.append('noTransaksi', editingNoTransaksi);
      }

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const rawText = await response.text();
      let result: any = null;
      try {
        result = JSON.parse(rawText);
      } catch {
        result = null;
      }

      if (!response.ok) {
        if (response.status === 401) {
          Alert.alert('Sesi Habis', 'Sesi login telah berakhir. Silakan login kembali.');
          await SecureStore.deleteItemAsync('user_token');
          router.replace('/');
          return;
        }
        const serverError = (Array.isArray(result) ? result[0]?.message : result?.message) || `Server returned status ${response.status}`;
        throw new Error(serverError);
      }

      if (Array.isArray(result) && result.length > 0 && result[0].status === 'success') {
        Alert.alert(
          'Sukses',
          editingRowId
            ? 'Perubahan data logbook berhasil disimpan ke server'
            : (result[0].message || 'Data logbook baru berhasil disimpan ke server')
        );
        setIsFormModalVisible(false);
        setEditingRowId(null);
        setEditingNoTransaksi('');

        // Reset form fields
        setFormHasilPemeriksaan('');
        setFormNextMaintenance('');
        setFormJadwalPerawatan('');
        setFormLogMasalah('');
        setFormPerijinanSertifikasi('');
        setFormCatatanTeknis('');
        setFormPic('');

        // Refresh daftar header
        fetchLogBookHeaders(false);
      } else {
        const msg = (Array.isArray(result) ? result[0]?.message : result?.message) || 'Gagal menyimpan data logbook ke server.';
        Alert.alert('Gagal', msg);
      }
    } catch (error: any) {
      Alert.alert('Pemberitahuan', error?.message || 'Terjadi kesalahan saat menghubungi server.');
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  // Helper buka modal selesaikan pemeliharaan
  const openSolveModal = (detail: LogBookDetail) => {
    const baseText = detail.hasilPemeriksaan && !detail.hasilPemeriksaan.toLowerCase().includes('selesai')
      ? `Perbaikan selesai. ${detail.hasilPemeriksaan}`
      : (detail.hasilPemeriksaan || 'Pemeliharaan selesai, aset berfungsi normal.');
    setSolveHasilPemeriksaan(baseText);
    setSolveCatatanTeknis(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setSolvePic(detail.pic && detail.pic !== 'Umum' ? detail.pic : '');
    setSolveNeedNextSchedule(false);
    setSolveNextMaintenance('');
    setSolveCloseRelated(true);
    setIsSolveModalVisible(true);
  };

  // 4. Eksekusi simpan status selesai / closed
  const handleSolveLogBook = async () => {
    if (!solveHasilPemeriksaan.trim()) {
      Alert.alert('Perhatian', 'Hasil pemeriksaan / tindakan perbaikan wajib diisi!');
      return;
    }

    if (!selectedDetail) return;

    setIsSubmittingSolve(true);

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.');
        setIsSubmittingSolve(false);
        return;
      }

      const normalizedNext = solveNeedNextSchedule ? normalizeDateToISO(solveNextMaintenance) : '';

      const formData = new FormData();
      formData.append('assetId', selectedDetail.assetId);
      formData.append('descs', selectedDetail.descs || '');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', solveHasilPemeriksaan.trim());
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', solveCatatanTeknis.trim());
      formData.append('nextMaintenance', normalizedNext);
      formData.append('pic', solvePic.trim() || selectedDetail.pic || 'Umum');
      formData.append('rowId', selectedDetail.rowId);
      formData.append('noTransaksi', selectedDetail.noTransaksi);
      formData.append('status', 'CLOSED');

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const rawText = await response.text();
      let result: any = null;
      try {
        result = JSON.parse(rawText);
      } catch {
        result = null;
      }

      if (!response.ok) {
        const serverError =
          (Array.isArray(result) ? result[0]?.message : result?.message) ||
          `Server returned status ${response.status}`;
        throw new Error(serverError);
      }

      // Tutup juga transaksi terbuka lainnya untuk aset yang sama jika user mencentang
      if (solveCloseRelated && relatedOpenHeaders.length > 0) {
        for (const rel of relatedOpenHeaders) {
          try {
            const relFormData = new FormData();
            relFormData.append('assetId', rel.assetId);
            relFormData.append('descs', rel.descs || '');
            relFormData.append('hasilPemeriksaan', solveHasilPemeriksaan.trim());
            relFormData.append('catatanTeknis', solveCatatanTeknis.trim());
            relFormData.append('nextMaintenance', normalizedNext);
            relFormData.append('pic', solvePic.trim() || rel.pic || 'Umum');
            relFormData.append('rowId', rel.rowId);
            relFormData.append('noTransaksi', rel.noTransaksi);
            relFormData.append('status', 'CLOSED');

            await fetch(`${API_BASE_URL}/savelogbook`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: relFormData,
            });
          } catch (e) {
            console.log('Error closing related logbook:', rel.rowId, e);
          }
        }
      }

      const closedCount = 1 + (solveCloseRelated ? relatedOpenHeaders.length : 0);
      Alert.alert(
        'Pemeliharaan Selesai',
        `Transaksi ${selectedDetail.noTransaksi || '#' + selectedDetail.rowId} ${
          closedCount > 1 ? `dan ${closedCount - 1} transaksi terkait lainnya ` : ''
        }berhasil ditandai SELESAI (CLOSED).\n\nPeringatan di Beranda telah dinonaktifkan.`
      );

      setIsSolveModalVisible(false);
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchLogBookHeaders(false);
    } catch (error: any) {
      Alert.alert('Gagal', error?.message || 'Terjadi kesalahan saat menyimpan status selesai.');
      console.error(error);
    } finally {
      setIsSubmittingSolve(false);
    }
  };

  // Helper buka kembali (re-open) transaksi yang sudah closed
  const handleReopenLogBook = (item: LogBookDetail) => {
    Alert.alert(
      'Buka Kembali Transaksi?',
      `Apakah Anda yakin ingin membuka kembali status transaksi ${item.noTransaksi || '#' + item.rowId} menjadi OPEN?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Ya, Buka Kembali',
          onPress: async () => {
            try {
              const token = await SecureStore.getItemAsync('user_token');
              if (!token) return;
              const formData = new FormData();
              formData.append('assetId', item.assetId);
              formData.append('descs', item.descs || '');
              formData.append('hasilPemeriksaan', item.hasilPemeriksaan);
              formData.append('jadwalPerawatan', item.jadwalPerawatan || '');
              formData.append('logMasalah', item.logMasalah || '');
              formData.append('perijinanSertifikasi', item.perijinanSertifikasi || '');
              formData.append('catatanTeknis', item.catatanTeknis || '');
              formData.append('nextMaintenance', normalizeDateToISO(item.nextMaintenance || ''));
              formData.append('pic', item.pic || '');
              formData.append('rowId', item.rowId);
              formData.append('noTransaksi', item.noTransaksi);
              formData.append('status', 'OPEN');

              const response = await fetch(`${API_BASE_URL}/savelogbook`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
              });

              if (!response.ok) {
                throw new Error(`Server returned status ${response.status}`);
              }

              Alert.alert('Sukses', 'Status transaksi telah dibuka kembali (OPEN).');
              setIsDetailModalVisible(false);
              fetchLogBookHeaders(false);
            } catch (err: any) {
              Alert.alert('Gagal', err?.message || 'Gagal membuka kembali.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.screen}>
      {/* Header Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
        <TouchableOpacity
          style={styles.backIconButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color="#1F2328" />
        </TouchableOpacity>
        <View style={styles.titleContainer}>
          <Text style={styles.screenTitle}>Log Book Aset</Text>
          <Text style={styles.screenSubtitle}>
            {assetId ? assetId : (rowId ? `ID #${rowId}` : '100 Riwayat Transaksi Terkini')}
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Tombol Aksi Catat Transaksi Baru (Disembunyikan jika mode Aksi Cepat / Global) */}
      {!isGlobalMode && (
        <View style={styles.actionBanner}>
          <TouchableOpacity
            style={styles.addLogButton}
            onPress={openNewFormModal}
            activeOpacity={0.8}
          >
            <Ionicons name="add-circle" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.addLogButtonText}>+ CATAT LOG BOOK BARU</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Konten Utama: Daftar Kartu Header Transaksi */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#0969DA" />
          <Text style={styles.loadingText}>Memuat riwayat transaksi...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 20, 40) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor="#0969DA"
              colors={['#0969DA']}
            />
          }
        >
          {headers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="documents-outline" size={60} color="#8C959F" />
              <Text style={styles.emptyTitle}>Belum Ada Riwayat Transaksi</Text>
              <Text style={styles.emptySubtitle}>
                {isGlobalMode
                  ? 'Belum ada transaksi log book yang tercatat pada sistem.'
                  : `Aset ${assetId || `#${rowId}`} belum memiliki transaksi log book tercatat.`}
              </Text>
              {!isGlobalMode && (
                <TouchableOpacity
                  style={[styles.addLogButton, { marginTop: 20, width: '100%' }]}
                  onPress={openNewFormModal}
                  activeOpacity={0.8}
                >
                  <Ionicons name="add-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.addLogButtonText}>CATAT TRANSAKSI PERTAMA</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <>
              <Text style={styles.sectionHeaderTitle}>
                {isGlobalMode ? `100 TRANSAKSI TERBARU (${headers.length})` : `RIWAYAT TRANSAKSI (${headers.length})`}
              </Text>

              {/* Filter Chips Lapis 2 Safety Net */}
              <View style={styles.filterChipsRow}>
                <TouchableOpacity
                  style={[styles.filterChip, selectedFilter === 'all' && styles.filterChipActive]}
                  onPress={() => setSelectedFilter('all')}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.filterChipText, selectedFilter === 'all' && styles.filterChipTextActive]}>
                    Semua ({headers.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.filterChip,
                    selectedFilter === 'urgent' && styles.filterChipActiveDanger,
                    urgentCount > 0 && selectedFilter !== 'urgent' && styles.filterChipOutlineDanger,
                  ]}
                  onPress={() => setSelectedFilter('urgent')}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      urgentCount > 0 && { color: '#CF222E' },
                      selectedFilter === 'urgent' && styles.filterChipTextActiveDanger,
                    ]}
                  >
                    Butuh Servis ({urgentCount})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.filterChip,
                    selectedFilter === 'upcoming' && styles.filterChipActiveWarning,
                    upcomingCount > 0 && selectedFilter !== 'upcoming' && styles.filterChipOutlineWarning,
                  ]}
                  onPress={() => setSelectedFilter('upcoming')}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      upcomingCount > 0 && { color: '#9A6700' },
                      selectedFilter === 'upcoming' && styles.filterChipTextActiveWarning,
                    ]}
                  >
                    7 Hari ({upcomingCount})
                  </Text>
                </TouchableOpacity>
              </View>

              {displayedHeaders.length === 0 ? (
                <View style={styles.emptyFilterBox}>
                  <Ionicons name="filter-outline" size={28} color="#8C959F" style={{ marginBottom: 8 }} />
                  <Text style={styles.emptyFilterText}>Tidak ada riwayat log book untuk filter ini.</Text>
                </View>
              ) : (
                displayedHeaders.map((item, index) => {
                  const { status: dueStatus, diffDays } = getDueStatus(item.nextMaintenance);
                  const isClosed = isItemClosed(item.status);
                  const isOverdue = !isClosed && dueStatus === 'OVERDUE';
                  const isToday = !isClosed && dueStatus === 'TODAY';
                  const isUpcoming = !isClosed && dueStatus === 'UPCOMING_7D';

                  return (
                    <TouchableOpacity
                      key={item.rowId ? `${item.rowId}-${index}` : index.toString()}
                      style={[
                        styles.headerCard,
                        isClosed && styles.headerCardClosed,
                        isOverdue && styles.headerCardOverdue,
                        isToday && styles.headerCardToday,
                      ]}
                      onPress={() => handleSelectHeader(item)}
                      activeOpacity={0.7}
                    >
                      {/* Baris Info Aset (Hanya muncul saat mode Aksi Cepat / Global) */}
                      {isGlobalMode && (item.assetId || item.descs) ? (
                        <View style={styles.assetInfoBadge}>
                          <Ionicons name="cube-outline" size={12} color="#0969DA" style={{ marginRight: 4 }} />
                          <Text style={styles.assetInfoText} numberOfLines={1}>
                            <Text style={styles.assetInfoBold}>{item.assetId || '-'}</Text>
                            {item.descs ? ` • ${item.descs}` : ''}
                          </Text>
                        </View>
                      ) : null}
                      {/* Baris Atas: Nomor Transaksi & Tanggal */}
                      <View style={styles.headerCardTop}>
                        <View style={styles.noTransBadge}>
                          <Ionicons name="receipt-outline" size={13} color="#0969DA" style={{ marginRight: 4 }} />
                          <Text style={styles.noTransText}>
                            {item.noTransaksi || `TRX #${item.rowId}`}
                          </Text>
                        </View>
                        <View style={styles.dateBadge}>
                          <Ionicons name="calendar-outline" size={12} color="#656D76" style={{ marginRight: 4 }} />
                          <Text style={styles.dateText}>{item.tglTransaksi || '-'}</Text>
                        </View>
                      </View>

                      {/* Baris Tengah: Hasil Pemeriksaan */}
                      <View style={styles.headerCardMiddle}>
                        <Ionicons
                          name={isClosed ? "checkmark-done-circle" : "checkmark-circle"}
                          size={18}
                          color={isClosed ? "#0E9F6E" : "#1A7F37"}
                          style={{ marginRight: 8 }}
                        />
                        <Text style={[styles.headerHasilText, isClosed && { color: '#03543F' }]} numberOfLines={2}>
                          {item.hasilPemeriksaan || 'Pemeriksaan rutin'}
                        </Text>
                      </View>

                      {/* Baris Bawah: PIC, Next Maintenance, dan Chevron */}
                      <View style={styles.headerCardBottom}>
                        <View style={styles.metaRow}>
                          <View style={styles.metaItem}>
                            <Ionicons name="person-outline" size={12} color="#656D76" style={{ marginRight: 4 }} />
                            <Text style={styles.metaText}>{item.pic || 'Umum'}</Text>
                          </View>
                          {isClosed ? (
                            <View style={[styles.dueBadgePill, styles.dueBadgePillSuccess]}>
                              <Ionicons name="checkmark-done-circle" size={11} color="#03543F" style={{ marginRight: 4 }} />
                              <Text style={styles.dueBadgePillTextSuccess}>Selesai (Closed)</Text>
                            </View>
                          ) : item.nextMaintenance ? (
                            <View
                              style={[
                                styles.dueBadgePill,
                                isOverdue || isToday
                                  ? styles.dueBadgePillDanger
                                  : isUpcoming
                                  ? styles.dueBadgePillWarning
                                  : null,
                              ]}
                            >
                              <Ionicons
                                name={isOverdue || isToday ? 'warning' : isUpcoming ? 'alarm-outline' : 'time-outline'}
                                size={11}
                                color={isOverdue || isToday ? '#CF222E' : isUpcoming ? '#9A6700' : '#656D76'}
                                style={{ marginRight: 4 }}
                              />
                              <Text
                                style={[
                                  styles.dueBadgePillText,
                                  isOverdue || isToday
                                    ? styles.dueBadgePillTextDanger
                                    : isUpcoming
                                    ? styles.dueBadgePillTextWarning
                                    : null,
                                ]}
                              >
                                {isOverdue
                                  ? `Lewat ${Math.abs(diffDays)}h (${item.nextMaintenance})`
                                  : isToday
                                  ? `Hari Ini (${item.nextMaintenance})`
                                  : isUpcoming
                                  ? `H-${diffDays} (${item.nextMaintenance})`
                                  : item.nextMaintenance}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <View style={styles.actionHint}>
                          <Text style={styles.actionHintText}>Lihat Detil</Text>
                          <Ionicons name="chevron-forward" size={14} color="#0969DA" />
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </>
          )}

          {/* Tombol Kembali ke Detail Aset */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <Text style={styles.backButtonText}>KEMBALI KE DETAIL ASET</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ========================================================================= */}
      {/* 1. MODAL DETAIL TRANSAKSI LOG BOOK (TAMPIL KETIKA HEADER DIKLIK)           */}
      {/* ========================================================================= */}
      <Modal
        visible={isDetailModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsDetailModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.detailModalContent, { paddingBottom: Math.max(insets.bottom + 15, 30) }]}>
            {/* Header Modal Detail */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Rincian Log Book</Text>
                <Text style={styles.modalSubtitle}>
                  {selectedDetail?.noTransaksi || `Transaksi #${selectedDetail?.rowId}`}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setIsDetailModalVisible(false)}
              >
                <Ionicons name="close" size={22} color="#1F2328" />
              </TouchableOpacity>
            </View>

            {isDetailLoading ? (
              <View style={[styles.centerContainer, { paddingVertical: 40 }]}>
                <ActivityIndicator size="large" color="#0969DA" />
                <Text style={styles.loadingText}>Mengambil rincian transaksi...</Text>
              </View>
            ) : selectedDetail ? (() => {
              const isDetailClosed = isItemClosed(selectedDetail.status);
              const { status: detailDueStatus, diffDays: detailDiffDays } = getDueStatus(selectedDetail.nextMaintenance);
              const isDetailOverdue = !isDetailClosed && (detailDueStatus === 'OVERDUE' || detailDueStatus === 'TODAY');

              return (
                <ScrollView style={styles.modalFormScroll} showsVerticalScrollIndicator={false}>
                  {/* Status Banner */}
                  {isDetailClosed ? (
                    <View style={styles.statusBannerSuccess}>
                      <Ionicons name="checkmark-done-circle" size={22} color="#1A7F37" />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={styles.statusBannerTitleSuccess}>STATUS: SELESAI (CLOSED)</Text>
                        <Text style={styles.statusBannerDescSuccess}>
                          Pemeliharaan ini telah diselesaikan dan tidak aktif di peringatan Beranda.
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={isDetailOverdue ? styles.statusBannerDanger : styles.statusBannerWarning}>
                      <Ionicons
                        name={isDetailOverdue ? "warning" : "time-outline"}
                        size={22}
                        color={isDetailOverdue ? "#CF222E" : "#9A6700"}
                      />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={isDetailOverdue ? styles.statusBannerTitleDanger : styles.statusBannerTitleWarning}>
                          {isDetailOverdue ? "STATUS: BUTUH SERVIS (JATUH TEMPO)" : "STATUS: TERJADWAL / OPEN"}
                        </Text>
                        <Text style={isDetailOverdue ? styles.statusBannerDescDanger : styles.statusBannerDescWarning}>
                          {isDetailOverdue
                            ? `Jadwal servis telah lewat ${Math.abs(detailDiffDays)} hari (${selectedDetail.nextMaintenance || '-'}). Selesaikan pemeliharaan untuk menghentikan peringatan Beranda.`
                            : `Jadwal pemeliharaan: ${selectedDetail.nextMaintenance || '-'}`}
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Ringkasan Header Transaksi */}
                  <View style={styles.detailMetaCard}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Nomor Transaksi:</Text>
                      <Text style={styles.detailValHighlight}>{selectedDetail.noTransaksi || '-'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Tanggal Transaksi:</Text>
                      <Text style={styles.detailVal}>{selectedDetail.tglTransaksi || '-'}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Petugas (PIC):</Text>
                      <Text style={styles.detailVal}>{selectedDetail.pic || '-'}</Text>
                    </View>
                  </View>

                  {/* Deskripsi Aset */}
                  {selectedDetail.descs ? (
                    <View style={styles.descSection}>
                      <Text style={styles.sectionLabel}>DESKRIPSI ASET</Text>
                      <Text style={styles.descText}>{selectedDetail.descs}</Text>
                    </View>
                  ) : null}

                  {/* Hasil Pemeriksaan */}
                  <View style={styles.section}>
                    <Text style={styles.sectionLabel}>HASIL PEMERIKSAAN</Text>
                    <View style={styles.statusBox}>
                      <Ionicons name="shield-checkmark" size={18} color="#1A7F37" style={{ marginRight: 8 }} />
                      <Text style={styles.statusText}>{selectedDetail.hasilPemeriksaan || 'Baik'}</Text>
                    </View>
                  </View>

                  {/* Informasi Teknis & Jadwal */}
                  <View style={styles.section}>
                    <Text style={styles.sectionLabel}>INFORMASI TEKNIS & PEMELIHARAAN</Text>
                    <View style={styles.rowInfo}>
                      <Text style={styles.fieldLabel}>Jadwal Perawatan</Text>
                      <Text style={styles.fieldValue}>{selectedDetail.jadwalPerawatan || '-'}</Text>
                    </View>
                    <View style={styles.rowInfo}>
                      <Text style={styles.fieldLabel}>Next Maintenance</Text>
                      <Text style={[styles.fieldValue, { color: '#0969DA', fontWeight: 'bold' }]}>
                        {selectedDetail.nextMaintenance || '-'}
                      </Text>
                    </View>
                    <View style={styles.rowInfo}>
                      <Text style={styles.fieldLabel}>Perijinan / Sertifikasi</Text>
                      <Text style={styles.fieldValue}>{selectedDetail.perijinanSertifikasi || '-'}</Text>
                    </View>
                    <View style={styles.infoBlock}>
                      <Text style={styles.subFieldLabel}>Log Masalah:</Text>
                      <Text style={styles.subFieldValue}>{selectedDetail.logMasalah || '-'}</Text>
                    </View>
                    <View style={styles.infoBlock}>
                      <Text style={styles.subFieldLabel}>Catatan Teknis:</Text>
                      <Text style={styles.subFieldValue}>{selectedDetail.catatanTeknis || '-'}</Text>
                    </View>
                  </View>

                  {/* Action Buttons Selesaikan / Edit / Reopen */}
                  {!isDetailClosed ? (
                    <View style={styles.detailActionButtonsContainer}>
                      <TouchableOpacity
                        style={styles.solveMainButton}
                        onPress={() => openSolveModal(selectedDetail)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="checkmark-done-circle" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                        <Text style={styles.solveMainButtonText}>SELESAIKAN PEMELIHARAAN (SOLVED)</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.editSecondaryButton}
                        onPress={() => openEditModal(selectedDetail)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="create-outline" size={18} color="#0969DA" style={{ marginRight: 8 }} />
                        <Text style={styles.editSecondaryButtonText}>EDIT RINCIAN LOG BOOK</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.reopenSecondaryButton}
                      onPress={() => handleReopenLogBook(selectedDetail)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="refresh-outline" size={16} color="#656D76" style={{ marginRight: 6 }} />
                      <Text style={styles.reopenSecondaryButtonText}>BUKA KEMBALI TRANSAKSI (RE-OPEN)</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.closeDetailButton}
                    onPress={() => setIsDetailModalVisible(false)}
                  >
                    <Text style={styles.closeDetailButtonText}>TUTUP RINCIAN</Text>
                  </TouchableOpacity>
                </ScrollView>
              );
            })() : null}
          </View>
        </View>
      </Modal>

      {/* ========================================================================= */}
      {/* 2. MODAL FORM TAMBAH LOG BOOK BARU                                        */}
      {/* ========================================================================= */}
      <Modal
        visible={isFormModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsFormModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 15, 30) }]}>
            {/* Header Modal Form */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {editingRowId ? 'Edit Catatan Log Book' : 'Catat Log Book Baru'}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {editingRowId
                    ? `Perbarui data transaksi ${editingNoTransaksi || '#' + editingRowId}`
                    : 'Entri pemeriksaan atau pemeliharaan aset'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setIsFormModalVisible(false)}
              >
                <Ionicons name="close" size={22} color="#1F2328" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalFormScroll} showsVerticalScrollIndicator={false}>
              {/* Info Ringkasan Aset (Read-only) */}
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>Aset Terkait:</Text>
                <Text style={styles.summaryAssetId}>{assetId || (headers[0]?.assetId ?? '-')}</Text>
                {(descs || headers[0]?.descs) ? (
                  <Text style={styles.summaryDescs}>{descs || headers[0]?.descs}</Text>
                ) : null}
              </View>

              {/* Input PIC (Petugas) */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Petugas Pemeriksa (PIC)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: GUNAWAN / Tim IT"
                  placeholderTextColor="#8C959F"
                  value={formPic}
                  onChangeText={setFormPic}
                />
              </View>

              {/* Input Hasil Pemeriksaan */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Hasil Pemeriksaan <Text style={{ color: '#0969DA' }}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: Sudah ok! / Berfungsi baik"
                  placeholderTextColor="#8C959F"
                  value={formHasilPemeriksaan}
                  onChangeText={setFormHasilPemeriksaan}
                />
              </View>

              {/* Input Next Maintenance (TDateEdit Mobile Style) */}
              <View style={styles.formGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.inputLabel}>Next Maintenance</Text>
                  {formNextMaintenance ? (
                    <TouchableOpacity onPress={() => setFormNextMaintenance('')}>
                      <Text style={styles.clearDateText}>Hapus</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Komponen Input Kalender Mirip TDateEdit Lazarus */}
                <TouchableOpacity
                  style={styles.dateEditContainer}
                  activeOpacity={0.7}
                  onPress={() => {
                    if (formNextMaintenance) {
                      const parts = formNextMaintenance.split(/[\/\-]/);
                      if (parts.length === 3) {
                        const parsed = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
                        if (!isNaN(parsed.getTime())) setPickerDate(parsed);
                      }
                    } else {
                      setPickerDate(new Date());
                    }
                    setShowDatePicker(true);
                  }}
                >
                  <View style={styles.dateEditLeft}>
                    <Ionicons name="calendar" size={20} color="#0969DA" />
                    <Text style={formNextMaintenance ? styles.dateEditText : styles.dateEditPlaceholder}>
                      {formNextMaintenance || 'Pilih tanggal perawatan...'}
                    </Text>
                  </View>
                  <View style={styles.dateEditActionBadge}>
                    <Text style={styles.dateEditActionText}>Pilih</Text>
                    <Ionicons name="chevron-forward" size={12} color="#0969DA" />
                  </View>
                </TouchableOpacity>

                {/* Shortcut Presets Cepat untuk Teknisi (+1 Bln, +3 Bln, +6 Bln, +1 Thn) */}
                <View style={styles.presetContainer}>
                  <Text style={styles.presetLabel}>Shortcut:</Text>
                  <TouchableOpacity style={styles.presetChip} onPress={() => applyDatePreset(1)}>
                    <Text style={styles.presetChipText}>+1 Bln</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.presetChip} onPress={() => applyDatePreset(3)}>
                    <Text style={styles.presetChipText}>+3 Bln</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.presetChip} onPress={() => applyDatePreset(6)}>
                    <Text style={styles.presetChipText}>+6 Bln</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.presetChip} onPress={() => applyDatePreset(12)}>
                    <Text style={styles.presetChipText}>+1 Thn</Text>
                  </TouchableOpacity>
                </View>

                {showDatePicker && (
                  <DateTimePicker
                    value={pickerDate}
                    mode="date"
                    display="default"
                    onChange={handleDateChange}
                  />
                )}
              </View>

              {/* Input Jadwal Perawatan */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Jadwal Perawatan</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: 1 Bulan Sekali / Rutin"
                  placeholderTextColor="#8C959F"
                  value={formJadwalPerawatan}
                  onChangeText={setFormJadwalPerawatan}
                />
              </View>

              {/* Input Log Masalah */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Log Masalah</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Tuliskan kendala / masalah yang ditemukan..."
                  placeholderTextColor="#8C959F"
                  value={formLogMasalah}
                  onChangeText={setFormLogMasalah}
                  multiline
                  numberOfLines={3}
                />
              </View>

              {/* Input Catatan Teknis */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Catatan Teknis</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Tuliskan tindakan / catatan perbaikan teknis..."
                  placeholderTextColor="#8C959F"
                  value={formCatatanTeknis}
                  onChangeText={setFormCatatanTeknis}
                  multiline
                  numberOfLines={3}
                />
              </View>

              {/* Input Perijinan / Sertifikasi */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Perijinan / Sertifikasi</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: Sertifikasi Laik Pakai / Lengkap"
                  placeholderTextColor="#8C959F"
                  value={formPerijinanSertifikasi}
                  onChangeText={setFormPerijinanSertifikasi}
                />
              </View>

              {/* Tombol Simpan */}
              <TouchableOpacity
                style={styles.saveButton}
                onPress={handleSaveLogBook}
                disabled={isSaving}
                activeOpacity={0.8}
              >
                {isSaving ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <ActivityIndicator color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.saveButtonText}>MENYIMPAN...</Text>
                  </View>
                ) : (
                  <Text style={styles.saveButtonText}>
                    {editingRowId ? 'SIMPAN PERUBAHAN LOG BOOK' : 'SIMPAN TRANSAKSI LOG BOOK'}
                  </Text>
                )}
              </TouchableOpacity>

              {/* Tombol Batal */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setIsFormModalVisible(false)}
                disabled={isSaving}
              >
                <Text style={styles.cancelButtonText}>BATAL</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================================= */}
      {/* 3. MODAL SELESAIKAN PEMELIHARAAN (SOLVE / CLOSE LOG BOOK)                 */}
      {/* ========================================================================= */}
      <Modal
        visible={isSolveModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsSolveModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 15, 30) }]}>
            {/* Header Modal Solve */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Selesaikan Pemeliharaan</Text>
                <Text style={styles.modalSubtitle}>Tandai servis/perbaikan selesai (Closed)</Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setIsSolveModalVisible(false)}
              >
                <Ionicons name="close" size={22} color="#1F2328" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalFormScroll} showsVerticalScrollIndicator={false}>
              {/* Info Target Transaksi */}
              {selectedDetail && (
                <View style={styles.solveTargetCard}>
                  <View style={styles.solveTargetRow}>
                    <Ionicons name="construct-outline" size={18} color="#0969DA" />
                    <Text style={styles.solveTargetTitle}>
                      {selectedDetail.noTransaksi || '#' + selectedDetail.rowId}
                    </Text>
                  </View>
                  <Text style={styles.solveTargetSubtitle}>
                    {selectedDetail.assetId} {selectedDetail.descs ? `• ${selectedDetail.descs}` : ''}
                  </Text>
                  {selectedDetail.logMasalah && selectedDetail.logMasalah !== '-' ? (
                    <View style={styles.solveIssueNote}>
                      <Text style={styles.solveIssueLabel}>Kendala Terlaporkan:</Text>
                      <Text style={styles.solveIssueVal}>{selectedDetail.logMasalah}</Text>
                    </View>
                  ) : null}
                </View>
              )}

              {/* Form Input: Hasil Pemeriksaan / Tindakan Perbaikan */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Tindakan Perbaikan / Hasil Akhir <Text style={styles.requiredStar}>*</Text>
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Contoh: Penggantian part selesai, perangkat sudah ditest dan berfungsi normal..."
                  placeholderTextColor="#8C959F"
                  value={solveHasilPemeriksaan}
                  onChangeText={setSolveHasilPemeriksaan}
                  multiline
                  numberOfLines={3}
                />
              </View>

              {/* Form Input: Catatan Teknis (Opsional) */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Catatan Teknis Tambahan (Opsional)</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Contoh: No seri spare part, vendor, no surat jalan..."
                  placeholderTextColor="#8C959F"
                  value={solveCatatanTeknis}
                  onChangeText={setSolveCatatanTeknis}
                  multiline
                  numberOfLines={2}
                />
              </View>

              {/* Form Input: Teknisi / PIC */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Teknisi / PIC yang Menyelesaikan</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Nama teknisi / staf..."
                  placeholderTextColor="#8C959F"
                  value={solvePic}
                  onChangeText={setSolvePic}
                />
              </View>

              {/* Jadwalkan Perawatan Berikutnya? */}
              <View style={styles.solveScheduleCard}>
                <TouchableOpacity
                  style={styles.solveScheduleToggle}
                  onPress={() => setSolveNeedNextSchedule(!solveNeedNextSchedule)}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name={solveNeedNextSchedule ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={solveNeedNextSchedule ? '#0969DA' : '#656D76'}
                  />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.solveScheduleToggleTitle}>Jadwalkan Perawatan Berkala Berikutnya?</Text>
                    <Text style={styles.solveScheduleToggleSub}>
                      {solveNeedNextSchedule
                        ? 'Tentukan tanggal jatuh tempo servis berikutnya'
                        : 'Kosongkan jika servis perbaikan ini sudah tuntas (tidak ada jadwal berulang)'}
                    </Text>
                  </View>
                </TouchableOpacity>

                {solveNeedNextSchedule && (
                  <View style={{ marginTop: 12 }}>
                    <View style={styles.labelRow}>
                      <Text style={styles.inputLabel}>Tanggal Perawatan Berikutnya (Next Maintenance)</Text>
                      {solveNextMaintenance ? (
                        <TouchableOpacity onPress={() => setSolveNextMaintenance('')}>
                          <Text style={styles.clearDateText}>Hapus</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <TouchableOpacity
                      style={styles.dateEditContainer}
                      activeOpacity={0.7}
                      onPress={() => {
                        if (solveNextMaintenance) {
                          const parts = solveNextMaintenance.split('-');
                          if (parts.length === 3) {
                            const parsed = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
                            if (!isNaN(parsed.getTime())) setSolvePickerDate(parsed);
                          }
                        } else {
                          setSolvePickerDate(new Date());
                        }
                        setShowSolveDatePicker(true);
                      }}
                    >
                      <View style={styles.dateEditLeft}>
                        <Ionicons name="calendar" size={20} color="#0969DA" />
                        <Text style={solveNextMaintenance ? styles.dateEditText : styles.dateEditPlaceholder}>
                          {solveNextMaintenance || 'Pilih tanggal berikutnya...'}
                        </Text>
                      </View>
                      <View style={styles.dateEditActionBadge}>
                        <Text style={styles.dateEditActionText}>Pilih</Text>
                        <Ionicons name="chevron-forward" size={12} color="#0969DA" />
                      </View>
                    </TouchableOpacity>

                    {/* Presets Cepat */}
                    <View style={styles.presetContainer}>
                      <Text style={styles.presetLabel}>Shortcut:</Text>
                      <TouchableOpacity style={styles.presetChip} onPress={() => applySolveDatePreset(1)}>
                        <Text style={styles.presetChipText}>+1 Bln</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.presetChip} onPress={() => applySolveDatePreset(3)}>
                        <Text style={styles.presetChipText}>+3 Bln</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.presetChip} onPress={() => applySolveDatePreset(6)}>
                        <Text style={styles.presetChipText}>+6 Bln</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.presetChip} onPress={() => applySolveDatePreset(12)}>
                        <Text style={styles.presetChipText}>+1 Thn</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>

              {/* Opsi Tutup Sekaligus Transaksi Duplikat / Terbuka Lainnya */}
              {relatedOpenHeaders.length > 0 && (
                <View style={styles.solveRelatedCard}>
                  <TouchableOpacity
                    style={styles.solveScheduleToggle}
                    onPress={() => setSolveCloseRelated(!solveCloseRelated)}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name={solveCloseRelated ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={solveCloseRelated ? '#1A7F37' : '#656D76'}
                    />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.solveRelatedTitle}>
                        Tutup Sekaligus {relatedOpenHeaders.length} Transaksi Terbuka Lainnya
                      </Text>
                      <Text style={styles.solveRelatedSub}>
                        Aset ini memiliki transaksi terbuka lain ({relatedOpenHeaders.map(r => r.noTransaksi || '#' + r.rowId).join(', ')}). Tutup semuanya agar peringatan di Beranda bersih.
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>
              )}

              {/* Tombol Konfirmasi Selesai */}
              <TouchableOpacity
                style={styles.solveConfirmButton}
                onPress={handleSolveLogBook}
                disabled={isSubmittingSolve}
                activeOpacity={0.8}
              >
                {isSubmittingSolve ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <ActivityIndicator color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.solveConfirmButtonText}>MENYIMPAN STATUS...</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Ionicons name="checkmark-done" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.solveConfirmButtonText}>TANDAI SELESAI (CLOSED)</Text>
                  </View>
                )}
              </TouchableOpacity>

              {/* Tombol Batal */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setIsSolveModalVisible(false)}
                disabled={isSubmittingSolve}
              >
                <Text style={styles.cancelButtonText}>BATAL</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {showSolveDatePicker && (
        <DateTimePicker
          value={solvePickerDate}
          mode="date"
          display="default"
          onChange={handleSolveDateChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F6F8' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingTop: Platform.OS === 'ios' ? 45 : 20,
    paddingBottom: 15,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E4E8',
  },
  backIconButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: '#F6F8FA',
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  titleContainer: { alignItems: 'center' },
  screenTitle: { color: '#1F2328', fontSize: 18, fontWeight: 'bold' },
  screenSubtitle: { color: '#656D76', fontSize: 12, marginTop: 2 },
  actionBanner: {
    paddingHorizontal: 15,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E4E8',
  },
  addLogButton: {
    backgroundColor: '#0969DA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
  },
  addLogButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  container: { flex: 1, backgroundColor: '#F4F6F8' },
  scrollContent: { padding: 15, paddingBottom: 40 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F4F6F8' },
  loadingText: { color: '#656D76', marginTop: 12, fontSize: 14 },
  sectionHeaderTitle: {
    color: '#656D76',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 12,
  },

  // Kartu Header Transaksi
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E1E4E8',
    borderLeftWidth: 4,
    borderLeftColor: '#0969DA',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  assetInfoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F8FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 8,
  },
  assetInfoText: {
    color: '#0969DA',
    fontSize: 12,
    flex: 1,
  },
  assetInfoBold: {
    fontWeight: 'bold',
  },
  headerCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  noTransBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF3FB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  noTransText: {
    color: '#0969DA',
    fontSize: 12,
    fontWeight: 'bold',
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateText: { color: '#656D76', fontSize: 12 },
  headerCardMiddle: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  headerHasilText: {
    color: '#1F2328',
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  headerCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E1E4E8',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center' },
  metaItem: { flexDirection: 'row', alignItems: 'center' },
  metaText: { color: '#656D76', fontSize: 12 },
  actionHint: { flexDirection: 'row', alignItems: 'center' },
  actionHintText: { color: '#0969DA', fontSize: 12, fontWeight: '600', marginRight: 2 },

  // Empty State
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: { color: '#1F2328', fontSize: 18, fontWeight: 'bold', marginTop: 16 },
  emptySubtitle: {
    color: '#656D76',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  backButton: {
    backgroundColor: '#F6F8FA',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 15,
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  backButtonText: { color: '#1F2328', fontSize: 14, fontWeight: 'bold' },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    paddingBottom: 30,
    borderTopWidth: 1,
    borderTopColor: '#E1E4E8',
  },
  detailModalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: 30,
    borderTopWidth: 1,
    borderTopColor: '#E1E4E8',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E4E8',
  },
  modalTitle: { color: '#1F2328', fontSize: 18, fontWeight: 'bold' },
  modalSubtitle: { color: '#656D76', fontSize: 12, marginTop: 2 },
  modalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F3F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalFormScroll: { padding: 20 },

  // Detail Modal Elements
  detailMetaCard: {
    backgroundColor: '#F6F8FA',
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E1E4E8',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  detailLabel: { color: '#656D76', fontSize: 13 },
  detailVal: { color: '#1F2328', fontSize: 13, fontWeight: '500' },
  detailValHighlight: { color: '#0969DA', fontSize: 13, fontWeight: 'bold' },
  descSection: {
    backgroundColor: '#F6F8FA',
    padding: 12,
    borderRadius: 8,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E1E4E8',
  },
  descText: { color: '#1F2328', fontSize: 13, lineHeight: 18 },
  section: {
    marginBottom: 14,
    backgroundColor: '#F6F8FA',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E1E4E8',
  },
  sectionLabel: {
    color: '#0969DA',
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F6EC',
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFE7CA',
  },
  statusText: { color: '#1A7F37', fontSize: 14, fontWeight: '500' },
  rowInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E4E8',
  },
  fieldLabel: { color: '#656D76', fontSize: 13 },
  fieldValue: { color: '#1F2328', fontSize: 13 },
  infoBlock: { marginTop: 6, marginBottom: 4 },
  subFieldLabel: { color: '#656D76', fontSize: 12, marginBottom: 2 },
  subFieldValue: { color: '#1F2328', fontSize: 13, lineHeight: 18 },
  closeDetailButton: {
    backgroundColor: '#F6F8FA',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  closeDetailButtonText: { color: '#1F2328', fontSize: 14, fontWeight: 'bold' },

  // Form Elements
  summaryBox: {
    backgroundColor: '#F6F8FA',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E1E4E8',
    borderLeftWidth: 4,
    borderLeftColor: '#0969DA',
  },
  summaryLabel: { color: '#656D76', fontSize: 11, fontWeight: 'bold', textTransform: 'uppercase' },
  summaryAssetId: { color: '#0969DA', fontSize: 15, fontWeight: 'bold', marginTop: 2 },
  summaryDescs: { color: '#57606A', fontSize: 12, marginTop: 4, lineHeight: 16 },
  formGroup: { marginBottom: 14 },
  inputLabel: { color: '#57606A', fontSize: 13, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: '#F8FAFC',
    color: '#1F2328',
    borderWidth: 1,
    borderColor: '#D0D7DE',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  textArea: { minHeight: 70, textAlignVertical: 'top' },
  saveButton: {
    backgroundColor: '#0969DA',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  saveButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: 'bold' },
  cancelButton: {
    backgroundColor: '#F6F8FA',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  cancelButtonText: { color: '#57606A', fontSize: 14, fontWeight: '600' },
  filterChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F6F8FA',
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  filterChipActive: {
    backgroundColor: '#0969DA',
    borderColor: '#0969DA',
  },
  filterChipActiveDanger: {
    backgroundColor: '#CF222E',
    borderColor: '#CF222E',
  },
  filterChipOutlineDanger: {
    borderColor: '#FF8182',
    backgroundColor: '#FFEBE9',
  },
  filterChipActiveWarning: {
    backgroundColor: '#9A6700',
    borderColor: '#9A6700',
  },
  filterChipOutlineWarning: {
    borderColor: '#D4A72C',
    backgroundColor: '#FFF8C5',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#57606A',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  filterChipTextActiveDanger: {
    color: '#FFFFFF',
  },
  filterChipTextActiveWarning: {
    color: '#FFFFFF',
  },
  emptyFilterBox: {
    padding: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1E4E8',
    alignItems: 'center',
    marginVertical: 12,
  },
  emptyFilterText: {
    fontSize: 13,
    color: '#656D76',
  },
  headerCardOverdue: {
    borderLeftWidth: 4,
    borderLeftColor: '#CF222E',
  },
  headerCardToday: {
    borderLeftWidth: 4,
    borderLeftColor: '#D97706',
  },
  dueBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6F8FA',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 8,
  },
  dueBadgePillDanger: {
    backgroundColor: '#FFEBE9',
  },
  dueBadgePillWarning: {
    backgroundColor: '#FFF8C5',
  },
  dueBadgePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#656D76',
  },
  dueBadgePillTextDanger: {
    color: '#CF222E',
    fontWeight: '700',
  },
  dueBadgePillTextWarning: {
    color: '#9A6700',
    fontWeight: '700',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  clearDateText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#CF222E',
  },
  dateEditContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#D0D7DE',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: '#F6F8FA',
  },
  dateEditLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dateEditText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2328',
  },
  dateEditPlaceholder: {
    fontSize: 14,
    color: '#8C959F',
  },
  dateEditActionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#DDF4FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dateEditActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0969DA',
  },
  presetContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 6,
    flexWrap: 'wrap',
  },
  presetLabel: {
    fontSize: 11,
    color: '#656D76',
    fontWeight: '500',
    marginRight: 2,
  },
  presetChip: {
    backgroundColor: '#EAEEF2',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0969DA',
  },
  headerCardClosed: {
    borderLeftWidth: 4,
    borderLeftColor: '#1A7F37',
    opacity: 0.9,
  },
  dueBadgePillSuccess: {
    backgroundColor: '#DCFFE4',
  },
  dueBadgePillTextSuccess: {
    color: '#1A7F37',
    fontWeight: '700',
  },
  statusBannerSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFFE4',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#4AC26B',
    marginBottom: 16,
  },
  statusBannerTitleSuccess: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1A7F37',
    marginBottom: 2,
  },
  statusBannerDescSuccess: {
    fontSize: 12,
    color: '#24292F',
    lineHeight: 16,
  },
  statusBannerDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFEBE9',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FF8182',
    marginBottom: 16,
  },
  statusBannerTitleDanger: {
    fontSize: 13,
    fontWeight: '700',
    color: '#CF222E',
    marginBottom: 2,
  },
  statusBannerDescDanger: {
    fontSize: 12,
    color: '#24292F',
    lineHeight: 16,
  },
  statusBannerWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF8C5',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D4A72C',
    marginBottom: 16,
  },
  statusBannerTitleWarning: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9A6700',
    marginBottom: 2,
  },
  statusBannerDescWarning: {
    fontSize: 12,
    color: '#24292F',
    lineHeight: 16,
  },
  detailActionButtonsContainer: {
    marginTop: 18,
    gap: 10,
  },
  solveMainButton: {
    flexDirection: 'row',
    backgroundColor: '#1A7F37',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1A7F37',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  solveMainButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  editSecondaryButton: {
    flexDirection: 'row',
    backgroundColor: '#F0F6FC',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  editSecondaryButtonText: {
    color: '#0969DA',
    fontWeight: '600',
    fontSize: 13,
  },
  reopenSecondaryButton: {
    flexDirection: 'row',
    backgroundColor: '#F6F8FA',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D0D7DE',
    marginTop: 16,
  },
  reopenSecondaryButtonText: {
    color: '#57606A',
    fontWeight: '600',
    fontSize: 13,
  },
  solveTargetCard: {
    backgroundColor: '#F6F8FA',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D0D7DE',
    marginBottom: 14,
  },
  solveTargetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  solveTargetTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2328',
  },
  solveTargetSubtitle: {
    fontSize: 12,
    color: '#656D76',
  },
  solveIssueNote: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E1E4E8',
  },
  solveIssueLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#CF222E',
    marginBottom: 2,
  },
  solveIssueVal: {
    fontSize: 12,
    color: '#24292F',
    fontStyle: 'italic',
  },
  requiredStar: {
    color: '#CF222E',
    fontWeight: 'bold',
  },
  solveScheduleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D0D7DE',
    padding: 12,
    marginBottom: 14,
  },
  solveScheduleToggle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  solveScheduleToggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2328',
  },
  solveScheduleToggleSub: {
    fontSize: 11,
    color: '#656D76',
    marginTop: 2,
    lineHeight: 15,
  },
  solveRelatedCard: {
    backgroundColor: '#F0FFF4',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#80E09B',
    padding: 12,
    marginBottom: 14,
  },
  solveRelatedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1A7F37',
  },
  solveRelatedSub: {
    fontSize: 11,
    color: '#24292F',
    marginTop: 2,
    lineHeight: 15,
  },
  solveConfirmButton: {
    backgroundColor: '#1A7F37',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  solveConfirmButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});

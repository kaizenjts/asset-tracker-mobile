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
import { PaperTheme } from '@/constants/theme';
import { PicPicker } from '@/components/pic-picker';
import {
  completePmSchedule,
  fetchActiveUsers,
  fetchPmSchedules,
  formatIntervalLabel,
  IntervalUnit,
  MaintenanceType,
  PmScheduleItem,
  savePmSchedule,
  TicketPriority,
  togglePmSchedule,
} from '../services/logBookService';

interface LogBookHeader {
  rowId: string;
  assetId: string;
  descs: string;
  noTransaksi: string;
  tglTransaksi: string;
  jadwalPerawatan?: string;
  hasilPemeriksaan: string;
  logMasalah?: string;
  pic: string;
  nextMaintenance: string;
  status?: string;
  maintenanceType?: MaintenanceType;
  scheduleId?: string;
  priority?: string;
  reportedBy?: string;
  reportedDate?: string;
  completedDate?: string;
}

interface LogBookDetail extends LogBookHeader {
  jadwalPerawatan: string;
  logMasalah: string;
  perijinanSertifikasi: string;
  catatanTeknis: string;
}

type MaintenanceTab = 'all' | 'preventive' | 'corrective';
type DueFilter = 'all' | 'urgent' | 'upcoming';

const PRIORITY_OPTIONS: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const INTERVAL_UNITS: Array<{ value: IntervalUnit; label: string }> = [
  { value: 'DAY', label: 'Hari' },
  { value: 'WEEK', label: 'Minggu' },
  { value: 'MONTH', label: 'Bulan' },
  { value: 'YEAR', label: 'Tahun' },
];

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

const formatDateDMY = (date: Date): string => {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}-${m}-${y}`;
};

const isItemClosed = (status?: string) => {
  const s = (status || '').toUpperCase();
  return s === 'CLOSED' || s === 'SOLVED' || s === 'SELESAI';
};

const getPriorityStyle = (priority?: string) => {
  switch ((priority || '').toUpperCase()) {
    case 'CRITICAL':
      return { bg: '#FFEBE9', text: '#CF222E', label: 'CRITICAL' };
    case 'HIGH':
      return { bg: '#FFF1E5', text: '#BC4C00', label: 'HIGH' };
    case 'MEDIUM':
      return { bg: '#FFF8C5', text: '#9A6700', label: 'MEDIUM' };
    case 'LOW':
      return { bg: '#E6F6EC', text: '#1A7F37', label: 'LOW' };
    default:
      return null;
  }
};

const getStatusBadgeStyle = (status?: string) => {
  const s = (status || 'OPEN').toUpperCase();
  if (s === 'CLOSED' || s === 'SOLVED' || s === 'SELESAI') {
    return { bg: '#E6F6EC', text: '#1A7F37', label: 'CLOSED' };
  }
  if (s === 'IN_PROGRESS') {
    return { bg: '#EBF3FB', text: '#0969DA', label: 'IN PROGRESS' };
  }
  return { bg: '#FFF8C5', text: '#9A6700', label: 'OPEN' };
};

export default function LogBookScreen() {
  const insets = useSafeAreaInsets();
  const {
    rowId,
    assetId,
    descs,
    filter: initialFilter,
    tab: initialTab,
    action: initialAction,
  } = useLocalSearchParams<{
    rowId?: string;
    assetId?: string;
    descs?: string;
    filter?: string;
    tab?: string;
    action?: string;
  }>();

  const isGlobalMode = !assetId && !rowId;

  const [activeTab, setActiveTab] = useState<MaintenanceTab>(
    initialTab === 'preventive'
      ? 'preventive'
      : initialTab === 'corrective'
        ? 'corrective'
        : 'all',
  );
  const [selectedFilter, setSelectedFilter] = useState<DueFilter>(
    initialFilter === 'urgent'
      ? 'urgent'
      : initialFilter === 'upcoming'
        ? 'upcoming'
        : 'all',
  );

  const [currentUserId, setCurrentUserId] = useState('');
  const [activeUsers, setActiveUsers] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<PmScheduleItem[]>([]);
  const [headers, setHeaders] = useState<LogBookHeader[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Detail modal
  const [selectedDetail, setSelectedDetail] = useState<LogBookDetail | null>(null);
  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // PM Schedule Create / Edit Modal
  const [isPmModalVisible, setIsPmModalVisible] = useState(false);
  const [isSavingPm, setIsSavingPm] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [pmTitle, setPmTitle] = useState('');
  const [pmIntervalValue, setPmIntervalValue] = useState('1');
  const [pmIntervalUnit, setPmIntervalUnit] = useState<IntervalUnit>('MONTH');
  const [pmNextDueDate, setPmNextDueDate] = useState(formatDateDMY(new Date()));
  const [pmPic, setPmPic] = useState('');
  const [pmNotes, setPmNotes] = useState('');
  const [showPmDatePicker, setShowPmDatePicker] = useState(false);
  const [pmPickerDate, setPmPickerDate] = useState(new Date());

  // Complete PM Modal (Execute 1 cycle + backup PIC)
  const [isCompletePmVisible, setIsCompletePmVisible] = useState(false);
  const [isCompletingPm, setIsCompletingPm] = useState(false);
  const [completingSchedule, setCompletingSchedule] = useState<PmScheduleItem | null>(null);
  const [completeHasil, setCompleteHasil] = useState('');
  const [completeLogMasalah, setCompleteLogMasalah] = useState('');
  const [completeSertifikasi, setCompleteSertifikasi] = useState('');
  const [completeCatatan, setCompleteCatatan] = useState('');
  const [completePic, setCompletePic] = useState('');

  // Corrective Ticket Create / Edit Modal
  const [isCmModalVisible, setIsCmModalVisible] = useState(false);
  const [isSavingCm, setIsSavingCm] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingType, setEditingType] = useState<MaintenanceType>('CORRECTIVE');
  const [editingStatus, setEditingStatus] = useState<string>('OPEN');
  const [cmTitle, setCmTitle] = useState('');
  const [cmPriority, setCmPriority] = useState<TicketPriority>('MEDIUM');
  const [cmPic, setCmPic] = useState('');
  const [cmLogMasalah, setCmLogMasalah] = useState('');
  const [cmHasilPemeriksaan, setCmHasilPemeriksaan] = useState('');
  const [cmCatatanTeknis, setCmCatatanTeknis] = useState('');

  // Solve Corrective Ticket Modal (CLOSED)
  const [isSolveCmVisible, setIsSolveCmVisible] = useState(false);
  const [isSubmittingSolve, setIsSubmittingSolve] = useState(false);
  const [solveHasil, setSolveHasil] = useState('');
  const [solveCatatan, setSolveCatatan] = useState('');
  const [solvePic, setSolvePic] = useState('');

  // Start Work (IN_PROGRESS) Modal for CM
  const [isStartWorkVisible, setIsStartWorkVisible] = useState(false);
  const [isStartingWork, setIsStartingWork] = useState(false);
  const [startWorkPic, setStartWorkPic] = useState('');
  const [startWorkCatatan, setStartWorkCatatan] = useState('');

  const fetchAllData = useCallback(
    async (showLoadingIndicator = true) => {
      if (showLoadingIndicator) setIsLoading(true);
      try {
        const token = await SecureStore.getItemAsync('user_token');
        if (!token) {
          Alert.alert('Sesi Habis', 'Silakan login ulang.');
          return;
        }
        const storedUser = await SecureStore.getItemAsync('user_id');
        if (storedUser) setCurrentUserId(storedUser);

        const endpoint = isGlobalMode
          ? `${API_BASE_URL}/readlogbookrecent`
          : `${API_BASE_URL}/readlogbook`;

        const formData = new FormData();
        if (!isGlobalMode) {
          formData.append('assetId', assetId || '');
        }

        const [logbookRes, scheduleRows, usersList] = await Promise.all([
          fetch(endpoint, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
          }),
          fetchPmSchedules(isGlobalMode ? undefined : assetId, !isGlobalMode),
          fetchActiveUsers(),
        ]);

        setSchedules(scheduleRows);
        setActiveUsers(usersList);

        if (!logbookRes.ok) {
          if (logbookRes.status === 401) {
            Alert.alert('Sesi Habis', 'Sesi login telah berakhir. Silakan login kembali.');
            await SecureStore.deleteItemAsync('user_token');
            router.replace('/');
            return;
          }
          throw new Error(`Server returned status ${logbookRes.status}`);
        }

        const rawText = await logbookRes.text();
        const data = JSON.parse(rawText);
        if (Array.isArray(data)) {
          const validHeaders: LogBookHeader[] = data
            .filter(
              (item: any) =>
                (Boolean(item.rowId) && String(item.rowId) !== '0') ||
                Boolean(item.noTransaksi && String(item.noTransaksi).trim() !== ''),
            )
            .map((item: any) => ({
              rowId: String(item.rowId || ''),
              assetId: String(item.assetId || ''),
              descs: String(item.descs || ''),
              noTransaksi: String(item.noTransaksi || ''),
              tglTransaksi: String(item.tglTransaksi || item.reportedDate || ''),
              jadwalPerawatan: String(item.jadwalPerawatan || ''),
              hasilPemeriksaan: String(item.hasilPemeriksaan || ''),
              logMasalah: String(item.logMasalah || ''),
              pic: String(item.pic || ''),
              nextMaintenance: String(item.nextMaintenance || ''),
              status: String(item.status || 'OPEN'),
              maintenanceType:
                String(item.maintenanceType || '').toUpperCase() === 'CORRECTIVE'
                  ? 'CORRECTIVE'
                  : 'PREVENTIVE',
              scheduleId: String(item.scheduleId || ''),
              priority: String(item.priority || ''),
              reportedBy: String(item.reportedBy || ''),
              reportedDate: String(item.reportedDate || ''),
              completedDate: String(item.completedDate || ''),
            }));
          setHeaders(validHeaders);
        } else {
          setHeaders([]);
        }
      } catch (error) {
        Alert.alert(
          'Pemberitahuan',
          'Gagal memuat data maintenance dari server. Silakan periksa jaringan Anda.',
        );
        console.error(error);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [assetId, isGlobalMode],
  );

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  useEffect(() => {
    if (!isGlobalMode && initialAction === 'new_cm') {
      openNewCmModal();
    } else if (!isGlobalMode && initialAction === 'new_pm') {
      openNewPmModal();
    }
  }, [initialAction, isGlobalMode]);

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    fetchAllData(false);
  }, [fetchAllData]);

  // Counts
  const activeSchedules = useMemo(
    () => schedules.filter((s) => s.isActive === 'Y'),
    [schedules],
  );
  const urgentScheduleCount = useMemo(
    () =>
      activeSchedules.filter(
        (s) => s.statusDue === 'OVERDUE' || s.statusDue === 'TODAY',
      ).length,
    [activeSchedules],
  );
  const upcomingScheduleCount = useMemo(
    () => activeSchedules.filter((s) => s.statusDue === 'UPCOMING_7D').length,
    [activeSchedules],
  );
  const openCmCount = useMemo(
    () =>
      headers.filter(
        (h) => h.maintenanceType === 'CORRECTIVE' && !isItemClosed(h.status),
      ).length,
    [headers],
  );

  const displayedSchedules = useMemo(() => {
    if (activeTab === 'corrective') return [];
    return schedules.filter((s) => {
      if (selectedFilter === 'all') return true;
      if (s.isActive !== 'Y') return false;
      if (selectedFilter === 'urgent') {
        return s.statusDue === 'OVERDUE' || s.statusDue === 'TODAY';
      }
      if (selectedFilter === 'upcoming') {
        return s.statusDue === 'UPCOMING_7D';
      }
      return true;
    });
  }, [schedules, activeTab, selectedFilter]);

  const displayedHeaders = useMemo(() => {
    return headers.filter((h) => {
      if (activeTab === 'preventive' && h.maintenanceType !== 'PREVENTIVE') return false;
      if (activeTab === 'corrective' && h.maintenanceType !== 'CORRECTIVE') return false;
      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'urgent') {
        return h.maintenanceType === 'CORRECTIVE' && !isItemClosed(h.status);
      }
      if (selectedFilter === 'upcoming') {
        return false; // Upcoming 7d applies to PM schedules
      }
      return true;
    });
  }, [headers, activeTab, selectedFilter]);

  // --- PM SCHEDULE HANDLERS ---
  const openNewPmModal = () => {
    setEditingScheduleId(null);
    setPmTitle('');
    setPmIntervalValue('1');
    setPmIntervalUnit('MONTH');
    const nextMonth = new Date();
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    setPmPickerDate(nextMonth);
    setPmNextDueDate(formatDateDMY(nextMonth));
    setPmPic('');
    setPmNotes('');
    setIsPmModalVisible(true);
  };

  const openEditPmModal = (sched: PmScheduleItem) => {
    setEditingScheduleId(sched.scheduleId);
    setPmTitle(sched.title);
    setPmIntervalValue(String(sched.intervalValue));
    setPmIntervalUnit(sched.intervalUnit);
    setPmNextDueDate(sched.nextDueDate || formatDateDMY(new Date()));
    setPmPic(sched.schedulePic || sched.pic || '');
    setPmNotes(sched.notes || '');
    setIsPmModalVisible(true);
  };

  const handlePmDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    setShowPmDatePicker(false);
    if (event.type === 'set' && selectedDate) {
      setPmPickerDate(selectedDate);
      setPmNextDueDate(formatDateDMY(selectedDate));
    }
  };

  const handleSavePmSchedule = async () => {
    const targetAssetId = assetId || schedules.find((s) => s.scheduleId === editingScheduleId)?.assetId || '';
    if (!targetAssetId) {
      Alert.alert('Perhatian', 'Asset ID tidak ditemukan.');
      return;
    }
    if (!pmTitle.trim()) {
      Alert.alert('Perhatian', 'Nama jadwal rutin wajib diisi.');
      return;
    }
    const intervalNum = Number.parseInt(pmIntervalValue, 10);
    if (Number.isNaN(intervalNum) || intervalNum < 1) {
      Alert.alert('Perhatian', 'Nilai interval harus berupa angka minimal 1.');
      return;
    }
    if (!pmNextDueDate.trim()) {
      Alert.alert('Perhatian', 'Tanggal jatuh tempo berikutnya wajib diisi.');
      return;
    }

    setIsSavingPm(true);
    const res = await savePmSchedule({
      scheduleId: editingScheduleId || undefined,
      assetId: targetAssetId,
      title: pmTitle.trim(),
      intervalValue: intervalNum,
      intervalUnit: pmIntervalUnit,
      nextDueDate: normalizeDateToISO(pmNextDueDate),
      pic: pmPic,
      notes: pmNotes.trim(),
      isActive: 'Y',
    });
    setIsSavingPm(false);

    if (res.ok) {
      Alert.alert('Sukses', res.message);
      setIsPmModalVisible(false);
      fetchAllData(false);
    } else {
      Alert.alert('Gagal', res.message);
    }
  };

  const handleTogglePmSchedule = (sched: PmScheduleItem) => {
    const nextActive: 'Y' | 'N' = sched.isActive === 'Y' ? 'N' : 'Y';
    Alert.alert(
      nextActive === 'N' ? 'Nonaktifkan Jadwal PM?' : 'Aktifkan Kembali Jadwal PM?',
      `${sched.title} (${sched.assetId}) akan ${
        nextActive === 'N' ? 'dinonaktifkan dari pengingat rutin' : 'diaktifkan kembali'
      }.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextActive === 'N' ? 'Nonaktifkan' : 'Aktifkan',
          style: nextActive === 'N' ? 'destructive' : 'default',
          onPress: async () => {
            const res = await togglePmSchedule(sched.scheduleId, nextActive);
            if (res.ok) {
              fetchAllData(false);
            } else {
              Alert.alert('Gagal', res.message);
            }
          },
        },
      ],
    );
  };

  const openCompletePmModal = (sched: PmScheduleItem) => {
    setCompletingSchedule(sched);
    setCompleteHasil('');
    setCompleteLogMasalah('');
    setCompleteSertifikasi('');
    setCompleteCatatan('');
    setCompletePic(sched.pic || currentUserId || '');
    setIsCompletePmVisible(true);
  };

  const handleCompletePm = async () => {
    if (!completingSchedule) return;
    if (!completeHasil.trim()) {
      Alert.alert('Perhatian', 'Hasil pemeriksaan wajib diisi.');
      return;
    }

    setIsCompletingPm(true);
    const res = await completePmSchedule({
      scheduleId: completingSchedule.scheduleId,
      hasilPemeriksaan: completeHasil.trim(),
      logMasalah: completeLogMasalah.trim(),
      perijinanSertifikasi: completeSertifikasi.trim(),
      catatanTeknis: completeCatatan.trim(),
      pic: completePic,
    });
    setIsCompletingPm(false);

    if (res.ok) {
      Alert.alert(
        'PM Selesai',
        `${completingSchedule.title} berhasil dicatat.\n\nJadwal berikutnya otomatis dimajukan ke: ${res.nextDueDate || '-'}`,
      );
      setIsCompletePmVisible(false);
      setCompletingSchedule(null);
      fetchAllData(false);
    } else {
      Alert.alert('Gagal', res.message);
    }
  };

  // --- CORRECTIVE TICKET & LOGBOOK HANDLERS ---
  const openNewCmModal = () => {
    setEditingRowId(null);
    setEditingType('CORRECTIVE');
    setEditingStatus('OPEN');
    setCmTitle('');
    setCmPriority('MEDIUM');
    setCmPic('');
    setCmLogMasalah('');
    setCmHasilPemeriksaan('');
    setCmCatatanTeknis('');
    setIsCmModalVisible(true);
  };

  const openEditLogModal = (detail: LogBookDetail) => {
    setEditingRowId(detail.rowId);
    setEditingType(detail.maintenanceType || 'PREVENTIVE');
    setEditingStatus(detail.status || 'OPEN');
    setCmTitle(detail.jadwalPerawatan && detail.jadwalPerawatan !== '-' ? detail.jadwalPerawatan : '');
    setCmPriority(
      (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes((detail.priority || '').toUpperCase())
        ? (detail.priority || '').toUpperCase()
        : 'MEDIUM') as TicketPriority,
    );
    setCmPic(detail.pic && detail.pic !== 'Umum' ? detail.pic : '');
    setCmLogMasalah(detail.logMasalah && detail.logMasalah !== '-' ? detail.logMasalah : '');
    setCmHasilPemeriksaan(detail.hasilPemeriksaan || '');
    setCmCatatanTeknis(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setIsDetailModalVisible(false);
    setIsCmModalVisible(true);
  };

  const handleSaveCmOrLog = async () => {
    if (editingType === 'CORRECTIVE' && !cmLogMasalah.trim()) {
      Alert.alert('Perhatian', 'Deskripsi kerusakan / masalah wajib diisi.');
      return;
    }
    if (editingType === 'PREVENTIVE' && !cmHasilPemeriksaan.trim()) {
      Alert.alert('Perhatian', 'Hasil pemeriksaan wajib diisi.');
      return;
    }

    setIsSavingCm(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.');
        setIsSavingCm(false);
        return;
      }

      const currentAssetId =
        assetId || selectedDetail?.assetId || (headers.length > 0 ? headers[0].assetId : '');

      const formData = new FormData();
      formData.append('rowId', editingRowId || '0');
      formData.append('assetId', currentAssetId);
      formData.append('maintenanceType', editingType);
      formData.append(
        'jadwalPerawatan',
        cmTitle.trim() || (editingType === 'CORRECTIVE' ? 'Laporan Kerusakan' : 'Perawatan'),
      );
      formData.append(
        'hasilPemeriksaan',
        cmHasilPemeriksaan.trim() || (editingType === 'CORRECTIVE' ? 'Menunggu pemeriksaan teknisi' : ''),
      );
      formData.append('logMasalah', cmLogMasalah.trim());
      formData.append('perijinanSertifikasi', selectedDetail?.perijinanSertifikasi || '');
      formData.append('catatanTeknis', cmCatatanTeknis.trim());
      formData.append('nextMaintenance', '');
      formData.append('pic', cmPic);
      formData.append('status', editingStatus || 'OPEN');
      if (editingType === 'CORRECTIVE') {
        formData.append('priority', cmPriority);
      }
      if (!editingRowId && currentUserId) {
        formData.append('reportedBy', currentUserId);
      }

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (response.ok && first?.status === 'success') {
        Alert.alert(
          'Sukses',
          editingRowId
            ? 'Data maintenance berhasil diperbarui'
            : 'Tiket Corrective Maintenance berhasil dibuat',
        );
        setIsCmModalVisible(false);
        fetchAllData(false);
      } else {
        Alert.alert('Gagal', first?.message || 'Gagal menyimpan data.');
      }
    } catch (error: any) {
      Alert.alert('Error', error?.message || 'Gagal menghubungi server.');
    } finally {
      setIsSavingCm(false);
    }
  };

  const handleSelectHeader = async (headerItem: LogBookHeader) => {
    setIsDetailModalVisible(true);
    setIsDetailLoading(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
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
      const data = await response.json().catch(() => null);
      if (Array.isArray(data) && data.length > 0) {
        const d = data[0];
        setSelectedDetail({
          ...headerItem,
          ...d,
          maintenanceType:
            String(d.maintenanceType || headerItem.maintenanceType || '').toUpperCase() === 'CORRECTIVE'
              ? 'CORRECTIVE'
              : 'PREVENTIVE',
          status: d.status || headerItem.status || 'OPEN',
        });
      } else {
        setSelectedDetail({
          ...headerItem,
          jadwalPerawatan: headerItem.jadwalPerawatan || '-',
          logMasalah: headerItem.logMasalah || '-',
          perijinanSertifikasi: '-',
          catatanTeknis: '-',
        });
      }
    } catch {
      setSelectedDetail({
        ...headerItem,
        jadwalPerawatan: headerItem.jadwalPerawatan || '-',
        logMasalah: headerItem.logMasalah || '-',
        perijinanSertifikasi: '-',
        catatanTeknis: '-',
      });
    } finally {
      setIsDetailLoading(false);
    }
  };

  const openStartWorkModal = (detail: LogBookDetail) => {
    setStartWorkPic(detail.pic && detail.pic !== 'Umum' ? detail.pic : currentUserId);
    setStartWorkCatatan(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setIsStartWorkVisible(true);
  };

  const handleStartWork = async () => {
    if (!selectedDetail) return;
    setIsStartingWork(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;
      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', selectedDetail.hasilPemeriksaan || 'Sedang dikerjakan teknisi');
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', startWorkCatatan.trim());
      formData.append('nextMaintenance', '');
      formData.append('pic', startWorkPic || selectedDetail.pic || '');
      formData.append('priority', selectedDetail.priority || 'MEDIUM');
      formData.append('status', 'IN_PROGRESS');

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);

      Alert.alert(
        'Status Diperbarui',
        `Tiket "${selectedDetail.jadwalPerawatan || 'Corrective'}" sekarang berstatus IN PROGRESS.`,
      );
      setIsStartWorkVisible(false);
      setIsDetailModalVisible(false);
      fetchAllData(false);
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal memperbarui status.');
    } finally {
      setIsStartingWork(false);
    }
  };

  const openSolveCmModal = (detail: LogBookDetail) => {
    setSolveHasil(
      detail.hasilPemeriksaan && detail.hasilPemeriksaan !== 'Menunggu pemeriksaan teknisi'
        ? detail.hasilPemeriksaan
        : '',
    );
    setSolveCatatan(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setSolvePic(detail.pic && detail.pic !== 'Umum' ? detail.pic : currentUserId);
    setIsSolveCmVisible(true);
  };

  const handleSolveCm = async () => {
    if (!selectedDetail) return;
    if (!solveHasil.trim()) {
      Alert.alert('Perhatian', 'Hasil perbaikan wajib diisi.');
      return;
    }

    setIsSubmittingSolve(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;

      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', solveHasil.trim());
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', solveCatatan.trim());
      formData.append('nextMaintenance', '');
      formData.append('pic', solvePic || selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', 'CLOSED');

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);

      Alert.alert(
        'Tiket Selesai',
        `Tiket "${selectedDetail.jadwalPerawatan || 'Corrective'}" berhasil ditutup (CLOSED).`,
      );
      setIsSolveCmVisible(false);
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal menyelesaikan tiket.');
    } finally {
      setIsSubmittingSolve(false);
    }
  };

  const handleReopenTicket = (item: LogBookDetail) => {
    Alert.alert(
      'Buka Kembali Tiket?',
      `Buka kembali "${item.jadwalPerawatan || 'tiket ini'}" ke status OPEN?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Ya, Buka Kembali',
          onPress: async () => {
            try {
              const token = await SecureStore.getItemAsync('user_token');
              if (!token) return;
              const formData = new FormData();
              formData.append('rowId', item.rowId);
              formData.append('assetId', item.assetId);
              formData.append('maintenanceType', item.maintenanceType || 'CORRECTIVE');
              formData.append('jadwalPerawatan', item.jadwalPerawatan || '');
              formData.append('hasilPemeriksaan', item.hasilPemeriksaan || '');
              formData.append('logMasalah', item.logMasalah || '');
              formData.append('perijinanSertifikasi', item.perijinanSertifikasi || '');
              formData.append('catatanTeknis', item.catatanTeknis || '');
              formData.append('nextMaintenance', normalizeDateToISO(item.nextMaintenance || ''));
              formData.append('pic', item.pic || '');
              if (item.priority) formData.append('priority', item.priority);
              formData.append('status', 'OPEN');

              const res = await fetch(`${API_BASE_URL}/savelogbook`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
              });
              if (!res.ok) throw new Error(`Status ${res.status}`);
              Alert.alert('Sukses', 'Tiket telah dibuka kembali (OPEN).');
              setIsDetailModalVisible(false);
              fetchAllData(false);
            } catch (err: any) {
              Alert.alert('Gagal', err?.message || 'Gagal membuka kembali.');
            }
          },
        },
      ],
    );
  };

  const renderDueBadge = (sched: PmScheduleItem) => {
    if (sched.isActive !== 'Y') {
      return (
        <View style={[styles.badge, { backgroundColor: '#EAECEF' }]}>
          <Text style={[styles.badgeText, { color: '#57606A' }]}>NONAKTIF</Text>
        </View>
      );
    }
    if (sched.statusDue === 'OVERDUE') {
      return (
        <View style={[styles.badge, { backgroundColor: '#FFEBE9' }]}>
          <Text style={[styles.badgeText, { color: '#CF222E' }]}>
            TERLAMBAT {Math.abs(sched.diffDays)}H
          </Text>
        </View>
      );
    }
    if (sched.statusDue === 'TODAY') {
      return (
        <View style={[styles.badge, { backgroundColor: '#FFEBE9' }]}>
          <Text style={[styles.badgeText, { color: '#CF222E' }]}>HARI INI</Text>
        </View>
      );
    }
    if (sched.statusDue === 'UPCOMING_7D') {
      return (
        <View style={[styles.badge, { backgroundColor: '#FFF8C5' }]}>
          <Text style={[styles.badgeText, { color: '#9A6700' }]}>H-{sched.diffDays}</Text>
        </View>
      );
    }
    return (
      <View style={[styles.badge, { backgroundColor: '#E6F6EC' }]}>
        <Text style={[styles.badgeText, { color: '#1A7F37' }]}>TERJADWAL</Text>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color={PaperTheme.textPrimary} />
        </TouchableOpacity>
        <View style={styles.titleContainer}>
          <Text style={styles.screenTitle}>Maintenance & Log Book</Text>
          <Text style={styles.screenSubtitle} numberOfLines={1}>
            {assetId ? `${assetId}${descs ? ` • ${descs}` : ''}` : 'Jadwal PM & Tiket CM'}
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Asset Mode Action Buttons */}
      {!isGlobalMode && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.pmActionBtn} onPress={openNewPmModal} activeOpacity={0.8}>
            <Ionicons name="calendar-outline" size={17} color="#FFFFFF" />
            <Text style={styles.actionBtnText}>+ Jadwal PM</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cmActionBtn} onPress={openNewCmModal} activeOpacity={0.8}>
            <Ionicons name="warning-outline" size={17} color="#FFFFFF" />
            <Text style={styles.actionBtnText}>+ Lapor Kerusakan</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Main Type Tabs: Semua | Preventive | Corrective */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'all', label: 'Semua' },
            { key: 'preventive', label: `Preventive (${activeSchedules.length})` },
            { key: 'corrective', label: `Corrective (${openCmCount} aktif)` },
          ] as Array<{ key: MaintenanceTab; label: string }>
        ).map((t) => {
          const active = activeTab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.tabPill, active && styles.tabPillActive]}
              onPress={() => setActiveTab(t.key)}
              activeOpacity={0.75}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Urgency Filter Chips */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterChip, selectedFilter === 'all' && styles.filterChipActive]}
          onPress={() => setSelectedFilter('all')}
        >
          <Text style={[styles.filterChipText, selectedFilter === 'all' && styles.filterChipTextActive]}>
            Semua
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            selectedFilter === 'urgent' && styles.filterChipDanger,
          ]}
          onPress={() => setSelectedFilter('urgent')}
        >
          <Text
            style={[
              styles.filterChipText,
              selectedFilter === 'urgent' && styles.filterChipTextActive,
            ]}
          >
            Mendesak ({urgentScheduleCount + openCmCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.filterChip,
            selectedFilter === 'upcoming' && styles.filterChipWarning,
          ]}
          onPress={() => setSelectedFilter('upcoming')}
        >
          <Text
            style={[
              styles.filterChipText,
              selectedFilter === 'upcoming' && styles.filterChipTextActive,
            ]}
          >
            7 Hari ({upcomingScheduleCount})
          </Text>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={PaperTheme.accentColor} />
          <Text style={styles.loadingText}>Memuat data maintenance...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 40) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={PaperTheme.accentColor}
              colors={[PaperTheme.accentColor]}
            />
          }
        >
          {/* SECTION 1: MASTER JADWAL PREVENTIVE MAINTENANCE */}
          {activeTab !== 'corrective' && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeader}>
                JADWAL PREVENTIVE MAINTENANCE ({displayedSchedules.length})
              </Text>

              {displayedSchedules.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="calendar-clear-outline" size={32} color={PaperTheme.textMuted} />
                  <Text style={styles.emptyCardTitle}>Tidak ada jadwal PM</Text>
                  <Text style={styles.emptyCardSub}>
                    {!isGlobalMode
                      ? 'Tambahkan jadwal rutin (mingguan/bulanan/tahunan) untuk pengingat otomatis.'
                      : 'Tidak ada jadwal preventive yang cocok dengan filter saat ini.'}
                  </Text>
                </View>
              ) : (
                displayedSchedules.map((sched) => (
                  <View
                    key={sched.scheduleId}
                    style={[
                      styles.card,
                      sched.isActive !== 'Y' && { opacity: 0.6 },
                    ]}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={styles.typePillPm}>
                        <Ionicons name="repeat-outline" size={12} color={PaperTheme.accentColor} />
                        <Text style={styles.typePillPmText}>
                          {formatIntervalLabel(sched.intervalValue, sched.intervalUnit)}
                        </Text>
                      </View>
                      {renderDueBadge(sched)}
                    </View>

                    <Text style={styles.cardTitle}>{sched.title}</Text>
                    {isGlobalMode ? (
                      <Text style={styles.cardAssetSub} numberOfLines={1}>
                        {sched.assetId} • {sched.descs}
                      </Text>
                    ) : null}

                    <View style={styles.metaGrid}>
                      <View style={styles.metaItem}>
                        <Ionicons name="calendar-outline" size={14} color={PaperTheme.textSecondary} />
                        <Text style={styles.metaText}>Jatuh Tempo: {sched.nextDueDate || '-'}</Text>
                      </View>
                      <View style={styles.metaItem}>
                        <Ionicons name="person-outline" size={14} color={PaperTheme.textSecondary} />
                        <Text style={styles.metaText}>PIC: {sched.pic || 'Umum'}</Text>
                      </View>
                    </View>

                    {sched.lastPerformedDate ? (
                      <Text style={styles.lastDoneText}>
                        Terakhir dikerjakan: {sched.lastPerformedDate}
                      </Text>
                    ) : null}

                    <View style={styles.cardActions}>
                      {sched.isActive === 'Y' ? (
                        <TouchableOpacity
                          style={styles.completePmBtn}
                          onPress={() => openCompletePmModal(sched)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="checkmark-done-outline" size={16} color="#FFFFFF" />
                          <Text style={styles.completePmBtnText}>Selesaikan PM</Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        style={styles.secondaryCardBtn}
                        onPress={() => openEditPmModal(sched)}
                      >
                        <Ionicons name="create-outline" size={15} color={PaperTheme.textPrimary} />
                        <Text style={styles.secondaryCardBtnText}>Edit</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.secondaryCardBtn}
                        onPress={() => handleTogglePmSchedule(sched)}
                      >
                        <Ionicons
                          name={sched.isActive === 'Y' ? 'pause-circle-outline' : 'play-circle-outline'}
                          size={15}
                          color={sched.isActive === 'Y' ? PaperTheme.danger : PaperTheme.success}
                        />
                        <Text
                          style={[
                            styles.secondaryCardBtnText,
                            { color: sched.isActive === 'Y' ? PaperTheme.danger : PaperTheme.success },
                          ]}
                        >
                          {sched.isActive === 'Y' ? 'Nonaktifkan' : 'Aktifkan'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          {/* SECTION 2: RIWAYAT LOGBOOK & TIKET CORRECTIVE */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeader}>
              {activeTab === 'corrective'
                ? `TIKET CORRECTIVE MAINTENANCE (${displayedHeaders.length})`
                : activeTab === 'preventive'
                  ? `RIWAYAT EKSEKUSI PREVENTIVE (${displayedHeaders.length})`
                  : `RIWAYAT LOG BOOK & TIKET (${displayedHeaders.length})`}
            </Text>

            {displayedHeaders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="documents-outline" size={32} color={PaperTheme.textMuted} />
                <Text style={styles.emptyCardTitle}>Belum ada transaksi</Text>
                <Text style={styles.emptyCardSub}>
                  {activeTab === 'corrective'
                    ? 'Belum ada laporan kerusakan yang cocok dengan filter.'
                    : 'Belum ada riwayat perawatan tercatat.'}
                </Text>
              </View>
            ) : (
              displayedHeaders.map((item) => {
                const isCm = item.maintenanceType === 'CORRECTIVE';
                const statusStyle = getStatusBadgeStyle(item.status);
                const prioStyle = isCm ? getPriorityStyle(item.priority) : null;

                return (
                  <TouchableOpacity
                    key={item.rowId}
                    style={styles.card}
                    onPress={() => handleSelectHeader(item)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={styles.badgesLeft}>
                        <View style={isCm ? styles.typePillCm : styles.typePillPm}>
                          <Text style={isCm ? styles.typePillCmText : styles.typePillPmText}>
                            {isCm ? 'CORRECTIVE' : 'PREVENTIVE'}
                          </Text>
                        </View>
                        {prioStyle ? (
                          <View style={[styles.badge, { backgroundColor: prioStyle.bg }]}>
                            <Text style={[styles.badgeText, { color: prioStyle.text }]}>
                              {prioStyle.label}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={[styles.badge, { backgroundColor: statusStyle.bg }]}>
                        <Text style={[styles.badgeText, { color: statusStyle.text }]}>
                          {statusStyle.label}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {item.jadwalPerawatan || item.logMasalah || item.hasilPemeriksaan || 'Maintenance'}
                    </Text>

                    {isGlobalMode ? (
                      <Text style={styles.cardAssetSub} numberOfLines={1}>
                        {item.assetId} • {item.descs}
                      </Text>
                    ) : null}

                    <Text style={styles.cardBodyPreview} numberOfLines={2}>
                      {isCm
                        ? item.logMasalah || item.hasilPemeriksaan
                        : item.hasilPemeriksaan}
                    </Text>

                    <View style={styles.metaGrid}>
                      <View style={styles.metaItem}>
                        <Ionicons name="time-outline" size={14} color={PaperTheme.textSecondary} />
                        <Text style={styles.metaText}>{item.tglTransaksi || '-'}</Text>
                      </View>
                      <View style={styles.metaItem}>
                        <Ionicons name="person-outline" size={14} color={PaperTheme.textSecondary} />
                        <Text style={styles.metaText}>PIC: {item.pic || 'Umum'}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </ScrollView>
      )}

      {/* MODAL 1: ADD / EDIT MASTER PM SCHEDULE */}
      <Modal
        visible={isPmModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsPmModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingScheduleId ? 'Edit Jadwal PM' : 'Tambah Jadwal PM Rutin'}
              </Text>
              <TouchableOpacity onPress={() => setIsPmModalVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Nama Jadwal Rutin *</Text>
              <TextInput
                style={styles.input}
                placeholder="Misal: Warming Up Mingguan, Ganti Oli 6 Bulanan"
                value={pmTitle}
                onChangeText={setPmTitle}
              />

              <Text style={styles.inputLabel}>Interval Pengulangan *</Text>
              <View style={styles.intervalRow}>
                <TextInput
                  style={[styles.input, { width: 80, textAlign: 'center', marginBottom: 0 }]}
                  keyboardType="numeric"
                  value={pmIntervalValue}
                  onChangeText={setPmIntervalValue}
                />
                <View style={styles.unitChipsRow}>
                  {INTERVAL_UNITS.map((u) => (
                    <TouchableOpacity
                      key={u.value}
                      style={[
                        styles.unitChip,
                        pmIntervalUnit === u.value && styles.unitChipActive,
                      ]}
                      onPress={() => setPmIntervalUnit(u.value)}
                    >
                      <Text
                        style={[
                          styles.unitChipText,
                          pmIntervalUnit === u.value && styles.unitChipTextActive,
                        ]}
                      >
                        {u.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <Text style={[styles.inputLabel, { marginTop: 14 }]}>
                Tanggal Jatuh Tempo Berikutnya *
              </Text>
              <TouchableOpacity
                style={styles.dateButton}
                onPress={() => setShowPmDatePicker(true)}
              >
                <Ionicons name="calendar-outline" size={18} color={PaperTheme.accentColor} />
                <Text style={styles.dateButtonText}>{pmNextDueDate || 'Pilih Tanggal'}</Text>
              </TouchableOpacity>
              {showPmDatePicker && (
                <DateTimePicker
                  value={pmPickerDate}
                  mode="date"
                  display="default"
                  onChange={handlePmDateChange}
                />
              )}

              <View style={{ marginTop: 14 }}>
                <PicPicker
                  label="PIC Default Jadwal"
                  value={pmPic}
                  users={activeUsers}
                  onChange={setPmPic}
                  allowEmpty
                  emptyLabel="Ikuti PIC default aset"
                  helperText="Perubahan PIC di sini berlaku permanen untuk siklus & pengingat FCM berikutnya (tidak mengubah riwayat logbook lama)."
                />
              </View>

              <Text style={styles.inputLabel}>Catatan / Checklist</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Langkah pemeriksaan rutin..."
                value={pmNotes}
                onChangeText={setPmNotes}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsPmModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSavePmSchedule}
                disabled={isSavingPm}
              >
                {isSavingPm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Simpan Jadwal</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 2: COMPLETE / EXECUTE PM SCHEDULE */}
      <Modal
        visible={isCompletePmVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsCompletePmVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Selesaikan Preventive Maintenance</Text>
              <TouchableOpacity onPress={() => setIsCompletePmVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              {completingSchedule ? (
                <View style={styles.infoBanner}>
                  <Ionicons name="information-circle-outline" size={18} color={PaperTheme.accentColor} />
                  <Text style={styles.infoBannerText}>
                    {completingSchedule.title} ({formatIntervalLabel(completingSchedule.intervalValue, completingSchedule.intervalUnit)}). Jadwal jatuh tempo berikutnya akan otomatis dimajukan setelah disimpan.
                  </Text>
                </View>
              ) : null}

              <PicPicker
                label="PIC Pelaksana (Eksekusi Kali Ini)"
                value={completePic}
                users={activeUsers}
                onChange={setCompletePic}
                helperText="Ubah hanya jika dikerjakan oleh teknisi pengganti/backup untuk 1x eksekusi ini saja (tidak mengubah PIC tetap jadwal)."
              />

              <Text style={styles.inputLabel}>Hasil Pemeriksaan *</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Misal: Tegangan stabil 380V, kondisi normal"
                value={completeHasil}
                onChangeText={setCompleteHasil}
              />

              <Text style={styles.inputLabel}>Temuan / Log Masalah (Opsional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Kosongkan jika tidak ada kendala"
                value={completeLogMasalah}
                onChangeText={setCompleteLogMasalah}
              />

              <Text style={styles.inputLabel}>Perijinan / Sertifikasi (Opsional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Nomor sertifikat / masa berlaku"
                value={completeSertifikasi}
                onChangeText={setCompleteSertifikasi}
              />

              <Text style={styles.inputLabel}>Catatan Teknis (Opsional)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Tindakan pelumasan, penggantian filter, dll."
                value={completeCatatan}
                onChangeText={setCompleteCatatan}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsCompletePmVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: PaperTheme.success }]}
                onPress={handleCompletePm}
                disabled={isCompletingPm}
              >
                {isCompletingPm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Selesaikan PM</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 3: CREATE / EDIT CORRECTIVE TICKET (OR EDIT LOG) */}
      <Modal
        visible={isCmModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsCmModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingRowId
                  ? editingType === 'CORRECTIVE'
                    ? 'Edit Tiket Corrective'
                    : 'Edit Catatan Preventive'
                  : 'Lapor Kerusakan (Corrective)'}
              </Text>
              <TouchableOpacity onPress={() => setIsCmModalVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Judul / Ringkasan *</Text>
              <TextInput
                style={styles.input}
                placeholder="Misal: AC Ruang Meeting Bocor, Ban Forklift Retak"
                value={cmTitle}
                onChangeText={setCmTitle}
              />

              {editingType === 'CORRECTIVE' ? (
                <>
                  <Text style={styles.inputLabel}>Prioritas Kerusakan</Text>
                  <View style={styles.priorityRow}>
                    {PRIORITY_OPTIONS.map((p) => {
                      const active = cmPriority === p;
                      return (
                        <TouchableOpacity
                          key={p}
                          style={[styles.prioChip, active && styles.prioChipActive]}
                          onPress={() => setCmPriority(p)}
                        >
                          <Text style={[styles.prioChipText, active && styles.prioChipTextActive]}>
                            {p}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : null}

              <PicPicker
                label={editingType === 'CORRECTIVE' ? 'PIC Teknisi yang Ditugaskan' : 'PIC Pelaksana'}
                value={cmPic}
                users={activeUsers}
                onChange={setCmPic}
                helperText="Pilih userId aktif dari secUser agar notifikasi & tanggung jawab tercatat valid."
              />

              <Text style={styles.inputLabel}>
                {editingType === 'CORRECTIVE' ? 'Deskripsi Kerusakan / Masalah *' : 'Log Masalah'}
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Jelaskan gejala kerusakan, lokasi spesifik, atau dampak operasional..."
                value={cmLogMasalah}
                onChangeText={setCmLogMasalah}
              />

              <Text style={styles.inputLabel}>
                {editingType === 'CORRECTIVE' ? 'Hasil Pemeriksaan Awal (Opsional)' : 'Hasil Pemeriksaan *'}
              </Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Hasil pengecekan awal..."
                value={cmHasilPemeriksaan}
                onChangeText={setCmHasilPemeriksaan}
              />

              <Text style={styles.inputLabel}>Catatan Teknis</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Kebutuhan sparepart, tindakan sementara, dll."
                value={cmCatatanTeknis}
                onChangeText={setCmCatatanTeknis}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsCmModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  editingType === 'CORRECTIVE' && { backgroundColor: PaperTheme.danger },
                ]}
                onPress={handleSaveCmOrLog}
                disabled={isSavingCm}
              >
                {isSavingCm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Simpan</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 4: DETAIL LOGBOOK / CORRECTIVE TICKET */}
      <Modal
        visible={isDetailModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsDetailModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {selectedDetail?.maintenanceType === 'CORRECTIVE'
                  ? 'Detail Corrective'
                  : 'Detail Preventive'}
              </Text>
              <TouchableOpacity onPress={() => setIsDetailModalVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            {isDetailLoading || !selectedDetail ? (
              <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color={PaperTheme.accentColor} />
              </View>
            ) : (
              <>
                <ScrollView style={styles.modalBody}>
                  <View style={styles.detailBadgesRow}>
                    <View
                      style={
                        selectedDetail.maintenanceType === 'CORRECTIVE'
                          ? styles.typePillCm
                          : styles.typePillPm
                      }
                    >
                      <Text
                        style={
                          selectedDetail.maintenanceType === 'CORRECTIVE'
                            ? styles.typePillCmText
                            : styles.typePillPmText
                        }
                      >
                        {selectedDetail.maintenanceType || 'PREVENTIVE'}
                      </Text>
                    </View>
                    {selectedDetail.priority ? (
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor:
                              getPriorityStyle(selectedDetail.priority)?.bg || '#F1F3F5',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            {
                              color:
                                getPriorityStyle(selectedDetail.priority)?.text ||
                                PaperTheme.textPrimary,
                            },
                          ]}
                        >
                          {selectedDetail.priority}
                        </Text>
                      </View>
                    ) : null}
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: getStatusBadgeStyle(selectedDetail.status).bg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: getStatusBadgeStyle(selectedDetail.status).text },
                        ]}
                      >
                        {getStatusBadgeStyle(selectedDetail.status).label}
                      </Text>
                    </View>
                  </View>

                  <DetailField label="Aset" value={`${selectedDetail.assetId} • ${selectedDetail.descs}`} />
                  <DetailField label="Judul / Jadwal" value={selectedDetail.jadwalPerawatan || '-'} />
                  <DetailField label="Tanggal Pencatatan" value={selectedDetail.tglTransaksi || '-'} />
                  {selectedDetail.reportedBy ? (
                    <DetailField label="Pelapor" value={selectedDetail.reportedBy} />
                  ) : null}
                  <DetailField label="PIC Teknisi" value={selectedDetail.pic || 'Umum'} />
                  {selectedDetail.completedDate ? (
                    <DetailField label="Tanggal Selesai" value={selectedDetail.completedDate} />
                  ) : null}
                  <DetailField label="Log Masalah" value={selectedDetail.logMasalah || '-'} />
                  <DetailField label="Hasil Pemeriksaan / Perbaikan" value={selectedDetail.hasilPemeriksaan || '-'} />
                  <DetailField label="Catatan Teknis" value={selectedDetail.catatanTeknis || '-'} />
                  {selectedDetail.perijinanSertifikasi ? (
                    <DetailField label="Perijinan / Sertifikasi" value={selectedDetail.perijinanSertifikasi} />
                  ) : null}
                </ScrollView>

                <View style={styles.detailFooter}>
                  {selectedDetail.maintenanceType === 'CORRECTIVE' &&
                  !isItemClosed(selectedDetail.status) ? (
                    <>
                      {(selectedDetail.status || 'OPEN').toUpperCase() === 'OPEN' ? (
                        <TouchableOpacity
                          style={[styles.detailActionBtn, { backgroundColor: PaperTheme.accentColor }]}
                          onPress={() => openStartWorkModal(selectedDetail)}
                        >
                          <Ionicons name="play-outline" size={16} color="#FFFFFF" />
                          <Text style={styles.detailActionBtnText}>Mulai Kerjakan</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={[styles.detailActionBtn, { backgroundColor: PaperTheme.success }]}
                        onPress={() => openSolveCmModal(selectedDetail)}
                      >
                        <Ionicons name="checkmark-done-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.detailActionBtnText}>Selesaikan</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}

                  {selectedDetail.maintenanceType === 'CORRECTIVE' &&
                  isItemClosed(selectedDetail.status) ? (
                    <TouchableOpacity
                      style={[styles.detailActionBtn, { backgroundColor: PaperTheme.warning }]}
                      onPress={() => handleReopenTicket(selectedDetail)}
                    >
                      <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.detailActionBtnText}>Buka Kembali</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.detailActionBtn, { backgroundColor: PaperTheme.pillBg, borderWidth: 1, borderColor: PaperTheme.paperBorder }]}
                    onPress={() => openEditLogModal(selectedDetail)}
                  >
                    <Ionicons name="create-outline" size={16} color={PaperTheme.textPrimary} />
                    <Text style={[styles.detailActionBtnText, { color: PaperTheme.textPrimary }]}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* MODAL 5: START WORK (IN_PROGRESS) FOR CM */}
      <Modal
        visible={isStartWorkVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsStartWorkVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Mulai Kerjakan Tiket</Text>
              <TouchableOpacity onPress={() => setIsStartWorkVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <PicPicker
                label="Assign / Konfirmasi PIC Teknisi"
                value={startWorkPic}
                users={activeUsers}
                onChange={setStartWorkPic}
              />
              <Text style={styles.inputLabel}>Catatan Awal Pengerjaan</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Rencana perbaikan atau diagnosa awal..."
                value={startWorkCatatan}
                onChangeText={setStartWorkCatatan}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsStartWorkVisible(false)}>
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleStartWork}
                disabled={isStartingWork}
              >
                {isStartingWork ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Mulai (IN PROGRESS)</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 6: SOLVE CORRECTIVE TICKET (CLOSED) */}
      <Modal
        visible={isSolveCmVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsSolveCmVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Selesaikan Perbaikan (CLOSED)</Text>
              <TouchableOpacity onPress={() => setIsSolveCmVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <PicPicker
                label="PIC Teknisi Penyelesaian"
                value={solvePic}
                users={activeUsers}
                onChange={setSolvePic}
              />
              <Text style={styles.inputLabel}>Hasil Perbaikan *</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Jelaskan hasil perbaikan dan kondisi akhir aset..."
                value={solveHasil}
                onChangeText={setSolveHasil}
              />
              <Text style={styles.inputLabel}>Catatan Teknis / Sparepart</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Komponen yang diganti, rekomendasi lanjutan..."
                value={solveCatatan}
                onChangeText={setSolveCatatan}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsSolveCmVisible(false)}>
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, { backgroundColor: PaperTheme.success }]}
                onPress={handleSolveCm}
                disabled={isSubmittingSolve}
              >
                {isSubmittingSolve ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Tutup Tiket (CLOSED)</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailField}>
      <Text style={styles.detailFieldLabel}>{label}</Text>
      <Text style={styles.detailFieldValue}>{value}</Text>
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
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleContainer: {
    flex: 1,
    alignItems: 'center',
  },
  screenTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  screenSubtitle: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  pmActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentColor,
    borderRadius: 10,
    paddingVertical: 11,
  },
  cmActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.danger,
    borderRadius: 10,
    paddingVertical: 11,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: PaperTheme.accentColor,
    borderColor: PaperTheme.accentColor,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  filterChipActive: {
    backgroundColor: PaperTheme.textPrimary,
    borderColor: PaperTheme.textPrimary,
  },
  filterChipDanger: {
    backgroundColor: PaperTheme.danger,
    borderColor: PaperTheme.danger,
  },
  filterChipWarning: {
    backgroundColor: PaperTheme.warning,
    borderColor: PaperTheme.warning,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: PaperTheme.textSecondary,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  sectionBlock: {
    marginBottom: 18,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  emptyCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  emptyCardSub: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  card: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 14,
    marginBottom: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  badgesLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  typePillPm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  typePillPmText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  typePillCm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.dangerLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  typePillCmText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.danger,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    marginBottom: 4,
  },
  cardAssetSub: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.accentColor,
    marginBottom: 6,
  },
  cardBodyPreview: {
    fontSize: 13,
    color: PaperTheme.textSecondary,
    lineHeight: 18,
    marginBottom: 8,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    fontWeight: '500',
  },
  lastDoneText: {
    fontSize: 11,
    color: PaperTheme.textMuted,
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderLight,
  },
  completePmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PaperTheme.success,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  completePmBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  secondaryCardBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: PaperTheme.cardBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  modalBody: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderColor,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: PaperTheme.textPrimary,
    marginBottom: 14,
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  unitChipsRow: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  unitChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  unitChipActive: {
    backgroundColor: PaperTheme.accentColor,
    borderColor: PaperTheme.accentColor,
  },
  unitChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  unitChipTextActive: {
    color: '#FFFFFF',
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  dateButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  infoBanner: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: PaperTheme.accentLight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    color: PaperTheme.accentColor,
    lineHeight: 18,
    fontWeight: '500',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  prioChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
  },
  prioChipActive: {
    backgroundColor: PaperTheme.danger,
    borderColor: PaperTheme.danger,
  },
  prioChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  prioChipTextActive: {
    color: '#FFFFFF',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  submitBtn: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.accentColor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  detailBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  detailField: {
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderColor,
  },
  detailFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  detailFieldValue: {
    fontSize: 14,
    color: PaperTheme.textPrimary,
    lineHeight: 20,
  },
  detailFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderColor,
  },
  detailActionBtn: {
    flex: 1,
    minWidth: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  detailActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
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
import { Image } from 'expo-image';
import { API_BASE_URL } from '@/constants/api';
import { PERMISSIONS } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import { usePermissions } from '@/hooks/use-permissions';
import { PicPicker } from '@/components/pic-picker';
import { CalendarScale, MaintenanceCalendar } from '@/components/maintenance-calendar';
import { PhotoStagePicker } from '@/components/photo-stage-picker';
import { PhotoGallery } from '@/components/photo-gallery';
import {
  CalendarEventItem,
  CalendarMonthSummary,
  fetchActiveUsers,
  fetchMaintenanceCalendar,
  fetchMaintenanceCalendarYear,
  fetchPmSchedules,
  formatIntervalLabel,
  getHoldCategoryLabel,
  HOLD_CATEGORY_OPTIONS,
  HoldCategory,
  IntervalUnit,
  LocalPhotoFile,
  LogbookPhotoItem,
  LogbookStatusHistoryItem,
  MaintenanceType,
  PmScheduleItem,
  savePmSchedule,
  startPmSchedule,
  TicketPriority,
  togglePmSchedule,
} from '../services/logBookService';
import {
  resolveAssetEscalation,
  ResolvedAssetAccess,
} from '../services/escalationService';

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
  submittedBy?: string;
  submittedDate?: string;
  closedBy?: string;
  closedLevel?: string;
  closeNotes?: string;
  rejectionReason?: string;
  holdCategory?: string;
  holdReason?: string;
  estimatedResumeDate?: string;
  estimatedResumeDateIso?: string;
  holdStartedAt?: string;
  holdBy?: string;
  handlingCycle?: number;
  submissionRevision?: number;
  beforePhotoCount?: number;
  afterPhotoCount?: number;
}

interface LogBookDetail extends LogBookHeader {
  jadwalPerawatan: string;
  logMasalah: string;
  perijinanSertifikasi: string;
  catatanTeknis: string;
  photos?: LogbookPhotoItem[];
  statusHistory?: LogbookStatusHistoryItem[];
}

type MaintenanceTab = 'all' | 'preventive' | 'corrective';
type DueFilter = 'all' | 'urgent' | 'upcoming' | 'on_hold';
type ViewMode = 'list' | 'calendar';

const getTodayIsoLocal = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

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
      return { bg: PaperTheme.dangerLight, text: PaperTheme.danger, label: 'CRITICAL' };
    case 'HIGH':
      return { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'HIGH' };
    case 'MEDIUM':
      return { bg: PaperTheme.infoLight, text: PaperTheme.info, label: 'MEDIUM' };
    case 'LOW':
      return { bg: PaperTheme.inputBg, text: PaperTheme.textSecondary, label: 'LOW' };
    default:
      return null;
  }
};

const getStatusBadgeStyle = (status?: string) => {
  const s = (status || 'OPEN').toUpperCase();
  if (s === 'CLOSED' || s === 'SOLVED' || s === 'SELESAI') {
    return { bg: PaperTheme.successLight, text: PaperTheme.success, label: 'CLOSED' };
  }
  if (s === 'WAITING_APPROVAL') {
    return { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'MENUNGGU APPROVAL' };
  }
  if (s === 'ON_HOLD') {
    return { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'ON HOLD' };
  }
  if (s === 'IN_PROGRESS') {
    return { bg: PaperTheme.accentLight, text: PaperTheme.accentColor, label: 'IN PROGRESS' };
  }
  return { bg: PaperTheme.infoLight, text: PaperTheme.info, label: 'OPEN' };
};

const getHistoryActionMeta = (action: string) => {
  switch (action.toUpperCase()) {
    case 'CREATE':
      return { label: 'Tiket Dibuat', dotColor: PaperTheme.warning };
    case 'START_WORK':
      return { label: 'Mulai Kerjakan', dotColor: PaperTheme.info };
    case 'START_PM':
      return { label: 'PM Dimulai', dotColor: PaperTheme.info };
    case 'HOLD':
      return { label: 'Ditunda (On Hold)', dotColor: PaperTheme.warning };
    case 'RESUME':
      return { label: 'Dilanjutkan (Resume)', dotColor: PaperTheme.info };
    case 'SUBMIT_CLOSE':
      return { label: 'Diajukan Tutup', dotColor: PaperTheme.accentColor };
    case 'APPROVE_CLOSE':
      return { label: 'Disetujui & Ditutup', dotColor: PaperTheme.success };
    case 'DIRECT_CLOSE':
      return { label: 'Ditutup Langsung', dotColor: PaperTheme.success };
    case 'REJECT':
      return { label: 'Dikembalikan (Reject)', dotColor: PaperTheme.danger };
    case 'REOPEN':
      return { label: 'Dibuka Kembali', dotColor: PaperTheme.warning };
    default:
      return { label: action, dotColor: PaperTheme.textSecondary };
  }
};

const computeHoldDurationDays = (holdStartedAt?: string): number | null => {
  if (!holdStartedAt) return null;
  const isoDate = holdStartedAt.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const startUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((todayUtc - startUtc) / 86_400_000));
};

export default function LogBookScreen({ embeddedInTab = false }: { embeddedInTab?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const {
    rowId,
    assetId,
    descs,
    filter: initialFilter,
    tab: initialTab,
    action: initialAction,
    view: initialView,
    scheduleId: linkedScheduleId,
  } = useLocalSearchParams<{
    rowId?: string;
    assetId?: string;
    descs?: string;
    filter?: string;
    tab?: string;
    action?: string;
    view?: string;
    scheduleId?: string;
  }>();

  const isGlobalMode = !assetId && !rowId;

  const { can } = usePermissions();
  const canViewMaintenance = can(PERMISSIONS.MAINTENANCE_VIEW);
  const canCreateMaintenance = can(PERMISSIONS.MAINTENANCE_CREATE);
  const canExecuteMaintenance = can(PERMISSIONS.MAINTENANCE_EXECUTE);
  const canHoldMaintenance = can(PERMISSIONS.MAINTENANCE_HOLD);
  const canApproveMaintenance = can(PERMISSIONS.MAINTENANCE_APPROVE);
  const canCloseMaintenance = can(PERMISSIONS.MAINTENANCE_CLOSE);
  const canReopenMaintenance = can(PERMISSIONS.MAINTENANCE_REOPEN);
  const canManageSchedule = can(PERMISSIONS.MAINTENANCE_SCHEDULE_MANAGE);
  const canCreateFinding = can(PERMISSIONS.FINDING_CREATE);

  const [viewMode, setViewMode] = useState<ViewMode>(
    initialView === 'calendar' ? 'calendar' : 'list',
  );
  const [calendarScale, setCalendarScale] = useState<CalendarScale>('month');
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => getTodayIsoLocal());
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [calendarYearMonths, setCalendarYearMonths] = useState<CalendarMonthSummary[]>([]);
  const [calendarNearestPrevDate, setCalendarNearestPrevDate] = useState<string | null>(null);
  const [calendarNearestNextDate, setCalendarNearestNextDate] = useState<string | null>(null);
  const [isCalendarLoading, setIsCalendarLoading] = useState(false);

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
        : initialFilter === 'on_hold'
          ? 'on_hold'
          : 'all',
  );

  const [authToken, setAuthToken] = useState('');
  const [currentUserId, setCurrentUserId] = useState('');
  const [activeUsers, setActiveUsers] = useState<string[]>([]);
  const [schedules, setSchedules] = useState<PmScheduleItem[]>([]);
  const [headers, setHeaders] = useState<LogBookHeader[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Detail modal
  const [selectedDetail, setSelectedDetail] = useState<LogBookDetail | null>(null);
  const [detailAccess, setDetailAccess] = useState<ResolvedAssetAccess | null>(null);
  const [isDetailModalVisible, setIsDetailModalVisible] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<LogbookPhotoItem | null>(null);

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

  // Start PM Modal (2-step PM lifecycle: Photo Before -> IN_PROGRESS)
  const [isStartPmVisible, setIsStartPmVisible] = useState(false);
  const [isStartingPm, setIsStartingPm] = useState(false);
  const [startingSchedule, setStartingSchedule] = useState<PmScheduleItem | null>(null);
  const [startPmPic, setStartPmPic] = useState('');
  const [startPmCatatan, setStartPmCatatan] = useState('');
  const [startPmPhotos, setStartPmPhotos] = useState<LocalPhotoFile[]>([]);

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

  // Detail modal inner view mode (avoids stacking multiple native Modals on iOS/Android)
  const [detailModalMode, setDetailModalMode] = useState<
    'detail' | 'startWork' | 'hold' | 'resume' | 'solve' | 'reject'
  >('detail');
  const pendingOpenCmModalRef = useRef(false);

  // Hold (IN_PROGRESS -> ON_HOLD) form state
  const [holdCategory, setHoldCategory] = useState<HoldCategory>('WAITING_PARTS');
  const [holdReason, setHoldReason] = useState('');
  const [holdEstDate, setHoldEstDate] = useState('');
  const [holdPickerDate, setHoldPickerDate] = useState(new Date());
  const [showHoldDatePicker, setShowHoldDatePicker] = useState(false);
  const [isHolding, setIsHolding] = useState(false);

  // Resume (ON_HOLD -> IN_PROGRESS) form state
  const [resumeNotes, setResumeNotes] = useState('');
  const [isResuming, setIsResuming] = useState(false);

  // Submit Approval / Close Ticket form state (CM & PM)
  const [solveMode, setSolveMode] = useState<'SUBMIT' | 'CLOSE'>('SUBMIT');
  const [isSubmittingSolve, setIsSubmittingSolve] = useState(false);
  const [solveHasil, setSolveHasil] = useState('');
  const [solveCatatan, setSolveCatatan] = useState('');
  const [solvePic, setSolvePic] = useState('');
  const [solveCloseNotes, setSolveCloseNotes] = useState('');

  // Reject Approval form state (Level 2+ / Admin -> IN_PROGRESS)
  const [rejectReason, setRejectReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);

  // Start Work (IN_PROGRESS) form state for CM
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
        setAuthToken(token);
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
              holdCategory: String(item.holdCategory || ''),
              holdReason: String(item.holdReason || ''),
              estimatedResumeDate: String(item.estimatedResumeDate || ''),
              estimatedResumeDateIso: String(item.estimatedResumeDateIso || ''),
              holdStartedAt: String(item.holdStartedAt || ''),
              holdBy: String(item.holdBy || ''),
              handlingCycle: Number(item.handlingCycle) || 1,
              submissionRevision: Number(item.submissionRevision) || 1,
              beforePhotoCount: Number(item.beforePhotoCount) || 0,
              afterPhotoCount: Number(item.afterPhotoCount) || 0,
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

  const fetchCalendarData = useCallback(
    async (
      year: number,
      month: number,
      showLoadingIndicator = true,
      scale: CalendarScale = calendarScale,
    ) => {
      if (showLoadingIndicator) setIsCalendarLoading(true);
      try {
        if (scale === 'year') {
          const res = await fetchMaintenanceCalendarYear(
            year,
            isGlobalMode ? undefined : assetId,
          );
          setCalendarYearMonths(res.months);
          setCalendarNearestPrevDate(res.nearestPrevDate ?? null);
          setCalendarNearestNextDate(res.nearestNextDate ?? null);
        } else {
          const res = await fetchMaintenanceCalendar(
            year,
            month,
            isGlobalMode ? undefined : assetId,
          );
          setCalendarEvents(res.events);
          setCalendarNearestPrevDate(res.nearestPrevDate ?? null);
          setCalendarNearestNextDate(res.nearestNextDate ?? null);
        }
      } finally {
        setIsCalendarLoading(false);
      }
    },
    [assetId, isGlobalMode, calendarScale],
  );

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  useEffect(() => {
    if (viewMode === 'calendar') {
      fetchCalendarData(calendarYear, calendarMonth, true, calendarScale);
    }
  }, [viewMode, calendarYear, calendarMonth, calendarScale, fetchCalendarData]);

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
    if (viewMode === 'calendar') {
      fetchCalendarData(calendarYear, calendarMonth, false);
    }
  }, [fetchAllData, viewMode, fetchCalendarData, calendarYear, calendarMonth]);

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
  const onHoldCount = useMemo(
    () => headers.filter((h) => (h.status || '').toUpperCase() === 'ON_HOLD').length,
    [headers],
  );

  const displayedSchedules = useMemo(() => {
    if (activeTab === 'corrective') return [];
    return schedules.filter((s) => {
      if (linkedScheduleId && s.scheduleId !== linkedScheduleId) return false;
      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'on_hold') {
        return (s.activeStatus || '').toUpperCase() === 'ON_HOLD';
      }
      if (s.isActive !== 'Y') return false;
      if (selectedFilter === 'urgent') {
        return s.statusDue === 'OVERDUE' || s.statusDue === 'TODAY';
      }
      if (selectedFilter === 'upcoming') {
        return s.statusDue === 'UPCOMING_7D';
      }
      return true;
    });
  }, [schedules, activeTab, selectedFilter, linkedScheduleId]);

  const displayedHeaders = useMemo(() => {
    return headers.filter((h) => {
      if (linkedScheduleId && h.scheduleId !== linkedScheduleId) return false;
      if (activeTab === 'preventive' && h.maintenanceType !== 'PREVENTIVE') return false;
      if (activeTab === 'corrective' && h.maintenanceType !== 'CORRECTIVE') return false;
      if (selectedFilter === 'all') return true;
      if (selectedFilter === 'on_hold') {
        return (h.status || '').toUpperCase() === 'ON_HOLD';
      }
      if (selectedFilter === 'urgent') {
        return h.maintenanceType === 'CORRECTIVE' && !isItemClosed(h.status);
      }
      if (selectedFilter === 'upcoming') {
        return false; // Upcoming 7d applies to PM schedules
      }
      return true;
    });
  }, [headers, activeTab, selectedFilter, linkedScheduleId]);

  const displayedCalendarEvents = useMemo(() => {
    return calendarEvents.filter((ev) => {
      if (activeTab === 'preventive' && ev.maintenanceType !== 'PREVENTIVE') return false;
      if (activeTab === 'corrective' && ev.maintenanceType !== 'CORRECTIVE') return false;
      return true;
    });
  }, [calendarEvents, activeTab]);

  const displayedCalendarYearMonths = useMemo(() => {
    const base: CalendarMonthSummary[] =
      calendarYearMonths.length === 12
        ? calendarYearMonths
        : Array.from({ length: 12 }, (_, idx) => ({
            month: idx + 1,
            historyPm: 0,
            historyCm: 0,
            upcomingPm: 0,
            overduePm: 0,
            openCm: 0,
            urgent: 0,
            total: 0,
            firstEventDate: null,
          }));

    if (activeTab === 'all') return base;
    return base.map((m) => {
      if (activeTab === 'preventive') {
        const urgent = m.overduePm;
        return {
          ...m,
          historyCm: 0,
          openCm: 0,
          urgent,
          total: m.historyPm + m.upcomingPm + urgent,
        };
      }
      const urgent = m.openCm;
      return {
        ...m,
        historyPm: 0,
        upcomingPm: 0,
        overduePm: 0,
        urgent,
        total: m.historyCm + urgent,
      };
    });
  }, [calendarYearMonths, activeTab]);

  const handleChangeCalendarMonth = (
    nextYear: number,
    nextMonth: number,
    focusDate?: string,
  ) => {
    setCalendarYear(nextYear);
    setCalendarMonth(nextMonth);
    if (focusDate && /^\d{4}-\d{2}-\d{2}$/.test(focusDate)) {
      setSelectedCalendarDate(focusDate);
      return;
    }
    const todayIso = getTodayIsoLocal();
    const prefix = `${nextYear}-${String(nextMonth).padStart(2, '0')}-`;
    setSelectedCalendarDate(todayIso.startsWith(prefix) ? todayIso : `${prefix}01`);
  };

  const handleChangeCalendarYear = (nextYear: number) => {
    setCalendarYear(nextYear);
  };

  const handleJumpToCalendarDate = (isoDate: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
    if (!match) return;
    const targetYear = Number(match[1]);
    const targetMonth = Number(match[2]);
    setCalendarScale('month');
    setCalendarYear(targetYear);
    setCalendarMonth(targetMonth);
    setSelectedCalendarDate(isoDate);
  };

  const handleCalendarLogPress = (ev: CalendarEventItem) => {
    if (!ev.rowId) return;
    handleSelectHeader({
      rowId: ev.rowId,
      assetId: ev.assetId,
      descs: ev.descs,
      noTransaksi: ev.noTransaksi,
      tglTransaksi: ev.displayDate,
      jadwalPerawatan: ev.title,
      hasilPemeriksaan: ev.hasilPemeriksaan,
      logMasalah: ev.logMasalah,
      pic: ev.pic,
      nextMaintenance: ev.nextDueDate || '',
      status: ev.status,
      maintenanceType: ev.maintenanceType,
      scheduleId: ev.scheduleId,
      priority: ev.priority,
    });
  };

  const handleCalendarCompletePmPress = (ev: CalendarEventItem) => {
    const matched = schedules.find((s) => s.scheduleId === ev.scheduleId);
    if (matched) {
      if (matched.activeRowId) {
        openActivePmDetail(matched);
      } else {
        openStartPmModal(matched);
      }
      return;
    }
    openStartPmModal({
      scheduleId: ev.scheduleId,
      assetId: ev.assetId,
      descs: ev.descs,
      title: ev.title,
      intervalValue: ev.intervalValue || 1,
      intervalUnit: ev.intervalUnit || 'MONTH',
      nextDueDate: ev.nextDueDate || ev.displayDate,
      nextDueDateIso: ev.date,
      lastPerformedDate: ev.lastPerformedDate || '',
      pic: ev.pic,
      schedulePic: ev.pic,
      notes: ev.notes || '',
      isActive: 'Y',
      diffDays: ev.diffDays ?? 0,
      statusDue: ev.statusDue || 'NORMAL',
    });
  };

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
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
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

  const openActivePmDetail = (sched: PmScheduleItem) => {
    if (!sched.activeRowId) return;
    handleSelectHeader({
      rowId: sched.activeRowId,
      assetId: sched.assetId,
      descs: sched.descs,
      noTransaksi: `PM-${sched.activeRowId.padStart(4, '0')}`,
      tglTransaksi: sched.nextDueDate || '',
      jadwalPerawatan: sched.title,
      hasilPemeriksaan: '',
      pic: sched.pic,
      nextMaintenance: sched.nextDueDate || '',
      status: sched.activeStatus || 'IN_PROGRESS',
      maintenanceType: 'PREVENTIVE',
      scheduleId: sched.scheduleId,
    });
  };

  const openStartPmModal = (sched: PmScheduleItem) => {
    setStartingSchedule(sched);
    setStartPmPic(sched.pic || currentUserId || '');
    setStartPmCatatan(sched.notes || '');
    setStartPmPhotos([]);
    setIsStartPmVisible(true);
  };

  const handleStartPm = async () => {
    if (!startingSchedule) return;
    if (startPmPhotos.length < 1) {
      Alert.alert('Photo Before Wajib', 'Unggah minimal 1 Photo Before sebelum memulai Preventive Maintenance.');
      return;
    }

    setIsStartingPm(true);
    const res = await startPmSchedule({
      scheduleId: startingSchedule.scheduleId,
      pic: startPmPic,
      catatanTeknis: startPmCatatan.trim(),
      files: startPmPhotos,
    });
    setIsStartingPm(false);

    if (res.ok) {
      const createdRowId = res.rowId;
      const schedCopy = startingSchedule;
      setIsStartPmVisible(false);
      setStartingSchedule(null);
      setStartPmPhotos([]);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
      Alert.alert(
        'PM Dimulai (IN PROGRESS)',
        `${res.message}\n\nLanjutkan dengan mengunggah Photo After dan Ajukan Tutup setelah pekerjaan selesai.`,
        createdRowId
          ? [
              { text: 'Nanti', style: 'cancel' },
              {
                text: 'Buka Detail PM',
                onPress: () =>
                  openActivePmDetail({
                    ...schedCopy,
                    activeRowId: createdRowId,
                    activeStatus: 'IN_PROGRESS',
                  }),
              },
            ]
          : undefined,
      );
    } else if (res.activeRowId) {
      const activeId = res.activeRowId;
      const schedCopy = startingSchedule;
      setIsStartPmVisible(false);
      setStartingSchedule(null);
      Alert.alert('Penanganan Aktif Sudah Ada', res.message, [
        { text: 'Tutup', style: 'cancel' },
        {
          text: 'Lihat Penanganan Aktif',
          onPress: () =>
            openActivePmDetail({
              ...schedCopy,
              activeRowId: activeId,
              activeStatus: 'IN_PROGRESS',
            }),
        },
      ]);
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

  const closeDetailModal = () => {
    setPreviewPhoto(null);
    setDetailModalMode('detail');
    setIsDetailModalVisible(false);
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
    pendingOpenCmModalRef.current = true;
    setDetailModalMode('detail');
    setIsDetailModalVisible(false);
    if (Platform.OS !== 'ios') {
      setTimeout(() => {
        if (pendingOpenCmModalRef.current) {
          pendingOpenCmModalRef.current = false;
          setIsCmModalVisible(true);
        }
      }, 150);
    }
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
      if (!editingRowId) {
        formData.append('status', editingStatus || 'OPEN');
      }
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
        if (viewMode === 'calendar') {
          fetchCalendarData(calendarYear, calendarMonth, false);
        }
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
    setPreviewPhoto(null);
    setDetailModalMode('detail');
    setIsDetailModalVisible(true);
    setIsDetailLoading(true);
    setDetailAccess(null);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        setIsDetailLoading(false);
        return;
      }
      setAuthToken(token);
      const formData = new FormData();
      formData.append('rowId', headerItem.rowId || '');
      const [response, access] = await Promise.all([
        fetch(`${API_BASE_URL}/readlogbookdetail`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        }),
        resolveAssetEscalation(headerItem.assetId),
      ]);
      setDetailAccess(access);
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
          holdCategory: String(d.holdCategory || ''),
          holdReason: String(d.holdReason || ''),
          estimatedResumeDate: String(d.estimatedResumeDate || ''),
          estimatedResumeDateIso: String(d.estimatedResumeDateIso || ''),
          holdStartedAt: String(d.holdStartedAt || ''),
          holdBy: String(d.holdBy || ''),
          handlingCycle: Number(d.handlingCycle) || 1,
          submissionRevision: Number(d.submissionRevision) || 1,
          beforePhotoCount: Number(d.beforePhotoCount) || 0,
          afterPhotoCount: Number(d.afterPhotoCount) || 0,
          photos: Array.isArray(d.photos) ? d.photos : [],
          statusHistory: Array.isArray(d.statusHistory) ? d.statusHistory : [],
        });
      } else {
        setSelectedDetail({
          ...headerItem,
          jadwalPerawatan: headerItem.jadwalPerawatan || '-',
          logMasalah: headerItem.logMasalah || '-',
          perijinanSertifikasi: '-',
          catatanTeknis: '-',
          photos: [],
        });
      }
    } catch {
      setSelectedDetail({
        ...headerItem,
        jadwalPerawatan: headerItem.jadwalPerawatan || '-',
        logMasalah: headerItem.logMasalah || '-',
        perijinanSertifikasi: '-',
        catatanTeknis: '-',
        photos: [],
      });
    } finally {
      setIsDetailLoading(false);
    }
  };

  const currentDetailCycle = selectedDetail?.handlingCycle || 1;
  const currentDetailRevision = selectedDetail?.submissionRevision || 1;

  const currentCycleBeforePhotos = useMemo(() => {
    const all = selectedDetail?.photos || [];
    return all.filter((p) => p.phase === 'BEFORE' && p.cycleNo === currentDetailCycle);
  }, [selectedDetail?.photos, currentDetailCycle]);

  const currentSlotAfterPhotos = useMemo(() => {
    const all = selectedDetail?.photos || [];
    return all.filter(
      (p) =>
        p.phase === 'AFTER' &&
        p.cycleNo === currentDetailCycle &&
        p.revisionNo === currentDetailRevision,
    );
  }, [selectedDetail?.photos, currentDetailCycle, currentDetailRevision]);

  const handleUpdateSlotPhotos = (phase: 'BEFORE' | 'AFTER', nextSlotPhotos: LogbookPhotoItem[]) => {
    setSelectedDetail((prev) => {
      if (!prev) return prev;
      const cycle = prev.handlingCycle || 1;
      const rev = prev.submissionRevision || 1;
      const others = (prev.photos || []).filter((p) => {
        if (phase === 'BEFORE') {
          return !(p.phase === 'BEFORE' && p.cycleNo === cycle);
        }
        return !(p.phase === 'AFTER' && p.cycleNo === cycle && p.revisionNo === rev);
      });
      const merged = [...others, ...nextSlotPhotos];
      return {
        ...prev,
        photos: merged,
        beforePhotoCount: merged.filter((p) => p.phase === 'BEFORE').length,
        afterPhotoCount: merged.filter((p) => p.phase === 'AFTER').length,
      };
    });
  };

  const openStartWorkModal = (detail: LogBookDetail) => {
    setStartWorkPic(detail.pic && detail.pic !== 'Umum' ? detail.pic : currentUserId);
    setStartWorkCatatan(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setDetailModalMode('startWork');
  };

  const openHoldModal = () => {
    setHoldCategory('WAITING_PARTS');
    setHoldReason('');
    setHoldEstDate('');
    setHoldPickerDate(new Date());
    setShowHoldDatePicker(false);
    setDetailModalMode('hold');
  };

  const handleHoldDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    setShowHoldDatePicker(false);
    if (event.type === 'set' && selectedDate) {
      setHoldPickerDate(selectedDate);
      setHoldEstDate(formatDateDMY(selectedDate));
    }
  };

  const handleHoldSubmit = async () => {
    if (!selectedDetail) return;
    if (!holdReason.trim()) {
      Alert.alert('Perhatian', 'Alasan hold wajib diisi.');
      return;
    }

    setIsHolding(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;

      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', selectedDetail.hasilPemeriksaan || '');
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', selectedDetail.catatanTeknis || '');
      formData.append('nextMaintenance', selectedDetail.nextMaintenance || '');
      formData.append('pic', selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', 'ON_HOLD');
      formData.append('holdCategory', holdCategory);
      formData.append('holdReason', holdReason.trim());
      if (holdEstDate.trim()) {
        formData.append('estimatedResumeDate', normalizeDateToISO(holdEstDate));
      }

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (!response.ok || first?.status === 'error') {
        throw new Error(first?.message || `Status ${response.status}`);
      }

      Alert.alert(
        'Status Diperbarui (ON HOLD)',
        `Pekerjaan "${selectedDetail.jadwalPerawatan || 'Maintenance'}" ditunda (${getHoldCategoryLabel(holdCategory)}).`,
      );
      setDetailModalMode('detail');
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal menunda pekerjaan.');
    } finally {
      setIsHolding(false);
    }
  };

  const openResumeModal = () => {
    setResumeNotes('');
    setDetailModalMode('resume');
  };

  const handleResumeSubmit = async () => {
    if (!selectedDetail) return;

    setIsResuming(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;

      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', selectedDetail.hasilPemeriksaan || '');
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', selectedDetail.catatanTeknis || '');
      formData.append('nextMaintenance', selectedDetail.nextMaintenance || '');
      formData.append('pic', selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', 'IN_PROGRESS');
      if (resumeNotes.trim()) {
        formData.append('resumeNotes', resumeNotes.trim());
      }

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (!response.ok || first?.status === 'error') {
        throw new Error(first?.message || `Status ${response.status}`);
      }

      Alert.alert(
        'Pekerjaan Dilanjutkan',
        `Status "${selectedDetail.jadwalPerawatan || 'Maintenance'}" kembali ke IN PROGRESS.`,
      );
      setDetailModalMode('detail');
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal melanjutkan pekerjaan.');
    } finally {
      setIsResuming(false);
    }
  };

  const handleStartWork = async () => {
    if (!selectedDetail) return;
    if (currentCycleBeforePhotos.length < 1) {
      Alert.alert(
        'Photo Before Wajib',
        'Unggah minimal 1 Photo Before sebelum memulai penanganan tiket.',
      );
      return;
    }
    setIsStartingWork(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;
      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', selectedDetail.hasilPemeriksaan || 'Sedang dikerjakan teknisi');
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', startWorkCatatan.trim());
      formData.append('nextMaintenance', '');
      formData.append('pic', startWorkPic || selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', 'IN_PROGRESS');

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (!response.ok || first?.status === 'error') {
        throw new Error(first?.message || `Status ${response.status}`);
      }

      Alert.alert(
        'Status Diperbarui',
        `Tiket "${selectedDetail.jadwalPerawatan || 'Corrective'}" sekarang berstatus IN PROGRESS.`,
      );
      setDetailModalMode('detail');
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal memperbarui status.');
    } finally {
      setIsStartingWork(false);
    }
  };

  const openSolveCmModal = (detail: LogBookDetail, mode: 'SUBMIT' | 'CLOSE' = 'SUBMIT') => {
    setSolveMode(mode);
    setSolveHasil(
      detail.hasilPemeriksaan && detail.hasilPemeriksaan !== 'Menunggu pemeriksaan teknisi'
        ? detail.hasilPemeriksaan
        : '',
    );
    setSolveCatatan(detail.catatanTeknis && detail.catatanTeknis !== '-' ? detail.catatanTeknis : '');
    setSolvePic(detail.pic && detail.pic !== 'Umum' ? detail.pic : currentUserId);
    setSolveCloseNotes('');
    setDetailModalMode('solve');
  };

  const handleSolveCm = async () => {
    if (!selectedDetail) return;
    const currentStatusUpper = (selectedDetail.status || 'OPEN').toUpperCase();

    if (solveMode === 'SUBMIT' && !solveHasil.trim()) {
      Alert.alert('Perhatian', 'Hasil pemeriksaan / perbaikan wajib diisi.');
      return;
    }
    if (solveMode === 'CLOSE' && !solveCloseNotes.trim()) {
      Alert.alert('Perhatian', 'Catatan penutupan wajib diisi saat menutup tiket.');
      return;
    }
    if (currentStatusUpper === 'OPEN' && solveMode === 'CLOSE') {
      if (currentCycleBeforePhotos.length < 1 || currentSlotAfterPhotos.length < 1) {
        Alert.alert(
          'Foto Wajib',
          'Menutup langsung dari status OPEN memerlukan minimal 1 Photo Before dan 1 Photo After.',
        );
        return;
      }
    } else if (currentStatusUpper === 'IN_PROGRESS') {
      if (currentSlotAfterPhotos.length < 1) {
        Alert.alert(
          'Photo After Wajib',
          'Unggah minimal 1 Photo After sebelum mengajukan penutupan atau menutup tiket.',
        );
        return;
      }
    }

    setIsSubmittingSolve(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;

      const targetStatus = solveMode === 'CLOSE' ? 'CLOSED' : 'WAITING_APPROVAL';
      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append(
        'hasilPemeriksaan',
        solveHasil.trim() || selectedDetail.hasilPemeriksaan || '',
      );
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', solveCatatan.trim());
      formData.append('nextMaintenance', selectedDetail.nextMaintenance || '');
      formData.append('pic', solvePic || selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', targetStatus);
      if (solveMode === 'CLOSE') {
        formData.append('closeNotes', solveCloseNotes.trim());
      }

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (!response.ok || first?.status === 'error') {
        throw new Error(first?.message || `Status ${response.status}`);
      }

      Alert.alert(
        solveMode === 'CLOSE' ? 'Tiket Ditutup (CLOSED)' : 'Diajukan untuk Approval',
        solveMode === 'CLOSE'
          ? `Tiket "${selectedDetail.jadwalPerawatan || 'Maintenance'}" berhasil ditutup.`
          : `Tiket "${selectedDetail.jadwalPerawatan || 'Maintenance'}" telah diajukan ke Level 2+ / Admin untuk ditutup.`,
      );
      setDetailModalMode('detail');
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal memperbarui status tiket.');
    } finally {
      setIsSubmittingSolve(false);
    }
  };

  const handleRejectApproval = async () => {
    if (!selectedDetail) return;
    if (!rejectReason.trim()) {
      Alert.alert('Perhatian', 'Alasan pengembalian wajib diisi.');
      return;
    }

    setIsRejecting(true);
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) return;

      const formData = new FormData();
      formData.append('rowId', selectedDetail.rowId);
      formData.append('assetId', selectedDetail.assetId);
      formData.append('maintenanceType', selectedDetail.maintenanceType || 'CORRECTIVE');
      formData.append('jadwalPerawatan', selectedDetail.jadwalPerawatan || '');
      formData.append('hasilPemeriksaan', selectedDetail.hasilPemeriksaan || '');
      formData.append('logMasalah', selectedDetail.logMasalah || '');
      formData.append('perijinanSertifikasi', selectedDetail.perijinanSertifikasi || '');
      formData.append('catatanTeknis', selectedDetail.catatanTeknis || '');
      formData.append('nextMaintenance', selectedDetail.nextMaintenance || '');
      formData.append('pic', selectedDetail.pic || '');
      if (selectedDetail.priority) formData.append('priority', selectedDetail.priority);
      formData.append('status', 'IN_PROGRESS');
      formData.append('rejectionReason', rejectReason.trim());

      const response = await fetch(`${API_BASE_URL}/savelogbook`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => null);
      const first = Array.isArray(result) ? result[0] : result;
      if (!response.ok || first?.status === 'error') {
        throw new Error(first?.message || `Status ${response.status}`);
      }

      Alert.alert('Dikembalikan', 'Tiket dikembalikan ke status IN PROGRESS untuk ditindaklanjuti.');
      setDetailModalMode('detail');
      setRejectReason('');
      setIsDetailModalVisible(false);
      setSelectedDetail(null);
      fetchAllData(false);
      if (viewMode === 'calendar') {
        fetchCalendarData(calendarYear, calendarMonth, false);
      }
    } catch (err: any) {
      Alert.alert('Gagal', err?.message || 'Gagal mengembalikan tiket.');
    } finally {
      setIsRejecting(false);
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
              if (viewMode === 'calendar') {
                fetchCalendarData(calendarYear, calendarMonth, false);
              }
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
        <View style={[styles.badge, { backgroundColor: PaperTheme.borderColor }]}>
          <Text style={[styles.badgeText, { color: '#57606A' }]}>NONAKTIF</Text>
        </View>
      );
    }
    if (sched.statusDue === 'OVERDUE') {
      return (
        <View style={[styles.badge, { backgroundColor: PaperTheme.dangerLight }]}>
          <Text style={[styles.badgeText, { color: PaperTheme.danger }]}>
            TERLAMBAT {Math.abs(sched.diffDays)}H
          </Text>
        </View>
      );
    }
    if (sched.statusDue === 'TODAY') {
      return (
        <View style={[styles.badge, { backgroundColor: PaperTheme.dangerLight }]}>
          <Text style={[styles.badgeText, { color: PaperTheme.danger }]}>HARI INI</Text>
        </View>
      );
    }
    if (sched.statusDue === 'UPCOMING_7D') {
      return (
        <View style={[styles.badge, { backgroundColor: PaperTheme.warningLight }]}>
          <Text style={[styles.badgeText, { color: PaperTheme.warning }]}>H-{sched.diffDays}</Text>
        </View>
      );
    }
    return (
      <View style={[styles.badge, { backgroundColor: PaperTheme.successLight }]}>
        <Text style={[styles.badgeText, { color: PaperTheme.success }]}>TERJADWAL</Text>
      </View>
    );
  };

  if (!canViewMaintenance) {
    return (
      <View
        style={[
          styles.screen,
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
          Akun Anda tidak memiliki izin untuk mengakses menu Maintenance & Log Book.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Top Bar (omitted when embedded inside the Maintenance tab, which uses the tab header) */}
      {!embeddedInTab && (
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
      )}

      {/* Asset Mode Action Buttons */}
      {!isGlobalMode && (canManageSchedule || canCreateMaintenance) && (
        <View style={styles.actionRow}>
          {canManageSchedule ? (
            <TouchableOpacity style={styles.pmActionBtn} onPress={openNewPmModal} activeOpacity={0.8}>
              <Ionicons name="calendar-outline" size={17} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>+ Jadwal PM</Text>
            </TouchableOpacity>
          ) : null}
          {canCreateMaintenance ? (
            <TouchableOpacity style={styles.cmActionBtn} onPress={openNewCmModal} activeOpacity={0.8}>
              <Ionicons name="warning-outline" size={17} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>+ Lapor Kerusakan</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Global Mode Field Finding Action Button */}
      {isGlobalMode && canCreateFinding && (
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.cmActionBtn}
            onPress={() => router.push('/create-finding')}
            activeOpacity={0.8}
          >
            <Ionicons name="warning-outline" size={17} color="#FFFFFF" />
            <Text style={styles.actionBtnText}>+ Lapor Temuan Lapangan (Area / Aset)</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* View Mode Toggle: List | Kalender */}
      <View style={styles.viewToggleRow}>
        <View style={styles.viewToggleContainer}>
          <TouchableOpacity
            style={[styles.viewToggleBtn, viewMode === 'list' && styles.viewToggleBtnActive]}
            onPress={() => setViewMode('list')}
            activeOpacity={0.75}
          >
            <Ionicons
              name="list-outline"
              size={16}
              color={viewMode === 'list' ? '#FFFFFF' : PaperTheme.textSecondary}
            />
            <Text
              style={[
                styles.viewToggleText,
                viewMode === 'list' && styles.viewToggleTextActive,
              ]}
            >
              List
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.viewToggleBtn, viewMode === 'calendar' && styles.viewToggleBtnActive]}
            onPress={() => setViewMode('calendar')}
            activeOpacity={0.75}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={viewMode === 'calendar' ? '#FFFFFF' : PaperTheme.textSecondary}
            />
            <Text
              style={[
                styles.viewToggleText,
                viewMode === 'calendar' && styles.viewToggleTextActive,
              ]}
            >
              Kalender
            </Text>
          </TouchableOpacity>
        </View>
      </View>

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

      {/* Urgency Filter Chips (List Mode only) */}
      {viewMode === 'list' && (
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

          <TouchableOpacity
            style={[
              styles.filterChip,
              selectedFilter === 'on_hold' && styles.filterChipHold,
            ]}
            onPress={() => setSelectedFilter('on_hold')}
          >
            <Text
              style={[
                styles.filterChipText,
                selectedFilter === 'on_hold' && styles.filterChipTextActive,
              ]}
            >
              On Hold ({onHoldCount})
            </Text>
          </TouchableOpacity>
        </View>
      )}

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
          {viewMode === 'calendar' ? (
            <MaintenanceCalendar
              year={calendarYear}
              month={calendarMonth}
              scale={calendarScale}
              selectedDate={selectedCalendarDate}
              events={displayedCalendarEvents}
              yearMonths={displayedCalendarYearMonths}
              nearestPrevDate={calendarNearestPrevDate}
              nearestNextDate={calendarNearestNextDate}
              isLoading={isCalendarLoading}
              isGlobalMode={isGlobalMode}
              onChangeScale={setCalendarScale}
              onSelectDate={setSelectedCalendarDate}
              onChangeMonth={handleChangeCalendarMonth}
              onChangeYear={handleChangeCalendarYear}
              onJumpToDate={handleJumpToCalendarDate}
              onPressLogEvent={handleCalendarLogPress}
              onPressCompletePm={handleCalendarCompletePmPress}
            />
          ) : (
            <>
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
                        sched.activeRowId ? (
                          <TouchableOpacity
                            style={[styles.completePmBtn, { backgroundColor: PaperTheme.accentColor }]}
                            onPress={() => openActivePmDetail(sched)}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="eye-outline" size={16} color="#FFFFFF" />
                            <Text style={styles.completePmBtnText}>Lihat Penanganan Aktif</Text>
                          </TouchableOpacity>
                        ) : canExecuteMaintenance ? (
                          <TouchableOpacity
                            style={styles.completePmBtn}
                            onPress={() => openStartPmModal(sched)}
                            activeOpacity={0.8}
                          >
                            <Ionicons name="play-outline" size={16} color="#FFFFFF" />
                            <Text style={styles.completePmBtnText}>Mulai PM</Text>
                          </TouchableOpacity>
                        ) : null
                      ) : null}

                      {canManageSchedule ? (
                        <>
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
                        </>
                      ) : null}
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
                      {(item.beforePhotoCount || 0) + (item.afterPhotoCount || 0) > 0 ? (
                        <View style={styles.photoCountBadge}>
                          <Ionicons name="camera-outline" size={13} color={PaperTheme.accentColor} />
                          <Text style={styles.photoCountBadgeText}>
                            {(item.beforePhotoCount || 0) + (item.afterPhotoCount || 0)} foto
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
            </>
          )}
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

      {/* MODAL 2: START PM SCHEDULE (2-STEP LIFECYCLE WITH PHOTO BEFORE) */}
      <Modal
        visible={isStartPmVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsStartPmVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Mulai Preventive Maintenance</Text>
              <TouchableOpacity onPress={() => setIsStartPmVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              {startingSchedule ? (
                <View style={styles.infoBanner}>
                  <Ionicons name="information-circle-outline" size={18} color={PaperTheme.accentColor} />
                  <Text style={styles.infoBannerText}>
                    {startingSchedule.title} ({formatIntervalLabel(startingSchedule.intervalValue, startingSchedule.intervalUnit)}). Unggah Photo Before untuk memulai PM (IN PROGRESS). Jadwal jatuh tempo berikutnya akan dimajukan otomatis setelah PM disetujui &amp; CLOSED.
                  </Text>
                </View>
              ) : null}

              <PhotoStagePicker
                mode="local"
                title="Photo Before (Wajib 1–5 foto) *"
                helperText="Ambil foto kondisi aset sebelum pekerjaan Preventive Maintenance dimulai."
                files={startPmPhotos}
                onChangeFiles={setStartPmPhotos}
                disabled={isStartingPm}
              />

              <PicPicker
                label="PIC Pelaksana (Eksekusi Kali Ini)"
                value={startPmPic}
                users={activeUsers}
                onChange={setStartPmPic}
                helperText="Ubah hanya jika dikerjakan oleh teknisi pengganti/backup untuk 1x eksekusi ini saja."
              />

              <Text style={styles.inputLabel}>Catatan Awal / Teknis (Opsional)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline
                placeholder="Catatan checklist awal atau kondisi aset sebelum perawatan..."
                value={startPmCatatan}
                onChangeText={setStartPmCatatan}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsStartPmVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { backgroundColor: PaperTheme.success },
                  startPmPhotos.length < 1 && { opacity: 0.5 },
                ]}
                onPress={handleStartPm}
                disabled={isStartingPm}
              >
                {isStartingPm ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Mulai PM</Text>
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

      {/* MODAL 4: DETAIL LOGBOOK / CORRECTIVE TICKET (+ INLINE ACTION VIEWS) */}
      <Modal
        visible={isDetailModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (detailModalMode !== 'detail') {
            setDetailModalMode('detail');
          } else {
            closeDetailModal();
          }
        }}
        onDismiss={() => {
          if (pendingOpenCmModalRef.current) {
            pendingOpenCmModalRef.current = false;
            setIsCmModalVisible(true);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                {detailModalMode !== 'detail' ? (
                  <TouchableOpacity
                    onPress={() => setDetailModalMode('detail')}
                    hitSlop={8}
                  >
                    <Ionicons name="arrow-back" size={20} color={PaperTheme.textPrimary} />
                  </TouchableOpacity>
                ) : null}
                <Text style={styles.modalTitle}>
                  {detailModalMode === 'startWork'
                    ? 'Mulai Kerjakan Tiket'
                    : detailModalMode === 'hold'
                      ? 'Tunda Pekerjaan (ON HOLD)'
                      : detailModalMode === 'resume'
                        ? 'Lanjutkan Pekerjaan (Resume)'
                        : detailModalMode === 'solve'
                          ? solveMode === 'CLOSE'
                            ? 'Tutup Tiket (CLOSED)'
                            : 'Ajukan Selesai (WAITING APPROVAL)'
                          : detailModalMode === 'reject'
                            ? 'Kembalikan ke IN PROGRESS'
                            : selectedDetail?.maintenanceType === 'CORRECTIVE'
                              ? 'Detail Corrective'
                              : 'Detail Preventive'}
                </Text>
              </View>
              <TouchableOpacity onPress={closeDetailModal}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            {isDetailLoading || !selectedDetail ? (
              <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color={PaperTheme.accentColor} />
              </View>
            ) : detailModalMode === 'startWork' ? (
              <>
                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  <PhotoStagePicker
                    mode="server"
                    title="Photo Before (Wajib 1–5 foto) *"
                    helperText="Ambil foto kondisi aset sebelum pekerjaan dimulai. Foto akan terkunci setelah status berubah ke IN PROGRESS."
                    rowId={selectedDetail.rowId}
                    phase="BEFORE"
                    token={authToken}
                    photos={currentCycleBeforePhotos}
                    onPhotosChanged={(next) => handleUpdateSlotPhotos('BEFORE', next)}
                    disabled={isStartingWork}
                  />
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
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalMode('detail')}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      currentCycleBeforePhotos.length < 1 && { opacity: 0.5 },
                    ]}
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
              </>
            ) : detailModalMode === 'hold' ? (
              <>
                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  <View style={styles.holdHintBanner}>
                    <Ionicons name="pause-circle-outline" size={18} color={PaperTheme.warning} />
                    <Text style={styles.holdHintText}>
                      Photo Before tetap valid dalam siklus penanganan yang sama. Anda dapat melanjutkan kembali ke IN PROGRESS kapan saja.
                    </Text>
                  </View>

                  <Text style={styles.inputLabel}>Kategori Hold (Wajib) *</Text>
                  <View style={styles.holdCatList}>
                    {HOLD_CATEGORY_OPTIONS.map((opt) => {
                      const active = holdCategory === opt.value;
                      return (
                        <TouchableOpacity
                          key={opt.value}
                          style={[styles.holdCatOption, active && styles.holdCatOptionActive]}
                          onPress={() => setHoldCategory(opt.value)}
                          activeOpacity={0.75}
                        >
                          <Ionicons
                            name={active ? 'radio-button-on' : 'radio-button-off'}
                            size={18}
                            color={active ? PaperTheme.warning : PaperTheme.textMuted}
                          />
                          <Text
                            style={[
                              styles.holdCatOptionText,
                              active && styles.holdCatOptionTextActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.inputLabel}>Alasan Hold (Wajib) *</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    multiline
                    placeholder="Misal: Menunggu kedatangan spare part bearing dari vendor..."
                    value={holdReason}
                    onChangeText={setHoldReason}
                  />

                  <Text style={styles.inputLabel}>Estimasi Tanggal Lanjut (Opsional)</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity
                      style={[styles.dateButton, { flex: 1 }]}
                      onPress={() => setShowHoldDatePicker(true)}
                    >
                      <Ionicons name="calendar-outline" size={18} color={PaperTheme.warning} />
                      <Text style={styles.dateButtonText}>
                        {holdEstDate || 'Pilih Estimasi Tanggal (Opsional)'}
                      </Text>
                    </TouchableOpacity>
                    {holdEstDate ? (
                      <TouchableOpacity
                        style={styles.clearDateBtn}
                        onPress={() => setHoldEstDate('')}
                      >
                        <Ionicons name="close-circle" size={20} color={PaperTheme.textSecondary} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  {showHoldDatePicker && (
                    <DateTimePicker
                      value={holdPickerDate}
                      mode="date"
                      display="default"
                      minimumDate={new Date()}
                      onChange={handleHoldDateChange}
                    />
                  )}
                </ScrollView>
                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalMode('detail')}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      { backgroundColor: PaperTheme.warning },
                      !holdReason.trim() && { opacity: 0.55 },
                    ]}
                    onPress={handleHoldSubmit}
                    disabled={isHolding}
                  >
                    {isHolding ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Simpan Hold</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : detailModalMode === 'resume' ? (
              <>
                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  <View style={styles.infoBanner}>
                    <Ionicons name="play-circle-outline" size={18} color={PaperTheme.accentColor} />
                    <Text style={styles.infoBannerText}>
                      Status akan kembali ke IN PROGRESS tanpa perlu mengunggah ulang Photo Before.
                    </Text>
                  </View>
                  <Text style={styles.inputLabel}>Catatan Lanjut / Resume (Opsional)</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    multiline
                    placeholder="Misal: Spare part sudah tiba, pekerjaan dilanjutkan kembali..."
                    value={resumeNotes}
                    onChangeText={setResumeNotes}
                  />
                </ScrollView>
                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalMode('detail')}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.submitBtn, { backgroundColor: PaperTheme.accentColor }]}
                    onPress={handleResumeSubmit}
                    disabled={isResuming}
                  >
                    {isResuming ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Lanjutkan (IN PROGRESS)</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : detailModalMode === 'solve' ? (
              <>
                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  {(selectedDetail.status || 'OPEN').toUpperCase() === 'OPEN' &&
                  solveMode === 'CLOSE' ? (
                    <>
                      <PhotoStagePicker
                        mode="server"
                        title="Photo Before (Wajib 1–5 foto) *"
                        helperText="Tutup langsung dari OPEN memerlukan Photo Before & Photo After."
                        rowId={selectedDetail.rowId}
                        phase="BEFORE"
                        token={authToken}
                        photos={currentCycleBeforePhotos}
                        onPhotosChanged={(next) => handleUpdateSlotPhotos('BEFORE', next)}
                        disabled={isSubmittingSolve}
                      />
                      <PhotoStagePicker
                        mode="server"
                        title="Photo After (Wajib 1–5 foto) *"
                        helperText="Ambil foto kondisi aset setelah pekerjaan selesai."
                        rowId={selectedDetail.rowId}
                        phase="AFTER"
                        token={authToken}
                        photos={currentSlotAfterPhotos}
                        onPhotosChanged={(next) => handleUpdateSlotPhotos('AFTER', next)}
                        disabled={isSubmittingSolve}
                      />
                    </>
                  ) : (selectedDetail.status || 'OPEN').toUpperCase() === 'IN_PROGRESS' ? (
                    <PhotoStagePicker
                      mode="server"
                      title={`Photo After (Wajib 1–5 foto)${currentDetailRevision > 1 ? ` • Revisi #${currentDetailRevision}` : ''} *`}
                      helperText="Ambil foto hasil pekerjaan selesai. Foto akan terkunci setelah diajukan/ditutup."
                      rowId={selectedDetail.rowId}
                      phase="AFTER"
                      token={authToken}
                      photos={currentSlotAfterPhotos}
                      onPhotosChanged={(next) => handleUpdateSlotPhotos('AFTER', next)}
                      disabled={isSubmittingSolve}
                    />
                  ) : null}

                  {solveMode === 'CLOSE' ? (
                    <>
                      <Text style={styles.inputLabel}>Catatan Penutupan (Wajib) *</Text>
                      <TextInput
                        style={[styles.input, styles.textArea]}
                        multiline
                        placeholder="Jelaskan verifikasi akhir atau alasan penutupan tiket..."
                        value={solveCloseNotes}
                        onChangeText={setSolveCloseNotes}
                      />
                    </>
                  ) : null}
                  <PicPicker
                    label="PIC Teknisi Pelaksana"
                    value={solvePic}
                    users={activeUsers}
                    onChange={setSolvePic}
                  />
                  <Text style={styles.inputLabel}>
                    {solveMode === 'SUBMIT'
                      ? 'Hasil Pemeriksaan / Perbaikan *'
                      : 'Hasil Pemeriksaan / Perbaikan'}
                  </Text>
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
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalMode('detail')}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.submitBtn,
                      { backgroundColor: solveMode === 'CLOSE' ? PaperTheme.success : PaperTheme.accentColor },
                    ]}
                    onPress={handleSolveCm}
                    disabled={isSubmittingSolve}
                  >
                    {isSubmittingSolve ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>
                        {solveMode === 'CLOSE' ? 'Tutup Tiket (CLOSED)' : 'Ajukan Approval'}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : detailModalMode === 'reject' ? (
              <>
                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  <Text style={styles.inputLabel}>Alasan Pengembalian *</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    multiline
                    placeholder="Jelaskan perbaikan tambahan yang masih diperlukan..."
                    value={rejectReason}
                    onChangeText={setRejectReason}
                  />
                </ScrollView>
                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => setDetailModalMode('detail')}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.submitBtn, { backgroundColor: PaperTheme.danger }]}
                    onPress={handleRejectApproval}
                    disabled={isRejecting}
                  >
                    {isRejecting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Kembalikan Tiket</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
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
                              getPriorityStyle(selectedDetail.priority)?.bg || PaperTheme.inputBg,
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

                  {(selectedDetail.status || '').toUpperCase() === 'ON_HOLD' ? (() => {
                    const holdDays = computeHoldDurationDays(selectedDetail.holdStartedAt);
                    const isEstOverdue =
                      Boolean(selectedDetail.estimatedResumeDateIso) &&
                      selectedDetail.estimatedResumeDateIso! < getTodayIsoLocal();
                    return (
                      <View style={styles.holdInfoBanner}>
                        <View style={styles.holdInfoHeader}>
                          <Ionicons name="pause-circle" size={18} color={PaperTheme.warning} />
                          <Text style={styles.holdInfoTitle}>
                            Sedang ON HOLD • {getHoldCategoryLabel(selectedDetail.holdCategory)}
                          </Text>
                        </View>
                        {selectedDetail.holdReason ? (
                          <Text style={styles.holdInfoReason}>{selectedDetail.holdReason}</Text>
                        ) : null}
                        <View style={styles.holdInfoMetaRow}>
                          {selectedDetail.holdStartedAt ? (
                            <Text style={styles.holdInfoMeta}>
                              Sejak: {selectedDetail.holdStartedAt}
                              {holdDays != null ? ` (${holdDays} hari)` : ''}
                            </Text>
                          ) : null}
                          {selectedDetail.holdBy ? (
                            <Text style={styles.holdInfoMeta}>Oleh: {selectedDetail.holdBy}</Text>
                          ) : null}
                        </View>
                        {selectedDetail.estimatedResumeDate ? (
                          <View style={styles.holdEstRow}>
                            <Ionicons
                              name="calendar-outline"
                              size={14}
                              color={isEstOverdue ? PaperTheme.danger : PaperTheme.warning}
                            />
                            <Text
                              style={[
                                styles.holdInfoMeta,
                                isEstOverdue && { color: PaperTheme.danger, fontWeight: '700' },
                              ]}
                            >
                              Estimasi Lanjut: {selectedDetail.estimatedResumeDate}
                            </Text>
                            {isEstOverdue ? (
                              <View style={styles.holdOverduePill}>
                                <Text style={styles.holdOverduePillText}>MELEWATI ESTIMASI</Text>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })() : null}

                  <DetailField label="Judul / Jadwal" value={selectedDetail.jadwalPerawatan || '-'} />
                  <DetailField label="Tanggal Pencatatan" value={selectedDetail.tglTransaksi || '-'} />
                  {selectedDetail.reportedBy ? (
                    <DetailField label="Pelapor" value={selectedDetail.reportedBy} />
                  ) : null}
                  <DetailField label="PIC Teknisi" value={selectedDetail.pic || 'Umum'} />
                  {selectedDetail.submittedBy ? (
                    <DetailField
                      label="Diajukan Selesai Oleh"
                      value={`${selectedDetail.submittedBy}${selectedDetail.submittedDate ? ` (${selectedDetail.submittedDate})` : ''}`}
                    />
                  ) : null}
                  {selectedDetail.closedBy ? (
                    <DetailField
                      label="Ditutup Oleh"
                      value={`${selectedDetail.closedBy}${selectedDetail.closedLevel ? ` (Level ${selectedDetail.closedLevel})` : ''}`}
                    />
                  ) : null}
                  {selectedDetail.completedDate ? (
                    <DetailField label="Tanggal Selesai" value={selectedDetail.completedDate} />
                  ) : null}
                  {selectedDetail.closeNotes ? (
                    <DetailField label="Catatan Penutupan" value={selectedDetail.closeNotes} />
                  ) : null}
                  {selectedDetail.rejectionReason ? (
                    <DetailField label="Alasan Pengembalian" value={selectedDetail.rejectionReason} />
                  ) : null}
                  <DetailField label="Log Masalah" value={selectedDetail.logMasalah || '-'} />
                  <DetailField label="Hasil Pemeriksaan / Perbaikan" value={selectedDetail.hasilPemeriksaan || '-'} />
                  <DetailField label="Catatan Teknis" value={selectedDetail.catatanTeknis || '-'} />
                  {selectedDetail.perijinanSertifikasi ? (
                    <DetailField label="Perijinan / Sertifikasi" value={selectedDetail.perijinanSertifikasi} />
                  ) : null}

                  <PhotoGallery
                    photos={selectedDetail.photos || []}
                    token={authToken}
                    onPressPhoto={setPreviewPhoto}
                  />

                  {Array.isArray(selectedDetail.statusHistory) &&
                  selectedDetail.statusHistory.length > 0 ? (
                    <View style={styles.historySection}>
                      <Text style={styles.historySectionTitle}>
                        RIWAYAT STATUS ({selectedDetail.statusHistory.length})
                      </Text>
                      {selectedDetail.statusHistory.map((h, idx, arr) => {
                        const meta = getHistoryActionMeta(h.action);
                        const toStyle = getStatusBadgeStyle(h.toStatus);
                        const isLast = idx === arr.length - 1;
                        return (
                          <View key={String(h.id || idx)} style={styles.historyRow}>
                            <View style={styles.historyRail}>
                              <View
                                style={[
                                  styles.historyDot,
                                  { backgroundColor: meta.dotColor },
                                ]}
                              />
                              {!isLast ? <View style={styles.historyLine} /> : null}
                            </View>
                            <View style={styles.historyContent}>
                              <View style={styles.historyTopRow}>
                                <Text style={styles.historyActionText}>{meta.label}</Text>
                                <View
                                  style={[styles.historyStatusBadge, { backgroundColor: toStyle.bg }]}
                                >
                                  <Text
                                    style={[
                                      styles.historyStatusBadgeText,
                                      { color: toStyle.text },
                                    ]}
                                  >
                                    {toStyle.label}
                                  </Text>
                                </View>
                              </View>
                              <Text style={styles.historyActorText}>
                                {h.changedBy || '-'} • {h.changedAt || '-'}
                              </Text>
                              {h.reasonCategory ? (
                                <Text style={styles.historyCategoryText}>
                                  Kategori: {getHoldCategoryLabel(h.reasonCategory)}
                                </Text>
                              ) : null}
                              {h.notes ? (
                                <Text style={styles.historyNotesText}>{h.notes}</Text>
                              ) : null}
                              {h.estimatedResumeDate ? (
                                <Text style={styles.historyEstText}>
                                  Estimasi lanjut: {h.estimatedResumeDate}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  {!isItemClosed(selectedDetail.status) && detailAccess && !detailAccess.canClose ? (
                    <View style={styles.infoBanner}>
                      <Ionicons name="shield-outline" size={16} color={PaperTheme.warning} />
                      <Text style={styles.infoBannerText}>
                        {detailAccess.reason}
                      </Text>
                    </View>
                  ) : null}
                </ScrollView>

                <View style={styles.detailFooter}>
                  {!isItemClosed(selectedDetail.status) ? (
                    <>
                      {(selectedDetail.status || 'OPEN').toUpperCase() === 'OPEN' &&
                      canExecuteMaintenance ? (
                        <TouchableOpacity
                          style={[styles.detailActionBtn, { backgroundColor: PaperTheme.accentColor }]}
                          onPress={() => openStartWorkModal(selectedDetail)}
                        >
                          <Ionicons name="play-outline" size={16} color="#FFFFFF" />
                          <Text style={styles.detailActionBtnText}>Mulai Kerjakan</Text>
                        </TouchableOpacity>
                      ) : null}

                      {(selectedDetail.status || 'OPEN').toUpperCase() === 'IN_PROGRESS' ? (
                        <>
                          {canHoldMaintenance ? (
                            <TouchableOpacity
                              style={[styles.detailActionBtn, { backgroundColor: PaperTheme.warning }]}
                              onPress={openHoldModal}
                            >
                              <Ionicons name="pause-circle-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.detailActionBtnText}>Hold</Text>
                            </TouchableOpacity>
                          ) : null}
                          {canExecuteMaintenance ? (
                            <TouchableOpacity
                              style={[styles.detailActionBtn, { backgroundColor: PaperTheme.accentColor }]}
                              onPress={() => openSolveCmModal(selectedDetail, 'SUBMIT')}
                            >
                              <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.detailActionBtnText}>Ajukan Tutup</Text>
                            </TouchableOpacity>
                          ) : null}
                        </>
                      ) : null}

                      {(selectedDetail.status || 'OPEN').toUpperCase() === 'ON_HOLD' &&
                      canHoldMaintenance ? (
                        <TouchableOpacity
                          style={[styles.detailActionBtn, { backgroundColor: PaperTheme.accentColor }]}
                          onPress={openResumeModal}
                        >
                          <Ionicons name="play-circle-outline" size={16} color="#FFFFFF" />
                          <Text style={styles.detailActionBtnText}>Lanjutkan (Resume)</Text>
                        </TouchableOpacity>
                      ) : null}

                      {detailAccess?.canClose &&
                      (selectedDetail.status || 'OPEN').toUpperCase() !== 'ON_HOLD' ? (
                        <>
                          {(selectedDetail.status || 'OPEN').toUpperCase() === 'WAITING_APPROVAL' &&
                          canApproveMaintenance ? (
                            <TouchableOpacity
                              style={[styles.detailActionBtn, { backgroundColor: PaperTheme.danger }]}
                              onPress={() => {
                                setRejectReason('');
                                setDetailModalMode('reject');
                              }}
                            >
                              <Ionicons name="return-down-back-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.detailActionBtnText}>Tolak</Text>
                            </TouchableOpacity>
                          ) : null}
                          {canCloseMaintenance ? (
                            <TouchableOpacity
                              style={[styles.detailActionBtn, { backgroundColor: PaperTheme.success }]}
                              onPress={() => openSolveCmModal(selectedDetail, 'CLOSE')}
                            >
                              <Ionicons name="checkmark-done-outline" size={16} color="#FFFFFF" />
                              <Text style={styles.detailActionBtnText}>Tutup Tiket</Text>
                            </TouchableOpacity>
                          ) : null}
                        </>
                      ) : null}
                    </>
                  ) : null}

                  {isItemClosed(selectedDetail.status) && canReopenMaintenance ? (
                    <TouchableOpacity
                      style={[styles.detailActionBtn, { backgroundColor: PaperTheme.warning }]}
                      onPress={() => handleReopenTicket(selectedDetail)}
                    >
                      <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.detailActionBtnText}>Buka Kembali</Text>
                    </TouchableOpacity>
                  ) : null}

                  {canExecuteMaintenance ? (
                    <TouchableOpacity
                      style={[styles.detailActionBtn, { backgroundColor: PaperTheme.pillBg, borderWidth: 1, borderColor: PaperTheme.paperBorder }]}
                      onPress={() => openEditLogModal(selectedDetail)}
                    >
                      <Ionicons name="create-outline" size={16} color={PaperTheme.textPrimary} />
                      <Text style={[styles.detailActionBtnText, { color: PaperTheme.textPrimary }]}>
                        Edit
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </>
            )}

            {/* Fullscreen Photo Preview Overlay (rendered inside Detail Modal to avoid stacked native Modals) */}
            {previewPhoto ? (
              <View style={styles.previewOverlay}>
                <View style={styles.previewTopBar}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.previewTitle}>
                      {previewPhoto.phase === 'BEFORE' ? 'Photo Before' : 'Photo After'}
                      {` • Siklus #${previewPhoto.cycleNo}`}
                      {previewPhoto.phase === 'AFTER' ? ` • Revisi #${previewPhoto.revisionNo}` : ''}
                    </Text>
                    <Text style={styles.previewSub}>
                      {previewPhoto.uploadedBy || '-'} • {previewPhoto.uploadedAt || '-'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.previewCloseBtn}
                    onPress={() => setPreviewPhoto(null)}
                  >
                    <Ionicons name="close" size={24} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
                <Image
                  source={{
                    uri: `${API_BASE_URL}${previewPhoto.contentUrl}`,
                    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
                  }}
                  style={styles.previewImage}
                  contentFit="contain"
                />
              </View>
            ) : null}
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
  viewToggleRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  viewToggleContainer: {
    flexDirection: 'row',
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 3,
    gap: 4,
  },
  viewToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  viewToggleBtnActive: {
    backgroundColor: PaperTheme.accentColor,
  },
  viewToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  viewToggleTextActive: {
    color: '#FFFFFF',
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
    flexWrap: 'wrap',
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
    backgroundColor: 'rgba(44, 45, 49, 0.5)',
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
  photoCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.accentLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  photoCountBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  previewOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    zIndex: 100,
    justifyContent: 'center',
    borderRadius: 20,
    overflow: 'hidden',
  },
  previewTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  previewTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  previewSub: {
    color: '#D1D5DB',
    fontSize: 11,
    marginTop: 2,
  },
  previewCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  filterChipHold: {
    backgroundColor: PaperTheme.warning,
    borderColor: PaperTheme.warning,
  },
  holdHintBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: PaperTheme.warningLight,
    borderWidth: 1,
    borderColor: PaperTheme.warningBorder,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  holdHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: PaperTheme.warning,
  },
  holdCatList: {
    gap: 8,
    marginBottom: 14,
  },
  holdCatOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    backgroundColor: PaperTheme.cardBg,
  },
  holdCatOptionActive: {
    borderColor: PaperTheme.warning,
    backgroundColor: PaperTheme.warningLight,
  },
  holdCatOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    flex: 1,
  },
  holdCatOptionTextActive: {
    color: PaperTheme.warning,
    fontWeight: '700',
  },
  clearDateBtn: {
    padding: 6,
  },
  holdInfoBanner: {
    backgroundColor: PaperTheme.warningLight,
    borderWidth: 1,
    borderColor: PaperTheme.warningBorder,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    gap: 6,
  },
  holdInfoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  holdInfoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.warning,
    flex: 1,
  },
  holdInfoReason: {
    fontSize: 13,
    color: PaperTheme.warning,
    lineHeight: 18,
  },
  holdInfoMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  holdInfoMeta: {
    fontSize: 12,
    color: PaperTheme.warning,
  },
  holdEstRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  holdOverduePill: {
    backgroundColor: PaperTheme.dangerLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  holdOverduePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: PaperTheme.danger,
  },
  historySection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderColor,
  },
  historySectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: PaperTheme.textSecondary,
    marginBottom: 10,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 10,
  },
  historyRail: {
    width: 14,
    alignItems: 'center',
  },
  historyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  historyLine: {
    width: 2,
    flex: 1,
    backgroundColor: PaperTheme.borderColor,
    marginVertical: 2,
  },
  historyContent: {
    flex: 1,
    paddingBottom: 12,
  },
  historyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    flex: 1,
  },
  historyStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  historyStatusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  historyActorText: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginTop: 2,
  },
  historyCategoryText: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.warning,
    marginTop: 3,
  },
  historyNotesText: {
    fontSize: 12,
    color: PaperTheme.textPrimary,
    marginTop: 2,
    lineHeight: 17,
  },
  historyEstText: {
    fontSize: 11,
    color: PaperTheme.warning,
    marginTop: 2,
  },
});

import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';

export type MaintenanceType = 'PREVENTIVE' | 'CORRECTIVE';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IntervalUnit = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
export type StatusDue = 'OVERDUE' | 'TODAY' | 'UPCOMING_7D' | 'NORMAL';
export type CalendarEventCategory = 'HISTORY' | 'UPCOMING_PM' | 'OVERDUE_PM' | 'OPEN_CM';
export type PhotoPhase = 'BEFORE' | 'AFTER';
export type HoldCategory = 'WAITING_PARTS' | 'WAITING_TOOLS' | 'WAITING_VENDOR' | 'OTHER';
export type LogbookStatusAction =
  | 'CREATE'
  | 'START_WORK'
  | 'START_PM'
  | 'HOLD'
  | 'RESUME'
  | 'SUBMIT_CLOSE'
  | 'APPROVE_CLOSE'
  | 'DIRECT_CLOSE'
  | 'REJECT'
  | 'REOPEN';

export interface LogbookStatusHistoryItem {
  id: number;
  rowId: number;
  fromStatus: string | null;
  toStatus: string;
  action: LogbookStatusAction;
  cycleNo: number;
  revisionNo: number;
  reasonCategory: string;
  notes: string;
  estimatedResumeDate: string;
  estimatedResumeDateIso: string;
  changedBy: string;
  changedAt: string;
}

export const HOLD_CATEGORY_OPTIONS: Array<{ value: HoldCategory; label: string }> = [
  { value: 'WAITING_PARTS', label: 'Menunggu Spare Part / Pembelian' },
  { value: 'WAITING_TOOLS', label: 'Menunggu Alat' },
  { value: 'WAITING_VENDOR', label: 'Menunggu Vendor' },
  { value: 'OTHER', label: 'Lainnya' },
];

export const getHoldCategoryLabel = (category?: string): string => {
  const upper = (category || '').trim().toUpperCase();
  const found = HOLD_CATEGORY_OPTIONS.find((opt) => opt.value === upper);
  return found ? found.label : category || '-';
};

export interface LogbookPhotoItem {
  id: number;
  rowId: number;
  phase: PhotoPhase;
  cycleNo: number;
  revisionNo: number;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  isLocked: 'Y' | 'N';
  uploadedBy: string;
  uploadedAt: string;
  contentUrl: string;
}

export interface LocalPhotoFile {
  uri: string;
  fileName: string;
  mimeType: string;
}

export interface CalendarEventItem {
  id: string;
  date: string; // YYYY-MM-DD
  displayDate: string; // DD-MM-YYYY
  category: CalendarEventCategory;
  maintenanceType: MaintenanceType;
  isProjected: boolean;
  rowId: string;
  scheduleId: string;
  noTransaksi: string;
  assetId: string;
  descs: string;
  title: string;
  hasilPemeriksaan: string;
  logMasalah: string;
  pic: string;
  status: string;
  priority: string;
  intervalValue?: number;
  intervalUnit?: IntervalUnit;
  nextDueDate?: string;
  lastPerformedDate?: string;
  notes?: string;
  diffDays?: number;
  statusDue?: StatusDue;
}

export interface MaintenanceCalendarData {
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  events: CalendarEventItem[];
  nearestPrevDate?: string | null;
  nearestNextDate?: string | null;
}

export interface CalendarMonthSummary {
  month: number; // 1 - 12
  historyPm: number;
  historyCm: number;
  upcomingPm: number;
  overduePm: number;
  openCm: number;
  urgent: number;
  total: number;
  firstEventDate: string | null;
}

export interface MaintenanceCalendarYearData {
  year: number;
  months: CalendarMonthSummary[];
  nearestPrevDate: string | null;
  nearestNextDate: string | null;
}

export interface LogBookDueItem {
  itemType?: 'PM_SCHEDULE' | 'CM_TICKET';
  rowId: string;
  scheduleId?: string;
  noTransaksi?: string;
  assetId: string;
  descs: string;
  title?: string;
  pic: string;
  nextMaintenance: string; // Format: dd-mm-yyyy
  hasilPemeriksaan: string;
  priority?: string;
  reportedBy?: string;
  maintenanceType?: MaintenanceType;
  diffDays: number;
  statusDue: StatusDue;
  status?: string;
  activeRowId?: string;
  activeStatus?: string;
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

export interface PmScheduleItem {
  scheduleId: string;
  assetId: string;
  descs: string;
  title: string;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  nextDueDate: string; // dd-mm-yyyy
  nextDueDateIso: string; // yyyy-mm-dd
  lastPerformedDate: string; // dd-mm-yyyy
  pic: string;
  schedulePic: string;
  notes: string;
  isActive: 'Y' | 'N';
  activeRowId?: string;
  activeStatus?: string;
  diffDays: number;
  statusDue: StatusDue;
}

export interface StartPmScheduleInput {
  scheduleId: string;
  pic?: string;
  catatanTeknis?: string;
  files: LocalPhotoFile[];
}

export interface SavePmScheduleInput {
  scheduleId?: string;
  assetId: string;
  title: string;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  nextDueDate: string; // YYYY-MM-DD or DD-MM-YYYY
  pic: string;
  notes?: string;
  isActive?: 'Y' | 'N';
}

export interface CompletePmScheduleInput {
  scheduleId: string;
  hasilPemeriksaan: string;
  logMasalah?: string;
  perijinanSertifikasi?: string;
  catatanTeknis?: string;
  pic?: string;
  closeNotes?: string;
}

export const formatIntervalLabel = (value: number, unit: IntervalUnit): string => {
  const unitMap: Record<IntervalUnit, string> = {
    DAY: 'Hari',
    WEEK: 'Minggu',
    MONTH: 'Bulan',
    YEAR: 'Tahun',
  };
  return `Setiap ${value} ${unitMap[unit] || 'Bulan'}`;
};

/**
 * Mengambil daftar userId aktif dari dbo.secUser untuk dropdown PIC.
 */
export async function fetchActiveUsers(): Promise<string[]> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return [];

    const response = await fetch(`${API_BASE_URL}/users`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data
      .map((item: any) => String(item?.userId ?? '').trim())
      .filter((id: string) => id !== '');
  } catch (error) {
    console.error('Error fetchActiveUsers:', error);
    return [];
  }
}

/**
 * Mengambil daftar jadwal PM jatuh tempo (Overdue, Hari Ini, 7 Hari Ke Depan)
 * dan tiket Corrective Maintenance yang masih aktif.
 */
export async function fetchLogBookDue(): Promise<LogBookDueItem[]> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return [];

    const formData = new FormData();
    const response = await fetch(`${API_BASE_URL}/readlogbookdue`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) return [];

    const rawText = await response.text();
    const data = JSON.parse(rawText);

    if (Array.isArray(data)) {
      return data
        .filter((item: any) => {
          const status = String(item.status || 'OPEN').toUpperCase();
          return status !== 'CLOSED' && status !== 'SOLVED' && status !== 'SELESAI';
        })
        .map((item: any) => ({
          itemType:
            item.itemType === 'CM_TICKET'
              ? 'CM_TICKET'
              : item.itemType === 'PM_SCHEDULE'
                ? 'PM_SCHEDULE'
                : undefined,
          rowId: String(item.rowId || ''),
          scheduleId: String(item.scheduleId || ''),
          noTransaksi: String(item.noTransaksi || ''),
          assetId: String(item.assetId || ''),
          descs: String(item.descs || ''),
          title: String(item.title || item.hasilPemeriksaan || ''),
          pic: String(item.pic || ''),
          nextMaintenance: String(item.nextMaintenance || ''),
          hasilPemeriksaan: String(item.hasilPemeriksaan || ''),
          priority: String(item.priority || ''),
          reportedBy: String(item.reportedBy || ''),
          maintenanceType:
            String(item.maintenanceType || '').toUpperCase() === 'CORRECTIVE'
              ? 'CORRECTIVE'
              : 'PREVENTIVE',
          diffDays: Number(item.diffDays) || 0,
          statusDue: (item.statusDue as StatusDue) || 'NORMAL',
          status: String(item.status || 'OPEN'),
          activeRowId: String(item.activeRowId || ''),
          activeStatus: String(item.activeStatus || ''),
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
    }

    return [];
  } catch (error) {
    console.error('Error fetchLogBookDue:', error);
    return [];
  }
}

/**
 * Mengambil daftar Master Jadwal Preventive Maintenance (semua atau per aset).
 */
export async function fetchPmSchedules(
  assetId?: string,
  includeInactive = false,
): Promise<PmScheduleItem[]> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return [];

    const formData = new FormData();
    if (assetId) {
      formData.append('assetId', assetId);
    }
    if (includeInactive) {
      formData.append('includeInactive', 'Y');
    }

    const response = await fetch(`${API_BASE_URL}/pmschedule/list`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];

    return data.map((item: any) => ({
      scheduleId: String(item.scheduleId || ''),
      assetId: String(item.assetId || ''),
      descs: String(item.descs || ''),
      title: String(item.title || ''),
      intervalValue: Number(item.intervalValue) || 1,
      intervalUnit: (['DAY', 'WEEK', 'MONTH', 'YEAR'].includes(
        String(item.intervalUnit || '').toUpperCase(),
      )
        ? String(item.intervalUnit).toUpperCase()
        : 'MONTH') as IntervalUnit,
      nextDueDate: String(item.nextDueDate || ''),
      nextDueDateIso: String(item.nextDueDateIso || ''),
      lastPerformedDate: String(item.lastPerformedDate || ''),
      pic: String(item.pic || ''),
      schedulePic: String(item.schedulePic || ''),
      notes: String(item.notes || ''),
      isActive: String(item.isActive || 'Y').toUpperCase() === 'N' ? 'N' : 'Y',
      activeRowId: String(item.activeRowId || ''),
      activeStatus: String(item.activeStatus || ''),
      diffDays: Number(item.diffDays) || 0,
      statusDue: (item.statusDue as StatusDue) || 'NORMAL',
    }));
  } catch (error) {
    console.error('Error fetchPmSchedules:', error);
    return [];
  }
}

/**
 * Membuat atau memperbarui Master Jadwal Preventive Maintenance.
 */
export async function savePmSchedule(
  input: SavePmScheduleInput,
): Promise<{ ok: boolean; message: string; scheduleId?: string }> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const formData = new FormData();
    if (input.scheduleId) formData.append('scheduleId', input.scheduleId);
    formData.append('assetId', input.assetId);
    formData.append('title', input.title);
    formData.append('intervalValue', String(input.intervalValue));
    formData.append('intervalUnit', input.intervalUnit);
    formData.append('nextDueDate', input.nextDueDate);
    formData.append('pic', input.pic);
    formData.append('notes', input.notes || '');
    formData.append('isActive', input.isActive || 'Y');

    const response = await fetch(`${API_BASE_URL}/pmschedule/save`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (response.ok && first?.status === 'success') {
      return {
        ok: true,
        message: first.message || 'Jadwal PM berhasil disimpan',
        scheduleId: first.scheduleId ? String(first.scheduleId) : undefined,
      };
    }

    return {
      ok: false,
      message: first?.message || `Gagal menyimpan jadwal PM (${response.status})`,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

/**
 * Mengaktifkan atau menonaktifkan jadwal PM.
 */
export async function togglePmSchedule(
  scheduleId: string,
  isActive?: 'Y' | 'N',
): Promise<{ ok: boolean; message: string; isActive?: string }> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const formData = new FormData();
    formData.append('scheduleId', scheduleId);
    if (isActive) formData.append('isActive', isActive);

    const response = await fetch(`${API_BASE_URL}/pmschedule/toggle`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (response.ok && first?.status === 'success') {
      return {
        ok: true,
        message: first.message || 'Status jadwal PM diperbarui',
        isActive: first.isActive ? String(first.isActive) : undefined,
      };
    }

    return {
      ok: false,
      message: first?.message || `Gagal mengubah status jadwal (${response.status})`,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

/**
 * Menyelesaikan 1 siklus Preventive Maintenance:
 * - Insert baris PREVENTIVE (CLOSED) ke dbo.logbook (dengan PIC aktual/backup jika diisi)
 * - Otomatis memajukan asset_pm_schedule.lastPerformedDate & nextDueDate
 */
export async function completePmSchedule(
  input: CompletePmScheduleInput,
): Promise<{
  ok: boolean;
  message: string;
  logStatus?: string;
  nextDueDate?: string;
  noTransaksi?: string;
}> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const formData = new FormData();
    formData.append('scheduleId', input.scheduleId);
    formData.append('hasilPemeriksaan', input.hasilPemeriksaan);
    if (input.logMasalah) formData.append('logMasalah', input.logMasalah);
    if (input.perijinanSertifikasi) {
      formData.append('perijinanSertifikasi', input.perijinanSertifikasi);
    }
    if (input.catatanTeknis) formData.append('catatanTeknis', input.catatanTeknis);
    if (input.pic) formData.append('pic', input.pic);
    if (input.closeNotes) formData.append('closeNotes', input.closeNotes);

    const response = await fetch(`${API_BASE_URL}/pmschedule/complete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (response.ok && first?.status === 'success') {
      return {
        ok: true,
        message: first.message || 'PM berhasil diselesaikan',
        logStatus: first.logStatus ? String(first.logStatus) : undefined,
        nextDueDate: first.nextDueDate ? String(first.nextDueDate) : undefined,
        noTransaksi: first.noTransaksi ? String(first.noTransaksi) : undefined,
      };
    }

    return {
      ok: false,
      message: first?.message || `Gagal menyelesaikan PM (${response.status})`,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

/**
 * Menyimpan / memperbarui FCM Token perangkat ke server backend
 * Server otomatis mendaftarkan token ini ke Topic 'bm_maintenance'
 */
export async function registerDeviceToken(userId: string, fcmToken: string): Promise<boolean> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) {
      return false;
    }

    const formData = new FormData();
    formData.append('userId', userId);
    formData.append('fcmToken', fcmToken);

    const response = await fetch(`${API_BASE_URL}/savetoken`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    return response.ok;
  } catch (error) {
    console.error('Error registerDeviceToken:', error);
    return false;
  }
}

/**
 * Mengambil gabungan riwayat maintenance, tiket CM aktif, dan jadwal PM
 * (termasuk proyeksi otomatis) untuk bulan tertentu.
 */
export async function fetchMaintenanceCalendar(
  year: number,
  month: number,
  assetId?: string,
): Promise<MaintenanceCalendarData> {
  const fallback: MaintenanceCalendarData = {
    year,
    month,
    startDate: '',
    endDate: '',
    events: [],
  };

  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return fallback;

    const formData = new FormData();
    formData.append('year', String(year));
    formData.append('month', String(month));
    if (assetId) {
      formData.append('assetId', assetId);
    }

    const response = await fetch(`${API_BASE_URL}/logbook/calendar`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) return fallback;
    const data = await response.json();
    if (!data || !Array.isArray(data.events)) return fallback;

    return {
      year: Number(data.year) || year,
      month: Number(data.month) || month,
      startDate: String(data.startDate || ''),
      endDate: String(data.endDate || ''),
      nearestPrevDate: data.nearestPrevDate ? String(data.nearestPrevDate) : null,
      nearestNextDate: data.nearestNextDate ? String(data.nearestNextDate) : null,
      events: data.events.map((item: any) => ({
        id: String(item.id || ''),
        date: String(item.date || ''),
        displayDate: String(item.displayDate || ''),
        category: (['HISTORY', 'UPCOMING_PM', 'OVERDUE_PM', 'OPEN_CM'].includes(item.category)
          ? item.category
          : 'HISTORY') as CalendarEventCategory,
        maintenanceType:
          String(item.maintenanceType || '').toUpperCase() === 'CORRECTIVE'
            ? 'CORRECTIVE'
            : 'PREVENTIVE',
        isProjected: Boolean(item.isProjected),
        rowId: String(item.rowId || ''),
        scheduleId: String(item.scheduleId || ''),
        noTransaksi: String(item.noTransaksi || ''),
        assetId: String(item.assetId || ''),
        descs: String(item.descs || ''),
        title: String(item.title || ''),
        hasilPemeriksaan: String(item.hasilPemeriksaan || ''),
        logMasalah: String(item.logMasalah || ''),
        pic: String(item.pic || ''),
        status: String(item.status || ''),
        priority: String(item.priority || ''),
        intervalValue: item.intervalValue != null ? Number(item.intervalValue) : undefined,
        intervalUnit: (['DAY', 'WEEK', 'MONTH', 'YEAR'].includes(
          String(item.intervalUnit || '').toUpperCase(),
        )
          ? String(item.intervalUnit).toUpperCase()
          : undefined) as IntervalUnit | undefined,
        nextDueDate: item.nextDueDate ? String(item.nextDueDate) : undefined,
        lastPerformedDate: item.lastPerformedDate ? String(item.lastPerformedDate) : undefined,
        notes: item.notes ? String(item.notes) : undefined,
        diffDays: item.diffDays != null ? Number(item.diffDays) : undefined,
        statusDue: item.statusDue as StatusDue | undefined,
      })),
    };
  } catch (error) {
    console.error('Error fetchMaintenanceCalendar:', error);
    return fallback;
  }
}

/**
 * Mengambil ringkasan 12 bulan dalam 1 tahun untuk Year View kalender
 * (mendukung siklus maintenance panjang seperti 6 bulanan / 1-2 tahunan).
 */
export async function fetchMaintenanceCalendarYear(
  year: number,
  assetId?: string,
): Promise<MaintenanceCalendarYearData> {
  const emptyMonths: CalendarMonthSummary[] = Array.from({ length: 12 }, (_, idx) => ({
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

  const fallback: MaintenanceCalendarYearData = {
    year,
    months: emptyMonths,
    nearestPrevDate: null,
    nearestNextDate: null,
  };

  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return fallback;

    const formData = new FormData();
    formData.append('year', String(year));
    if (assetId) {
      formData.append('assetId', assetId);
    }

    const response = await fetch(`${API_BASE_URL}/logbook/calendar/year`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    if (!response.ok) return fallback;
    const data = await response.json();
    if (!data || !Array.isArray(data.months)) return fallback;

    return {
      year: Number(data.year) || year,
      months: data.months.map((m: any, idx: number) => ({
        month: Number(m.month) || idx + 1,
        historyPm: Number(m.historyPm) || 0,
        historyCm: Number(m.historyCm) || 0,
        upcomingPm: Number(m.upcomingPm) || 0,
        overduePm: Number(m.overduePm) || 0,
        openCm: Number(m.openCm) || 0,
        urgent: Number(m.urgent) || 0,
        total: Number(m.total) || 0,
        firstEventDate: m.firstEventDate ? String(m.firstEventDate) : null,
      })),
      nearestPrevDate: data.nearestPrevDate ? String(data.nearestPrevDate) : null,
      nearestNextDate: data.nearestNextDate ? String(data.nearestNextDate) : null,
    };
  } catch (error) {
    console.error('Error fetchMaintenanceCalendarYear:', error);
    return fallback;
  }
}

export function getPhotoContentUrl(photoId: number): string {
  return `${API_BASE_URL}/logbook/photos/${photoId}/content`;
}

function mapLogbookPhoto(item: any): LogbookPhotoItem {
  return {
    id: Number(item.id) || 0,
    rowId: Number(item.rowId) || 0,
    phase: String(item.phase || '').toUpperCase() === 'AFTER' ? 'AFTER' : 'BEFORE',
    cycleNo: Number(item.cycleNo) || 1,
    revisionNo: Number(item.revisionNo) || 1,
    originalFileName: String(item.originalFileName || ''),
    mimeType: String(item.mimeType || 'image/jpeg'),
    fileSize: Number(item.fileSize) || 0,
    isLocked: String(item.isLocked || 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
    uploadedBy: String(item.uploadedBy || ''),
    uploadedAt: String(item.uploadedAt || ''),
    contentUrl: String(item.contentUrl || `/logbook/photos/${Number(item.id) || 0}/content`),
  };
}

export async function fetchLogbookPhotos(rowId: string): Promise<LogbookPhotoItem[]> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token || !rowId) return [];

    const response = await fetch(`${API_BASE_URL}/logbook/${encodeURIComponent(rowId)}/photos`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) return [];
    const data = await response.json().catch(() => null);
    const list = Array.isArray(data?.photos) ? data.photos : Array.isArray(data) ? data : [];
    return list.map(mapLogbookPhoto);
  } catch (error) {
    console.error('Error fetchLogbookPhotos:', error);
    return [];
  }
}

export async function uploadLogbookPhotos(
  rowId: string,
  phase: PhotoPhase,
  files: LocalPhotoFile[],
): Promise<{ ok: boolean; message: string; photos?: LogbookPhotoItem[] }> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const formData = new FormData();
    formData.append('phase', phase);
    for (const f of files) {
      formData.append('photos', {
        uri: f.uri,
        name: f.fileName,
        type: f.mimeType,
      } as any);
    }

    const response = await fetch(`${API_BASE_URL}/logbook/${encodeURIComponent(rowId)}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'success') {
      const photos = Array.isArray(data.photos) ? data.photos.map(mapLogbookPhoto) : [];
      return {
        ok: true,
        message: data.message || 'Foto berhasil diunggah',
        photos,
      };
    }

    return {
      ok: false,
      message: data?.message || `Gagal mengunggah foto (${response.status})`,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

export async function deleteLogbookPhoto(
  rowId: string,
  photoId: number,
): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const response = await fetch(
      `${API_BASE_URL}/logbook/${encodeURIComponent(rowId)}/photos/${photoId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );

    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'success') {
      return { ok: true, message: data.message || 'Foto draft dihapus' };
    }
    return {
      ok: false,
      message: data?.message || `Gagal menghapus foto (${response.status})`,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

/**
 * Memulai Preventive Maintenance (2-step lifecycle, ADR 0002):
 * Mengirim scheduleId + 1-5 Photo Before -> membuat logbook PREVENTIVE berstatus IN_PROGRESS.
 */
export async function startPmSchedule(
  input: StartPmScheduleInput,
): Promise<{
  ok: boolean;
  message: string;
  rowId?: string;
  noTransaksi?: string;
  activeRowId?: string;
  photos?: LogbookPhotoItem[];
}> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return { ok: false, message: 'Sesi habis, silakan login ulang.' };

    const formData = new FormData();
    formData.append('scheduleId', input.scheduleId);
    if (input.pic) formData.append('pic', input.pic);
    if (input.catatanTeknis) formData.append('catatanTeknis', input.catatanTeknis);
    for (const f of input.files) {
      formData.append('photos', {
        uri: f.uri,
        name: f.fileName,
        type: f.mimeType,
      } as any);
    }

    const response = await fetch(`${API_BASE_URL}/pmschedule/start`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'success') {
      return {
        ok: true,
        message: data.message || 'Preventive Maintenance dimulai',
        rowId: data.rowId ? String(data.rowId) : undefined,
        noTransaksi: data.noTransaksi ? String(data.noTransaksi) : undefined,
        photos: Array.isArray(data.photos) ? data.photos.map(mapLogbookPhoto) : [],
      };
    }

    return {
      ok: false,
      message: data?.message || `Gagal memulai PM (${response.status})`,
      activeRowId: data?.activeRowId ? String(data.activeRowId) : undefined,
    };
  } catch (error: any) {
    return { ok: false, message: error?.message || 'Gagal menghubungi server.' };
  }
}

import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';

export type MaintenanceType = 'PREVENTIVE' | 'CORRECTIVE';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IntervalUnit = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
export type StatusDue = 'OVERDUE' | 'TODAY' | 'UPCOMING_7D' | 'NORMAL';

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
  diffDays: number;
  statusDue: StatusDue;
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
): Promise<{ ok: boolean; message: string; nextDueDate?: string; noTransaksi?: string }> {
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

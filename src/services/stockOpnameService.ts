import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';

export interface SoHeader {
  txnId: string;
  txnDate: string;
  descs: string;
  region: string;
  businessUnit: string;
  startDate: string;
  endDate: string;
  rowId: string;
  totalLocations: number;
  totalAssets: number;
  completedAssets: number;
}

export interface SoLocation {
  txnId: string;
  location: string;
  rowId: string;
  totalAssets: number;
  completedAssets: number;
}

export interface SoDetailItem {
  txnId: string;
  location: string;
  kkNo: string;
  assetId: string;
  descs: string;
  category: string;
  cost: number;
  opnameQty: number;
  kondisi: string;
  catatan: string;
  rowId: string;
}

export interface SaveSoPayload {
  txnId: string;
  assetId: string;
  opnameQty: number;
  kondisi: string;
  catatan: string;
  location?: string;
  kkNo?: string;
}

/**
 * Format tanggal ke YYYY-MM-DD lokal
 */
export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Normalisasi string tanggal dari berbagai format (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, dengan jam)
 */
export function normalizeDateStr(dStr?: string): string {
  if (!dStr) return '';
  const trimmed = dStr.trim().split(' ')[0]; // hilangkan komponen waktu jika ada
  // Format DD/MM/YYYY atau DD-MM-YYYY
  if (/^\d{2}[\/\-]\d{2}[\/\-]\d{4}$/.test(trimmed)) {
    const parts = trimmed.split(/[\/\-]/);
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  // Format YYYY/MM/DD
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(trimmed)) {
    return trimmed.replace(/\//g, '-');
  }
  return trimmed.slice(0, 10);
}

/**
 * Format tanggal YYYY-MM-DD ke tampilan Indonesia (contoh: 30 Sep 2026)
 */
export function formatDateDisplay(dateStr?: string): string {
  if (!dateStr) return '-';
  const clean = normalizeDateStr(dateStr);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const mIdx = parseInt(m, 10) - 1;
  return `${d} ${monthNames[mIdx] || m} ${y}`;
}

export interface SoSessionStatusInfo {
  status: 'active' | 'upcoming' | 'expired';
  isActive: boolean;
  label: string;
}

/**
 * Status sesi Stock Opname berdasarkan periode hari ini:
 * - 'active'   : startDate <= hari ini <= endDate
 * - 'upcoming' : hari ini < startDate
 * - 'expired'  : hari ini > endDate
 */
export function getSoSessionStatus(
  soh: SoHeader,
  targetDate: Date = new Date()
): SoSessionStatusInfo {
  if (!soh.startDate || !soh.endDate) {
    return { status: 'active', isActive: true, label: 'AKTIF' };
  }
  const todayStr = formatLocalDate(targetDate);
  const startStr = normalizeDateStr(soh.startDate);
  const endStr = normalizeDateStr(soh.endDate);

  if (todayStr < startStr) {
    return { status: 'upcoming', isActive: false, label: 'AKAN DATANG' };
  }
  if (todayStr > endStr) {
    return { status: 'expired', isActive: false, label: 'BERAKHIR' };
  }
  return { status: 'active', isActive: true, label: 'AKTIF' };
}

/**
 * Cek apakah sesi Stock Opname aktif hari ini
 */
export function isSoSessionActive(soh: SoHeader, targetDate: Date = new Date()): boolean {
  return getSoSessionStatus(soh, targetDate).isActive;
}

/**
 * Format tanggal dan waktu ke tampilan Indonesia WIB (UTC+7), contoh: 2 Desember 2026 10:15 WIB
 */
export function formatDateTimeWib(date: Date = new Date()): string {
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  // Konversi ke UTC+7 (WIB) agar konsisten terlepas dari timezone perangkat
  const wibDate = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const day = wibDate.getUTCDate();
  const month = monthNames[wibDate.getUTCMonth()] || '';
  const year = wibDate.getUTCFullYear();
  const hours = String(wibDate.getUTCHours()).padStart(2, '0');
  const minutes = String(wibDate.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} ${hours}:${minutes} WIB`;
}

export class UnauthorizedError extends Error {
  readonly isUnauthorized = true;

  constructor(message = 'Sesi login telah berakhir. Silakan login kembali.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function clearStoredToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync('user_token');
  } catch {
    // Abaikan jika gagal menghapus token
  }
}

async function getAuthTokenOrThrow(): Promise<string> {
  const token = await SecureStore.getItemAsync('user_token');
  if (!token) {
    await clearStoredToken();
    throw new UnauthorizedError();
  }
  return token;
}

async function extractErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const raw = await response.text();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed[0]?.message) {
      return String(parsed[0].message);
    }
    if (parsed && typeof parsed === 'object' && parsed.message) {
      return String(parsed.message);
    }
  } catch {
    // Abaikan parse error
  }
  return fallback;
}

/**
 * 1. Ambil daftar sesi Header Stock Opname (soH)
 */
export async function fetchSoHeaders(): Promise<SoHeader[]> {
  const token = await getAuthTokenOrThrow();

  const response = await fetch(`${API_BASE_URL}/readsoh`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (response.status === 401) {
    await clearStoredToken();
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const msg = await extractErrorMessage(
      response,
      `Gagal memuat daftar sesi stock opname (HTTP ${response.status}).`
    );
    throw new Error(msg);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Format respon /readsoh dari server tidak valid.');
  }
  if (data.length > 0 && data[0]?.status === 'error') {
    throw new Error(String(data[0].message || 'Gagal memuat daftar sesi stock opname.'));
  }

  return data.map((h: any) => ({
    txnId: String(h.txnId || ''),
    txnDate: String(h.txnDate || ''),
    descs: String(h.descs || ''),
    region: String(h.region || '-'),
    businessUnit: String(h.businessUnit || '-'),
    startDate: String(h.startDate || ''),
    endDate: String(h.endDate || ''),
    rowId: String(h.rowId || ''),
    totalLocations: Number(h.totalLocations) || 0,
    totalAssets: Number(h.totalAssets) || 0,
    completedAssets: Number(h.completedAssets) || 0,
  }));
}

/**
 * 2. Ambil daftar Lokasi Stock Opname per transaksi (soL)
 */
export async function fetchSoLocations(txnId: string): Promise<SoLocation[]> {
  const token = await getAuthTokenOrThrow();

  const formData = new FormData();
  formData.append('txnId', txnId);

  const response = await fetch(`${API_BASE_URL}/readsol`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (response.status === 401) {
    await clearStoredToken();
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const msg = await extractErrorMessage(
      response,
      `Gagal memuat daftar lokasi stock opname (HTTP ${response.status}).`
    );
    throw new Error(msg);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Format respon /readsol dari server tidak valid.');
  }
  if (data.length > 0 && data[0]?.status === 'error') {
    throw new Error(String(data[0].message || 'Gagal memuat daftar lokasi stock opname.'));
  }

  return data.map((l: any) => ({
    txnId: String(l.txnId || txnId),
    location: String(l.location || ''),
    rowId: String(l.rowId || ''),
    totalAssets: Number(l.totalAssets) || 0,
    completedAssets: Number(l.completedAssets) || 0,
  }));
}

/**
 * 3. Ambil daftar kertas kerja & aset per lokasi (soD)
 */
export async function fetchSoItems(
  txnId: string,
  location: string,
  searchQuery: string = '',
  statusFilter: 'all' | 'pending' | 'completed' = 'all'
): Promise<SoDetailItem[]> {
  const token = await getAuthTokenOrThrow();

  const formData = new FormData();
  formData.append('txnId', txnId);
  formData.append('location', location);
  if (searchQuery) formData.append('search', searchQuery);
  if (statusFilter !== 'all') formData.append('status', statusFilter);

  const response = await fetch(`${API_BASE_URL}/readsodlist`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (response.status === 401) {
    await clearStoredToken();
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    const msg = await extractErrorMessage(
      response,
      `Gagal memuat daftar aset kertas kerja (HTTP ${response.status}).`
    );
    throw new Error(msg);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Format respon /readsodlist dari server tidak valid.');
  }
  if (data.length > 0 && data[0]?.status === 'error') {
    throw new Error(String(data[0].message || 'Gagal memuat daftar aset kertas kerja.'));
  }

  return data.map((item: any) => ({
    txnId: String(item.txnId || txnId),
    location: String(item.location || location),
    kkNo: String(item.kkNo || ''),
    assetId: String(item.assetId || ''),
    descs: String(item.descs || ''),
    category: String(item.category || ''),
    cost: Number(item.cost) || 0,
    opnameQty: Number(item.opnameQty) || 0,
    kondisi: String(item.kondisi || ''),
    catatan: String(item.catatan || ''),
    rowId: String(item.rowId || ''),
  }));
}

/**
 * 4. Scan tunggal aset dari barcode
 */
export async function scanSoItem(
  assetId: string,
  txnId: string
): Promise<{
  success: boolean;
  data?: SoDetailItem;
  notInWorkorder?: boolean;
  unauthorized?: boolean;
  message?: string;
}> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) {
      await clearStoredToken();
      return {
        success: false,
        unauthorized: true,
        message: 'Sesi login telah berakhir. Silakan login kembali.',
      };
    }

    const formData = new FormData();
    formData.append('assetId', assetId);
    formData.append('txnId', txnId);

    const response = await fetch(`${API_BASE_URL}/readsod`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    if (response.status === 401) {
      await clearStoredToken();
      return {
        success: false,
        unauthorized: true,
        message: 'Sesi login telah berakhir. Silakan login kembali.',
      };
    }

    if (!response.ok) {
      const msg = await extractErrorMessage(
        response,
        `Gagal memindai aset di server (HTTP ${response.status}).`
      );
      return { success: false, message: msg };
    }

    const data = await response.json();
    if (Array.isArray(data) && data.length > 0) {
      const res = data[0];
      if (res.status === 'error') {
        return {
          success: false,
          message: String(res.message || `Asset ID "${assetId}" tidak ditemukan.`),
        };
      }
      if (res.status === 'not_in_workorder') {
        return {
          success: true,
          notInWorkorder: true,
          data: {
            txnId: String(res.txnId || txnId),
            location: String(res.location || 'Master Asset'),
            kkNo: String(res.kkNo || '-'),
            assetId: String(res.assetId || assetId),
            descs: String(res.descs || ''),
            category: String(res.category || ''),
            cost: Number(res.cost) || 0,
            opnameQty: 1,
            kondisi: 'Baik',
            catatan: 'Aset tidak tercantum di KK awal',
            rowId: String(res.rowId || '0'),
          },
          message: res.message ? String(res.message) : undefined,
        };
      }
      return {
        success: true,
        data: {
          txnId: String(res.txnId || txnId),
          location: String(res.location || ''),
          kkNo: String(res.kkNo || ''),
          assetId: String(res.assetId || assetId),
          descs: String(res.descs || ''),
          category: String(res.category || ''),
          cost: Number(res.cost) || 0,
          opnameQty: Number(res.opnameQty) || 0,
          kondisi: String(res.kondisi || ''),
          catatan: String(res.catatan || ''),
          rowId: String(res.rowId || ''),
        },
      };
    }

    return {
      success: false,
      message: `Asset ID "${assetId}" tidak ditemukan di kertas kerja sesi ini.`,
    };
  } catch (err) {
    console.warn('Gagal call /readsod:', err);
    return {
      success: false,
      message: 'Gagal terhubung ke server saat memindai barcode. Periksa koneksi jaringan Anda.',
    };
  }
}

/**
 * 5. Simpan Hasil Stock Opname (soD)
 */
export async function saveSoItem(
  payload: SaveSoPayload
): Promise<{ success: boolean; unauthorized?: boolean; message: string }> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) {
      await clearStoredToken();
      return {
        success: false,
        unauthorized: true,
        message: 'Sesi login telah berakhir. Silakan login kembali.',
      };
    }

    const formData = new FormData();
    formData.append('txnId', payload.txnId);
    formData.append('assetId', payload.assetId);
    formData.append('opnameQty', String(payload.opnameQty));
    formData.append('kondisi', payload.kondisi);
    formData.append('catatan', payload.catatan);
    if (payload.location) formData.append('location', payload.location);
    if (payload.kkNo) formData.append('kkNo', payload.kkNo);

    const response = await fetch(`${API_BASE_URL}/savesod`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });

    if (response.status === 401) {
      await clearStoredToken();
      return {
        success: false,
        unauthorized: true,
        message: 'Sesi login telah berakhir. Silakan login kembali.',
      };
    }

    if (!response.ok) {
      const msg = await extractErrorMessage(
        response,
        `Gagal menyimpan data opname ke server (HTTP ${response.status}).`
      );
      return { success: false, message: msg };
    }

    const result = await response.json();
    if (Array.isArray(result) && result[0]?.status === 'success') {
      return {
        success: true,
        message: String(result[0].message || 'Data opname berhasil disimpan ke server.'),
      };
    }

    const errorMessage =
      (Array.isArray(result) && result[0]?.message) ||
      result?.message ||
      'Server mengembalikan respon tidak valid saat menyimpan data opname.';
    return { success: false, message: String(errorMessage) };
  } catch (err) {
    console.warn('API /savesod gagal:', err);
    return {
      success: false,
      message: 'Gagal terhubung ke server saat menyimpan data opname. Periksa koneksi jaringan Anda.',
    };
  }
}

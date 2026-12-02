import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';

export interface LogBookDueItem {
  rowId: string;
  assetId: string;
  descs: string;
  pic: string;
  nextMaintenance: string; // Format: dd-mm-yyyy
  hasilPemeriksaan: string;
  diffDays: number;
  statusDue: 'OVERDUE' | 'TODAY' | 'UPCOMING_7D' | 'NORMAL';
  status?: string;
}

/**
 * Mengambil daftar aset yang memiliki jadwal pemeliharaan (Overdue, Hari Ini, dan 7 Hari Ke Depan)
 * Digunakan untuk Lapis 2 In-App Safety Net di Beranda & Log Book.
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
          rowId: String(item.rowId || ''),
          assetId: String(item.assetId || ''),
          descs: String(item.descs || ''),
          pic: String(item.pic || ''),
          nextMaintenance: String(item.nextMaintenance || ''),
          hasilPemeriksaan: String(item.hasilPemeriksaan || ''),
          diffDays: Number(item.diffDays) || 0,
          statusDue: (item.statusDue as LogBookDueItem['statusDue']) || 'NORMAL',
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

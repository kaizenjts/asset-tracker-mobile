import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {
  registerForPushNotificationsAsync,
  setupNotificationChannel,
  setupNotificationListeners,
} from '../services/notificationService';
import { PermissionsProvider } from '@/hooks/use-permissions';
import { OfflineSyncProvider } from '@/services/offline/offlineContext';

export default function RootLayout() {
  useEffect(() => {
    // 1. Setup channel & daftarkan token jika ada user tersimpan (aktif pada build APK)
    setupNotificationChannel();
    SecureStore.getItemAsync('user_id').then(storedUser => {
      if (storedUser) {
        registerForPushNotificationsAsync(storedUser).catch(err => {
          console.warn('[FCM] Inisialisasi push notifikasi awal gagal:', err);
        });
      }
    });

    // 2. Pasang listener respon notifikasi saat di-tap pengguna
    const cleanup = setupNotificationListeners((screen, filter) => {
      if (screen === 'logbook') {
        router.push({ pathname: '/log-book', params: { filter: filter || 'urgent' } });
      }
      if (screen === 'operational-alerts' && filter && /^\d+$/.test(filter)) {
        SecureStore.getItemAsync('user_token').then((token) => {
          if (token) router.push({ pathname: '/operational-alerts', params: { alertId: filter } });
        }).catch(() => {});
      }
    });

    return () => {
      cleanup();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <PermissionsProvider>
        <OfflineSyncProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            {/* Halaman Login berdiri sendiri tanpa header/tab bawah */}
            <Stack.Screen name="index" /> 
            
            {/* Grup Menu Utama */}
            <Stack.Screen name="(main)" />

            {/* Screen Detail, Log Book, Escalation Config & Report */}
            <Stack.Screen name="asset-detail" />
            <Stack.Screen name="log-book" />
            <Stack.Screen name="escalation-config" />
            <Stack.Screen name="report-kertas-kerja" />

            {/* Phase 1A / 2B / 2C BOMMS Screens */}
            <Stack.Screen name="location-action" />
            <Stack.Screen name="checklists" />
            <Stack.Screen name="checklist-run" />
            <Stack.Screen name="create-finding" />
            <Stack.Screen name="operational-alerts" />
            <Stack.Screen name="offline-queue" />
          </Stack>
        </OfflineSyncProvider>
      </PermissionsProvider>
    </SafeAreaProvider>
  );
}

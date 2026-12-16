import { Platform } from 'react-native';
import { registerDeviceToken } from './logBookService';
import { isRunningInExpoGo } from 'expo';
import { PaperTheme } from '@/constants/theme';

// Type helper untuk expo-notifications
type ExpoNotifications = typeof import('expo-notifications');

let notificationsModule: ExpoNotifications | null = null;
let lastRegisteredUser: string | null = null;
let lastRegisteredToken: string | null = null;

/**
 * Lazy / dynamic loader untuk expo-notifications.
 * Mencegah evaluasi side-effect modul expo-notifications saat berjalan di Expo Go (Android),
 * yang memicu Uncaught Error (warnOfExpoGoPushUsage) pada SDK 53-57.
 */
function getNotifications(): ExpoNotifications | null {
  if (isRunningInExpoGo()) {
    return null;
  }

  if (!notificationsModule) {
    try {
      notificationsModule = require('expo-notifications');
      notificationsModule?.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
    } catch (err) {
      console.warn('[FCM] Tidak dapat memuat modul expo-notifications:', err);
    }
  }

  return notificationsModule;
}

/**
 * Membuat Notification Channel untuk Android (Wajib di Android 8.0+)
 */
export async function setupNotificationChannel() {
  if (isRunningInExpoGo()) {
    return;
  }

  const Notifications = getNotifications();
  if (!Notifications) return;

  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Pengingat Perawatan Aset',
        description: 'Notifikasi jadwal servis dan pemeliharaan aset (BM)',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: PaperTheme.accentFill,
        enableVibrate: true,
        sound: 'default',
      });

      await Notifications.setNotificationChannelAsync('fcm_fallback_notification_channel', {
        name: 'Notifikasi Sistem FCM',
        description: 'Saluran cadangan untuk notifikasi background FCM',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: PaperTheme.accentFill,
        enableVibrate: true,
        sound: 'default',
      });
    } catch (channelErr) {
      console.warn('[FCM] setupNotificationChannel error:', channelErr);
    }
  }
}

/**
 * Meminta izin notifikasi ke pengguna, mengambil Device Token (FCM),
 * langsung mensubscribe perangkat ke topic 'bm_maintenance',
 * dan mendaftarkan token ke database backend jika userId tersedia.
 */
export async function registerForPushNotificationsAsync(userId?: string): Promise<string | null> {
  // Remote push notification FCM tidak didukung di Expo Go (Android) mulai SDK 53+.
  // Fitur ini otomatis aktif saat aplikasi dijalankan via Development Build / Standalone APK.
  if (isRunningInExpoGo()) {
    console.log('[FCM] Berjalan di Expo Go: Push notifikasi remote dinonaktifkan (aktif pada build APK).');
    return null;
  }

  const Notifications = getNotifications();
  if (!Notifications) return null;

  try {
    await setupNotificationChannel();

    // 1. Periksa izin yang sudah ada
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[FCM] Izin notifikasi tidak diberikan oleh pengguna.');
      return null;
    }

    // 2. Langsung subscribe perangkat ke topic 'bm_maintenance' secara native di Android
    if (Platform.OS === 'android') {
      try {
        await Notifications.subscribeToTopicAsync('bm_maintenance');
        console.log('[FCM] Perangkat BERHASIL subscribe langsung ke topic "bm_maintenance"');
      } catch (topicErr) {
        console.warn('[FCM] Peringatan saat subscribeToTopicAsync:', topicErr);
      }
    }

    // 3. Ambil Native Device Push Token (FCM Token untuk Android)
    let tokenStr = '';
    try {
      const deviceToken = await Notifications.getDevicePushTokenAsync();
      tokenStr = deviceToken.data;
    } catch (err) {
      console.warn('[FCM] Fallback ke getExpoPushTokenAsync:', err);
      try {
        const expoToken = await Notifications.getExpoPushTokenAsync();
        tokenStr = expoToken.data;
      } catch (expoErr) {
        console.error('[FCM] Gagal mengambil push token:', expoErr);
      }
    }

    // 4. Daftarkan token ke backend REST API jika userId ada dan belum terdaftar
    if (tokenStr && userId) {
      if (lastRegisteredUser === userId && lastRegisteredToken === tokenStr) {
        console.log(`[FCM] Token untuk user ${userId} sudah terdaftar, lewati pengiriman ulang.`);
        return tokenStr;
      }

      console.log(`[FCM] Mendaftarkan token ke server untuk user: ${userId}`);
      const success = await registerDeviceToken(userId, tokenStr);
      if (success) {
        lastRegisteredUser = userId;
        lastRegisteredToken = tokenStr;
        console.log('[FCM] Token SUKSES didaftarkan ke server untuk user: ' + userId);
      } else {
        console.warn('[FCM] Gagal mengirim token ke server backend.');
      }
    }

    return tokenStr;
  } catch (error) {
    console.error('[FCM] Error pada registerForPushNotificationsAsync:', error);
    return null;
  }
}

/**
 * Menyiapkan listener notifikasi (foreground & interaksi tap).
 * Mengembalikan fungsi cleanup unsubscribe.
 */
export function setupNotificationListeners(
  onNavigate?: (screen: string, filter?: string) => void
): () => void {
  if (isRunningInExpoGo()) {
    return () => {};
  }

  const Notifications = getNotifications();
  if (!Notifications) return () => {};

  try {
    const foregroundSub = Notifications.addNotificationReceivedListener(notification => {
      console.log('[FCM] Notifikasi diterima (foreground):', notification.request.content.title);
    });

    let handledResponse: string | undefined;
    const navigateFromResponse = (response: import('expo-notifications').NotificationResponse) => {
      const responseKey = response.notification.request.identifier + ':' + response.actionIdentifier;
      if (responseKey === handledResponse) return;
      const data = response.notification.request.content.data;
      if (data?.screen && onNavigate) {
        handledResponse = responseKey;
        Notifications.clearLastNotificationResponse();
        onNavigate(String(data.screen), data.filter ? String(data.filter) : undefined);
      }
    };
    const responseSub = Notifications.addNotificationResponseReceivedListener(navigateFromResponse);
    const initialResponse = Notifications.getLastNotificationResponse();
    if (initialResponse) navigateFromResponse(initialResponse);

    return () => {
      foregroundSub.remove();
      responseSub.remove();
    };
  } catch (err) {
    console.warn('[FCM] setupNotificationListeners error:', err);
    return () => {};
  }
}

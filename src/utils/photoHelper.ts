import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import type { LocalPhotoFile } from '@/services/logBookService';

const MAX_PHOTO_WIDTH = 1600;
const JPEG_QUALITY = 0.75;

function buildFileName(rawName?: string | null): string {
  const base = (rawName || `photo_${Date.now()}`)
    .replace(/\.[^/.]+$/, '')
    .replace(/[^A-Za-z0-9._-]/g, '_');
  return `${base || `photo_${Date.now()}`}.jpg`;
}

async function compressAndResizeAsset(
  asset: ImagePicker.ImagePickerAsset,
): Promise<LocalPhotoFile> {
  const actions: Array<{ resize: { width: number } }> = [];
  if (asset.width && asset.width > MAX_PHOTO_WIDTH) {
    actions.push({ resize: { width: MAX_PHOTO_WIDTH } });
  }

  const manipulated = await manipulateAsync(asset.uri, actions, {
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
  });

  return {
    uri: manipulated.uri,
    fileName: buildFileName(asset.fileName),
    mimeType: 'image/jpeg',
  };
}

/**
 * Capture a single photo from the device camera (primary capture method),
 * then resize (max width 1600px) and compress to JPEG (quality 0.75).
 */
export async function capturePhotoFromCamera(): Promise<LocalPhotoFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Izin Kamera Diperlukan',
      'Aktifkan izin kamera di pengaturan perangkat untuk mengambil foto maintenance.',
    );
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  return compressAndResizeAsset(result.assets[0]);
}

/**
 * Pick 1..maxSelection photos from device gallery (fallback method),
 * then resize (max width 1600px) and compress to JPEG (quality 0.75).
 */
export async function pickPhotosFromGallery(maxSelection: number): Promise<LocalPhotoFile[]> {
  if (maxSelection <= 0) return [];

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(
      'Izin Galeri Diperlukan',
      'Aktifkan izin akses galeri foto di pengaturan perangkat untuk memilih foto.',
    );
    return [];
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: maxSelection > 1,
    selectionLimit: maxSelection,
    quality: 1,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return [];
  }

  const sliced = result.assets.slice(0, maxSelection);
  const compressed: LocalPhotoFile[] = [];
  for (const asset of sliced) {
    compressed.push(await compressAndResizeAsset(asset));
  }
  return compressed;
}

import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { LocalPhotoFile } from '@/services/logBookService';

const OFFLINE_PHOTOS_ROOT = 'bomms-offline-photos';

export function sanitizeAccountFolder(ownerUserId: string): string {
  const clean = ownerUserId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return clean || 'anonymous';
}

function getAccountPhotoDir(ownerUserId: string): Directory {
  return new Directory(Paths.document, OFFLINE_PHOTOS_ROOT, sanitizeAccountFolder(ownerUserId));
}

function resolveExtension(fileName: string, mimeType: string): string {
  const lowerMime = (mimeType || '').toLowerCase();
  if (lowerMime.includes('png')) return 'png';
  if (lowerMime.includes('webp')) return 'webp';
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  if (match) {
    const ext = match[1].toLowerCase();
    if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp') {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  return 'jpg';
}

export function generateOfflineId(prefix: string): string {
  return `${prefix}-${Crypto.randomUUID()}`;
}

/**
 * Copies a camera/gallery photo into persistent app Document storage scoped to ownerUserId,
 * so OS cache cleanup or app restart never deletes queued evidence photos.
 */
export async function persistOfflinePhoto(
  ownerUserId: string,
  file: LocalPhotoFile,
): Promise<{
  clientPhotoId: string;
  localUri: string;
  fileName: string;
  mimeType: string;
}> {
  const clientPhotoId = generateOfflineId('ph');
  const dir = getAccountPhotoDir(ownerUserId);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }

  const ext = resolveExtension(file.fileName, file.mimeType);
  const destFile = new File(dir, `${clientPhotoId}.${ext}`);
  const srcFile = new File(file.uri);

  if (srcFile.uri !== destFile.uri) {
    await srcFile.copy(destFile);
  }

  return {
    clientPhotoId,
    localUri: destFile.uri,
    fileName: file.fileName || `${clientPhotoId}.${ext}`,
    mimeType: file.mimeType || 'image/jpeg',
  };
}

export function offlinePhotoExists(localUri: string): boolean {
  if (!localUri) return false;
  try {
    const file = new File(localUri);
    return file.exists;
  } catch {
    return false;
  }
}

export function deleteOfflinePhotoFile(localUri: string): void {
  if (!localUri) return;
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup
  }
}

export function purgeAccountPhotoDir(ownerUserId: string): void {
  try {
    const dir = getAccountPhotoDir(ownerUserId);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Best-effort cleanup
  }
}

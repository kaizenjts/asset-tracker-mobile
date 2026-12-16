import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '@/constants/api';
import { PaperTheme } from '@/constants/theme';
import {
  deleteLogbookPhoto,
  LocalPhotoFile,
  LogbookPhotoItem,
  PhotoPhase,
  uploadLogbookPhotos,
} from '@/services/logBookService';
import { capturePhotoFromCamera, pickPhotosFromGallery } from '@/utils/photoHelper';

const MAX_PHOTOS = 5;

interface LocalStageProps {
  mode: 'local';
  title: string;
  helperText?: string;
  files: LocalPhotoFile[];
  onChangeFiles: (next: LocalPhotoFile[]) => void;
  disabled?: boolean;
}

interface ServerStageProps {
  mode: 'server';
  title: string;
  helperText?: string;
  rowId: string;
  phase: PhotoPhase;
  token: string;
  photos: LogbookPhotoItem[];
  onPhotosChanged: (nextPhotos: LogbookPhotoItem[]) => void;
  disabled?: boolean;
}

export type PhotoStagePickerProps = LocalStageProps | ServerStageProps;

export function PhotoStagePicker(props: PhotoStagePickerProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [failedFiles, setFailedFiles] = useState<LocalPhotoFile[]>([]);

  const currentCount = props.mode === 'local' ? props.files.length : props.photos.length;
  const remaining = Math.max(0, MAX_PHOTOS - currentCount);
  const isDisabled = Boolean(props.disabled) || isProcessing;

  const handleUploadOrStage = async (picked: LocalPhotoFile[]) => {
    if (picked.length === 0) return;

    if (props.mode === 'local') {
      const merged = [...props.files, ...picked].slice(0, MAX_PHOTOS);
      props.onChangeFiles(merged);
      return;
    }

    setIsProcessing(true);
    setFailedFiles([]);
    const res = await uploadLogbookPhotos(props.rowId, props.phase, picked);
    setIsProcessing(false);

    if (res.ok && res.photos) {
      props.onPhotosChanged([...props.photos, ...res.photos]);
    } else {
      setFailedFiles(picked);
      Alert.alert('Upload Foto Gagal', res.message);
    }
  };

  const handleCameraPress = async () => {
    if (remaining <= 0) {
      Alert.alert('Batas Foto', `Maksimal ${MAX_PHOTOS} foto untuk tahap ini.`);
      return;
    }
    try {
      setIsProcessing(true);
      const photo = await capturePhotoFromCamera();
      setIsProcessing(false);
      if (photo) {
        await handleUploadOrStage([photo]);
      }
    } catch (err: any) {
      setIsProcessing(false);
      Alert.alert('Gagal Kamera', err?.message || 'Tidak dapat mengambil foto.');
    }
  };

  const handleGalleryPress = async () => {
    if (remaining <= 0) {
      Alert.alert('Batas Foto', `Maksimal ${MAX_PHOTOS} foto untuk tahap ini.`);
      return;
    }
    try {
      setIsProcessing(true);
      const picked = await pickPhotosFromGallery(remaining);
      setIsProcessing(false);
      if (picked.length > 0) {
        await handleUploadOrStage(picked);
      }
    } catch (err: any) {
      setIsProcessing(false);
      Alert.alert('Gagal Galeri', err?.message || 'Tidak dapat memilih foto.');
    }
  };

  const handleRetryFailed = async () => {
    if (failedFiles.length === 0) return;
    await handleUploadOrStage(failedFiles);
  };

  const handleRemoveLocal = (index: number) => {
    if (props.mode !== 'local') return;
    props.onChangeFiles(props.files.filter((_, i) => i !== index));
  };

  const handleDeleteServerPhoto = (photo: LogbookPhotoItem) => {
    if (props.mode !== 'server') return;
    if (photo.isLocked === 'Y') {
      Alert.alert('Terkunci', 'Foto yang sudah terkunci tidak dapat dihapus.');
      return;
    }
    Alert.alert('Hapus Foto Draft?', 'Foto ini akan dihapus permanen sebelum status diperbarui.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          setDeletingId(photo.id);
          const res = await deleteLogbookPhoto(props.rowId, photo.id);
          setDeletingId(null);
          if (res.ok) {
            props.onPhotosChanged(props.photos.filter((p) => p.id !== photo.id));
          } else {
            Alert.alert('Gagal Menghapus', res.message);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{props.title}</Text>
        <View
          style={[
            styles.counterPill,
            currentCount > 0 ? styles.counterPillReady : styles.counterPillEmpty,
          ]}
        >
          <Text
            style={[
              styles.counterText,
              currentCount > 0 ? styles.counterTextReady : styles.counterTextEmpty,
            ]}
          >
            {currentCount}/{MAX_PHOTOS} foto
          </Text>
        </View>
      </View>

      {props.helperText ? <Text style={styles.helperText}>{props.helperText}</Text> : null}

      <View style={styles.buttonsRow}>
        <TouchableOpacity
          style={[styles.cameraBtn, (isDisabled || remaining <= 0) && styles.btnDisabled]}
          onPress={handleCameraPress}
          disabled={isDisabled || remaining <= 0}
          activeOpacity={0.8}
        >
          <Ionicons name="camera" size={16} color="#FFFFFF" />
          <Text style={styles.cameraBtnText}>Ambil Kamera</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.galleryBtn, (isDisabled || remaining <= 0) && styles.btnDisabled]}
          onPress={handleGalleryPress}
          disabled={isDisabled || remaining <= 0}
          activeOpacity={0.8}
        >
          <Ionicons name="images-outline" size={16} color={PaperTheme.accentColor} />
          <Text style={styles.galleryBtnText}>Galeri</Text>
        </TouchableOpacity>
      </View>

      {isProcessing ? (
        <View style={styles.progressRow}>
          <ActivityIndicator size="small" color={PaperTheme.accentColor} />
          <Text style={styles.progressText}>Memproses & mengunggah foto...</Text>
        </View>
      ) : null}

      {failedFiles.length > 0 && props.mode === 'server' ? (
        <View style={styles.retryBanner}>
          <Text style={styles.retryText}>
            {failedFiles.length} foto gagal diunggah.
          </Text>
          <TouchableOpacity style={styles.retryBtn} onPress={handleRetryFailed}>
            <Ionicons name="refresh" size={14} color="#FFFFFF" />
            <Text style={styles.retryBtnText}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {currentCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbRow}
        >
          {props.mode === 'local'
            ? props.files.map((file, idx) => (
                <View key={`${file.uri}-${idx}`} style={styles.thumbCard}>
                  <Image source={{ uri: file.uri }} style={styles.thumbImg} contentFit="cover" />
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleRemoveLocal(idx)}
                    disabled={isDisabled}
                  >
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              ))
            : props.photos.map((photo) => {
                const isDeleting = deletingId === photo.id;
                const isLocked = photo.isLocked === 'Y';
                return (
                  <View key={photo.id} style={styles.thumbCard}>
                    <Image
                      source={{
                        uri: `${API_BASE_URL}${photo.contentUrl}`,
                        headers: props.token ? { Authorization: `Bearer ${props.token}` } : undefined,
                      }}
                      style={styles.thumbImg}
                      contentFit="cover"
                    />
                    {isLocked ? (
                      <View style={styles.lockBadge}>
                        <Ionicons name="lock-closed" size={11} color="#FFFFFF" />
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.removeBtn}
                        onPress={() => handleDeleteServerPhoto(photo)}
                        disabled={isDeleting}
                      >
                        {isDeleting ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons name="trash-outline" size={13} color="#FFFFFF" />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
        </ScrollView>
      ) : (
        <View style={styles.emptyBox}>
          <Ionicons name="camera-outline" size={20} color={PaperTheme.textMuted} />
          <Text style={styles.emptyText}>Belum ada foto. Wajib minimal 1 foto (maks. 5).</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: PaperTheme.zebraBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    flex: 1,
  },
  counterPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  counterPillReady: {
    backgroundColor: PaperTheme.successLight,
  },
  counterPillEmpty: {
    backgroundColor: PaperTheme.warningLight,
  },
  counterText: {
    fontSize: 11,
    fontWeight: '700',
  },
  counterTextReady: {
    color: PaperTheme.success,
  },
  counterTextEmpty: {
    color: PaperTheme.warning,
  },
  helperText: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginBottom: 10,
  },
  buttonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  cameraBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentColor,
    paddingVertical: 10,
    borderRadius: 10,
  },
  cameraBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  galleryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PaperTheme.accentColor,
    paddingVertical: 10,
    borderRadius: 10,
  },
  galleryBtnText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  progressText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  retryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PaperTheme.dangerLight,
    padding: 8,
    borderRadius: 8,
    marginBottom: 8,
  },
  retryText: {
    fontSize: 12,
    color: PaperTheme.danger,
    fontWeight: '600',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.danger,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  thumbRow: {
    gap: 8,
    paddingVertical: 2,
  },
  thumbCard: {
    width: 78,
    height: 78,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: PaperTheme.borderColor,
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(207, 34, 46, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(31, 35, 40, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PaperTheme.paperBorder,
  },
  emptyText: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    flex: 1,
  },
});

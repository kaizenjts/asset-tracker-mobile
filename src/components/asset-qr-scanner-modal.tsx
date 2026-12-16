import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE_URL } from '@/constants/api';
import { PaperTheme } from '@/constants/theme';
import { BommsV1Error, resolveQrCodeV1 } from '@/services/bommsV1Service';

interface AssetQrScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onCodeCaptured?: (code: string) => void;
  title?: string;
  helperText?: string;
}

interface ScanErrorState {
  code: string;
  message: string;
}

const SUPPORTED_BARCODE_TYPES = [
  'qr',
  'code128',
  'code39',
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
] as const;

export function AssetQrScannerModal({
  visible,
  onClose,
  onCodeCaptured,
  title,
  helperText,
}: AssetQrScannerModalProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [scanError, setScanError] = useState<ScanErrorState | null>(null);

  const isProcessingRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      isProcessingRef.current = false;
      setTorchEnabled(false);
      setIsLookingUp(false);
      setScannedCode(null);
      setScanError(null);
    }
  }, [visible]);

  const handleClose = useCallback(() => {
    isProcessingRef.current = false;
    setTorchEnabled(false);
    setScanError(null);
    setIsLookingUp(false);
    setScannedCode(null);
    onClose();
  }, [onClose]);

  const handleManualSearch = useCallback(() => {
    handleClose();
    router.navigate('/(main)/list-asset');
  }, [handleClose]);

  const handleRetryScan = useCallback(() => {
    isProcessingRef.current = false;
    setScanError(null);
    setScannedCode(null);
    setIsLookingUp(false);
  }, []);

  const handleBarcodeScanned = useCallback(
    async ({ data }: { data: string }) => {
      if (isProcessingRef.current) return;

      const trimmedCode = (data || '').trim();
      if (!trimmedCode) return;

      isProcessingRef.current = true;
      setScannedCode(trimmedCode);
      setScanError(null);

      if (onCodeCaptured) {
        handleClose();
        onCodeCaptured(trimmedCode);
        return;
      }

      setIsLookingUp(true);

      try {
        const token = await SecureStore.getItemAsync('user_token');
        if (!token) {
          handleClose();
          Alert.alert('Sesi Habis', 'Silakan login kembali untuk memindai aset.', [
            { text: 'Masuk Kembali', onPress: () => router.replace('/') },
          ]);
          return;
        }

        // 1. Try unified Phase 1A QR resolver (Location OR Asset)
        try {
          const resolved = await resolveQrCodeV1(trimmedCode);
          if (resolved.kind === 'LOCATION') {
            const loc = resolved.location;
            handleClose();
            router.push({
              pathname: '/location-action',
              params: {
                locationId: String(loc.locationId),
                buildingId: String(loc.buildingId),
                locationName: loc.name,
                locationType: loc.locationType,
                buildingName: loc.buildingName,
                fullPath: loc.fullPath,
                qrCode: loc.qrCode || trimmedCode,
              },
            });
            return;
          }

          if (resolved.kind === 'ASSET' && resolved.asset.rowId) {
            handleClose();
            router.push({
              pathname: '/asset-detail',
              params: {
                rowId: String(resolved.asset.rowId),
                assetId: String(resolved.asset.assetId || trimmedCode),
              },
            });
            return;
          }
        } catch (v1Error) {
          if (v1Error instanceof BommsV1Error) {
            if (v1Error.isUnauthorized) {
              await SecureStore.deleteItemAsync('user_token');
              handleClose();
              Alert.alert(
                'Sesi Telah Berakhir',
                'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.',
                [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }],
              );
              return;
            }
            if (v1Error.status === 403) {
              setIsLookingUp(false);
              setScanError({ code: trimmedCode, message: v1Error.message });
              return;
            }
          }
          // Fall back gracefully to legacy POST /assetdetail on 404 or older server
        }

        const formData = new FormData();
        formData.append('assetId', trimmedCode);

        const response = await fetch(`${API_BASE_URL}/assetdetail`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        const rawText = await response.text();
        const isUnauthorized =
          response.status === 401 ||
          (response.status === 500 &&
            (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

        if (isUnauthorized) {
          await SecureStore.deleteItemAsync('user_token');
          handleClose();
          Alert.alert(
            'Sesi Telah Berakhir',
            'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.',
            [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }],
          );
          return;
        }

        let parsed: unknown = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }

        if (
          response.ok &&
          Array.isArray(parsed) &&
          parsed.length > 0 &&
          parsed[0]?.status !== 'error' &&
          parsed[0]?.rowId
        ) {
          const found = parsed[0] as { rowId: string; assetId: string };
          handleClose();
          router.push({
            pathname: '/asset-detail',
            params: {
              rowId: String(found.rowId),
              assetId: String(found.assetId || trimmedCode),
            },
          });
          return;
        }

        const apiMessage =
          Array.isArray(parsed) && parsed[0]?.message
            ? String(parsed[0].message)
            : `QR "${trimmedCode}" tidak ditemukan sebagai Aset maupun Lokasi.`;

        setIsLookingUp(false);
        setScanError({ code: trimmedCode, message: apiMessage });
      } catch {
        setIsLookingUp(false);
        setScanError({
          code: trimmedCode,
          message: 'Gagal terhubung ke server. Periksa koneksi jaringan Anda lalu coba lagi.',
        });
      }
    },
    [handleClose, onCodeCaptured],
  );

  const handleRequestPermission = useCallback(async () => {
    const res = await requestPermission();
    if (!res.granted) {
      Alert.alert(
        'Izin Kamera Dibutuhkan',
        'Aktifkan izin kamera di pengaturan perangkat agar dapat memindai stiker QR aset.',
      );
    }
  }, [requestPermission]);

  const topPad = Math.max(insets.top, Platform.OS === 'ios' ? 16 : 12) + 8;
  const bottomPad = Math.max(insets.bottom, 20) + 12;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.container}>
        <StatusBar barStyle="light-content" />

        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchEnabled}
            barcodeScannerSettings={{
              barcodeTypes: [...SUPPORTED_BARCODE_TYPES],
            }}
            onBarcodeScanned={isLookingUp || scanError ? undefined : handleBarcodeScanned}
          />
        ) : (
          <View style={styles.permissionFallback}>
            <View style={styles.permissionIconCircle}>
              <Ionicons name="camera-outline" size={32} color={PaperTheme.accentOnDark} />
            </View>
            <Text style={styles.permissionTitle}>Akses Kamera Diperlukan</Text>
            <Text style={styles.permissionBody}>
              Izinkan akses kamera untuk memindai stiker QR atau barcode pada aset.
            </Text>
            <Pressable
              onPress={handleRequestPermission}
              style={({ pressed }) => [
                styles.permissionPrimaryBtn,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Izinkan Akses Kamera"
            >
              <Text style={styles.permissionPrimaryText}>Izinkan Kamera</Text>
            </Pressable>
            <Pressable
              onPress={handleManualSearch}
              style={({ pressed }) => [
                styles.permissionSecondaryBtn,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Cari Aset Manual"
            >
              <Text style={styles.permissionSecondaryText}>Cari Aset Manual</Text>
            </Pressable>
          </View>
        )}

        {/* Top Navigation Overlay */}
        <View style={[styles.topBar, { paddingTop: topPad }]}>
          <Pressable
            onPress={handleClose}
            style={({ pressed }) => [styles.circleControl, pressed && styles.buttonPressed]}
            accessibilityRole="button"
            accessibilityLabel="Tutup Scanner"
            hitSlop={8}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>

          <View style={styles.titlePill}>
            <Text style={styles.titleText}>{title || 'Scan QR Aset / Lokasi'}</Text>
          </View>

          {permission?.granted ? (
            <Pressable
              onPress={() => setTorchEnabled((prev) => !prev)}
              style={({ pressed }) => [
                styles.circleControl,
                torchEnabled && styles.circleControlActive,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={torchEnabled ? 'Matikan Senter' : 'Nyalakan Senter'}
              hitSlop={8}
            >
              <Ionicons
                name={torchEnabled ? 'flashlight' : 'flashlight-outline'}
                size={21}
                color={torchEnabled ? PaperTheme.textPrimary : '#FFFFFF'}
              />
            </Pressable>
          ) : (
            <View style={styles.controlSpacer} />
          )}
        </View>

        {/* Center Viewfinder */}
        {permission?.granted && (
          <View style={styles.centerOverlay} pointerEvents="box-none">
            <View style={styles.viewfinderFrame}>
              <View style={[styles.corner, styles.cornerTL, isLookingUp && styles.cornerActive]} />
              <View style={[styles.corner, styles.cornerTR, isLookingUp && styles.cornerActive]} />
              <View style={[styles.corner, styles.cornerBL, isLookingUp && styles.cornerActive]} />
              <View style={[styles.corner, styles.cornerBR, isLookingUp && styles.cornerActive]} />
            </View>

            {isLookingUp ? (
              <View style={styles.statusPill}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.statusPillText} numberOfLines={1}>
                  Mencari {scannedCode}...
                </Text>
              </View>
            ) : !scanError ? (
              <Text style={styles.helperCaption}>
                {helperText || 'Arahkan kamera ke stiker QR aset atau lokasi'}
              </Text>
            ) : null}
          </View>
        )}

        {/* Non-blocking Error Card */}
        {scanError && (
          <View style={[styles.errorCardContainer, { bottom: bottomPad + 64 }]}>
            <View style={styles.errorCard}>
              <View style={styles.errorHeaderRow}>
                <View style={styles.errorIconBadge}>
                  <Ionicons name="alert-circle" size={20} color="#FCA5A5" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.errorTitle}>QR Tidak Ditemukan</Text>
                  <Text style={styles.errorMessage}>{scanError.message}</Text>
                </View>
              </View>

              <View style={styles.errorActionsRow}>
                <Pressable
                  onPress={handleRetryScan}
                  style={({ pressed }) => [
                    styles.errorPrimaryBtn,
                    pressed && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Scan Ulang"
                >
                  <Ionicons name="scan-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.errorPrimaryText}>Scan Ulang</Text>
                </Pressable>
                <Pressable
                  onPress={handleManualSearch}
                  style={({ pressed }) => [
                    styles.errorSecondaryBtn,
                    pressed && styles.buttonPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Cari Manual"
                >
                  <Ionicons name="search-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.errorSecondaryText}>Cari Manual</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* Bottom Footer Action */}
        {permission?.granted && (
          <View style={[styles.bottomFooter, { paddingBottom: bottomPad }]}>
            <Pressable
              onPress={handleManualSearch}
              style={({ pressed }) => [
                styles.manualFooterBtn,
                pressed && styles.buttonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Cari Aset Secara Manual"
            >
              <Ionicons name="search-outline" size={18} color="#FFFFFF" />
              <Text style={styles.manualFooterText}>Stiker rusak? Cari Manual</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}

const FRAME_SIZE = 252;
const CORNER_SIZE = 32;
const CORNER_WIDTH = 4;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F14',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    zIndex: 10,
  },
  circleControl: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleControlActive: {
    backgroundColor: '#FDE047',
    borderColor: '#FEF08A',
  },
  controlSpacer: {
    width: 44,
    height: 44,
  },
  titlePill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  centerOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  viewfinderFrame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: '#FFFFFF',
  },
  cornerActive: {
    borderColor: PaperTheme.accentOnDark,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderTopLeftRadius: 16,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderTopRightRadius: 16,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderLeftWidth: CORNER_WIDTH,
    borderBottomLeftRadius: 16,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_WIDTH,
    borderRightWidth: CORNER_WIDTH,
    borderBottomRightRadius: 16,
  },
  helperCaption: {
    marginTop: 22,
    color: '#F1F5F9',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  statusPill: {
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PaperTheme.accentColor,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  statusPillText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    maxWidth: 220,
  },
  errorCardContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 15,
  },
  errorCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    gap: 14,
  },
  errorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  errorIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  errorMessage: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  errorPrimaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: PaperTheme.accentColor,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  errorPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  errorSecondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  errorSecondaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  bottomFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  manualFooterBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  manualFooterText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  permissionFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  permissionIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(239, 185, 78, 0.13)',
    borderWidth: 1,
    borderColor: 'rgba(239, 185, 78, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  permissionBody: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
  permissionPrimaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: PaperTheme.accentColor,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  permissionPrimaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  permissionSecondaryBtn: {
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionSecondaryText: {
    color: PaperTheme.accentOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.78,
  },
});

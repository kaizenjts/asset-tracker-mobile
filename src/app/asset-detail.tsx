import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, ActivityIndicator, Alert, ScrollView, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE_URL } from '@/constants/api';

// Set tipe data lengkap sesuai dengan respon API /assetdetail
interface AssetDetail {
  rowId: string;
  assetId: string;
  descs: string;
  category: string;
  acqDate: string;
  cost: string;
  isOpname: string;
  isBarcode: string;
  PO: string;
  GRN: string;
  region: string;
  businessUnit: string;
  noBarang: string;
  bulan?: string;
  tahun?: string;
  jmlBarangPO?: string;
  umur?: string;
  location?: string;
  PIC?: string;
}

const formatAcqDate = (raw?: string): string => {
  const value = (raw || '').trim();
  if (!value) return '-';
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(value);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  return value;
};

export default function AssetDetailScreen() {
  const insets = useSafeAreaInsets();
  // Ambil parameter rowId yang dikirim dari halaman list-asset
  const { rowId } = useLocalSearchParams<{ rowId: string }>();
  
  const [detail, setDetail] = useState<AssetDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDetail = async () => {
    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Silakan login ulang.', [
          { text: 'Masuk Kembali', onPress: () => router.replace('/') },
        ]);
        return;
      }

      // Bungkus data rowId ke Multipart FormData sesuai spesifikasi API
      const formData = new FormData();
      formData.append('rowId', rowId || '');

      const response = await fetch(`${API_BASE_URL}/assetdetail`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      });

      const rawText = await response.text();
      const isUnauthorized =
        response.status === 401 ||
        (response.status === 500 &&
          (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

      if (isUnauthorized) {
        await SecureStore.deleteItemAsync('user_token');
        Alert.alert(
          'Sesi Telah Berakhir',
          'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.',
          [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }],
        );
        return;
      }

      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }

      // Sesuai respon API: Server mengembalikan array tunggal [ { ... } ]
      if (response.ok && Array.isArray(data) && data.length > 0 && data[0]?.status !== 'error') {
        setDetail(data[0]); // Ambil objek pertama di dalam array
      } else {
        const errMsg =
          Array.isArray(data) && data[0]?.message
            ? String(data[0].message)
            : 'Data detail tidak ditemukan.';
        Alert.alert('Gagal', errMsg);
      }
    } catch (error) {
      Alert.alert('Error', 'Gagal memuat detail aset dari server.');
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [rowId]);

  if (isLoading) {
    return (
      <View
        style={[
          styles.centerContainer,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <ActivityIndicator size="large" color="#0969DA" />
        <Text style={styles.loadingText}>Memuat detail aset #{rowId}...</Text>
      </View>
    );
  }

  if (!detail) return null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom + 20, 36),
        },
      ]}
    >
      {/* Header Kartu Detail */}
      <View style={styles.headerCard}>
        <Text style={styles.label}>ID Aset</Text>
        <Text style={styles.assetIdText}>{detail.assetId}</Text>
        <Text style={styles.categoryBadge}>{detail.category}</Text>
      </View>

      {/* Bagian Deskripsi */}
      <View style={styles.infoCard}>
        <Text style={styles.sectionTitle}>Deskripsi Aset</Text>
        <Text style={styles.descsText}>{detail.descs}</Text>
      </View>

      {/* Detail Spesifikasi Data */}
      <View style={styles.infoCard}>
        <Text style={styles.sectionTitle}>Spesifikasi & Logistik</Text>
        
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>PO Number</Text><Text style={styles.fieldValue}>{detail.PO || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>GRN Number</Text><Text style={styles.fieldValue}>{detail.GRN || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>No Barang</Text><Text style={styles.fieldValue}>{detail.noBarang || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Jumlah Barang PO</Text><Text style={styles.fieldValue}>{detail.jmlBarangPO || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Tanggal Perolehan</Text><Text style={styles.fieldValue}>{formatAcqDate(detail.acqDate)}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Umur Aset</Text><Text style={styles.fieldValue}>{detail.umur ? `${detail.umur} tahun` : '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Biaya (Cost)</Text><Text style={styles.fieldValue}>Rp {Number(detail.cost || 0).toLocaleString('id-ID')}</Text></View>
      </View>

      {/* Informasi Lokasi */}
      <View style={styles.infoCard}>
        <Text style={styles.sectionTitle}>Lokasi & Unit Bisnis</Text>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Wilayah (Region)</Text><Text style={styles.fieldValue}>{detail.region || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Unit Bisnis</Text><Text style={styles.fieldValue}>{detail.businessUnit || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>Lokasi</Text><Text style={styles.fieldValue}>{detail.location || '-'}</Text></View>
        <View style={styles.rowInfo}><Text style={styles.fieldLabel}>PIC</Text><Text style={styles.fieldValue}>{detail.PIC || '-'}</Text></View>
        <View style={styles.rowInfo}>
          <Text style={styles.fieldLabel}>Status Opname</Text>
          <Text style={[styles.fieldValue, { color: detail.isOpname === 'Y' ? '#1A7F37' : '#656D76', fontWeight: 'bold' }]}>
            {detail.isOpname || '-'}
          </Text>
        </View>
        <View style={styles.rowInfo}>
          <Text style={styles.fieldLabel}>Status Barcode</Text>
          <Text style={[styles.fieldValue, { color: detail.isBarcode === 'Y' ? '#1A7F37' : '#656D76', fontWeight: 'bold' }]}>
            {detail.isBarcode || '-'}
          </Text>
        </View>
      </View>

      {/* Tombol Aksi Log Book */}
      <TouchableOpacity 
        style={styles.logBookButton} 
        onPress={() => router.push({ pathname: '/log-book', params: { rowId: detail.rowId, assetId: detail.assetId, descs: detail.descs } })}
        activeOpacity={0.8}
      >
        <Ionicons name="book-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
        <Text style={styles.logBookButtonText}>LIHAT LOG BOOK</Text>
      </TouchableOpacity>

      {/* Tombol Kembali */}
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backButtonText}>KEMBALI KE DAFTAR</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F8' },
  scrollContent: { paddingHorizontal: 15 },
  centerContainer: { flex: 1, backgroundColor: '#F4F6F8', justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#656D76', marginTop: 10 },
  headerCard: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 12,
    marginBottom: 15,
    borderLeftWidth: 5,
    borderLeftColor: '#0969DA',
    borderWidth: 1,
    borderColor: '#E1E4E8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  label: { color: '#656D76', fontSize: 12, textTransform: 'uppercase', fontWeight: 'bold' },
  assetIdText: { color: '#0969DA', fontSize: 24, fontWeight: 'bold', marginVertical: 5 },
  categoryBadge: {
    backgroundColor: '#F1F3F5',
    color: '#57606A',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 5,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 5,
    textTransform: 'uppercase',
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    padding: 15,
    borderRadius: 12,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#E1E4E8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionTitle: {
    color: '#0969DA',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E4E8',
    paddingBottom: 5,
  },
  descsText: { color: '#1F2328', fontSize: 15, lineHeight: 22 },
  rowInfo: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F3F5' },
  fieldLabel: { color: '#656D76', fontSize: 14 },
  fieldValue: { color: '#1F2328', fontSize: 14, fontWeight: '500' },
  logBookButton: {
    backgroundColor: '#0969DA',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 10,
  },
  logBookButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' },
  backButton: {
    backgroundColor: '#F6F8FA',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#D0D7DE',
  },
  backButtonText: { color: '#1F2328', fontSize: 14, fontWeight: 'bold' },
});

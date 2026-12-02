import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, FlatList, ActivityIndicator, Alert, TextInput, TouchableOpacity } from 'react-native';
import * as SecureStore from 'expo-secure-store';
// Import Ionicons untuk mengambil gambar silang (close)
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { API_BASE_URL } from '@/constants/api';


interface Asset {
  assetId: string;
  descs: string;
  category: string;
  rowId: string;
}

interface CategoryStyle {
  color: string;
  badgeBg: string;
  cardBorder: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const getCategoryStyle = (categoryName?: string): CategoryStyle => {
  const cat = (categoryName || '').toLowerCase().trim();

  // 1. Building -> Biru
  if (cat.includes('build')) {
    return {
      color: '#0969DA',
      badgeBg: '#DDF4FF',
      cardBorder: '#0969DA',
      icon: 'business-outline',
    };
  }

  // 2. Infrastruktur -> Oren
  if (cat.includes('infra')) {
    return {
      color: '#BC4C00',
      badgeBg: '#FFF1E5',
      cardBorder: '#BC4C00',
      icon: 'construct-outline',
    };
  }

  // 3. Operating-Equipment -> Hijau / Emerald
  if (cat.includes('oper') || cat.includes('equip') || cat.includes('alat')) {
    return {
      color: '#1A7F37',
      badgeBg: '#DAFBE1',
      cardBorder: '#1A7F37',
      icon: 'hardware-chip-outline',
    };
  }

  // 4. Furniture & Fixture -> Ungu / Violet
  if (cat.includes('furn') || cat.includes('fixt') || cat.includes('meub')) {
    return {
      color: '#8250DF',
      badgeBg: '#FBEFFF',
      cardBorder: '#8250DF',
      icon: 'cube-outline',
    };
  }

  // Default / Lainnya
  return {
    color: '#57606A',
    badgeBg: '#F1F3F5',
    cardBorder: '#6E7781',
    icon: 'layers-outline',
  };
};

export default function ListAssetScreen() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // State untuk Pagination
  const [page, setPage] = useState(1);
  const [isMoreLoading, setIsMoreLoading] = useState(false);
  const [isLastPage, setIsLastPage] = useState(false);

  // State untuk Search
  const [searchQuery, setSearchQuery] = useState('');

  // Fungsi fetch data utama
  const fetchAssets = async (pageNumber: number, currentSearch: string) => {
    if (pageNumber > 1 && isLastPage) return;

    try {
      const token = await SecureStore.getItemAsync('user_token');
      if (!token) {
        Alert.alert('Sesi Habis', 'Token tidak ditemukan, silakan login ulang.');
        setIsLoading(false);
        return;
      }

      const formData = new FormData();
      formData.append('page', pageNumber.toString());
      formData.append('limit', '20');
      formData.append('search', currentSearch);

      const response = await fetch(`${API_BASE_URL}/assetinfo`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      });

      const rawText = await response.text();
      const isUnauthorized =
        response.status === 401 ||
        (response.status === 500 && (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

      if (isUnauthorized) {
        await SecureStore.deleteItemAsync('user_token');
        Alert.alert('Sesi Telah Berakhir', 'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.', [
          { text: 'Masuk Kembali', onPress: () => router.replace('/') }
        ]);
        return;
      }

      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }

      if (Array.isArray(data)) {
        if (data.length === 0) {
          setIsLastPage(true);
        } else {
          setAssets(prevAssets => pageNumber === 1 ? data : [...prevAssets, ...data]);
          setPage(pageNumber);
          if (data.length < 20) {
            setIsLastPage(true);
          }
        }
      }
    } catch (error) {
      Alert.alert('Error Sistem', 'Gagal memuat data dari server.');
      console.error(error);
    } finally {
      setIsLoading(false);
      setIsMoreLoading(false);
    }
  };

  // Efek Debounce untuk Live Search
  useEffect(() => {
    setIsLoading(true);
    setIsLastPage(false);
    setPage(1);

    const delayDebounceFn = setTimeout(() => {
      fetchAssets(1, searchQuery);
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  // Fungsi khusus untuk mengosongkan kolom pencarian & reset filter total
  const handleClearSearch = () => {
    setSearchQuery(''); // Mengosongkan teks akan otomatis memicu useEffect di atas untuk fetch data awal dari nol
  };

  // Handler saat scroll mentok bawah
  const handleLoadMore = () => {
    if (isMoreLoading || isLastPage) return;

    setIsMoreLoading(true);
    const nextPage = page + 1;
    fetchAssets(nextPage, searchQuery);
  };

  const renderFooter = () => {
    if (!isMoreLoading) return null;
    return (
      <View style={styles.footerLoading}>
        <ActivityIndicator size="small" color="#0969DA" />
        <Text style={styles.footerText}>Memuat aset berikutnya...</Text>
      </View>
    );
  };

  const renderAssetItem = ({ item }: { item: Asset }) => {
    const catStyle = getCategoryStyle(item.category);

    return (
      <TouchableOpacity 
        activeOpacity={0.7}
        onPress={() => router.push({ pathname: '/asset-detail', params: { rowId: item.rowId } })}
      >
        <View style={[styles.card, { borderLeftColor: catStyle.cardBorder }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.assetId, { color: catStyle.color }]}>{item.assetId || 'NO ID'}</Text>
            <View style={[styles.categoryBadge, { backgroundColor: catStyle.badgeBg }]}>
              <Text style={[styles.categoryBadgeText, { color: catStyle.color }]}>
                {item.category || 'GENERAL'}
              </Text>
              <Ionicons 
                name={catStyle.icon} 
                size={12} 
                color={catStyle.color} 
                style={styles.categoryIcon} 
              />
            </View>
          </View>
          <Text style={styles.descsText}>{item.descs || 'Tidak ada deskripsi.'}</Text>
          <Text style={styles.rowIdText}>Row ID: #{item.rowId}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      
      {/* Wadah pembungkus SearchBar agar posisi tombol X bisa melayang di dalam */}
      <View style={styles.searchContainer}>
        <TextInput 
          style={styles.searchBar} 
          placeholder="Ketik nama aset (contoh: smart tv)..." 
          placeholderTextColor="#8C959F"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        
        {/* Tombol X hanya akan muncul jika ada teks yang diketik di dalam search bar */}
        {searchQuery.length > 0 && (
          <TouchableOpacity 
            style={styles.clearButton} 
            onPress={handleClearSearch}
            activeOpacity={0.5}
          >
            <Ionicons name="close-circle" size={20} color="#656D76" />
          </TouchableOpacity>
        )}
      </View>

      {isLoading && page === 1 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#0969DA" />
          <Text style={styles.loadingText}>Mencari aset...</Text>
        </View>
      ) : (
        <FlatList
          data={assets}
          keyExtractor={(item, index) => item.rowId ? item.rowId.toString() : index.toString()}
          renderItem={renderAssetItem}
          contentContainerStyle={styles.listContainer}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={renderFooter}
          ListEmptyComponent={<Text style={styles.emptyText}>Aset yang Anda cari tidak ditemukan.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F8', padding: 15 },
  // Style baru untuk pembungkus search bar
  searchContainer: {
    position: 'relative',
    justifyContent: 'center',
    marginBottom: 15,
  },
  searchBar: { 
    backgroundColor: '#FFFFFF', 
    color: '#1F2328', 
    paddingVertical: 12, 
    paddingLeft: 15, 
    paddingRight: 45,
    borderRadius: 8, 
    fontSize: 15, 
    borderWidth: 1, 
    borderColor: '#D0D7DE' 
  },
  clearButton: {
    position: 'absolute',
    right: 15,
    padding: 5,
  },
  listContainer: { paddingBottom: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 15,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderWidth: 1,
    borderColor: '#E1E4E8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  assetId: { fontSize: 16, fontWeight: 'bold' },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  categoryIcon: {
    marginLeft: 4,
  },
  descsText: { fontSize: 14, color: '#1F2328', lineHeight: 20, marginBottom: 8 },
  rowIdText: { fontSize: 11, color: '#656D76', textAlign: 'right' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#656D76', marginTop: 10 },
  emptyText: { color: '#656D76', textAlign: 'center', marginTop: 50 },
  footerLoading: { paddingVertical: 20, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  footerText: { color: '#656D76', fontSize: 13 }
});

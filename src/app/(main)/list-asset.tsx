import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { API_BASE_URL } from '@/constants/api';
import { getAssetCategoryMeta } from '@/constants/assetCategory';
import { PaperTheme } from '@/constants/theme';

interface Asset {
  assetId: string;
  descs: string;
  category: string;
  rowId: string;
}

const PAGE_LIMIT = 20;
const SKELETON_ROWS = [0, 1, 2, 3, 4, 5, 6];

export default function ListAssetScreen() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Pagination state
  const [page, setPage] = useState(1);
  const [isMoreLoading, setIsMoreLoading] = useState(false);
  const [isLastPage, setIsLastPage] = useState(false);

  // Error states (initial/search vs pagination)
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const requestIdRef = useRef(0);

  const fetchAssets = useCallback(
    async (
      pageNumber: number,
      currentSearch: string,
      options?: { isRefresh?: boolean }
    ) => {
      const reqId = ++requestIdRef.current;

      if (pageNumber === 1) {
        setErrorMessage(null);
        setLoadMoreError(null);
      } else {
        setLoadMoreError(null);
      }

      try {
        const token = await SecureStore.getItemAsync('user_token');
        if (!token) {
          if (reqId !== requestIdRef.current) return;
          Alert.alert('Sesi Habis', 'Token tidak ditemukan, silakan login ulang.', [
            { text: 'Masuk Kembali', onPress: () => router.replace('/') },
          ]);
          return;
        }

        const formData = new FormData();
        formData.append('page', pageNumber.toString());
        formData.append('limit', PAGE_LIMIT.toString());
        formData.append('search', currentSearch.trim());

        const response = await fetch(`${API_BASE_URL}/assetinfo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });

        const rawText = await response.text();
        if (reqId !== requestIdRef.current) return;

        const isUnauthorized =
          response.status === 401 ||
          (response.status === 500 &&
            (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

        if (isUnauthorized) {
          await SecureStore.deleteItemAsync('user_token');
          Alert.alert(
            'Sesi Telah Berakhir',
            'Sesi login Anda telah habis masa berlakunya. Silakan login kembali.',
            [{ text: 'Masuk Kembali', onPress: () => router.replace('/') }]
          );
          return;
        }

        let data: unknown = null;
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        if (!response.ok || !Array.isArray(data)) {
          const msg =
            data && typeof data === 'object' && 'message' in data
              ? String((data as { message?: unknown }).message)
              : 'Gagal memuat daftar aset dari server.';
          if (pageNumber === 1) {
            setErrorMessage(msg);
          } else {
            setLoadMoreError(msg);
          }
          return;
        }

        const parsedRows = data as Asset[];
        if (pageNumber === 1) {
          setAssets(parsedRows);
          setAppliedQuery(currentSearch.trim());
        } else if (parsedRows.length > 0) {
          setAssets((prevAssets) => [...prevAssets, ...parsedRows]);
        }

        setPage(pageNumber);
        setIsLastPage(parsedRows.length < PAGE_LIMIT);
      } catch (error) {
        if (reqId !== requestIdRef.current) return;
        console.error(error);
        const msg = 'Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.';
        if (pageNumber === 1) {
          setErrorMessage(msg);
        } else {
          setLoadMoreError(msg);
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setIsLoading(false);
          setIsMoreLoading(false);
          if (options?.isRefresh) {
            setIsRefreshing(false);
          }
        }
      }
    },
    []
  );

  // Debounced live search
  useEffect(() => {
    setIsLoading(true);
    setIsLastPage(false);
    setPage(1);

    const delayDebounceFn = setTimeout(() => {
      fetchAssets(1, searchQuery);
    }, 350);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, fetchAssets]);

  const handleClearSearch = () => {
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    setIsLastPage(false);
    fetchAssets(1, searchQuery, { isRefresh: true });
  }, [fetchAssets, searchQuery]);

  const handleRetryInitial = useCallback(() => {
    setIsLoading(true);
    setIsLastPage(false);
    fetchAssets(1, searchQuery);
  }, [fetchAssets, searchQuery]);

  const handleLoadMore = useCallback(() => {
    if (isLoading || isRefreshing || isMoreLoading || isLastPage || loadMoreError) return;
    setIsMoreLoading(true);
    fetchAssets(page + 1, searchQuery);
  }, [isLoading, isRefreshing, isMoreLoading, isLastPage, loadMoreError, fetchAssets, page, searchQuery]);

  const handleRetryLoadMore = useCallback(() => {
    if (isMoreLoading) return;
    setIsMoreLoading(true);
    fetchAssets(page + 1, searchQuery);
  }, [isMoreLoading, fetchAssets, page, searchQuery]);

  const renderSkeleton = () => (
    <View style={styles.groupedContainer} accessibilityLabel="Memuat daftar aset">
      {SKELETON_ROWS.map((key, idx) => (
        <View
          key={key}
          style={[
            styles.skeletonRow,
            idx < SKELETON_ROWS.length - 1 && styles.rowDivider,
          ]}
        >
          <View style={styles.skeletonIcon} />
          <View style={styles.skeletonBody}>
            <View style={[styles.skeletonLine, { width: idx % 2 === 0 ? '78%' : '64%' }]} />
            <View style={styles.skeletonMetaRow}>
              <View style={[styles.skeletonLineSm, { width: 88 }]} />
              <View style={[styles.skeletonLineSm, { width: 64 }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );

  const renderFooter = () => {
    if (isMoreLoading) {
      return (
        <View style={styles.footerContainer}>
          <ActivityIndicator size="small" color={PaperTheme.accentColor} />
          <Text style={styles.footerText}>Memuat aset berikutnya...</Text>
        </View>
      );
    }

    if (loadMoreError) {
      return (
        <Pressable
          onPress={handleRetryLoadMore}
          style={({ pressed }) => [
            styles.footerRetryButton,
            pressed && styles.footerRetryPressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Coba muat halaman berikutnya"
        >
          <Ionicons name="refresh-outline" size={16} color={PaperTheme.accentColor} />
          <Text style={styles.footerRetryText}>Gagal memuat lebih banyak. Ketuk untuk coba lagi</Text>
        </Pressable>
      );
    }

    if (isLastPage && assets.length > 0) {
      return (
        <View style={styles.footerContainer}>
          <Text style={styles.footerEndText}>
            Semua {assets.length.toLocaleString('id-ID')} aset telah ditampilkan
          </Text>
        </View>
      );
    }

    return null;
  };

  const renderEmpty = () => {
    const hasSearch = appliedQuery.length > 0;
    return (
      <View style={styles.stateCard}>
        <View style={styles.stateIconTile}>
          <Ionicons
            name={hasSearch ? 'search-outline' : 'layers-outline'}
            size={24}
            color={PaperTheme.textSecondary}
          />
        </View>
        <Text style={styles.stateTitle}>
          {hasSearch ? 'Aset tidak ditemukan' : 'Belum ada data aset'}
        </Text>
        <Text style={styles.stateSubtitle}>
          {hasSearch
            ? `Tidak ada aset yang cocok dengan "${appliedQuery}". Coba kata kunci lain atau periksa ID aset.`
            : 'Daftar aset akan muncul di sini setelah tersedia di sistem.'}
        </Text>
        {hasSearch ? (
          <Pressable
            onPress={() => setSearchQuery('')}
            style={({ pressed }) => [
              styles.secondaryActionButton,
              pressed && styles.secondaryActionPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Reset pencarian"
          >
            <Text style={styles.secondaryActionText}>Reset Pencarian</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={handleRetryInitial}
            style={({ pressed }) => [
              styles.secondaryActionButton,
              pressed && styles.secondaryActionPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Muat ulang daftar aset"
          >
            <Text style={styles.secondaryActionText}>Muat Ulang</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const renderAssetItem = ({ item, index }: { item: Asset; index: number }) => {
    const catMeta = getAssetCategoryMeta(item.category);
    const isFirst = index === 0;
    const isLast = index === assets.length - 1;

    return (
      <Pressable
        onPress={() =>
          router.push({ pathname: '/asset-detail', params: { rowId: item.rowId } })
        }
        style={({ pressed }) => [
          styles.row,
          isFirst && styles.rowFirst,
          isLast && styles.rowLast,
          !isLast && styles.rowDivider,
          pressed && styles.rowPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${item.descs || 'Aset'}, ID ${item.assetId || 'tidak tersedia'}, kategori ${item.category || 'umum'}`}
        accessibilityHint="Ketuk untuk membuka detail aset"
      >
        <View style={[styles.iconTile, { backgroundColor: catMeta.tintBg }]}>
          <Ionicons name={catMeta.icon} size={20} color={catMeta.color} />
        </View>

        <View style={styles.rowContent}>
          <Text style={styles.assetTitle} numberOfLines={2}>
            {item.descs || 'Tidak ada deskripsi'}
          </Text>

          <View style={styles.rowMeta}>
            <Text style={styles.assetIdText} numberOfLines={1}>
              {item.assetId || 'NO ID'}
            </Text>
            <View style={styles.metaDot} />
            <View style={styles.categoryChip}>
              <Text style={styles.categoryChipText} numberOfLines={1}>
                {item.category || 'Umum'}
              </Text>
            </View>
          </View>
        </View>

        <Ionicons
          name="chevron-forward"
          size={16}
          color={PaperTheme.textMuted}
          style={styles.chevron}
        />
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      {/* iOS-style Search Field */}
      <View style={styles.searchSection}>
        <View style={styles.searchField}>
          <Ionicons
            name="search-outline"
            size={18}
            color={PaperTheme.textMuted}
            style={styles.searchIcon}
          />
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            placeholder="Cari ID, nama, atau kategori aset..."
            placeholderTextColor={PaperTheme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Cari aset"
          />
          {searchQuery.length > 0 && (
            <Pressable
              onPress={handleClearSearch}
              hitSlop={10}
              style={({ pressed }) => [
                styles.clearButton,
                pressed && { opacity: 0.6 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Hapus pencarian"
            >
              <Ionicons name="close-circle" size={18} color={PaperTheme.textMuted} />
            </Pressable>
          )}
        </View>

        {/* Subtle results bar */}
        {!isLoading && !errorMessage && (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryText} numberOfLines={1}>
              {appliedQuery
                ? `Hasil "${appliedQuery}" • ${assets.length.toLocaleString('id-ID')} aset`
                : `${assets.length.toLocaleString('id-ID')} aset ditampilkan`}
            </Text>
            {appliedQuery.length > 0 && (
              <Pressable
                onPress={() => setSearchQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Reset filter pencarian"
              >
                <Text style={styles.summaryReset}>Reset</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {/* Main Content */}
      {isLoading && page === 1 ? (
        <View style={styles.listPadding}>{renderSkeleton()}</View>
      ) : errorMessage ? (
        <View style={styles.listPadding}>
          <View style={styles.stateCard}>
            <View style={[styles.stateIconTile, { backgroundColor: PaperTheme.dangerLight }]}>
              <Ionicons name="cloud-offline-outline" size={24} color={PaperTheme.danger} />
            </View>
            <Text style={styles.stateTitle}>Gagal Memuat Aset</Text>
            <Text style={styles.stateSubtitle}>{errorMessage}</Text>
            <Pressable
              onPress={handleRetryInitial}
              style={({ pressed }) => [
                styles.primaryActionButton,
                pressed && styles.primaryActionPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Coba lagi memuat daftar aset"
            >
              <Ionicons name="refresh-outline" size={16} color={PaperTheme.onAccent} />
              <Text style={styles.primaryActionText}>Coba Lagi</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={assets}
          keyExtractor={(item, index) =>
            item.rowId ? item.rowId.toString() : `asset-${index}`
          }
          renderItem={renderAssetItem}
          contentContainerStyle={[
            styles.listContent,
            assets.length === 0 && styles.listContentEmpty,
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          ListFooterComponent={renderFooter}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={PaperTheme.accentColor}
              colors={[PaperTheme.accentColor]}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: PaperTheme.screenBg,
  },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: PaperTheme.textPrimary,
    fontSize: 15,
    paddingVertical: 10,
  },
  clearButton: {
    marginLeft: 6,
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 4,
  },
  summaryText: {
    flex: 1,
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  summaryReset: {
    color: PaperTheme.accentColor,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 12,
  },
  listPadding: {
    paddingHorizontal: 16,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  listContentEmpty: {
    flexGrow: 1,
  },

  // Inset-grouped rows (matches Beranda's groupedCard language)
  groupedContainer: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PaperTheme.cardBg,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PaperTheme.borderColor,
  },
  rowPressed: {
    backgroundColor: PaperTheme.pillBg,
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowContent: {
    flex: 1,
    gap: 5,
  },
  assetTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  assetIdText: {
    color: PaperTheme.accentColor,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: PaperTheme.paperBorder,
  },
  categoryChip: {
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: 160,
  },
  categoryChipText: {
    color: PaperTheme.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  chevron: {
    marginLeft: 2,
  },

  // Skeleton loading
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  skeletonIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: PaperTheme.inputBg,
  },
  skeletonBody: {
    flex: 1,
    gap: 8,
  },
  skeletonLine: {
    height: 14,
    borderRadius: 6,
    backgroundColor: PaperTheme.inputBg,
  },
  skeletonMetaRow: {
    flexDirection: 'row',
    gap: 8,
  },
  skeletonLineSm: {
    height: 11,
    borderRadius: 5,
    backgroundColor: PaperTheme.borderLight,
  },

  // Empty & Error states
  stateCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  stateIconTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: PaperTheme.pillBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateTitle: {
    color: PaperTheme.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateSubtitle: {
    color: PaperTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 8,
  },
  primaryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 20,
  },
  primaryActionPressed: {
    opacity: 0.85,
  },
  primaryActionText: {
    color: PaperTheme.onAccent,
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryActionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 20,
  },
  secondaryActionPressed: {
    backgroundColor: PaperTheme.inputBg,
  },
  secondaryActionText: {
    color: PaperTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },

  // Footer
  footerContainer: {
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  footerText: {
    color: PaperTheme.textMuted,
    fontSize: 13,
  },
  footerEndText: {
    color: PaperTheme.textMuted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  footerRetryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  footerRetryPressed: {
    backgroundColor: PaperTheme.pillBg,
  },
  footerRetryText: {
    color: PaperTheme.accentColor,
    fontSize: 13,
    fontWeight: '600',
  },
});

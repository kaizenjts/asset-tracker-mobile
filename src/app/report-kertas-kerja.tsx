import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermissions } from '@/hooks/use-permissions';
import {
  fetchSoHeaders,
  fetchSoItems,
  fetchSoLocations,
  formatDateDisplay,
  formatDateTimeWib,
  SoDetailItem,
  SoHeader,
  SoLocation,
  UnauthorizedError,
} from '../services/stockOpnameService';

type FilterStatus = 'all' | 'verified' | 'unverified' | 'variance';

interface LocationGroupData {
  location: string;
  kkNo: string;
  totalAssets: number;
  completedAssets: number;
  items: SoDetailItem[];
}

export default function ReportKertasKerjaScreen() {
  const insets = useSafeAreaInsets();
  const { can } = usePermissions();
  const canViewOpname = can(PERMISSIONS.STOCK_OPNAME_VIEW);
  const { txnId: paramTxnId } = useLocalSearchParams<{ txnId?: string }>();
  const [headerInfo, setHeaderInfo] = useState<SoHeader | null>(null);
  const [locations, setLocations] = useState<SoLocation[]>([]);
  const [groupData, setGroupData] = useState<LocationGroupData[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Filter States
  const [selectedLocFilter, setSelectedLocFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reportGeneratedAt, setReportGeneratedAt] = useState<Date>(() => new Date());

  // Load Semua Data Opname
  const loadReportData = async (isManual = false) => {
    if (isManual) setIsRefreshing(true);
    else setIsLoading(true);
    setErrorMessage(null);

    try {
      const headers = await fetchSoHeaders();
      const activeHeader =
        (paramTxnId ? headers.find(h => h.txnId === paramTxnId) : null) ||
        (headers.length > 0 ? headers[0] : null);
      setHeaderInfo(activeHeader);

      if (activeHeader) {
        const locs = await fetchSoLocations(activeHeader.txnId);
        setLocations(locs);

        // Ambil data detail aset untuk seluruh lokasi
        const groups: LocationGroupData[] = [];
        for (const loc of locs) {
          const locItems = await fetchSoItems(activeHeader.txnId, loc.location);
          const firstKk = locItems.length > 0 ? locItems[0].kkNo : '-';
          groups.push({
            location: loc.location,
            kkNo: firstKk,
            totalAssets: loc.totalAssets,
            completedAssets: loc.completedAssets,
            items: locItems,
          });
        }
        setGroupData(groups);
      } else {
        setLocations([]);
        setGroupData([]);
      }
      setReportGeneratedAt(new Date());
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        Alert.alert('Sesi Habis', err.message);
        router.replace('/');
        return;
      }
      console.error('Gagal memuat report kertas kerja:', err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal memuat laporan kertas kerja dari server. Periksa koneksi jaringan Anda.';
      setErrorMessage(msg);
      setHeaderInfo(null);
      setLocations([]);
      setGroupData([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadReportData();
  }, []);

  // Toggle Collapse Grup Lokasi
  const toggleGroupCollapse = (locName: string) => {
    setCollapsedGroups(prev => ({
      ...prev,
      [locName]: !prev[locName],
    }));
  };

  // Filter Data
  const filteredGroups = useMemo(() => {
    return groupData
      .filter(g => {
        if (selectedLocFilter !== 'all' && g.location !== selectedLocFilter) {
          return false;
        }
        return true;
      })
      .map(g => {
        let items = g.items;

        // Filter status
        if (statusFilter === 'verified') {
          items = items.filter(i => i.opnameQty > 0);
        } else if (statusFilter === 'unverified') {
          items = items.filter(i => i.opnameQty === 0 || !i.opnameQty);
        } else if (statusFilter === 'variance') {
          // Selisih atau kondisi bukan Baik
          items = items.filter(
            i => i.opnameQty === 0 || (i.kondisi && !i.kondisi.toLowerCase().includes('baik'))
          );
        }

        // Live search
        if (searchQuery.trim() !== '') {
          const q = searchQuery.toLowerCase();
          items = items.filter(
            i =>
              i.assetId.toLowerCase().includes(q) ||
              i.descs.toLowerCase().includes(q) ||
              i.category.toLowerCase().includes(q) ||
              i.kkNo.toLowerCase().includes(q)
          );
        }

        return {
          ...g,
          items,
        };
      });
  }, [groupData, selectedLocFilter, statusFilter, searchQuery]);

  // Grand Total Calculations
  const grandSummary = useMemo(() => {
    let totalBuku = 0;
    let totalFisik = 0;
    let totalSelisih = 0;
    let totalVerified = 0;

    for (const g of groupData) {
      for (const i of g.items) {
        totalBuku += 1;
        const fisik = i.opnameQty || 0;
        totalFisik += fisik;
        if (fisik > 0) totalVerified += 1;
        totalSelisih += fisik - 1;
      }
    }

    const accuracy = totalBuku > 0 ? Math.round((totalVerified / totalBuku) * 100) : 0;
    return { totalBuku, totalFisik, totalSelisih, totalVerified, accuracy };
  }, [groupData]);

  const c = paperPalette;

  if (!canViewOpname) {
    return (
      <View
        style={[
          styles.screenContainer,
          {
            backgroundColor: c.screenBg,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          },
        ]}
      >
        <Ionicons name="lock-closed-outline" size={44} color={c.textMuted} />
        <Text
          style={{
            marginTop: 12,
            fontSize: 16,
            fontWeight: '700',
            color: c.textPrimary,
            textAlign: 'center',
          }}
        >
          Akses Dibatasi
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: 13,
            color: c.textMuted,
            textAlign: 'center',
            lineHeight: 19,
          }}
        >
          Akun Anda tidak memiliki izin untuk melihat laporan Kertas Kerja Opname.
        </Text>
        <TouchableOpacity
          style={{
            marginTop: 16,
            backgroundColor: c.accentColor,
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 8,
          }}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 13 }}>Kembali</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.screenContainer, { backgroundColor: c.screenBg }]}>
      {/* 1. TOP APP BAR (Control & Action) */}
      <View
        style={[
          styles.appTopBar,
          {
            backgroundColor: c.topBarBg,
            borderBottomColor: c.borderColor,
            paddingTop: Math.max(insets.top, 16),
          },
        ]}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={22} color={c.textPrimary} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={[styles.appBarTitle, { color: c.textPrimary }]}>
            KERTAS KERJA OPNAME
          </Text>
          <Text style={[styles.appBarSubtitle, { color: c.textMuted }]}>
            Preview Laporan Tabular (Report Format)
          </Text>
        </View>
      </View>

      {/* 2. FILTER & TOOLBAR */}
      <View style={[styles.toolbarCard, { backgroundColor: c.cardBg, borderColor: c.borderColor }]}>
        {/* Live Search */}
        <View style={[styles.searchBar, { backgroundColor: c.inputBg, borderColor: c.borderColor }]}>
          <Ionicons name="search" size={16} color={c.textMuted} style={{ marginRight: 6 }} />
          <TextInput
            style={[styles.searchInput, { color: c.textPrimary }]}
            placeholder="Cari Asset ID, Nama Barang, atau Kategori..."
            placeholderTextColor={c.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={c.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Lokasi Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
          <TouchableOpacity
            style={[
              styles.filterPill,
              selectedLocFilter === 'all'
                ? { backgroundColor: c.accentColor, borderColor: c.accentColor }
                : { backgroundColor: c.pillBg, borderColor: c.pillBorder },
            ]}
            onPress={() => setSelectedLocFilter('all')}
          >
            <Text
              style={[
                styles.filterPillText,
                selectedLocFilter === 'all' ? styles.filterPillTextActive : { color: c.textPrimary },
              ]}
            >
              Semua Lokasi ({groupData.reduce((acc, g) => acc + g.totalAssets, 0)})
            </Text>
          </TouchableOpacity>

          {locations.map(loc => {
            const isActive = selectedLocFilter === loc.location;
            return (
              <TouchableOpacity
                key={loc.location}
                style={[
                  styles.filterPill,
                  isActive
                    ? { backgroundColor: c.accentColor, borderColor: c.accentColor }
                    : { backgroundColor: c.pillBg, borderColor: c.pillBorder },
                ]}
                onPress={() => setSelectedLocFilter(loc.location)}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    isActive ? styles.filterPillTextActive : { color: c.textPrimary },
                  ]}
                >
                  {loc.location} ({loc.totalAssets})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Filter Status Buttons */}
        <View style={styles.statusTabRow}>
          {[
            { id: 'all', label: 'Semua' },
            { id: 'verified', label: 'Sudah Cek' },
            { id: 'unverified', label: 'Belum Cek' },
            { id: 'variance', label: 'Selisih/Rusak' },
          ].map(tab => {
            const isTabActive = statusFilter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.statusTabBtn,
                  isTabActive
                    ? { borderBottomColor: c.accentColor, borderBottomWidth: 2 }
                    : { borderBottomColor: 'transparent', borderBottomWidth: 2 },
                ]}
                onPress={() => setStatusFilter(tab.id as FilterStatus)}
              >
                <Text
                  style={[
                    styles.statusTabText,
                    isTabActive
                      ? { color: c.accentColor, fontWeight: 'bold' }
                      : { color: c.textMuted },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 3. REPORT DOCUMENT CONTAINER (REPORT PAPER) */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={c.accentColor} />
          <Text style={[styles.loadingMsg, { color: c.textMuted }]}>
            Menyusun lembar Kertas Kerja Opname...
          </Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.centerBox}>
          <Ionicons name="cloud-offline-outline" size={40} color="#CF222E" />
          <Text style={[styles.loadingMsg, { color: c.textPrimary, fontWeight: '700', marginTop: 12 }]}>
            Gagal Memuat Laporan
          </Text>
          <Text style={[styles.loadingMsg, { color: c.textMuted, textAlign: 'center', paddingHorizontal: 24 }]}>
            {errorMessage}
          </Text>
          <TouchableOpacity
            style={{
              marginTop: 16,
              backgroundColor: c.accentColor,
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderRadius: 8,
            }}
            onPress={() => loadReportData(false)}
            activeOpacity={0.8}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 13 }}>Coba Lagi</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.documentScrollView}
          contentContainerStyle={[
            styles.documentScrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 50) },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => loadReportData(true)}
              tintColor={c.accentColor}
            />
          }
        >
          <View
            style={[
              styles.reportPaper,
              {
                backgroundColor: c.paperBg,
                borderColor: c.paperBorder,
                shadowColor: '#000',
              },
            ]}
          >
            {/* === REPORT HEADER (KOP RESMI) === */}
            <View style={styles.reportHeaderSection}>
              <View style={styles.companyHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.companyName, { color: c.reportDarkText }]}>
                    PT AKR LAND DEVELOPMENT
                  </Text>
                  <Text style={[styles.divisionName, { color: c.reportMutedText }]}>
                    Divisi Pengelolaan Aset & Logistik (Asset Management)
                  </Text>
                </View>
                <View style={styles.confidentialBadge}>
                  <Text style={styles.confidentialText}>FIXED ASSET</Text>
                </View>
              </View>

              <View style={[styles.doubleDivider, { borderColor: c.reportRuleColor }]} />

              <Text style={[styles.reportDocTitle, { color: c.reportDarkText }]}>
                KERTAS KERJA STOCK OPNAME AKTIVA TETAP
              </Text>
              <Text style={[styles.reportDocSubTitle, { color: c.reportMutedText }]}>
                PHYSICAL ASSET VERIFICATION & AUDIT WORKING PAPER
              </Text>

              {/* Parameter Box */}
              <View
                style={[
                  styles.paramBox,
                  { backgroundColor: c.paramBoxBg, borderColor: c.paramBoxBorder },
                ]}
              >
                <View style={styles.paramCol}>
                  <Text style={[styles.paramLabel, { color: c.reportMutedText }]}>
                    No. Agenda SO:
                  </Text>
                  <Text style={[styles.paramValue, { color: c.reportDarkText }]}>
                    {headerInfo?.txnId
                      ? headerInfo.txnId.startsWith('SO')
                        ? headerInfo.txnId
                        : `SO-${headerInfo.txnId}`
                      : '-'}
                  </Text>

                  <Text style={[styles.paramLabel, { color: c.reportMutedText }]}>
                    Unit Bisnis / Region:
                  </Text>
                  <Text style={[styles.paramValue, { color: c.reportDarkText }]}>
                    {headerInfo?.businessUnit || '-'} / {headerInfo?.region || '-'}
                  </Text>
                </View>

                <View style={styles.paramCol}>
                  <Text style={[styles.paramLabel, { color: c.reportMutedText }]}>
                    Periode Audit:
                  </Text>
                  <Text style={[styles.paramValue, { color: c.reportDarkText }]}>
                    {headerInfo?.startDate ? formatDateDisplay(headerInfo.startDate) : '-'} s/d{' '}
                    {headerInfo?.endDate ? formatDateDisplay(headerInfo.endDate) : '-'}
                  </Text>

                  <Text style={[styles.paramLabel, { color: c.reportMutedText }]}>
                    Tanggal Laporan:
                  </Text>
                  <Text style={[styles.paramValue, { color: c.reportDarkText }]}>
                    {formatDateTimeWib(reportGeneratedAt)}
                  </Text>
                </View>
              </View>
            </View>

            {/* === REPORT DETAIL SECTIONS (GROUPED PER LOCATION) === */}
            {filteredGroups.map(group => {
              const isCollapsed = collapsedGroups[group.location];
              const subTotalBuku = group.items.length;
              const subTotalFisik = group.items.reduce((acc, i) => acc + (i.opnameQty || 0), 0);
              const subTotalSelisih = subTotalFisik - subTotalBuku;

              return (
                <View
                  key={group.location}
                  style={[styles.groupSection, { borderColor: c.gridBorder }]}
                >
                  {/* GROUP HEADER BAND */}
                  <TouchableOpacity
                    style={[styles.groupHeaderBand, { backgroundColor: c.groupHeaderBg }]}
                    onPress={() => toggleGroupCollapse(group.location)}
                    activeOpacity={0.8}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                      <Ionicons
                        name={isCollapsed ? 'chevron-forward-circle' : 'chevron-down-circle'}
                        size={18}
                        color={c.accentColor}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.groupLocationTitle, { color: c.reportDarkText }]}>
                        AREA / LOKASI: {group.location.toUpperCase()}
                      </Text>
                      <View style={styles.kkBadge}>
                        <Text style={styles.kkBadgeText}>KK: {group.kkNo}</Text>
                      </View>
                    </View>

                    <Text style={[styles.groupSummaryText, { color: c.reportMutedText }]}>
                      {group.items.length} Aset | Fisik: {subTotalFisik}
                    </Text>
                  </TouchableOpacity>

                  {/* DATA GRID TABLE (SCROLL HORIZONTAL) */}
                  {!isCollapsed && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                      <View>
                        {/* TABLE COLUMN HEADERS */}
                        <View
                          style={[
                            styles.tableHeaderRow,
                            { backgroundColor: c.tableHeaderBg, borderColor: c.gridBorder },
                          ]}
                        >
                          <Text style={[styles.thCell, { width: 40, color: c.reportDarkText }]}>
                            NO
                          </Text>
                          <Text
                            style={[
                              styles.thCell,
                              { width: 140, textAlign: 'left', color: c.reportDarkText },
                            ]}
                          >
                            ASSET ID
                          </Text>
                          <Text
                            style={[
                              styles.thCell,
                              { width: 230, textAlign: 'left', color: c.reportDarkText },
                            ]}
                          >
                            NAMA & SPESIFIKASI BARANG
                          </Text>
                          <Text
                            style={[
                              styles.thCell,
                              { width: 120, textAlign: 'left', color: c.reportDarkText },
                            ]}
                          >
                            KATEGORI
                          </Text>
                          <Text style={[styles.thCell, { width: 70, color: c.reportDarkText }]}>
                            QTY BUKU
                          </Text>
                          <Text style={[styles.thCell, { width: 70, color: c.reportDarkText }]}>
                            QTY FISIK
                          </Text>
                          <Text style={[styles.thCell, { width: 70, color: c.reportDarkText }]}>
                            SELISIH
                          </Text>
                          <Text style={[styles.thCell, { width: 100, color: c.reportDarkText }]}>
                            KONDISI
                          </Text>
                          <Text
                            style={[
                              styles.thCell,
                              { width: 180, textAlign: 'left', color: c.reportDarkText },
                            ]}
                          >
                            CATATAN AUDIT
                          </Text>
                        </View>

                        {/* TABLE DETAIL ROWS */}
                        {group.items.length === 0 ? (
                          <View style={styles.tableEmptyRow}>
                            <Text style={[styles.tableEmptyText, { color: c.reportMutedText }]}>
                              Tidak ada data yang cocok dengan filter saat ini.
                            </Text>
                          </View>
                        ) : (
                          group.items.map((item, index) => {
                            const isZebra = index % 2 === 1;
                            const isVerified = item.opnameQty > 0;
                            const selisih = (item.opnameQty || 0) - 1;

                            return (
                              <View
                                key={item.rowId || index}
                                style={[
                                  styles.tableDataRow,
                                  {
                                    backgroundColor: isZebra ? c.zebraBg : c.rowBg,
                                    borderBottomColor: c.gridBorder,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.tdCell,
                                    { width: 40, textAlign: 'center', color: c.reportDarkText },
                                  ]}
                                >
                                  {index + 1}
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    styles.monospaceText,
                                    { width: 140, color: c.accentColor },
                                  ]}
                                >
                                  {item.assetId}
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    { width: 230, fontWeight: '500', color: c.reportDarkText },
                                  ]}
                                  numberOfLines={2}
                                >
                                  {item.descs || '-'}
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    { width: 120, fontSize: 11, color: c.reportMutedText },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {item.category || '-'}
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    { width: 70, textAlign: 'center', color: c.reportDarkText },
                                  ]}
                                >
                                  1.00
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    {
                                      width: 70,
                                      textAlign: 'center',
                                      fontWeight: 'bold',
                                      color: isVerified ? '#00A854' : '#E02020',
                                    },
                                  ]}
                                >
                                  {item.opnameQty > 0 ? Number(item.opnameQty).toFixed(2) : '0.00'}
                                </Text>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    {
                                      width: 70,
                                      textAlign: 'center',
                                      fontWeight: 'bold',
                                      color: selisih === 0 ? '#00A854' : '#E02020',
                                    },
                                  ]}
                                >
                                  {selisih > 0 ? `+${selisih}` : selisih === 0 ? '0' : selisih}
                                </Text>

                                <View
                                  style={[
                                    styles.tdCellWrap,
                                    { width: 100, justifyContent: 'center' },
                                  ]}
                                >
                                  <View
                                    style={[
                                      styles.kondisiBadge,
                                      {
                                        backgroundColor:
                                          item.kondisi?.toLowerCase().includes('baik')
                                            ? '#E6F8ED'
                                            : item.kondisi?.toLowerCase().includes('ringan')
                                            ? '#FFF7E6'
                                            : item.kondisi
                                            ? '#FFEBEB'
                                            : '#F0F0F0',
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.kondisiBadgeText,
                                        {
                                          color:
                                            item.kondisi?.toLowerCase().includes('baik')
                                              ? '#008037'
                                              : item.kondisi?.toLowerCase().includes('ringan')
                                              ? '#D48806'
                                              : item.kondisi
                                              ? '#CF1322'
                                              : '#888',
                                        },
                                      ]}
                                    >
                                      {item.kondisi || 'Belum Dicek'}
                                    </Text>
                                  </View>
                                </View>

                                <Text
                                  style={[
                                    styles.tdCell,
                                    {
                                      width: 180,
                                      fontStyle: item.catatan ? 'normal' : 'italic',
                                      color: item.catatan ? c.reportDarkText : c.reportMutedText,
                                      fontSize: 11,
                                    },
                                  ]}
                                  numberOfLines={2}
                                >
                                  {item.catatan || '-'}
                                </Text>
                              </View>
                            );
                          })
                        )}

                        {/* GROUP FOOTER / SUBTOTAL BAR */}
                        <View
                          style={[
                            styles.subTotalRow,
                            { backgroundColor: c.subTotalBg, borderColor: c.gridBorder },
                          ]}
                        >
                          <Text
                            style={[
                              styles.subTotalLabel,
                              { width: 530, color: c.reportDarkText },
                            ]}
                          >
                            SUBTOTAL AREA [{group.location.toUpperCase()}]:
                          </Text>
                          <Text
                            style={[
                              styles.subTotalVal,
                              { width: 70, color: c.reportDarkText },
                            ]}
                          >
                            {subTotalBuku.toFixed(2)}
                          </Text>
                          <Text
                            style={[
                              styles.subTotalVal,
                              { width: 70, color: '#00A854' },
                            ]}
                          >
                            {subTotalFisik.toFixed(2)}
                          </Text>
                          <Text
                            style={[
                              styles.subTotalVal,
                              {
                                width: 70,
                                color: subTotalSelisih === 0 ? '#00A854' : '#E02020',
                              },
                            ]}
                          >
                            {subTotalSelisih > 0
                              ? `+${subTotalSelisih.toFixed(2)}`
                              : subTotalSelisih.toFixed(2)}
                          </Text>
                          <Text
                            style={[
                              styles.subTotalDesc,
                              { width: 280, color: c.reportMutedText },
                            ]}
                          >
                            Terverifikasi: {group.items.filter(i => i.opnameQty > 0).length} dari {group.items.length} Aset
                          </Text>
                        </View>
                      </View>
                    </ScrollView>
                  )}
                </View>
              );
            })}

            {/* === REPORT SUMMARY / GRAND TOTAL BAND === */}
            <View
              style={[
                styles.grandTotalSection,
                { backgroundColor: c.grandTotalBg, borderColor: c.reportRuleColor },
              ]}
            >
              <Text style={[styles.grandTotalTitle, { color: c.reportDarkText }]}>
                REKAPITULASI HASIL AUDIT SELURUH LOKASI (GRAND SUMMARY)
              </Text>

              <View style={styles.grandSummaryGrid}>
                <View style={[styles.grandCard, { backgroundColor: c.grandCardBg }]}>
                  <Text style={[styles.grandCardLabel, { color: c.reportMutedText }]}>
                    TOTAL ASET BUKU
                  </Text>
                  <Text style={[styles.grandCardValue, { color: c.reportDarkText }]}>
                    {grandSummary.totalBuku} Unit
                  </Text>
                </View>

                <View style={[styles.grandCard, { backgroundColor: c.grandCardBg }]}>
                  <Text style={[styles.grandCardLabel, { color: c.reportMutedText }]}>
                    TOTAL FISIK DITEMUKAN
                  </Text>
                  <Text style={[styles.grandCardValue, { color: '#00A854' }]}>
                    {grandSummary.totalFisik} Unit
                  </Text>
                </View>

                <View style={[styles.grandCard, { backgroundColor: c.grandCardBg }]}>
                  <Text style={[styles.grandCardLabel, { color: c.reportMutedText }]}>
                    TOTAL DEVIASI / SELISIH
                  </Text>
                  <Text
                    style={[
                      styles.grandCardValue,
                      { color: grandSummary.totalSelisih === 0 ? '#00A854' : '#E02020' },
                    ]}
                  >
                    {grandSummary.totalSelisih} Unit
                  </Text>
                </View>

                <View style={[styles.grandCard, { backgroundColor: c.grandCardBg }]}>
                  <Text style={[styles.grandCardLabel, { color: c.reportMutedText }]}>
                    PERSENTASE AKURASI
                  </Text>
                  <Text style={[styles.grandCardValue, { color: c.accentColor }]}>
                    {grandSummary.accuracy}%
                  </Text>
                </View>
              </View>
            </View>

            {/* === LEMBAR PENGESAHAN / SIGNATURE BAND === */}
            <View style={styles.signatureSection}>
              <Text style={[styles.signatureSectionTitle, { color: c.reportDarkText }]}>
                LEMBAR PENGESAHAN LAPORAN STOCK OPNAME:
              </Text>

              <View style={styles.signatureRow}>
                <View style={styles.signatureCol}>
                  <Text style={[styles.signRole, { color: c.reportMutedText }]}>
                    Pelaksana Sensus / Auditor:
                  </Text>
                  <View style={[styles.signLineBox, { borderColor: c.reportRuleColor }]}>
                    <Text style={[styles.signName, { color: c.reportDarkText }]}>
                      ( Gunawan Tjandra )
                    </Text>
                    <Text style={[styles.signTitle, { color: c.reportMutedText }]}>
                      Asset Officer
                    </Text>
                  </View>
                </View>

                <View style={styles.signatureCol}>
                  <Text style={[styles.signRole, { color: c.reportMutedText }]}>
                    Diperiksa & Diverifikasi:
                  </Text>
                  <View style={[styles.signLineBox, { borderColor: c.reportRuleColor }]}>
                    <Text style={[styles.signName, { color: c.reportDarkText }]}>
                      ( Supervisor Logistik )
                    </Text>
                    <Text style={[styles.signTitle, { color: c.reportMutedText }]}>
                      Asset Coordinator
                    </Text>
                  </View>
                </View>

                <View style={styles.signatureCol}>
                  <Text style={[styles.signRole, { color: c.reportMutedText }]}>
                    Mengetahui & Menyetujui:
                  </Text>
                  <View style={[styles.signLineBox, { borderColor: c.reportRuleColor }]}>
                    <Text style={[styles.signName, { color: c.reportDarkText }]}>
                      ( Head of Department )
                    </Text>
                    <Text style={[styles.signTitle, { color: c.reportMutedText }]}>
                      Finance & Asset Mgr
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Print Footer Notes */}
            <View style={[styles.reportPrintFooter, { borderTopColor: c.gridBorder }]}>
              <Text style={[styles.printFooterText, { color: c.reportMutedText }]}>
                Dicetak otomatis oleh Sistem AssetTracker Mobile Enterprise • Halaman 1 dari 1 • Dokumen ini sah dan mengikat untuk keperluan audit aktiva tetap.
              </Text>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// Skema Palet Warna untuk Mode Cetak Kertas A4
const paperPalette = {
  screenBg: '#E8ECEF',
  topBarBg: '#FFFFFF',
  cardBg: '#FFFFFF',
  inputBg: '#F1F3F5',
  paperBg: '#FFFFFF',
  paperBorder: '#D0D7DE',
  borderColor: '#E1E4E8',
  textPrimary: '#1F2328',
  textMuted: '#656D76',
  accentColor: '#0969DA',
  pillBg: '#F6F8FA',
  pillBorder: '#D0D7DE',
  reportDarkText: '#1A1A1A',
  reportMutedText: '#555555',
  reportRuleColor: '#24292F',
  paramBoxBg: '#F8FAFC',
  paramBoxBorder: '#CBD5E1',
  groupHeaderBg: '#EBF3FB',
  tableHeaderBg: '#F1F5F9',
  gridBorder: '#CBD5E1',
  zebraBg: '#F8FAFC',
  rowBg: '#FFFFFF',
  subTotalBg: '#E2E8F0',
  grandTotalBg: '#F0F9FF',
  grandCardBg: '#FFFFFF',
};

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  appTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 12 : 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: 6,
    borderRadius: 8,
  },
  appBarTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  appBarSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  toolbarCard: {
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 6,
    paddingHorizontal: 10,
    height: 36,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
  },
  filterScroll: {
    marginTop: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '500',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  statusTabRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150,150,150,0.1)',
    paddingTop: 4,
  },
  statusTabBtn: {
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  statusTabText: {
    fontSize: 11,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingMsg: {
    marginTop: 12,
    fontSize: 13,
  },
  documentScrollView: {
    flex: 1,
  },
  documentScrollContent: {
    padding: 12,
    paddingBottom: 50,
  },
  reportPaper: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 16,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  reportHeaderSection: {
    marginBottom: 16,
  },
  companyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  companyName: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  divisionName: {
    fontSize: 11,
    marginTop: 2,
  },
  confidentialBadge: {
    backgroundColor: '#D32F2F',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
  },
  confidentialText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: 'bold',
    letterSpacing: 0.8,
  },
  doubleDivider: {
    borderBottomWidth: 3,
    marginTop: 10,
    marginBottom: 10,
  },
  reportDocTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  reportDocSubTitle: {
    fontSize: 10,
    textAlign: 'center',
    letterSpacing: 1,
    marginBottom: 12,
    marginTop: 2,
  },
  paramBox: {
    flexDirection: 'row',
    borderRadius: 6,
    borderWidth: 1,
    padding: 10,
    gap: 16,
  },
  paramCol: {
    flex: 1,
  },
  paramLabel: {
    fontSize: 10,
  },
  paramValue: {
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  groupSection: {
    marginBottom: 16,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
  groupHeaderBand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  groupLocationTitle: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  kkBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    marginLeft: 8,
  },
  kkBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: 'bold',
  },
  groupSummaryText: {
    fontSize: 11,
    fontWeight: '500',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 6,
  },
  thCell: {
    fontSize: 10,
    fontWeight: 'bold',
    paddingHorizontal: 6,
    textAlign: 'center',
  },
  tableDataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 6,
  },
  tdCell: {
    fontSize: 11,
    paddingHorizontal: 6,
  },
  tdCellWrap: {
    paddingHorizontal: 6,
  },
  monospaceText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontWeight: 'bold',
  },
  tableEmptyRow: {
    padding: 20,
    alignItems: 'center',
  },
  tableEmptyText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  kondisiBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    alignSelf: 'center',
  },
  kondisiBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  subTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  subTotalLabel: {
    fontSize: 11,
    fontWeight: 'bold',
    paddingHorizontal: 6,
    textAlign: 'right',
  },
  subTotalVal: {
    fontSize: 11,
    fontWeight: 'bold',
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  subTotalDesc: {
    fontSize: 10,
    paddingHorizontal: 8,
    fontStyle: 'italic',
  },
  grandTotalSection: {
    borderRadius: 6,
    borderWidth: 2,
    padding: 12,
    marginTop: 8,
  },
  grandTotalTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  grandSummaryGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  grandCard: {
    flex: 1,
    borderRadius: 6,
    padding: 8,
    alignItems: 'center',
  },
  grandCardLabel: {
    fontSize: 9,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  grandCardValue: {
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 4,
  },
  signatureSection: {
    marginTop: 24,
    marginBottom: 16,
  },
  signatureSectionTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  signatureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  signatureCol: {
    flex: 1,
    alignItems: 'center',
  },
  signRole: {
    fontSize: 10,
    marginBottom: 40,
    textAlign: 'center',
  },
  signLineBox: {
    width: '100%',
    borderTopWidth: 1,
    alignItems: 'center',
    paddingTop: 4,
  },
  signName: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  signTitle: {
    fontSize: 9,
    marginTop: 1,
  },
  reportPrintFooter: {
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 10,
  },
  printFooterText: {
    fontSize: 9,
    textAlign: 'center',
    lineHeight: 13,
  },
});

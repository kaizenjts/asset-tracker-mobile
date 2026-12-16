import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperTheme } from '@/constants/theme';
import { fetchActiveUsers } from '../services/logBookService';
import {
  assignEscalationTargets,
  deleteEscalationPolicy,
  EscalationPolicy,
  EscalationScopeOptions,
  EscalationScopeType,
  fetchCurrentUserInfo,
  fetchEscalationPolicies,
  fetchEscalationScopeOptions,
  formatScopeLabel,
  PolicyLevelGroup,
  removeEscalationTarget,
  saveEscalationPolicy,
} from '../services/escalationService';

const SCOPE_MODES: Array<{ value: EscalationScopeType; label: string }> = [
  { value: 'GLOBAL', label: 'Semua Aset (Global)' },
  { value: 'CATEGORY', label: 'Bulk Kategori' },
  { value: 'REGION', label: 'Bulk Region' },
  { value: 'BUSINESS_UNIT', label: 'Bulk Business Unit' },
  { value: 'ASSET', label: 'Pilih Aset (Satuan/Bulk)' },
];

export default function EscalationConfigScreen() {
  const insets = useSafeAreaInsets();
  const { assetId: presetAssetId } = useLocalSearchParams<{ assetId?: string }>();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [policies, setPolicies] = useState<EscalationPolicy[]>([]);
  const [activeUsers, setActiveUsers] = useState<string[]>([]);
  const [scopeOptions, setScopeOptions] = useState<EscalationScopeOptions>({
    categories: [],
    regions: [],
    businessUnits: [],
    assets: [],
  });

  // Policy Create / Edit Modal
  const [isPolicyModalVisible, setIsPolicyModalVisible] = useState(false);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [policyName, setPolicyName] = useState('');
  const [policyDesc, setPolicyDesc] = useState('');
  const [draftLevels, setDraftLevels] = useState<PolicyLevelGroup[]>([]);
  const [userPickerLevelNo, setUserPickerLevelNo] = useState<number | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Assign Target Modal
  const [isAssignModalVisible, setIsAssignModalVisible] = useState(false);
  const [assignPolicy, setAssignPolicy] = useState<EscalationPolicy | null>(null);
  const [assignScopeType, setAssignScopeType] = useState<EscalationScopeType>('GLOBAL');
  const [selectedScopeValues, setSelectedScopeValues] = useState<string[]>([]);
  const [targetSearch, setTargetSearch] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    try {
      const me = await fetchCurrentUserInfo();
      const adminOk = Boolean(me?.isAdmin);
      setIsAdmin(adminOk);
      if (!adminOk) {
        setPolicies([]);
        return;
      }

      const [policyList, usersList, options] = await Promise.all([
        fetchEscalationPolicies(),
        fetchActiveUsers(),
        fetchEscalationScopeOptions(),
      ]);
      setPolicies(policyList);
      setActiveUsers(usersList);
      setScopeOptions(options);
    } catch (err: any) {
      Alert.alert('Gagal Memuat', err?.message || 'Tidak dapat memuat konfigurasi eskalasi.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  const openNewPolicyModal = () => {
    setEditingPolicyId(null);
    setPolicyName('');
    setPolicyDesc('');
    setDraftLevels([
      { levelNo: 1, levelName: 'Engineer / Teknisi', userIds: [] },
      { levelNo: 2, levelName: 'Supervisor', userIds: [] },
    ]);
    setIsPolicyModalVisible(true);
  };

  const openEditPolicyModal = (policy: EscalationPolicy) => {
    setEditingPolicyId(policy.policyId);
    setPolicyName(policy.name);
    setPolicyDesc(policy.description || '');
    setDraftLevels(
      policy.levels.length > 0
        ? policy.levels.map((l) => ({ ...l, userIds: [...l.userIds] }))
        : [
            { levelNo: 1, levelName: 'Engineer / Teknisi', userIds: [] },
            { levelNo: 2, levelName: 'Supervisor', userIds: [] },
          ],
    );
    setIsPolicyModalVisible(true);
  };

  const handleAddLevel = () => {
    const nextNo =
      draftLevels.length > 0 ? Math.max(...draftLevels.map((l) => l.levelNo)) + 1 : 1;
    setDraftLevels((prev) => [
      ...prev,
      { levelNo: nextNo, levelName: `Level ${nextNo}`, userIds: [] },
    ]);
  };

  const handleRemoveLevel = (levelNo: number) => {
    if (levelNo === 1) {
      Alert.alert('Perhatian', 'Level 1 tidak dapat dihapus.');
      return;
    }
    setDraftLevels((prev) => prev.filter((l) => l.levelNo !== levelNo));
  };

  const handleUpdateLevelName = (levelNo: number, text: string) => {
    setDraftLevels((prev) =>
      prev.map((l) => (l.levelNo === levelNo ? { ...l, levelName: text } : l)),
    );
  };

  const handleToggleUserInLevel = (levelNo: number, userId: string) => {
    setDraftLevels((prev) =>
      prev.map((l) => {
        if (l.levelNo !== levelNo) return l;
        const exists = l.userIds.includes(userId);
        return {
          ...l,
          userIds: exists ? l.userIds.filter((u) => u !== userId) : [...l.userIds, userId],
        };
      }),
    );
  };

  const handleSavePolicy = async () => {
    if (!policyName.trim()) {
      Alert.alert('Perhatian', 'Nama policy wajib diisi.');
      return;
    }
    const validLevels = draftLevels.filter((l) => l.userIds.length > 0);
    if (validLevels.length === 0) {
      Alert.alert('Perhatian', 'Minimal 1 level harus memiliki 1 user.');
      return;
    }

    setIsSavingPolicy(true);
    const res = await saveEscalationPolicy({
      policyId: editingPolicyId || undefined,
      name: policyName.trim(),
      description: policyDesc.trim(),
      isActive: 'Y',
      levels: validLevels,
    });
    setIsSavingPolicy(false);

    if (res.ok) {
      Alert.alert('Sukses', res.message);
      setIsPolicyModalVisible(false);
      loadData(false);
    } else {
      Alert.alert('Gagal', res.message);
    }
  };

  const handleDeletePolicy = (policy: EscalationPolicy) => {
    Alert.alert(
      'Hapus Policy?',
      `Policy "${policy.name}" beserta semua target asetnya akan dihapus.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteEscalationPolicy(policy.policyId);
            if (res.ok) {
              loadData(false);
            } else {
              Alert.alert('Gagal', res.message);
            }
          },
        },
      ],
    );
  };

  const openAssignModal = (policy: EscalationPolicy) => {
    setAssignPolicy(policy);
    if (presetAssetId) {
      setAssignScopeType('ASSET');
      setSelectedScopeValues([String(presetAssetId)]);
    } else {
      setAssignScopeType('GLOBAL');
      setSelectedScopeValues([]);
    }
    setTargetSearch('');
    setIsAssignModalVisible(true);
  };

  const currentScopeChoices = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    if (assignScopeType === 'CATEGORY') {
      return scopeOptions.categories
        .filter((c) => !q || c.toLowerCase().includes(q))
        .map((c) => ({ value: c, label: c, sub: '' }));
    }
    if (assignScopeType === 'REGION') {
      return scopeOptions.regions
        .filter((r) => !q || r.toLowerCase().includes(q))
        .map((r) => ({ value: r, label: r, sub: '' }));
    }
    if (assignScopeType === 'BUSINESS_UNIT') {
      return scopeOptions.businessUnits
        .filter((b) => !q || b.toLowerCase().includes(q))
        .map((b) => ({ value: b, label: b, sub: '' }));
    }
    if (assignScopeType === 'ASSET') {
      return scopeOptions.assets
        .filter(
          (a) =>
            !q ||
            a.assetId.toLowerCase().includes(q) ||
            a.descs.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q) ||
            a.region.toLowerCase().includes(q),
        )
        .map((a) => ({
          value: a.assetId,
          label: `${a.assetId} — ${a.descs}`,
          sub: `${a.category || '-'} • ${a.region || '-'} • ${a.businessUnit || '-'}`,
        }));
    }
    return [];
  }, [assignScopeType, scopeOptions, targetSearch]);

  const toggleScopeValue = (val: string) => {
    setSelectedScopeValues((prev) =>
      prev.includes(val) ? prev.filter((v) => v !== val) : [...prev, val],
    );
  };

  const handleAssignSubmit = async () => {
    if (!assignPolicy) return;
    if (assignScopeType !== 'GLOBAL' && selectedScopeValues.length === 0) {
      Alert.alert('Perhatian', 'Pilih minimal 1 target untuk ditempelkan.');
      return;
    }

    setIsAssigning(true);
    const res = await assignEscalationTargets({
      policyId: assignPolicy.policyId,
      scopeType: assignScopeType,
      scopeValues: assignScopeType === 'GLOBAL' ? [] : selectedScopeValues,
    });
    setIsAssigning(false);

    if (res.ok) {
      Alert.alert('Berhasil', res.message);
      setIsAssignModalVisible(false);
      loadData(false);
    } else {
      Alert.alert('Gagal', res.message);
    }
  };

  const handleRemoveTarget = (targetId: string, label: string) => {
    Alert.alert('Lepas Target?', `Lepas "${label}" dari policy ini?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Lepas',
        style: 'destructive',
        onPress: async () => {
          const res = await removeEscalationTarget(targetId);
          if (res.ok) {
            loadData(false);
          } else {
            Alert.alert('Gagal', res.message);
          }
        },
      },
    ]);
  };

  const filteredUsersForPicker = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return activeUsers;
    return activeUsers.filter((u) => u.toLowerCase().includes(q));
  }, [activeUsers, userSearch]);

  const activePickerLevel = useMemo(
    () => draftLevels.find((l) => l.levelNo === userPickerLevelNo) || null,
    [draftLevels, userPickerLevelNo],
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Konfigurasi Eskalasi</Text>
          <Text style={styles.headerSubtitle}>
            {presetAssetId
              ? `Atur policy untuk aset ${presetAssetId}`
              : 'Khusus Admin • Global, Bulk & Per Aset'}
          </Text>
        </View>
        {isAdmin ? (
          <TouchableOpacity style={styles.addHeaderBtn} onPress={openNewPolicyModal}>
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={styles.addHeaderBtnText}>Policy</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={PaperTheme.accentColor} />
          <Text style={styles.mutedText}>Memuat policy eskalasi...</Text>
        </View>
      ) : !isAdmin ? (
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed-outline" size={44} color={PaperTheme.danger} />
          <Text style={styles.deniedTitle}>Akses Khusus Admin</Text>
          <Text style={styles.deniedSubtitle}>
            Hanya akun dengan role ADMIN yang dapat mengatur level eskalasi dan target aset.
          </Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom + 24, 32) }}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => {
                setIsRefreshing(true);
                loadData(false);
              }}
            />
          }
        >
          <View style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={18} color={PaperTheme.accentColor} />
            <Text style={styles.infoText}>
              Prioritas penempelan: <Text style={styles.bold}>Aset</Text> →{' '}
              <Text style={styles.bold}>Kategori</Text> → <Text style={styles.bold}>Business Unit</Text>{' '}
              → <Text style={styles.bold}>Region</Text> → <Text style={styles.bold}>Global</Text>.
              Level 1 tidak bisa menutup tiket; Level 2 ke atas & Admin dapat langsung menutup
              (bisa melangkahi level di bawahnya).
            </Text>
          </View>

          {policies.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Belum ada Policy Eskalasi</Text>
              <Text style={styles.mutedText}>
                Buat 1 Policy Global terlebih dahulu agar seluruh aset otomatis terlindungi.
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={openNewPolicyModal}>
                <Text style={styles.primaryBtnText}>Buat Policy Pertama</Text>
              </TouchableOpacity>
            </View>
          ) : (
            policies.map((policy) => (
              <View key={policy.policyId} style={styles.policyCard}>
                <View style={styles.policyHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.policyName}>{policy.name}</Text>
                    {policy.description ? (
                      <Text style={styles.policyDesc}>{policy.description}</Text>
                    ) : null}
                  </View>
                  <View style={styles.policyActions}>
                    <TouchableOpacity
                      style={styles.iconBtn}
                      onPress={() => openEditPolicyModal(policy)}
                    >
                      <Ionicons name="create-outline" size={18} color={PaperTheme.accentColor} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.iconBtn}
                      onPress={() => handleDeletePolicy(policy)}
                    >
                      <Ionicons name="trash-outline" size={18} color={PaperTheme.danger} />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.sectionMiniLabel}>LEVEL ESKALASI ({policy.levels.length})</Text>
                <View style={styles.levelsList}>
                  {policy.levels.map((lvl) => (
                    <View key={lvl.levelNo} style={styles.levelRow}>
                      <View
                        style={[
                          styles.levelBadge,
                          lvl.levelNo === 1 ? styles.levelBadgeL1 : styles.levelBadgeApprover,
                        ]}
                      >
                        <Text
                          style={[
                            styles.levelBadgeText,
                            lvl.levelNo === 1
                              ? styles.levelBadgeTextL1
                              : styles.levelBadgeTextApprover,
                          ]}
                        >
                          L{lvl.levelNo}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.levelTitle}>
                          {lvl.levelName}{' '}
                          <Text style={styles.levelHint}>
                            {lvl.levelNo === 1 ? '(Eksekutor • Tidak bisa close)' : '(Boleh Close)'}
                          </Text>
                        </Text>
                        <Text style={styles.levelUsers}>{lvl.userIds.join(', ')}</Text>
                      </View>
                    </View>
                  ))}
                </View>

                <View style={styles.targetsHeader}>
                  <Text style={styles.sectionMiniLabel}>
                    TARGET ASET ({policy.targets.length})
                  </Text>
                  <TouchableOpacity
                    style={styles.assignBtn}
                    onPress={() => openAssignModal(policy)}
                  >
                    <Ionicons name="link-outline" size={14} color={PaperTheme.accentColor} />
                    <Text style={styles.assignBtnText}>
                      {presetAssetId ? `Tempel ke ${presetAssetId}` : 'Tempel Target'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {policy.targets.length === 0 ? (
                  <Text style={styles.noTargetText}>
                    Belum ditempelkan ke aset/grup mana pun.
                  </Text>
                ) : (
                  <View style={styles.targetChipsWrap}>
                    {policy.targets.map((t) => {
                      const label = formatScopeLabel(t.scopeType, t.scopeValue);
                      return (
                        <View key={t.targetId} style={styles.targetChip}>
                          <Text style={styles.targetChipText}>{label}</Text>
                          <TouchableOpacity
                            onPress={() => handleRemoveTarget(t.targetId, label)}
                            hitSlop={6}
                          >
                            <Ionicons name="close-circle" size={16} color={PaperTheme.textMuted} />
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* MODAL 1: CREATE / EDIT POLICY + INLINE USER PICKER (NO STACKED MODALS) */}
      <Modal
        visible={isPolicyModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (userPickerLevelNo !== null) {
            setUserPickerLevelNo(null);
          } else {
            setIsPolicyModalVisible(false);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            {userPickerLevelNo !== null ? (
              <>
                <View style={styles.modalHeader}>
                  <TouchableOpacity
                    style={{ marginRight: 8, padding: 2 }}
                    onPress={() => setUserPickerLevelNo(null)}
                  >
                    <Ionicons name="arrow-back" size={22} color={PaperTheme.textPrimary} />
                  </TouchableOpacity>
                  <Text style={styles.modalTitle}>
                    Pilih User — Level {userPickerLevelNo}
                  </Text>
                  <TouchableOpacity onPress={() => setUserPickerLevelNo(null)}>
                    <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.searchBar}>
                  <Ionicons name="search-outline" size={18} color={PaperTheme.textMuted} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Cari userId aktif..."
                    value={userSearch}
                    onChangeText={setUserSearch}
                    autoCapitalize="none"
                  />
                </View>

                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  {filteredUsersForPicker.length === 0 ? (
                    <Text style={[styles.mutedText, { paddingVertical: 20 }]}>
                      {activeUsers.length === 0
                        ? 'Daftar pengguna aktif tidak tersedia.'
                        : 'User tidak ditemukan.'}
                    </Text>
                  ) : (
                    filteredUsersForPicker.map((uid) => {
                      const checked = Boolean(activePickerLevel?.userIds.includes(uid));
                      return (
                        <TouchableOpacity
                          key={uid}
                          style={[styles.checkRow, checked && styles.checkRowSelected]}
                          onPress={() => handleToggleUserInLevel(userPickerLevelNo, uid)}
                        >
                          <Text style={styles.checkRowTitle}>{uid}</Text>
                          <Ionicons
                            name={checked ? 'checkbox' : 'square-outline'}
                            size={22}
                            color={checked ? PaperTheme.accentColor : PaperTheme.textMuted}
                          />
                        </TouchableOpacity>
                      );
                    })
                  )}
                </ScrollView>

                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={() => setUserPickerLevelNo(null)}
                  >
                    <Text style={styles.submitBtnText}>
                      Selesai ({activePickerLevel?.userIds.length || 0} dipilih)
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>
                    {editingPolicyId ? 'Edit Policy Eskalasi' : 'Buat Policy Eskalasi'}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setUserPickerLevelNo(null);
                      setIsPolicyModalVisible(false);
                    }}
                  >
                    <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
                  <Text style={styles.inputLabel}>Nama Policy *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Misal: Policy Standar Nasional"
                    value={policyName}
                    onChangeText={setPolicyName}
                  />

                  <Text style={styles.inputLabel}>Deskripsi</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Keterangan singkat cakupan policy..."
                    value={policyDesc}
                    onChangeText={setPolicyDesc}
                  />

                  <View style={styles.targetsHeader}>
                    <Text style={styles.inputLabel}>Daftar Level (Custom 1..N)</Text>
                    <TouchableOpacity style={styles.assignBtn} onPress={handleAddLevel}>
                      <Ionicons name="add-circle-outline" size={16} color={PaperTheme.accentColor} />
                      <Text style={styles.assignBtnText}>Tambah Level</Text>
                    </TouchableOpacity>
                  </View>

                  {draftLevels.map((lvl) => (
                    <View key={lvl.levelNo} style={styles.draftLevelCard}>
                      <View style={styles.draftLevelTop}>
                        <View
                          style={[
                            styles.levelBadge,
                            lvl.levelNo === 1 ? styles.levelBadgeL1 : styles.levelBadgeApprover,
                          ]}
                        >
                          <Text
                            style={[
                              styles.levelBadgeText,
                              lvl.levelNo === 1
                                ? styles.levelBadgeTextL1
                                : styles.levelBadgeTextApprover,
                            ]}
                          >
                            Level {lvl.levelNo}
                          </Text>
                        </View>
                        <Text style={styles.levelHint}>
                          {lvl.levelNo === 1 ? 'Tidak bisa close' : 'Boleh close & bypass'}
                        </Text>
                        {lvl.levelNo > 1 ? (
                          <TouchableOpacity
                            onPress={() => handleRemoveLevel(lvl.levelNo)}
                            style={{ marginLeft: 'auto' }}
                          >
                            <Ionicons name="trash-outline" size={17} color={PaperTheme.danger} />
                          </TouchableOpacity>
                        ) : null}
                      </View>

                      <TextInput
                        style={[styles.input, { marginBottom: 8 }]}
                        placeholder={`Nama Level ${lvl.levelNo}`}
                        value={lvl.levelName}
                        onChangeText={(t) => handleUpdateLevelName(lvl.levelNo, t)}
                      />

                      <TouchableOpacity
                        style={styles.userSelectBtn}
                        activeOpacity={0.75}
                        onPress={() => {
                          setUserSearch('');
                          setUserPickerLevelNo(lvl.levelNo);
                        }}
                      >
                        <Ionicons name="people-outline" size={16} color={PaperTheme.accentColor} />
                        <Text style={styles.userSelectBtnText} numberOfLines={2}>
                          {lvl.userIds.length > 0
                            ? `User (${lvl.userIds.length}): ${lvl.userIds.join(', ')}`
                            : 'Pilih user untuk level ini...'}
                        </Text>
                        <Ionicons name="chevron-forward" size={16} color={PaperTheme.textMuted} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>

                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      setUserPickerLevelNo(null);
                      setIsPolicyModalVisible(false);
                    }}
                  >
                    <Text style={styles.cancelBtnText}>Batal</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleSavePolicy}
                    disabled={isSavingPolicy}
                  >
                    {isSavingPolicy ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Simpan Policy</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 3: ASSIGN TARGET (GLOBAL / BULK / PER ASSET) */}
      <Modal
        visible={isAssignModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsAssignModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                Tempel Target: {assignPolicy?.name}
              </Text>
              <TouchableOpacity onPress={() => setIsAssignModalVisible(false)}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Mode Penempelan</Text>
              <View style={styles.scopeChipsWrap}>
                {SCOPE_MODES.map((m) => {
                  const active = assignScopeType === m.value;
                  return (
                    <TouchableOpacity
                      key={m.value}
                      style={[styles.scopeChip, active && styles.scopeChipActive]}
                      onPress={() => {
                        setAssignScopeType(m.value);
                        setSelectedScopeValues([]);
                        setTargetSearch('');
                      }}
                    >
                      <Text style={[styles.scopeChipText, active && styles.scopeChipTextActive]}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {assignScopeType === 'GLOBAL' ? (
                <View style={styles.infoCard}>
                  <Ionicons name="globe-outline" size={18} color={PaperTheme.accentColor} />
                  <Text style={styles.infoText}>
                    Policy ini akan menjadi aturan <Text style={styles.bold}>default untuk semua aset</Text>{' '}
                    yang tidak memiliki override Kategori / Business Unit / Region / Aset khusus.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={[styles.searchBar, { marginHorizontal: 0, marginTop: 8 }]}>
                    <Ionicons name="search-outline" size={18} color={PaperTheme.textMuted} />
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Cari target..."
                      value={targetSearch}
                      onChangeText={setTargetSearch}
                    />
                  </View>

                  <Text style={styles.helperSmall}>
                    Dipilih: {selectedScopeValues.length} item (bisa pilih 1 atau banyak sekaligus)
                  </Text>

                  {currentScopeChoices.map((opt) => {
                    const checked = selectedScopeValues.includes(opt.value);
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[styles.checkRow, checked && styles.checkRowSelected]}
                        onPress={() => toggleScopeValue(opt.value)}
                      >
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.checkRowTitle}>{opt.label}</Text>
                          {opt.sub ? <Text style={styles.checkRowSub}>{opt.sub}</Text> : null}
                        </View>
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={checked ? PaperTheme.accentColor : PaperTheme.textMuted}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsAssignModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleAssignSubmit}
                disabled={isAssigning}
              >
                {isAssigning ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Terapkan</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PaperTheme.paperBg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: PaperTheme.cardBg,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: PaperTheme.textPrimary },
  headerSubtitle: { fontSize: 12, color: PaperTheme.textSecondary, marginTop: 1 },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PaperTheme.accentColor,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  addHeaderBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  scroll: { flex: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  mutedText: { fontSize: 13, color: PaperTheme.textSecondary, textAlign: 'center' },
  deniedTitle: { fontSize: 17, fontWeight: '700', color: PaperTheme.textPrimary },
  deniedSubtitle: { fontSize: 13, color: PaperTheme.textSecondary, textAlign: 'center', lineHeight: 19 },
  infoCard: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: PaperTheme.accentLight,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: PaperTheme.accentBorder,
  },
  infoText: { flex: 1, fontSize: 12, color: PaperTheme.textPrimary, lineHeight: 18 },
  bold: { fontWeight: '700' },
  emptyCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: PaperTheme.textPrimary },
  primaryBtn: {
    backgroundColor: PaperTheme.accentColor,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  policyCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  policyHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  policyName: { fontSize: 15, fontWeight: '700', color: PaperTheme.textPrimary },
  policyDesc: { fontSize: 12, color: PaperTheme.textSecondary, marginTop: 2 },
  policyActions: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: PaperTheme.pillBg,
  },
  sectionMiniLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textMuted,
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  levelsList: { gap: 8, marginBottom: 12 },
  levelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  levelBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    minWidth: 34,
    alignItems: 'center',
  },
  levelBadgeL1: { backgroundColor: PaperTheme.warningLight },
  levelBadgeApprover: { backgroundColor: PaperTheme.successLight },
  levelBadgeText: { fontSize: 11, fontWeight: '700' },
  levelBadgeTextL1: { color: PaperTheme.warning },
  levelBadgeTextApprover: { color: PaperTheme.success },
  levelTitle: { fontSize: 13, fontWeight: '600', color: PaperTheme.textPrimary },
  levelHint: { fontSize: 11, fontWeight: '400', color: PaperTheme.textSecondary },
  levelUsers: { fontSize: 12, color: PaperTheme.textSecondary, marginTop: 2 },
  targetsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 8,
  },
  assignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: PaperTheme.accentLight,
  },
  assignBtnText: { fontSize: 12, fontWeight: '700', color: PaperTheme.accentColor },
  noTargetText: { fontSize: 12, fontStyle: 'italic', color: PaperTheme.textMuted },
  targetChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  targetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  targetChipText: { fontSize: 12, color: PaperTheme.textPrimary, fontWeight: '500' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(44, 45, 49, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: PaperTheme.cardBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: PaperTheme.textPrimary, flex: 1 },
  modalBody: { paddingHorizontal: 16, paddingVertical: 12 },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderColor,
  },
  inputLabel: { fontSize: 13, fontWeight: '600', color: PaperTheme.textPrimary, marginBottom: 6 },
  input: {
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: PaperTheme.textPrimary,
    marginBottom: 12,
  },
  draftLevelCard: {
    backgroundColor: PaperTheme.paperBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  draftLevelTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  userSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  userSelectBtnText: { flex: 1, fontSize: 13, color: PaperTheme.textPrimary },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 10,
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  searchInput: { flex: 1, fontSize: 14, color: PaperTheme.textPrimary },
  helperSmall: { fontSize: 12, color: PaperTheme.textSecondary, marginVertical: 8 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  checkRowSelected: { backgroundColor: PaperTheme.accentLight },
  checkRowTitle: { fontSize: 14, fontWeight: '600', color: PaperTheme.textPrimary },
  checkRowSub: { fontSize: 11, color: PaperTheme.textSecondary, marginTop: 2 },
  scopeChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  scopeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  scopeChipActive: {
    backgroundColor: PaperTheme.accentColor,
    borderColor: PaperTheme.accentColor,
  },
  scopeChipText: { fontSize: 12, fontWeight: '600', color: PaperTheme.textPrimary },
  scopeChipTextActive: { color: '#FFFFFF' },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.pillBg,
  },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: PaperTheme.textPrimary },
  submitBtn: {
    flex: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PaperTheme.accentColor,
  },
  submitBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});

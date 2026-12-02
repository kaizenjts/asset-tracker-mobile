import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PaperTheme } from '@/constants/theme';

interface PicPickerProps {
  label: string;
  value: string;
  users: string[];
  onChange: (userId: string) => void;
  placeholder?: string;
  helperText?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
}

export function PicPicker({
  label,
  value,
  users,
  onChange,
  placeholder = 'Pilih PIC dari pengguna aktif',
  helperText,
  allowEmpty = false,
  emptyLabel = 'Ikuti PIC default aset',
}: PicPickerProps) {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.toLowerCase().includes(q));
  }, [users, search]);

  const handleSelect = (userId: string) => {
    onChange(userId);
    setVisible(false);
    setSearch('');
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={styles.selectorButton}
        onPress={() => setVisible(true)}
        activeOpacity={0.75}
      >
        <View style={styles.selectorLeft}>
          <Ionicons
            name="person-circle-outline"
            size={20}
            color={value ? PaperTheme.accentColor : PaperTheme.textMuted}
          />
          <Text
            style={[styles.selectorText, !value && styles.placeholderText]}
            numberOfLines={1}
          >
            {value || placeholder}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={PaperTheme.textSecondary} />
      </TouchableOpacity>
      {helperText ? <Text style={styles.helperText}>{helperText}</Text> : null}

      <Modal
        visible={visible}
        animationType="slide"
        transparent
        onRequestClose={() => setVisible(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable onPress={() => setVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={PaperTheme.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={18} color={PaperTheme.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Cari userId PIC..."
                placeholderTextColor={PaperTheme.textMuted}
                value={search}
                onChangeText={setSearch}
                autoCapitalize="none"
              />
              {search ? (
                <Pressable onPress={() => setSearch('')} hitSlop={6}>
                  <Ionicons name="close-circle" size={18} color={PaperTheme.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {allowEmpty ? (
                <TouchableOpacity
                  style={[styles.optionRow, value === '' && styles.optionRowSelected]}
                  onPress={() => handleSelect('')}
                >
                  <Text style={styles.optionTextMuted}>{emptyLabel}</Text>
                  {value === '' ? (
                    <Ionicons name="checkmark-circle" size={20} color={PaperTheme.accentColor} />
                  ) : null}
                </TouchableOpacity>
              ) : null}

              {filteredUsers.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    {users.length === 0
                      ? 'Daftar pengguna aktif tidak tersedia'
                      : 'PIC tidak ditemukan'}
                  </Text>
                </View>
              ) : (
                filteredUsers.map((userId) => {
                  const selected = userId === value;
                  return (
                    <TouchableOpacity
                      key={userId}
                      style={[styles.optionRow, selected && styles.optionRowSelected]}
                      onPress={() => handleSelect(userId)}
                    >
                      <View style={styles.optionLeft}>
                        <View
                          style={[
                            styles.avatar,
                            selected && { backgroundColor: PaperTheme.accentColor },
                          ]}
                        >
                          <Text
                            style={[
                              styles.avatarText,
                              selected && { color: '#FFFFFF' },
                            ]}
                          >
                            {userId.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.optionText,
                            selected && styles.optionTextSelected,
                          ]}
                        >
                          {userId}
                        </Text>
                      </View>
                      {selected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={PaperTheme.accentColor}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    marginBottom: 6,
  },
  selectorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PaperTheme.inputBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  selectorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  selectorText: {
    fontSize: 14,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    flex: 1,
  },
  placeholderText: {
    fontWeight: '400',
    color: PaperTheme.textMuted,
  },
  helperText: {
    fontSize: 11,
    color: PaperTheme.textSecondary,
    marginTop: 5,
    lineHeight: 16,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: PaperTheme.cardBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '72%',
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderColor,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: PaperTheme.textPrimary,
  },
  list: {
    paddingHorizontal: 12,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    marginVertical: 2,
  },
  optionRowSelected: {
    backgroundColor: PaperTheme.accentLight,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '500',
    color: PaperTheme.textPrimary,
  },
  optionTextSelected: {
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  optionTextMuted: {
    fontSize: 14,
    fontStyle: 'italic',
    color: PaperTheme.textSecondary,
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: PaperTheme.textMuted,
  },
});

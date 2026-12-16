import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '@/constants/api';
import { PaperTheme } from '@/constants/theme';
import type { LogbookPhotoItem } from '@/services/logBookService';

interface PhotoGalleryProps {
  photos: LogbookPhotoItem[];
  token: string;
  onPressPhoto: (photo: LogbookPhotoItem) => void;
}

interface PhotoGroup {
  key: string;
  label: string;
  items: LogbookPhotoItem[];
}

export function PhotoGallery({ photos, token, onPressPhoto }: PhotoGalleryProps) {
  const { beforeGroups, afterGroups } = useMemo(() => {
    const before = photos.filter((p) => p.phase === 'BEFORE');
    const after = photos.filter((p) => p.phase === 'AFTER');

    const maxCycle = photos.reduce((m, p) => Math.max(m, p.cycleNo), 1);
    const maxAfterRev = after.reduce((m, p) => Math.max(m, p.revisionNo), 1);
    const showCycle = maxCycle > 1;

    const groupBy = (list: LogbookPhotoItem[], includeRev: boolean): PhotoGroup[] => {
      const map = new Map<string, PhotoGroup>();
      for (const p of list) {
        const key = includeRev ? `c${p.cycleNo}-r${p.revisionNo}` : `c${p.cycleNo}`;
        if (!map.has(key)) {
          const parts: string[] = [];
          if (showCycle) parts.push(`Siklus #${p.cycleNo}`);
          if (includeRev && (maxAfterRev > 1 || showCycle)) {
            parts.push(`Revisi #${p.revisionNo}`);
          }
          map.set(key, {
            key,
            label: parts.join(' • '),
            items: [],
          });
        }
        map.get(key)!.items.push(p);
      }
      return Array.from(map.values());
    };

    return {
      beforeGroups: groupBy(before, false),
      afterGroups: groupBy(after, true),
    };
  }, [photos]);

  const totalBefore = beforeGroups.reduce((s, g) => s + g.items.length, 0);
  const totalAfter = afterGroups.reduce((s, g) => s + g.items.length, 0);

  return (
    <View style={styles.wrapper}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="images-outline" size={15} color={PaperTheme.accentColor} />
        <Text style={styles.sectionTitle}>Dokumentasi Foto ({photos.length})</Text>
      </View>

      {/* Photo Before */}
      <View style={styles.phaseBlock}>
        <Text style={styles.phaseTitle}>Photo Before ({totalBefore})</Text>
        {totalBefore === 0 ? (
          <Text style={styles.emptyHint}>Belum ada Photo Before</Text>
        ) : (
          beforeGroups.map((group) => (
            <View key={group.key} style={styles.groupBlock}>
              {group.label ? <Text style={styles.groupLabel}>{group.label}</Text> : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbRow}
              >
                {group.items.map((photo) => (
                  <TouchableOpacity
                    key={photo.id}
                    style={styles.thumbCard}
                    onPress={() => onPressPhoto(photo)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{
                        uri: `${API_BASE_URL}${photo.contentUrl}`,
                        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                      }}
                      style={styles.thumbImg}
                      contentFit="cover"
                    />
                    {photo.isLocked === 'N' ? (
                      <View style={styles.draftBadge}>
                        <Text style={styles.draftBadgeText}>DRAFT</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ))
        )}
      </View>

      {/* Photo After */}
      <View style={[styles.phaseBlock, { marginTop: 10 }]}>
        <Text style={styles.phaseTitle}>Photo After ({totalAfter})</Text>
        {totalAfter === 0 ? (
          <Text style={styles.emptyHint}>Belum ada Photo After</Text>
        ) : (
          afterGroups.map((group) => (
            <View key={group.key} style={styles.groupBlock}>
              {group.label ? <Text style={styles.groupLabel}>{group.label}</Text> : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbRow}
              >
                {group.items.map((photo) => (
                  <TouchableOpacity
                    key={photo.id}
                    style={styles.thumbCard}
                    onPress={() => onPressPhoto(photo)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{
                        uri: `${API_BASE_URL}${photo.contentUrl}`,
                        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                      }}
                      style={styles.thumbImg}
                      contentFit="cover"
                    />
                    {photo.isLocked === 'N' ? (
                      <View style={styles.draftBadge}>
                        <Text style={styles.draftBadgeText}>DRAFT</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 10,
    marginBottom: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: PaperTheme.zebraBg,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  phaseBlock: {},
  phaseTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
    marginBottom: 6,
  },
  emptyHint: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    fontStyle: 'italic',
  },
  groupBlock: {
    marginBottom: 6,
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.accentColor,
    marginBottom: 4,
  },
  thumbRow: {
    gap: 8,
  },
  thumbCard: {
    width: 82,
    height: 82,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: PaperTheme.borderColor,
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  draftBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(188, 76, 0, 0.88)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  draftBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
});

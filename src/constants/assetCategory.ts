import { Ionicons } from '@expo/vector-icons';
import { PaperTheme } from './theme';

export type CategoryIconName = keyof typeof Ionicons.glyphMap;

export interface AssetCategoryMeta {
  icon: CategoryIconName;
  color: string;
  tintBg: string;
}

/**
 * Maps asset category names to consistent Ionicons and PaperTheme semantic tints.
 * Uses only the app's locked PaperTheme palette (single accent + semantic/neutral roles).
 */
export function getAssetCategoryMeta(categoryName?: string): AssetCategoryMeta {
  const cat = (categoryName || '').toLowerCase().trim();

  if (cat.includes('build') || cat.includes('gedung')) {
    return {
      icon: 'business-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }

  if (cat.includes('hvac') || cat.includes('ac') || cat.includes('chiller')) {
    return {
      icon: 'snow-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }

  if (cat.includes('electr') || cat.includes('listrik') || cat.includes('genset') || cat.includes('ups')) {
    return {
      icon: 'flash-outline',
      color: PaperTheme.warning,
      tintBg: PaperTheme.warningLight,
    };
  }

  if (cat.includes('it') || cat.includes('comput') || cat.includes('server') || cat.includes('network')) {
    return {
      icon: 'hardware-chip-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }

  if (cat.includes('infra') || cat.includes('heavy') || cat.includes('oper') || cat.includes('equip') || cat.includes('alat')) {
    return {
      icon: 'construct-outline',
      color: PaperTheme.success,
      tintBg: PaperTheme.successLight,
    };
  }

  if (cat.includes('fire') || cat.includes('safety')) {
    return {
      icon: 'flame-outline',
      color: PaperTheme.danger,
      tintBg: PaperTheme.dangerLight,
    };
  }

  if (cat.includes('secur') || cat.includes('cctv')) {
    return {
      icon: 'shield-checkmark-outline',
      color: PaperTheme.accentColor,
      tintBg: PaperTheme.accentLight,
    };
  }

  if (cat.includes('furn') || cat.includes('fixt') || cat.includes('meub')) {
    return {
      icon: 'cube-outline',
      color: PaperTheme.warning,
      tintBg: PaperTheme.warningLight,
    };
  }

  if (cat.includes('vehic') || cat.includes('kendaraan') || cat.includes('mobil') || cat.includes('motor')) {
    return {
      icon: 'car-outline',
      color: PaperTheme.textSecondary,
      tintBg: PaperTheme.pillBg,
    };
  }

  if (cat.includes('scale') || cat.includes('timbang')) {
    return {
      icon: 'speedometer-outline',
      color: PaperTheme.textSecondary,
      tintBg: PaperTheme.pillBg,
    };
  }

  return {
    icon: 'layers-outline',
    color: PaperTheme.textSecondary,
    tintBg: PaperTheme.pillBg,
  };
}

export function formatAcqDate(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '-';
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(value);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  return value;
}

export function formatRupiah(raw?: string | number): string {
  const numeric = Number(raw || 0);
  if (!Number.isFinite(numeric)) return 'Rp 0';
  return `Rp ${numeric.toLocaleString('id-ID')}`;
}

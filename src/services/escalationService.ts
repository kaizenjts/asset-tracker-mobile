import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';
import {
  DEFAULT_ROLE_PERMISSIONS,
  normalizePermissions,
  Permission,
} from '@/constants/permissions';

export type EscalationScopeType = 'GLOBAL' | 'REGION' | 'BUSINESS_UNIT' | 'CATEGORY' | 'ASSET';

export interface PolicyLevelGroup {
  levelNo: number;
  levelName: string;
  userIds: string[];
}

export interface PolicyTargetItem {
  targetId: string;
  policyId: string;
  scopeType: EscalationScopeType;
  scopeValue: string;
}

export interface EscalationPolicy {
  policyId: string;
  name: string;
  description: string;
  isActive: string;
  levels: PolicyLevelGroup[];
  targets: PolicyTargetItem[];
}

export interface ScopeAssetOption {
  assetId: string;
  descs: string;
  category: string;
  region: string;
  businessUnit: string;
}

export interface EscalationScopeOptions {
  categories: string[];
  regions: string[];
  businessUnits: string[];
  assets: ScopeAssetOption[];
}

export interface ResolvedAssetAccess {
  assetId: string;
  policyId: string;
  policyName: string;
  matchedScopeType: EscalationScopeType | '';
  matchedScopeValue: string;
  levels: PolicyLevelGroup[];
  userLevel: string;
  highestLevelNo: number;
  isAdmin: boolean;
  canClose: boolean;
  reason: string;
}

export interface CurrentUserInfo {
  userId: string;
  role: 'ADMIN' | 'USER';
  isAdmin: boolean;
  permissions: Permission[];
}

async function getAuthToken(): Promise<string | null> {
  return SecureStore.getItemAsync('user_token');
}

export async function fetchCurrentUserInfo(): Promise<CurrentUserInfo | null> {
  try {
    const token = await getAuthToken();
    if (!token) return null;
    const response = await fetch(`${API_BASE_URL}/auth/me`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const data = await response.json();
    const role = String(data?.role || 'USER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
    const permissions = Array.isArray(data?.permissions)
      ? normalizePermissions(data.permissions)
      : [...DEFAULT_ROLE_PERMISSIONS[role]];
    await SecureStore.setItemAsync('user_role', role);
    await SecureStore.setItemAsync('user_permissions', JSON.stringify(permissions));
    return {
      userId: String(data?.userId || ''),
      role,
      isAdmin: role === 'ADMIN',
      permissions,
    };
  } catch {
    const [cachedRole, cachedId, cachedPermsRaw] = await Promise.all([
      SecureStore.getItemAsync('user_role'),
      SecureStore.getItemAsync('user_id'),
      SecureStore.getItemAsync('user_permissions'),
    ]);
    if (!cachedId) return null;
    const role = (cachedRole || '').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
    let permissions: Permission[] = [...DEFAULT_ROLE_PERMISSIONS[role]];
    if (cachedPermsRaw) {
      try {
        permissions = normalizePermissions(JSON.parse(cachedPermsRaw));
      } catch {
        // Keep default fallback
      }
    }
    return { userId: cachedId, role, isAdmin: role === 'ADMIN', permissions };
  }
}

export async function fetchEscalationPolicies(): Promise<EscalationPolicy[]> {
  const token = await getAuthToken();
  if (!token) return [];
  const response = await fetch(`${API_BASE_URL}/escalation/policies/list`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => null);
    const first = Array.isArray(err) ? err[0] : err;
    throw new Error(first?.message || `HTTP ${response.status}`);
  }
  const data = await response.json();
  return Array.isArray(data) ? data : [];
}

export async function saveEscalationPolicy(input: {
  policyId?: string;
  name: string;
  description?: string;
  isActive?: string;
  levels: PolicyLevelGroup[];
}): Promise<{ ok: boolean; message: string; policyId?: string }> {
  try {
    const token = await getAuthToken();
    if (!token) return { ok: false, message: 'Sesi login tidak ditemukan.' };
    const response = await fetch(`${API_BASE_URL}/escalation/policies/save`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (!response.ok || first?.status === 'error') {
      return { ok: false, message: first?.message || 'Gagal menyimpan policy eskalasi.' };
    }
    return {
      ok: true,
      message: first?.message || 'Policy berhasil disimpan.',
      policyId: first?.policyId ? String(first.policyId) : undefined,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Gagal menghubungi server.' };
  }
}

export async function deleteEscalationPolicy(
  policyId: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await getAuthToken();
    if (!token) return { ok: false, message: 'Sesi login tidak ditemukan.' };
    const response = await fetch(`${API_BASE_URL}/escalation/policies/delete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ policyId }),
    });
    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (!response.ok || first?.status === 'error') {
      return { ok: false, message: first?.message || 'Gagal menghapus policy.' };
    }
    return { ok: true, message: first?.message || 'Policy berhasil dihapus.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Gagal menghubungi server.' };
  }
}

export async function assignEscalationTargets(input: {
  policyId: string;
  scopeType: EscalationScopeType;
  scopeValues?: string[];
}): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await getAuthToken();
    if (!token) return { ok: false, message: 'Sesi login tidak ditemukan.' };
    const response = await fetch(`${API_BASE_URL}/escalation/targets/assign`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });
    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (!response.ok || first?.status === 'error') {
      return { ok: false, message: first?.message || 'Gagal menempelkan target policy.' };
    }
    return { ok: true, message: first?.message || 'Target berhasil ditempelkan.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Gagal menghubungi server.' };
  }
}

export async function removeEscalationTarget(
  targetId: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const token = await getAuthToken();
    if (!token) return { ok: false, message: 'Sesi login tidak ditemukan.' };
    const response = await fetch(`${API_BASE_URL}/escalation/targets/remove`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetId }),
    });
    const data = await response.json().catch(() => null);
    const first = Array.isArray(data) ? data[0] : data;
    if (!response.ok || first?.status === 'error') {
      return { ok: false, message: first?.message || 'Gagal menghapus target.' };
    }
    return { ok: true, message: first?.message || 'Target berhasil dihapus.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Gagal menghubungi server.' };
  }
}

export async function fetchEscalationScopeOptions(): Promise<EscalationScopeOptions> {
  const token = await getAuthToken();
  if (!token) return { categories: [], regions: [], businessUnits: [], assets: [] };
  const response = await fetch(`${API_BASE_URL}/escalation/scope-options`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return { categories: [], regions: [], businessUnits: [], assets: [] };
  const data = await response.json();
  return {
    categories: Array.isArray(data?.categories) ? data.categories : [],
    regions: Array.isArray(data?.regions) ? data.regions : [],
    businessUnits: Array.isArray(data?.businessUnits) ? data.businessUnits : [],
    assets: Array.isArray(data?.assets) ? data.assets : [],
  };
}

export async function resolveAssetEscalation(
  assetId: string,
): Promise<ResolvedAssetAccess | null> {
  try {
    const token = await getAuthToken();
    if (!token || !assetId) return null;
    const response = await fetch(`${API_BASE_URL}/escalation/resolve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ assetId }),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export function formatScopeLabel(scopeType: string, scopeValue?: string): string {
  switch (scopeType.toUpperCase()) {
    case 'GLOBAL':
      return 'Semua Aset (Global)';
    case 'CATEGORY':
      return `Kategori: ${scopeValue || '-'}`;
    case 'REGION':
      return `Region: ${scopeValue || '-'}`;
    case 'BUSINESS_UNIT':
      return `Business Unit: ${scopeValue || '-'}`;
    case 'ASSET':
      return `Aset: ${scopeValue || '-'}`;
    default:
      return scopeValue || scopeType;
  }
}

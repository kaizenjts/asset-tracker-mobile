import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';
import {
  BuildingItem,
  ChecklistRunDetail,
  ChecklistRunSummary,
  ChecklistScheduleItem,
  ChecklistTemplate,
  fetchMeV1,
  listBuildings,
  listChecklistRuns,
  listChecklistSchedules,
  listChecklistTemplates,
  listLocations,
  LocationItem,
  MeV1Response,
} from '@/services/bommsV1Service';
import {
  getMasterCache,
  getMasterCacheUpdatedAt,
  normalizeOwnerUserId,
  putMasterCache,
} from './offlineStorage';
import type { CachedAssetOption } from './offlineTypes';

export const CACHE_KEYS = {
  ME: 'me',
  BUILDINGS: 'buildings',
  LOCATIONS_ALL: 'locations:all',
  TEMPLATES: 'checklist_templates',
  SCHEDULES: 'checklist_schedules',
  RUNS_TODAY: 'checklist_runs:today',
  ASSETS: 'assets:list',
  runDetail: (runId: number) => `checklist_run_detail:${runId}`,
  locationsForBuilding: (buildingId: number) => `locations:building:${buildingId}`,
} as const;

export async function getActiveOfflineUserId(): Promise<string> {
  const raw = await SecureStore.getItemAsync('user_id');
  return normalizeOwnerUserId(raw);
}

export async function cacheBuildings(ownerUserId: string, items: BuildingItem[]): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.BUILDINGS, items);
}

export async function getCachedBuildings(ownerUserId: string): Promise<BuildingItem[]> {
  const entry = await getMasterCache<BuildingItem[]>(ownerUserId, CACHE_KEYS.BUILDINGS);
  return entry?.payload ?? [];
}

export async function cacheLocations(
  ownerUserId: string,
  items: LocationItem[],
  buildingId?: number,
): Promise<void> {
  if (buildingId !== undefined) {
    await putMasterCache(ownerUserId, CACHE_KEYS.locationsForBuilding(buildingId), items);
  } else {
    await putMasterCache(ownerUserId, CACHE_KEYS.LOCATIONS_ALL, items);
  }
}

export async function getCachedLocations(
  ownerUserId: string,
  buildingId?: number,
): Promise<LocationItem[]> {
  if (buildingId !== undefined) {
    const specific = await getMasterCache<LocationItem[]>(
      ownerUserId,
      CACHE_KEYS.locationsForBuilding(buildingId),
    );
    if (specific?.payload) return specific.payload;
  }
  const all = await getMasterCache<LocationItem[]>(ownerUserId, CACHE_KEYS.LOCATIONS_ALL);
  if (!all?.payload) return [];
  if (buildingId !== undefined) {
    return all.payload.filter((loc) => loc.buildingId === buildingId);
  }
  return all.payload;
}

export async function cacheChecklistTemplates(
  ownerUserId: string,
  items: ChecklistTemplate[],
): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.TEMPLATES, items);
}

export async function getCachedChecklistTemplates(
  ownerUserId: string,
): Promise<ChecklistTemplate[]> {
  const entry = await getMasterCache<ChecklistTemplate[]>(ownerUserId, CACHE_KEYS.TEMPLATES);
  return entry?.payload ?? [];
}

export async function cacheChecklistSchedules(
  ownerUserId: string,
  items: ChecklistScheduleItem[],
): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.SCHEDULES, items);
}

export async function getCachedChecklistSchedules(
  ownerUserId: string,
  buildingId?: number,
): Promise<ChecklistScheduleItem[]> {
  const entry = await getMasterCache<ChecklistScheduleItem[]>(ownerUserId, CACHE_KEYS.SCHEDULES);
  const items = entry?.payload ?? [];
  if (buildingId !== undefined) {
    return items.filter((s) => s.buildingId === buildingId);
  }
  return items;
}

export async function cacheChecklistRuns(
  ownerUserId: string,
  items: ChecklistRunSummary[],
): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.RUNS_TODAY, items);
}

export async function getCachedChecklistRuns(
  ownerUserId: string,
  buildingId?: number,
): Promise<ChecklistRunSummary[]> {
  const entry = await getMasterCache<ChecklistRunSummary[]>(ownerUserId, CACHE_KEYS.RUNS_TODAY);
  const items = entry?.payload ?? [];
  if (buildingId !== undefined) {
    return items.filter((r) => r.buildingId === buildingId);
  }
  return items;
}

export async function cacheChecklistRunDetail(
  ownerUserId: string,
  detail: ChecklistRunDetail,
): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.runDetail(detail.runId), detail);
}

export async function getCachedChecklistRunDetail(
  ownerUserId: string,
  runId: number,
): Promise<ChecklistRunDetail | null> {
  const entry = await getMasterCache<ChecklistRunDetail>(
    ownerUserId,
    CACHE_KEYS.runDetail(runId),
  );
  return entry?.payload ?? null;
}

export async function cacheAssets(
  ownerUserId: string,
  assets: CachedAssetOption[],
): Promise<void> {
  await putMasterCache(ownerUserId, CACHE_KEYS.ASSETS, assets);
}

export async function getCachedAssets(ownerUserId: string): Promise<CachedAssetOption[]> {
  const entry = await getMasterCache<CachedAssetOption[]>(ownerUserId, CACHE_KEYS.ASSETS);
  return entry?.payload ?? [];
}

export async function getCachedMe(ownerUserId: string): Promise<MeV1Response | null> {
  const entry = await getMasterCache<MeV1Response>(ownerUserId, CACHE_KEYS.ME);
  return entry?.payload ?? null;
}

async function fetchInitialAssetsForCache(): Promise<CachedAssetOption[]> {
  try {
    const token = await SecureStore.getItemAsync('user_token');
    if (!token) return [];
    const formData = new FormData();
    formData.append('page', '1');
    formData.append('limit', '100');
    formData.append('search', '');

    const res = await fetch(`${API_BASE_URL}/assetinfo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const data = await res.json().catch(() => []);
    if (!res.ok || !Array.isArray(data)) return [];
    return data
      .filter((item: any) => item?.assetId)
      .map((item: any) => ({
        assetId: String(item.assetId),
        descs: String(item.descs || item.assetId),
        category: String(item.category || ''),
        location: String(item.location || ''),
      }));
  } catch {
    return [];
  }
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Refreshes offline master data cache (me, buildings, locations, checklist templates,
 * schedules, today's runs, and initial asset list) for the currently logged-in account.
 */
export async function warmUpOfflineMasterCache(ownerUserId: string): Promise<{
  ok: boolean;
  updatedAt: string | null;
}> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return { ok: false, updatedAt: null };

  const token = await SecureStore.getItemAsync('user_token');
  if (!token) return { ok: false, updatedAt: null };

  const todayIso = getTodayIsoLocal();

  try {
    const me = await fetchMeV1();
    const serverOwner = normalizeOwnerUserId(me.userId);
    if (serverOwner && serverOwner !== owner) {
      return { ok: false, updatedAt: null };
    }
    await putMasterCache(owner, CACHE_KEYS.ME, me);

    const [buildings, locations, templates, schedules, runs, assets] = await Promise.all([
      listBuildings().catch(() => me.propertyScope.buildings),
      listLocations().catch(() => [] as LocationItem[]),
      listChecklistTemplates().catch(() => [] as ChecklistTemplate[]),
      listChecklistSchedules().catch(() => [] as ChecklistScheduleItem[]),
      listChecklistRuns({ dateFrom: todayIso, dateTo: todayIso }).catch(
        () => [] as ChecklistRunSummary[],
      ),
      fetchInitialAssetsForCache(),
    ]);

    await Promise.all([
      cacheBuildings(owner, buildings),
      cacheLocations(owner, locations),
      cacheChecklistTemplates(owner, templates),
      cacheChecklistSchedules(owner, schedules),
      cacheChecklistRuns(owner, runs),
      assets.length > 0 ? cacheAssets(owner, assets) : Promise.resolve(),
    ]);

    const updatedAt = await getMasterCacheUpdatedAt(owner);
    return { ok: true, updatedAt };
  } catch {
    const updatedAt = await getMasterCacheUpdatedAt(owner);
    return { ok: false, updatedAt };
  }
}

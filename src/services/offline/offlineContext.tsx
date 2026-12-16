import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import {
  BommsV1Error,
  createWorkOrderV1,
  fetchMeV1,
  isOfflineNetworkError,
  startChecklistRun,
  submitChecklistRun,
  uploadChecklistRunPhotos,
  uploadWorkOrderPhotosV1,
} from '@/services/bommsV1Service';
import { warmUpOfflineMasterCache } from './offlineMasterCache';
import { deleteOfflinePhotoFile, offlinePhotoExists } from './offlinePhotoStore';
import {
  clearAccountOfflineData,
  getMasterCacheUpdatedAt,
  getOfflineQueueSummary,
  listOfflineChecklists,
  listOfflineFindings,
  listOfflinePhotos,
  normalizeOwnerUserId,
  purgeOtherAccountsMasterCache,
  saveOfflineChecklist,
  saveOfflineFinding,
  saveOfflinePhoto,
} from './offlineStorage';
import { runOfflineSyncCycle } from './offlineSyncCore';
import type { OfflineQueueSummary, OfflineSyncResult } from './offlineTypes';

const EMPTY_SUMMARY: OfflineQueueSummary = {
  draftCount: 0,
  queuedCount: 0,
  syncingCount: 0,
  errorCount: 0,
  conflictCount: 0,
  syncedCount: 0,
  pendingTotal: 0,
};

interface OfflineSyncContextValue {
  activeUserId: string;
  isOnline: boolean;
  isSyncing: boolean;
  authExpired: boolean;
  queueSummary: OfflineQueueSummary;
  lastSyncedAt: string | null;
  lastMasterCacheAt: string | null;
  lastSyncResult: OfflineSyncResult | null;
  refreshQueueSummary: () => Promise<OfflineQueueSummary>;
  refreshMasterCache: () => Promise<boolean>;
  syncNow: (options?: { silent?: boolean }) => Promise<OfflineSyncResult>;
  onUserLoggedIn: (userId: string) => Promise<void>;
  onUserLoggedOut: (options?: { purgeUnsynced?: boolean }) => Promise<void>;
}

const OfflineSyncContext = createContext<OfflineSyncContextValue>({
  activeUserId: '',
  isOnline: true,
  isSyncing: false,
  authExpired: false,
  queueSummary: EMPTY_SUMMARY,
  lastSyncedAt: null,
  lastMasterCacheAt: null,
  lastSyncResult: null,
  refreshQueueSummary: async () => EMPTY_SUMMARY,
  refreshMasterCache: async () => false,
  syncNow: async () => ({
    online: true,
    authExpired: false,
    syncedChecklists: 0,
    syncedFindings: 0,
    failedCount: 0,
    conflictCount: 0,
    errors: [],
  }),
  onUserLoggedIn: async () => {},
  onUserLoggedOut: async () => {},
});

function isNetworkStateOnline(state: Network.NetworkState): boolean {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const [activeUserId, setActiveUserId] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [authExpired, setAuthExpired] = useState<boolean>(false);
  const [queueSummary, setQueueSummary] = useState<OfflineQueueSummary>(EMPTY_SUMMARY);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastMasterCacheAt, setLastMasterCacheAt] = useState<string | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<OfflineSyncResult | null>(null);

  const syncLockRef = useRef<boolean>(false);
  const activeUserRef = useRef<string>('');
  const prevOnlineRef = useRef<boolean>(true);

  const resolveCurrentUser = useCallback(async (): Promise<string> => {
    const [storedUser, token] = await Promise.all([
      SecureStore.getItemAsync('user_id'),
      SecureStore.getItemAsync('user_token'),
    ]);
    const owner = token ? normalizeOwnerUserId(storedUser) : '';
    activeUserRef.current = owner;
    setActiveUserId(owner);
    return owner;
  }, []);

  const refreshQueueSummary = useCallback(async (): Promise<OfflineQueueSummary> => {
    const owner = activeUserRef.current || (await resolveCurrentUser());
    if (!owner) {
      setQueueSummary(EMPTY_SUMMARY);
      return EMPTY_SUMMARY;
    }
    const [summary, cacheAt] = await Promise.all([
      getOfflineQueueSummary(owner),
      getMasterCacheUpdatedAt(owner),
    ]);
    setQueueSummary(summary);
    setLastMasterCacheAt(cacheAt);
    return summary;
  }, [resolveCurrentUser]);

  const refreshMasterCache = useCallback(async (): Promise<boolean> => {
    const owner = activeUserRef.current || (await resolveCurrentUser());
    if (!owner) return false;
    const res = await warmUpOfflineMasterCache(owner);
    if (res.updatedAt) {
      setLastMasterCacheAt(res.updatedAt);
    }
    return res.ok;
  }, [resolveCurrentUser]);

  const syncNow = useCallback(async (): Promise<OfflineSyncResult> => {
    const emptyRes: OfflineSyncResult = {
      online: isOnline,
      authExpired: false,
      syncedChecklists: 0,
      syncedFindings: 0,
      failedCount: 0,
      conflictCount: 0,
      errors: [],
    };

    if (syncLockRef.current) {
      return emptyRes;
    }

    const owner = activeUserRef.current || (await resolveCurrentUser());
    if (!owner) {
      return emptyRes;
    }

    const token = await SecureStore.getItemAsync('user_token');
    if (!token) {
      return emptyRes;
    }

    syncLockRef.current = true;
    setIsSyncing(true);
    try {
      const result = await runOfflineSyncCycle({
        activeUserId: owner,
        fetchMe: fetchMeV1,
        listQueuedFindings: (u) => listOfflineFindings(u, ['QUEUED', 'SYNCING']),
        saveFinding: saveOfflineFinding,
        listQueuedChecklists: (u) => listOfflineChecklists(u, ['QUEUED', 'SYNCING']),
        saveChecklist: saveOfflineChecklist,
        listPhotos: listOfflinePhotos,
        savePhoto: saveOfflinePhoto,
        photoExists: offlinePhotoExists,
        deletePhotoFile: deleteOfflinePhotoFile,
        createWorkOrder: createWorkOrderV1,
        uploadWorkOrderPhotos: uploadWorkOrderPhotosV1,
        startChecklistRun,
        uploadChecklistRunPhotos,
        submitChecklistRun,
        isNetworkError: isOfflineNetworkError,
        getErrorStatus: (err) => {
          if (err instanceof BommsV1Error) return err.status;
          if (err && typeof err === 'object' && 'status' in err) {
            const s = Number((err as { status?: unknown }).status);
            return Number.isFinite(s) ? s : null;
          }
          return null;
        },
        getErrorMessage: (err) =>
          err instanceof Error ? err.message : String(err ?? 'Kesalahan sinkronisasi'),
      });

      setLastSyncResult(result);
      setIsOnline(result.online);
      setAuthExpired(result.authExpired);

      if (result.online && !result.authExpired) {
        if (result.syncedChecklists > 0 || result.syncedFindings > 0) {
          setLastSyncedAt(new Date().toISOString());
          // Refresh cached runs/master data after successful sync
          warmUpOfflineMasterCache(owner)
            .then((r) => {
              if (r.updatedAt) setLastMasterCacheAt(r.updatedAt);
            })
            .catch(() => {});
        }
      }

      await refreshQueueSummary();
      return result;
    } finally {
      syncLockRef.current = false;
      setIsSyncing(false);
    }
  }, [isOnline, refreshQueueSummary, resolveCurrentUser]);

  const onUserLoggedIn = useCallback(
    async (userId: string) => {
      const owner = normalizeOwnerUserId(userId);
      activeUserRef.current = owner;
      setActiveUserId(owner);
      setAuthExpired(false);

      // Strict privacy: wipe any master cache left behind by another account
      await purgeOtherAccountsMasterCache(owner);
      await refreshQueueSummary();

      // Warm up master cache and drain any queued items for this account
      warmUpOfflineMasterCache(owner)
        .then((res) => {
          if (res.updatedAt) setLastMasterCacheAt(res.updatedAt);
        })
        .catch(() => {});

      const summary = await getOfflineQueueSummary(owner);
      if (summary.queuedCount > 0 || summary.syncingCount > 0) {
        syncNow().catch(() => {});
      }
    },
    [refreshQueueSummary, syncNow],
  );

  const onUserLoggedOut = useCallback(
    async (options: { purgeUnsynced?: boolean } = {}) => {
      const owner = activeUserRef.current || normalizeOwnerUserId(await SecureStore.getItemAsync('user_id'));
      if (owner) {
        await clearAccountOfflineData(owner, { purgeUnsynced: options.purgeUnsynced });
      }
      activeUserRef.current = '';
      setActiveUserId('');
      setQueueSummary(EMPTY_SUMMARY);
      setLastMasterCacheAt(null);
      setLastSyncedAt(null);
      setLastSyncResult(null);
      setAuthExpired(false);
    },
    [],
  );

  // Initial hydrate + network listener + app foreground auto-sync
  useEffect(() => {
    let mounted = true;

    (async () => {
      const [netState, owner] = await Promise.all([
        Network.getNetworkStateAsync().catch(() => ({ isConnected: true, isInternetReachable: true })),
        resolveCurrentUser(),
      ]);
      if (!mounted) return;
      const onlineNow = isNetworkStateOnline(netState);
      prevOnlineRef.current = onlineNow;
      setIsOnline(onlineNow);

      if (owner) {
        await purgeOtherAccountsMasterCache(owner);
        const summary = await refreshQueueSummary();
        if (onlineNow) {
          warmUpOfflineMasterCache(owner)
            .then((r) => {
              if (mounted && r.updatedAt) setLastMasterCacheAt(r.updatedAt);
            })
            .catch(() => {});
          if (summary.queuedCount > 0 || summary.syncingCount > 0) {
            syncNow().catch(() => {});
          }
        }
      }
    })();

    const netSub = Network.addNetworkStateListener((state) => {
      const onlineNow = isNetworkStateOnline(state);
      const wasOffline = !prevOnlineRef.current;
      prevOnlineRef.current = onlineNow;
      setIsOnline(onlineNow);

      if (onlineNow && wasOffline && activeUserRef.current) {
        syncNow().catch(() => {});
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active' && activeUserRef.current) {
        Network.getNetworkStateAsync()
          .then((net) => {
            const onlineNow = isNetworkStateOnline(net);
            prevOnlineRef.current = onlineNow;
            setIsOnline(onlineNow);
            if (onlineNow) {
              getOfflineQueueSummary(activeUserRef.current).then((summary) => {
                setQueueSummary(summary);
                if (summary.queuedCount > 0 || summary.syncingCount > 0) {
                  syncNow().catch(() => {});
                }
              });
            }
          })
          .catch(() => {});
      }
    });

    return () => {
      mounted = false;
      netSub.remove();
      appStateSub.remove();
    };
  }, [refreshQueueSummary, resolveCurrentUser, syncNow]);

  const value = useMemo<OfflineSyncContextValue>(
    () => ({
      activeUserId,
      isOnline,
      isSyncing,
      authExpired,
      queueSummary,
      lastSyncedAt,
      lastMasterCacheAt,
      lastSyncResult,
      refreshQueueSummary,
      refreshMasterCache,
      syncNow,
      onUserLoggedIn,
      onUserLoggedOut,
    }),
    [
      activeUserId,
      isOnline,
      isSyncing,
      authExpired,
      queueSummary,
      lastSyncedAt,
      lastMasterCacheAt,
      lastSyncResult,
      refreshQueueSummary,
      refreshMasterCache,
      syncNow,
      onUserLoggedIn,
      onUserLoggedOut,
    ],
  );

  return <OfflineSyncContext.Provider value={value}>{children}</OfflineSyncContext.Provider>;
}

export function useOfflineSync(): OfflineSyncContextValue {
  return useContext(OfflineSyncContext);
}

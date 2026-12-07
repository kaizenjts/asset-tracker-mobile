import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hasAnyPermission,
  hasPermission,
  normalizePermissions,
  Permission,
} from '@/constants/permissions';
import { fetchCurrentUserInfo } from '@/services/escalationService';

interface PermissionsContextValue {
  permissions: Permission[];
  isAdmin: boolean;
  isLoading: boolean;
  can: (permission: Permission) => boolean;
  canAny: (permissions: readonly Permission[]) => boolean;
  refreshPermissions: () => Promise<Permission[]>;
  setPermissionsImmediate: (nextPermissions: Permission[], nextIsAdmin?: boolean) => void;
  clearPermissions: () => void;
}

const PermissionsContext = createContext<PermissionsContextValue | null>(null);

export function PermissionsProvider({ children }: { children: React.ReactNode }) {
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const loadCachedPermissions = useCallback(async () => {
    try {
      const [cachedPermsRaw, cachedRole] = await Promise.all([
        SecureStore.getItemAsync('user_permissions'),
        SecureStore.getItemAsync('user_role'),
      ]);
      const role = (cachedRole || '').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
      setIsAdmin(role === 'ADMIN');

      if (cachedPermsRaw) {
        const parsed = JSON.parse(cachedPermsRaw);
        const normalized = normalizePermissions(parsed);
        setPermissions(normalized);
        return normalized;
      }

      if (cachedRole) {
        const fallback = [...DEFAULT_ROLE_PERMISSIONS[role]];
        setPermissions(fallback);
        return fallback;
      }
    } catch {
      // Ignore cache parse errors; refreshPermissions will re-fetch
    }
    return [];
  }, []);

  const refreshPermissions = useCallback(async (): Promise<Permission[]> => {
    try {
      const me = await fetchCurrentUserInfo();
      if (me) {
        setIsAdmin(me.isAdmin);
        setPermissions(me.permissions);
        return me.permissions;
      }
    } catch {
      // Fall back to existing state
    } finally {
      setIsLoading(false);
    }
    return [];
  }, []);

  const setPermissionsImmediate = useCallback(
    (nextPermissions: Permission[], nextIsAdmin?: boolean) => {
      setPermissions(nextPermissions);
      if (typeof nextIsAdmin === 'boolean') {
        setIsAdmin(nextIsAdmin);
      }
      setIsLoading(false);
    },
    [],
  );

  const clearPermissions = useCallback(() => {
    setPermissions([]);
    setIsAdmin(false);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadCachedPermissions();
      if (!active) return;
      await refreshPermissions();
    })();
    return () => {
      active = false;
    };
  }, [loadCachedPermissions, refreshPermissions]);

  const can = useCallback(
    (permission: Permission) => hasPermission(permissions, permission),
    [permissions],
  );

  const canAny = useCallback(
    (required: readonly Permission[]) => hasAnyPermission(permissions, required),
    [permissions],
  );

  const value = useMemo<PermissionsContextValue>(
    () => ({
      permissions,
      isAdmin,
      isLoading,
      can,
      canAny,
      refreshPermissions,
      setPermissionsImmediate,
      clearPermissions,
    }),
    [
      permissions,
      isAdmin,
      isLoading,
      can,
      canAny,
      refreshPermissions,
      setPermissionsImmediate,
      clearPermissions,
    ],
  );

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): PermissionsContextValue {
  const ctx = useContext(PermissionsContext);
  if (!ctx) {
    throw new Error('usePermissions must be used within PermissionsProvider');
  }
  return ctx;
}

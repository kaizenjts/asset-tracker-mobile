export const PERMISSIONS = {
  // Stock Opname
  STOCK_OPNAME_VIEW: 'stock_opname.view',
  STOCK_OPNAME_CREATE: 'stock_opname.create',
  STOCK_OPNAME_ASSIGN: 'stock_opname.assign',
  STOCK_OPNAME_COUNT: 'stock_opname.count',
  STOCK_OPNAME_SUBMIT: 'stock_opname.submit',
  STOCK_OPNAME_VERIFY: 'stock_opname.verify',
  STOCK_OPNAME_APPROVE: 'stock_opname.approve',
  STOCK_OPNAME_POST: 'stock_opname.post',

  // Maintenance & Logbook
  MAINTENANCE_VIEW: 'maintenance.view',
  MAINTENANCE_CREATE: 'maintenance.create',
  MAINTENANCE_EXECUTE: 'maintenance.execute',
  MAINTENANCE_HOLD: 'maintenance.hold',
  MAINTENANCE_VERIFY: 'maintenance.verify',
  MAINTENANCE_APPROVE: 'maintenance.approve',
  MAINTENANCE_CLOSE: 'maintenance.close',
  MAINTENANCE_REOPEN: 'maintenance.reopen',
  MAINTENANCE_SCHEDULE_MANAGE: 'maintenance.schedule.manage',
  MAINTENANCE_ESCALATION_MANAGE: 'maintenance.escalation.manage',

  // User Permission Management
  USER_PERMISSION_MANAGE: 'user_permission.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export const DEFAULT_ROLE_PERMISSIONS: Record<'ADMIN' | 'USER', readonly Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  USER: [
    PERMISSIONS.MAINTENANCE_VIEW,
    PERMISSIONS.MAINTENANCE_CREATE,
    PERMISSIONS.MAINTENANCE_EXECUTE,
    PERMISSIONS.MAINTENANCE_HOLD,
  ],
};

export function normalizePermissions(values: unknown): Permission[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<Permission>();
  for (const raw of values) {
    const clean = String(raw ?? '').trim().toLowerCase();
    if (VALID_PERMISSION_SET.has(clean)) {
      seen.add(clean as Permission);
    }
  }
  return Array.from(seen);
}

export function hasPermission(
  granted: readonly string[],
  permission: Permission,
): boolean {
  return granted.includes(permission);
}

export function hasAnyPermission(
  granted: readonly string[],
  permissions: readonly Permission[],
): boolean {
  return permissions.some((p) => granted.includes(p));
}

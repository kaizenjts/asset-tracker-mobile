import * as SQLite from 'expo-sqlite';
import { deleteOfflinePhotoFile, purgeAccountPhotoDir } from './offlinePhotoStore';
import type {
  OfflineChecklistDraftItem,
  OfflineChecklistRecord,
  OfflineFindingRecord,
  OfflinePhotoParentType,
  OfflinePhotoRecord,
  OfflinePhotoState,
  OfflineQueueState,
  OfflineQueueSummary,
} from './offlineTypes';

const DB_NAME = 'bomms_offline_v1.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function normalizeOwnerUserId(userId: string | null | undefined): string {
  return String(userId ?? '').trim().toLowerCase();
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS master_cache (
          owner_user_id TEXT NOT NULL,
          cache_key TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (owner_user_id, cache_key)
        );

        CREATE TABLE IF NOT EXISTS offline_checklists (
          local_id TEXT PRIMARY KEY,
          owner_user_id TEXT NOT NULL,
          server_run_id INTEGER,
          server_run_code TEXT,
          client_request_id TEXT NOT NULL,
          client_submit_id TEXT NOT NULL,
          schedule_id INTEGER,
          template_id INTEGER NOT NULL,
          template_name TEXT NOT NULL,
          department TEXT NOT NULL,
          building_id INTEGER NOT NULL,
          building_name TEXT NOT NULL,
          location_id INTEGER,
          location_full_path TEXT NOT NULL,
          asset_id TEXT,
          asset_name TEXT NOT NULL,
          scheduled_date TEXT NOT NULL,
          due_at TEXT NOT NULL,
          require_qr_scan TEXT NOT NULL,
          auto_verify_on_pass TEXT NOT NULL,
          auto_create_finding TEXT NOT NULL,
          scanned_qr TEXT,
          qr_verified TEXT NOT NULL,
          qr_override_reason TEXT,
          template_snapshot_json TEXT,
          base_run_snapshot_json TEXT,
          items_json TEXT NOT NULL,
          spawned_findings_json TEXT,
          state TEXT NOT NULL,
          last_error TEXT,
          http_status INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_offline_checklists_owner
          ON offline_checklists(owner_user_id, state, updated_at DESC);

        CREATE TABLE IF NOT EXISTS offline_findings (
          local_id TEXT PRIMARY KEY,
          owner_user_id TEXT NOT NULL,
          server_row_id INTEGER,
          server_ticket_no TEXT,
          client_request_id TEXT NOT NULL,
          building_id INTEGER NOT NULL,
          building_name TEXT NOT NULL,
          location_id INTEGER,
          asset_id TEXT,
          target_label TEXT NOT NULL,
          department TEXT NOT NULL,
          issue_category TEXT NOT NULL,
          priority TEXT NOT NULL,
          title TEXT,
          description TEXT NOT NULL,
          state TEXT NOT NULL,
          last_error TEXT,
          http_status INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_offline_findings_owner
          ON offline_findings(owner_user_id, state, updated_at DESC);

        CREATE TABLE IF NOT EXISTS offline_photos (
          client_photo_id TEXT PRIMARY KEY,
          owner_user_id TEXT NOT NULL,
          parent_type TEXT NOT NULL,
          parent_local_id TEXT NOT NULL,
          template_item_id INTEGER,
          run_item_id INTEGER,
          phase TEXT NOT NULL,
          local_uri TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          uploaded_photo_id INTEGER,
          state TEXT NOT NULL,
          last_error TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_offline_photos_parent
          ON offline_photos(owner_user_id, parent_type, parent_local_id);
      `);
      return db;
    })();
  }
  return dbPromise;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapChecklistRow(row: Record<string, any>): OfflineChecklistRecord {
  return {
    localId: String(row.local_id),
    ownerUserId: String(row.owner_user_id),
    serverRunId: row.server_run_id !== null && row.server_run_id !== undefined ? Number(row.server_run_id) : null,
    serverRunCode: row.server_run_code ? String(row.server_run_code) : null,
    clientRequestId: String(row.client_request_id),
    clientSubmitId: String(row.client_submit_id),
    scheduleId: row.schedule_id !== null && row.schedule_id !== undefined ? Number(row.schedule_id) : null,
    templateId: Number(row.template_id),
    templateName: String(row.template_name || 'Checklist'),
    department: String(row.department || 'GENERAL'),
    buildingId: Number(row.building_id),
    buildingName: String(row.building_name || ''),
    locationId: row.location_id !== null && row.location_id !== undefined ? Number(row.location_id) : null,
    locationFullPath: String(row.location_full_path || ''),
    assetId: row.asset_id ? String(row.asset_id) : null,
    assetName: String(row.asset_name || ''),
    scheduledDate: String(row.scheduled_date || ''),
    dueAt: String(row.due_at || ''),
    requireQrScan: row.require_qr_scan === 'N' ? 'N' : 'Y',
    autoVerifyOnPass: row.auto_verify_on_pass === 'N' ? 'N' : 'Y',
    autoCreateFinding: row.auto_create_finding === 'N' ? 'N' : 'Y',
    scannedQr: row.scanned_qr ? String(row.scanned_qr) : null,
    qrVerified: row.qr_verified === 'Y' ? 'Y' : 'N',
    qrOverrideReason: row.qr_override_reason ? String(row.qr_override_reason) : null,
    templateSnapshot: safeJsonParse(row.template_snapshot_json, null),
    baseRunSnapshot: safeJsonParse(row.base_run_snapshot_json, null),
    items: safeJsonParse<OfflineChecklistDraftItem[]>(row.items_json, []),
    spawnedFindings: safeJsonParse(row.spawned_findings_json, []),
    state: (row.state || 'DRAFT') as OfflineQueueState,
    lastError: row.last_error ? String(row.last_error) : null,
    httpStatus: row.http_status !== null && row.http_status !== undefined ? Number(row.http_status) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapFindingRow(row: Record<string, any>): OfflineFindingRecord {
  return {
    localId: String(row.local_id),
    ownerUserId: String(row.owner_user_id),
    serverRowId: row.server_row_id !== null && row.server_row_id !== undefined ? Number(row.server_row_id) : null,
    serverTicketNo: row.server_ticket_no ? String(row.server_ticket_no) : null,
    clientRequestId: String(row.client_request_id),
    buildingId: Number(row.building_id),
    buildingName: String(row.building_name || ''),
    locationId: row.location_id !== null && row.location_id !== undefined ? Number(row.location_id) : null,
    assetId: row.asset_id ? String(row.asset_id) : null,
    targetLabel: String(row.target_label || ''),
    department: String(row.department || 'ENGINEERING') as OfflineFindingRecord['department'],
    issueCategory: String(row.issue_category || 'OTHER') as OfflineFindingRecord['issueCategory'],
    priority: String(row.priority || 'MEDIUM') as OfflineFindingRecord['priority'],
    title: row.title ? String(row.title) : null,
    description: String(row.description || ''),
    state: (row.state || 'QUEUED') as OfflineFindingRecord['state'],
    lastError: row.last_error ? String(row.last_error) : null,
    httpStatus: row.http_status !== null && row.http_status !== undefined ? Number(row.http_status) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapPhotoRow(row: Record<string, any>): OfflinePhotoRecord {
  return {
    clientPhotoId: String(row.client_photo_id),
    ownerUserId: String(row.owner_user_id),
    parentType: (row.parent_type === 'FINDING' ? 'FINDING' : 'CHECKLIST') as OfflinePhotoParentType,
    parentLocalId: String(row.parent_local_id),
    templateItemId:
      row.template_item_id !== null && row.template_item_id !== undefined
        ? Number(row.template_item_id)
        : null,
    runItemId:
      row.run_item_id !== null && row.run_item_id !== undefined ? Number(row.run_item_id) : null,
    phase: (row.phase || 'CHECKLIST') as OfflinePhotoRecord['phase'],
    localUri: String(row.local_uri),
    fileName: String(row.file_name || 'photo.jpg'),
    mimeType: String(row.mime_type || 'image/jpeg'),
    uploadedPhotoId:
      row.uploaded_photo_id !== null && row.uploaded_photo_id !== undefined
        ? Number(row.uploaded_photo_id)
        : null,
    state: (row.state || 'PENDING') as OfflinePhotoState,
    lastError: row.last_error ? String(row.last_error) : null,
    createdAt: String(row.created_at || ''),
  };
}

// ============================================================================
// Master Cache (per-account isolated)
// ============================================================================

export async function putMasterCache<T>(
  ownerUserId: string,
  cacheKey: string,
  payload: T,
): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT OR REPLACE INTO master_cache (owner_user_id, cache_key, payload_json, updated_at)
     VALUES (?, ?, ?, ?)`,
    owner,
    cacheKey,
    JSON.stringify(payload),
    now,
  );
}

export async function getMasterCache<T>(
  ownerUserId: string,
  cacheKey: string,
): Promise<{ payload: T; updatedAt: string } | null> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<{ payload_json: string; updated_at: string }>(
    `SELECT payload_json, updated_at FROM master_cache WHERE owner_user_id = ? AND cache_key = ?`,
    owner,
    cacheKey,
  );
  if (!row) return null;
  const parsed = safeJsonParse<T | null>(row.payload_json, null);
  if (parsed === null) return null;
  return { payload: parsed, updatedAt: row.updated_at };
}

export async function getMasterCacheUpdatedAt(ownerUserId: string): Promise<string | null> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<{ updated_at: string | null }>(
    `SELECT MAX(updated_at) AS updated_at FROM master_cache WHERE owner_user_id = ?`,
    owner,
  );
  return row?.updated_at ?? null;
}

// ============================================================================
// Offline Checklists
// ============================================================================

export async function saveOfflineChecklist(record: OfflineChecklistRecord): Promise<void> {
  const owner = normalizeOwnerUserId(record.ownerUserId);
  if (!owner) throw new Error('ownerUserId wajib diisi untuk penyimpanan offline.');
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_checklists (
      local_id, owner_user_id, server_run_id, server_run_code,
      client_request_id, client_submit_id, schedule_id, template_id,
      template_name, department, building_id, building_name,
      location_id, location_full_path, asset_id, asset_name,
      scheduled_date, due_at, require_qr_scan, auto_verify_on_pass,
      auto_create_finding, scanned_qr, qr_verified, qr_override_reason,
      template_snapshot_json, base_run_snapshot_json, items_json, spawned_findings_json,
      state, last_error, http_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.localId,
    owner,
    record.serverRunId,
    record.serverRunCode,
    record.clientRequestId,
    record.clientSubmitId,
    record.scheduleId,
    record.templateId,
    record.templateName,
    record.department,
    record.buildingId,
    record.buildingName,
    record.locationId,
    record.locationFullPath,
    record.assetId,
    record.assetName,
    record.scheduledDate,
    record.dueAt,
    record.requireQrScan,
    record.autoVerifyOnPass,
    record.autoCreateFinding,
    record.scannedQr,
    record.qrVerified,
    record.qrOverrideReason,
    record.templateSnapshot ? JSON.stringify(record.templateSnapshot) : null,
    record.baseRunSnapshot ? JSON.stringify(record.baseRunSnapshot) : null,
    JSON.stringify(record.items),
    JSON.stringify(record.spawnedFindings ?? []),
    record.state,
    record.lastError,
    record.httpStatus,
    record.createdAt,
    record.updatedAt,
  );
}

export async function getOfflineChecklist(
  ownerUserId: string,
  localId: string,
): Promise<OfflineChecklistRecord | null> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<Record<string, any>>(
    `SELECT * FROM offline_checklists WHERE owner_user_id = ? AND local_id = ?`,
    owner,
    localId,
  );
  return row ? mapChecklistRow(row) : null;
}

export async function getOfflineChecklistByServerRunId(
  ownerUserId: string,
  serverRunId: number,
): Promise<OfflineChecklistRecord | null> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<Record<string, any>>(
    `SELECT * FROM offline_checklists
     WHERE owner_user_id = ? AND server_run_id = ?
     ORDER BY updated_at DESC LIMIT 1`,
    owner,
    serverRunId,
  );
  return row ? mapChecklistRow(row) : null;
}

export async function listOfflineChecklists(
  ownerUserId: string,
  states?: OfflineQueueState[],
): Promise<OfflineChecklistRecord[]> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return [];
  const db = await getDb();
  if (states && states.length > 0) {
    const placeholders = states.map(() => '?').join(', ');
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM offline_checklists
       WHERE owner_user_id = ? AND state IN (${placeholders})
       ORDER BY updated_at DESC`,
      owner,
      ...states,
    );
    return rows.map(mapChecklistRow);
  }
  const rows = await db.getAllAsync<Record<string, any>>(
    `SELECT * FROM offline_checklists
     WHERE owner_user_id = ?
     ORDER BY updated_at DESC`,
    owner,
  );
  return rows.map(mapChecklistRow);
}

export async function deleteOfflineChecklist(
  ownerUserId: string,
  localId: string,
): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();
  const photos = await listOfflinePhotos(owner, 'CHECKLIST', localId);
  for (const photo of photos) {
    deleteOfflinePhotoFile(photo.localUri);
  }
  await db.runAsync(
    `DELETE FROM offline_photos WHERE owner_user_id = ? AND parent_type = 'CHECKLIST' AND parent_local_id = ?`,
    owner,
    localId,
  );
  await db.runAsync(
    `DELETE FROM offline_checklists WHERE owner_user_id = ? AND local_id = ?`,
    owner,
    localId,
  );
}

// ============================================================================
// Offline Findings
// ============================================================================

export async function saveOfflineFinding(record: OfflineFindingRecord): Promise<void> {
  const owner = normalizeOwnerUserId(record.ownerUserId);
  if (!owner) throw new Error('ownerUserId wajib diisi untuk penyimpanan offline.');
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_findings (
      local_id, owner_user_id, server_row_id, server_ticket_no,
      client_request_id, building_id, building_name, location_id,
      asset_id, target_label, department, issue_category, priority,
      title, description, state, last_error, http_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.localId,
    owner,
    record.serverRowId,
    record.serverTicketNo,
    record.clientRequestId,
    record.buildingId,
    record.buildingName,
    record.locationId,
    record.assetId,
    record.targetLabel,
    record.department,
    record.issueCategory,
    record.priority,
    record.title,
    record.description,
    record.state,
    record.lastError,
    record.httpStatus,
    record.createdAt,
    record.updatedAt,
  );
}

export async function listOfflineFindings(
  ownerUserId: string,
  states?: Array<OfflineFindingRecord['state']>,
): Promise<OfflineFindingRecord[]> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return [];
  const db = await getDb();
  if (states && states.length > 0) {
    const placeholders = states.map(() => '?').join(', ');
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM offline_findings
       WHERE owner_user_id = ? AND state IN (${placeholders})
       ORDER BY updated_at DESC`,
      owner,
      ...states,
    );
    return rows.map(mapFindingRow);
  }
  const rows = await db.getAllAsync<Record<string, any>>(
    `SELECT * FROM offline_findings
     WHERE owner_user_id = ?
     ORDER BY updated_at DESC`,
    owner,
  );
  return rows.map(mapFindingRow);
}

export async function deleteOfflineFinding(
  ownerUserId: string,
  localId: string,
): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();
  const photos = await listOfflinePhotos(owner, 'FINDING', localId);
  for (const photo of photos) {
    deleteOfflinePhotoFile(photo.localUri);
  }
  await db.runAsync(
    `DELETE FROM offline_photos WHERE owner_user_id = ? AND parent_type = 'FINDING' AND parent_local_id = ?`,
    owner,
    localId,
  );
  await db.runAsync(
    `DELETE FROM offline_findings WHERE owner_user_id = ? AND local_id = ?`,
    owner,
    localId,
  );
}

// ============================================================================
// Offline Photos
// ============================================================================

export async function saveOfflinePhoto(record: OfflinePhotoRecord): Promise<void> {
  const owner = normalizeOwnerUserId(record.ownerUserId);
  if (!owner) return;
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_photos (
      client_photo_id, owner_user_id, parent_type, parent_local_id,
      template_item_id, run_item_id, phase, local_uri, file_name,
      mime_type, uploaded_photo_id, state, last_error, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    record.clientPhotoId,
    owner,
    record.parentType,
    record.parentLocalId,
    record.templateItemId,
    record.runItemId,
    record.phase,
    record.localUri,
    record.fileName,
    record.mimeType,
    record.uploadedPhotoId,
    record.state,
    record.lastError,
    record.createdAt,
  );
}

export async function listOfflinePhotos(
  ownerUserId: string,
  parentType: OfflinePhotoParentType,
  parentLocalId: string,
): Promise<OfflinePhotoRecord[]> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<Record<string, any>>(
    `SELECT * FROM offline_photos
     WHERE owner_user_id = ? AND parent_type = ? AND parent_local_id = ?
     ORDER BY created_at ASC`,
    owner,
    parentType,
    parentLocalId,
  );
  return rows.map(mapPhotoRow);
}

export async function listAllOfflinePhotosForOwner(
  ownerUserId: string,
): Promise<OfflinePhotoRecord[]> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<Record<string, any>>(
    `SELECT * FROM offline_photos WHERE owner_user_id = ? ORDER BY created_at ASC`,
    owner,
  );
  return rows.map(mapPhotoRow);
}

export async function deleteOfflinePhotoRecord(
  ownerUserId: string,
  clientPhotoId: string,
): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();
  const row = await db.getFirstAsync<{ local_uri: string }>(
    `SELECT local_uri FROM offline_photos WHERE owner_user_id = ? AND client_photo_id = ?`,
    owner,
    clientPhotoId,
  );
  if (row?.local_uri) {
    deleteOfflinePhotoFile(row.local_uri);
  }
  await db.runAsync(
    `DELETE FROM offline_photos WHERE owner_user_id = ? AND client_photo_id = ?`,
    owner,
    clientPhotoId,
  );
}

// ============================================================================
// Queue Summary & Account Isolation / Privacy Cleanup
// ============================================================================

export async function getOfflineQueueSummary(ownerUserId: string): Promise<OfflineQueueSummary> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) {
    return {
      draftCount: 0,
      queuedCount: 0,
      syncingCount: 0,
      errorCount: 0,
      conflictCount: 0,
      syncedCount: 0,
      pendingTotal: 0,
    };
  }
  const [checklists, findings] = await Promise.all([
    listOfflineChecklists(owner),
    listOfflineFindings(owner),
  ]);

  let draftCount = 0;
  let queuedCount = 0;
  let syncingCount = 0;
  let errorCount = 0;
  let conflictCount = 0;
  let syncedCount = 0;

  for (const item of [...checklists, ...findings]) {
    switch (item.state) {
      case 'DRAFT':
        draftCount += 1;
        break;
      case 'QUEUED':
        queuedCount += 1;
        break;
      case 'SYNCING':
        syncingCount += 1;
        break;
      case 'ERROR':
        errorCount += 1;
        break;
      case 'CONFLICT':
        conflictCount += 1;
        break;
      case 'SYNCED':
        syncedCount += 1;
        break;
    }
  }

  return {
    draftCount,
    queuedCount,
    syncingCount,
    errorCount,
    conflictCount,
    syncedCount,
    pendingTotal: draftCount + queuedCount + syncingCount + errorCount + conflictCount,
  };
}

/**
 * Purges stale master cache for other accounts so another user logging in on the same device
 * never accesses prior account's buildings, locations, templates, or schedules.
 */
export async function purgeOtherAccountsMasterCache(activeOwnerUserId: string): Promise<void> {
  const owner = normalizeOwnerUserId(activeOwnerUserId);
  const db = await getDb();
  if (!owner) {
    await db.runAsync(`DELETE FROM master_cache`);
    return;
  }
  await db.runAsync(`DELETE FROM master_cache WHERE owner_user_id <> ?`, owner);
}

/**
 * Clears an account's cached data on logout.
 * - Always clears master_cache and already-SYNCED items.
 * - When purgeUnsynced is true, also deletes all local drafts, queued items, and local photo files.
 */
export async function clearAccountOfflineData(
  ownerUserId: string,
  options: { purgeUnsynced?: boolean } = {},
): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();

  await db.runAsync(`DELETE FROM master_cache WHERE owner_user_id = ?`, owner);

  if (options.purgeUnsynced) {
    const photos = await listAllOfflinePhotosForOwner(owner);
    for (const p of photos) {
      deleteOfflinePhotoFile(p.localUri);
    }
    purgeAccountPhotoDir(owner);
    await db.runAsync(`DELETE FROM offline_photos WHERE owner_user_id = ?`, owner);
    await db.runAsync(`DELETE FROM offline_checklists WHERE owner_user_id = ?`, owner);
    await db.runAsync(`DELETE FROM offline_findings WHERE owner_user_id = ?`, owner);
  } else {
    // Still clean up already-synced history so synced snapshots don't linger
    await db.runAsync(
      `DELETE FROM offline_checklists WHERE owner_user_id = ? AND state = 'SYNCED'`,
      owner,
    );
    await db.runAsync(
      `DELETE FROM offline_findings WHERE owner_user_id = ? AND state = 'SYNCED'`,
      owner,
    );
  }
}

export async function clearSyncedQueueItems(ownerUserId: string): Promise<void> {
  const owner = normalizeOwnerUserId(ownerUserId);
  if (!owner) return;
  const db = await getDb();
  await db.runAsync(
    `DELETE FROM offline_checklists WHERE owner_user_id = ? AND state = 'SYNCED'`,
    owner,
  );
  await db.runAsync(
    `DELETE FROM offline_findings WHERE owner_user_id = ? AND state = 'SYNCED'`,
    owner,
  );
}

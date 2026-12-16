import { PERMISSIONS } from '../../constants/permissions';
import type {
  ChecklistPhotoItem,
  ChecklistRunDetail,
  ChecklistRunItem,
  CreateWorkOrderV1Payload,
  MeV1Response,
  SaveChecklistRunItemInput,
  StartChecklistRunPayload,
  SubmitChecklistRunResponse,
  WorkOrderV1Item,
} from '../bommsV1Service';
import type { LocalPhotoFile, PhotoPhase } from '../logBookService';
import type {
  OfflineChecklistRecord,
  OfflineFindingRecord,
  OfflinePhotoParentType,
  OfflinePhotoRecord,
  OfflineSyncResult,
} from './offlineTypes';

export function canAccessBuildingInScope(
  scope: MeV1Response['propertyScope'],
  buildingId: number,
): boolean {
  if (scope.unrestricted) return true;
  return scope.buildingIds.includes(buildingId);
}

/**
 * Pure mirror of API validateQrStartAccess so offline checklist starts enforce
 * the exact same QR verification and audited override requirements.
 */
export function validateOfflineQrStart(params: {
  requireQrScan: 'Y' | 'N';
  expectedQr: string | null;
  scannedQr?: string | null;
  qrOverrideReason?: string | null;
}): { ok: true; qrVerified: 'Y' | 'N'; qrOverrideReason: string | null } | { ok: false; message: string } {
  const expected = String(params.expectedQr ?? '').trim();
  const scanned = String(params.scannedQr ?? '').trim();
  const overrideReason = String(params.qrOverrideReason ?? '').trim();

  const isMatch =
    expected !== '' && scanned !== '' && scanned.toLowerCase() === expected.toLowerCase();
  if (isMatch) {
    return { ok: true, qrVerified: 'Y', qrOverrideReason: null };
  }

  if (params.requireQrScan !== 'Y') {
    return {
      ok: true,
      qrVerified: 'N',
      qrOverrideReason: overrideReason || null,
    };
  }

  if (overrideReason.length >= 5) {
    return {
      ok: true,
      qrVerified: 'N',
      qrOverrideReason: overrideReason.slice(0, 300),
    };
  }

  if (overrideReason.length > 0) {
    return {
      ok: false,
      message: 'Alasan override QR minimal 5 karakter untuk catatan audit.',
    };
  }

  return {
    ok: false,
    message: scanned
      ? 'Kode QR yang dipindai tidak sesuai dengan lokasi/aset target. Pindai ulang atau gunakan Override QR.'
      : 'Template ini mewajibkan scan QR target atau pengisian alasan Override QR.',
  };
}

/**
 * Builds a ChecklistRunDetail-compatible view model from a local OfflineChecklistRecord
 * and its persisted local photos, supporting both brand-new offline runs and
 * locally-cached server runs edited offline.
 */
export function buildOfflineChecklistDetail(
  record: OfflineChecklistRecord,
  localPhotos: OfflinePhotoRecord[],
): ChecklistRunDetail {
  const baseRun = record.baseRunSnapshot;
  const draftByTemplateItemId = new Map(
    record.items.map((item) => [item.templateItemId, item]),
  );

  let items: ChecklistRunItem[];
  if (baseRun && baseRun.items.length > 0) {
    items = baseRun.items.map((item) => {
      const draft = draftByTemplateItemId.get(item.templateItemId);
      if (!draft) return item;
      return {
        ...item,
        result: draft.result,
        numericValue: draft.numericValue,
        textValue: draft.textValue,
        remark: draft.remark,
      };
    });
  } else {
    const templateItems = record.templateSnapshot?.items ?? [];
    items = templateItems.map((tplItem) => {
      const draft = draftByTemplateItemId.get(tplItem.itemId);
      const syntheticRunItemId = draft?.runItemId ?? -tplItem.itemId;
      return {
        runItemId: syntheticRunItemId,
        runId: record.serverRunId ?? 0,
        templateItemId: tplItem.itemId,
        sortOrder: tplItem.sortOrder,
        label: tplItem.label,
        inputType: tplItem.inputType,
        minValue: tplItem.minValue,
        maxValue: tplItem.maxValue,
        unit: tplItem.unit,
        requirePhotoAlways: tplItem.requirePhotoAlways,
        requirePhotoOnFail: tplItem.requirePhotoOnFail,
        defaultPriority: tplItem.defaultPriority,
        defaultCategory: tplItem.defaultCategory,
        result: draft?.result ?? null,
        numericValue: draft?.numericValue ?? null,
        textValue: draft?.textValue ?? null,
        remark: draft?.remark ?? null,
        linkedLogbookId: null,
        linkedTicketNo: null,
      };
    });
  }

  const runItemIdByTemplateItemId = new Map<number, number>();
  for (const it of items) {
    runItemIdByTemplateItemId.set(it.templateItemId, it.runItemId);
  }

  const mappedLocalPhotos: ChecklistPhotoItem[] = localPhotos.map((p, idx) => ({
    id: p.uploadedPhotoId ?? -(idx + 1),
    runId: record.serverRunId ?? 0,
    runItemId:
      p.runItemId ??
      (p.templateItemId !== null
        ? (runItemIdByTemplateItemId.get(p.templateItemId) ?? -p.templateItemId)
        : null),
    originalFileName: p.fileName,
    mimeType: p.mimeType,
    fileSize: 0,
    uploadedBy: record.ownerUserId,
    uploadedAt: p.createdAt,
    contentUrl: p.localUri,
  }));

  const existingServerPhotos = baseRun?.photos ?? [];
  const serverPhotoIds = new Set(existingServerPhotos.map((p) => p.id));
  const combinedPhotos = [
    ...existingServerPhotos,
    ...mappedLocalPhotos.filter((lp) => lp.id <= 0 || !serverPhotoIds.has(lp.id)),
  ];

  let passCount = 0;
  let failCount = 0;
  for (const item of items) {
    if (item.result === 'PASS') passCount += 1;
    if (item.result === 'FAIL') failCount += 1;
  }

  const runStatus =
    record.state === 'SYNCED'
      ? (baseRun?.status ?? 'SUBMITTED')
      : record.state === 'QUEUED' || record.state === 'SYNCING'
        ? 'IN_PROGRESS'
        : (baseRun?.status ?? 'IN_PROGRESS');

  return {
    runId: record.serverRunId ?? 0,
    runCode: record.serverRunCode ?? `OFFLINE-${record.localId.slice(-6).toUpperCase()}`,
    scheduleId: record.scheduleId,
    templateId: record.templateId,
    templateName: record.templateName,
    department: record.department,
    requireQrScan: record.requireQrScan,
    autoVerifyOnPass: record.autoVerifyOnPass,
    autoCreateFinding: record.autoCreateFinding,
    buildingId: record.buildingId,
    buildingName: record.buildingName,
    assetId: record.assetId,
    assetName: record.assetName,
    locationId: record.locationId,
    locationName: record.locationFullPath,
    locationFullPath: record.locationFullPath,
    scheduledDate: record.scheduledDate,
    dueAt: record.dueAt,
    status: runStatus,
    isLate: baseRun?.isLate ?? 'N',
    qrVerified: record.qrVerified,
    qrOverrideReason: record.qrOverrideReason,
    executedBy: record.ownerUserId,
    startedAt: record.createdAt,
    submittedAt: baseRun?.submittedAt ?? null,
    verifiedBy: baseRun?.verifiedBy ?? null,
    verifiedAt: baseRun?.verifiedAt ?? null,
    verifyNotes: baseRun?.verifyNotes ?? null,
    passCount,
    failCount,
    items,
    photos: combinedPhotos,
  };
}

export interface OfflineSyncHttpError {
  status: number;
  message: string;
  isUnauthorized?: boolean;
}

export interface OfflineSyncEngineDeps {
  activeUserId: string;
  fetchMe: () => Promise<MeV1Response>;
  listQueuedFindings: (ownerUserId: string) => Promise<OfflineFindingRecord[]>;
  saveFinding: (record: OfflineFindingRecord) => Promise<void>;
  listQueuedChecklists: (ownerUserId: string) => Promise<OfflineChecklistRecord[]>;
  saveChecklist: (record: OfflineChecklistRecord) => Promise<void>;
  listPhotos: (
    ownerUserId: string,
    parentType: OfflinePhotoParentType,
    parentLocalId: string,
  ) => Promise<OfflinePhotoRecord[]>;
  savePhoto: (record: OfflinePhotoRecord) => Promise<void>;
  photoExists: (localUri: string) => boolean;
  deletePhotoFile: (localUri: string) => void;
  createWorkOrder: (payload: CreateWorkOrderV1Payload) => Promise<WorkOrderV1Item>;
  uploadWorkOrderPhotos: (
    rowId: number,
    phase: PhotoPhase,
    files: LocalPhotoFile[],
    clientPhotoIds: string[],
  ) => Promise<{ ok: boolean; photos: Array<{ id: number }> }>;
  startChecklistRun: (payload: StartChecklistRunPayload) => Promise<ChecklistRunDetail>;
  uploadChecklistRunPhotos: (
    runId: number,
    files: LocalPhotoFile[],
    runItemId: number | null,
    options: { templateItemId?: number | null; clientPhotoIds: string[] },
  ) => Promise<ChecklistPhotoItem[]>;
  submitChecklistRun: (
    runId: number,
    items: SaveChecklistRunItemInput[],
    clientSubmitId: string,
  ) => Promise<SubmitChecklistRunResponse>;
  isNetworkError: (error: unknown) => boolean;
  getErrorStatus: (error: unknown) => number | null;
  getErrorMessage: (error: unknown) => string;
  nowIso?: () => string;
}

function classifyError(
  error: unknown,
  deps: OfflineSyncEngineDeps,
): {
  kind: 'NETWORK' | 'AUTH' | 'CONFLICT' | 'FORBIDDEN' | 'CLIENT_ERROR';
  status: number | null;
  message: string;
} {
  const status = deps.getErrorStatus(error);
  const message = deps.getErrorMessage(error);
  if (status === 401) {
    return { kind: 'AUTH', status, message };
  }
  if (deps.isNetworkError(error) || (status !== null && status >= 500)) {
    return { kind: 'NETWORK', status, message };
  }
  if (status === 409) {
    return { kind: 'CONFLICT', status, message };
  }
  if (status === 403) {
    return { kind: 'FORBIDDEN', status, message };
  }
  return { kind: 'CLIENT_ERROR', status, message };
}

/**
 * Pure, deterministic offline sync orchestrator.
 * Guarantees:
 * - Strict account isolation: verifies server `me.userId` matches `activeUserId` and only syncs items owned by `activeUserId`.
 * - Permission & building scope re-verification before mutations.
 * - Step-wise persistence of server IDs and per-photo upload status so retries / partial uploads never duplicate records or photos.
 * - Clear 409 conflict and 403 access-revoked states.
 */
export async function runOfflineSyncCycle(
  deps: OfflineSyncEngineDeps,
): Promise<OfflineSyncResult> {
  const now = deps.nowIso ?? (() => new Date().toISOString());
  const activeOwner = deps.activeUserId.trim().toLowerCase();

  const result: OfflineSyncResult = {
    online: true,
    authExpired: false,
    syncedChecklists: 0,
    syncedFindings: 0,
    failedCount: 0,
    conflictCount: 0,
    errors: [],
  };

  if (!activeOwner) {
    return result;
  }

  let me: MeV1Response;
  try {
    me = await deps.fetchMe();
  } catch (err) {
    const classified = classifyError(err, deps);
    if (classified.kind === 'AUTH') {
      result.authExpired = true;
      return result;
    }
    if (classified.kind === 'NETWORK') {
      result.online = false;
      return result;
    }
    result.errors.push(classified.message);
    return result;
  }

  // Strict cross-account guard: token's userId must match local queue owner
  const serverUserId = String(me.userId || '').trim().toLowerCase();
  if (serverUserId && serverUserId !== activeOwner) {
    result.authExpired = true;
    result.errors.push('Akun sesi aktif tidak cocok dengan pemilik antrean lokal.');
    return result;
  }

  // 1. Sync queued Field Findings
  const queuedFindings = await deps.listQueuedFindings(activeOwner);
  for (const finding of queuedFindings) {
    if (finding.ownerUserId.trim().toLowerCase() !== activeOwner) {
      continue;
    }

    const canCreateFinding =
      me.isAdmin ||
      me.permissions.includes(PERMISSIONS.FINDING_CREATE) ||
      me.permissions.includes(PERMISSIONS.MAINTENANCE_CREATE);

    if (!canCreateFinding || !canAccessBuildingInScope(me.propertyScope, finding.buildingId)) {
      const accessMsg = !canCreateFinding
        ? 'Izin finding.create pada akun Anda telah dicabut. Hubungi admin atau hapus item antrean.'
        : `Akses gedung #${finding.buildingId} pada akun Anda telah berubah. Hubungi admin atau hapus item antrean.`;
      await deps.saveFinding({
        ...finding,
        state: 'ERROR',
        httpStatus: 403,
        lastError: accessMsg,
        updatedAt: now(),
      });
      result.failedCount += 1;
      result.errors.push(accessMsg);
      continue;
    }

    let current: OfflineFindingRecord = {
      ...finding,
      state: 'SYNCING',
      lastError: null,
      httpStatus: null,
      updatedAt: now(),
    };
    await deps.saveFinding(current);

    try {
      // Step 1a: Create finding idempotently via clientRequestId (skip if already created on prior attempt)
      if (!current.serverRowId) {
        const created = await deps.createWorkOrder({
          buildingId: current.buildingId,
          locationId: current.locationId ?? undefined,
          assetId: current.assetId ?? undefined,
          sourceType: 'FIELD_FINDING',
          department: current.department,
          issueCategory: current.issueCategory,
          priority: current.priority,
          title: current.title || undefined,
          description: current.description,
          clientRequestId: current.clientRequestId,
        });
        current = {
          ...current,
          serverRowId: created.rowId,
          serverTicketNo: created.noTransaksi || `#${created.rowId}`,
          updatedAt: now(),
        };
        await deps.saveFinding(current);
      }

      // Step 1b: Upload remaining PENDING/ERROR photos one-by-one with clientPhotoId
      const photos = await deps.listPhotos(activeOwner, 'FINDING', current.localId);
      for (const photo of photos) {
        if (photo.state === 'UPLOADED') continue;
        if (!deps.photoExists(photo.localUri)) {
          const missingErr = `File foto lokal "${photo.fileName}" tidak ditemukan di perangkat.`;
          await deps.savePhoto({
            ...photo,
            state: 'ERROR',
            lastError: missingErr,
          });
          throw Object.assign(new Error(missingErr), { status: 422 });
        }

        const uploaded = await deps.uploadWorkOrderPhotos(
          current.serverRowId!,
          'BEFORE',
          [{ uri: photo.localUri, fileName: photo.fileName, mimeType: photo.mimeType }],
          [photo.clientPhotoId],
        );

        const uploadedPhotoId = uploaded.photos[0]?.id ?? null;
        await deps.savePhoto({
          ...photo,
          uploadedPhotoId,
          state: 'UPLOADED',
          lastError: null,
        });
      }

      // Step 1c: Mark finding SYNCED & clean up local copies
      await deps.saveFinding({
        ...current,
        state: 'SYNCED',
        lastError: null,
        httpStatus: 200,
        updatedAt: now(),
      });
      for (const photo of photos) {
        deps.deletePhotoFile(photo.localUri);
      }
      result.syncedFindings += 1;
    } catch (err) {
      const classified = classifyError(err, deps);
      if (classified.kind === 'AUTH') {
        await deps.saveFinding({
          ...current,
          state: 'QUEUED',
          lastError: 'Sesi login berakhir. Masuk kembali untuk melanjutkan sinkronisasi.',
          httpStatus: 401,
          updatedAt: now(),
        });
        result.authExpired = true;
        return result;
      }
      if (classified.kind === 'NETWORK') {
        await deps.saveFinding({
          ...current,
          state: 'QUEUED',
          lastError: 'Menunggu koneksi stabil untuk melanjutkan sinkronisasi.',
          httpStatus: classified.status,
          updatedAt: now(),
        });
        result.online = false;
        return result;
      }
      if (classified.kind === 'CONFLICT') {
        await deps.saveFinding({
          ...current,
          state: 'CONFLICT',
          lastError: classified.message,
          httpStatus: 409,
          updatedAt: now(),
        });
        result.conflictCount += 1;
        result.errors.push(classified.message);
        continue;
      }
      await deps.saveFinding({
        ...current,
        state: 'ERROR',
        lastError: classified.message,
        httpStatus: classified.status,
        updatedAt: now(),
      });
      result.failedCount += 1;
      result.errors.push(classified.message);
    }
  }

  // 2. Sync queued Checklists
  const queuedChecklists = await deps.listQueuedChecklists(activeOwner);
  for (const checklist of queuedChecklists) {
    if (checklist.ownerUserId.trim().toLowerCase() !== activeOwner) {
      continue;
    }

    const canExecuteChecklist =
      me.isAdmin || me.permissions.includes(PERMISSIONS.CHECKLIST_EXECUTE);

    if (!canExecuteChecklist || !canAccessBuildingInScope(me.propertyScope, checklist.buildingId)) {
      const accessMsg = !canExecuteChecklist
        ? 'Izin checklist.execute pada akun Anda telah dicabut. Hubungi admin atau hapus antrean.'
        : `Akses gedung #${checklist.buildingId} pada akun Anda telah berubah. Hubungi admin atau hapus antrean.`;
      await deps.saveChecklist({
        ...checklist,
        state: 'ERROR',
        httpStatus: 403,
        lastError: accessMsg,
        updatedAt: now(),
      });
      result.failedCount += 1;
      result.errors.push(accessMsg);
      continue;
    }

    let current: OfflineChecklistRecord = {
      ...checklist,
      state: 'SYNCING',
      lastError: null,
      httpStatus: null,
      updatedAt: now(),
    };
    await deps.saveChecklist(current);

    try {
      // Step 2a: Start checklist run idempotently if not yet started on server
      let runItemIdMap = new Map<number, number>();
      if (current.baseRunSnapshot) {
        for (const it of current.baseRunSnapshot.items) {
          if (it.runItemId > 0) {
            runItemIdMap.set(it.templateItemId, it.runItemId);
          }
        }
      }

      if (!current.serverRunId) {
        const started = await deps.startChecklistRun({
          scheduleId: current.scheduleId ?? undefined,
          templateId: current.templateId,
          buildingId: current.buildingId,
          locationId: current.locationId ?? undefined,
          assetId: current.assetId ?? undefined,
          scheduledDate: current.scheduledDate || undefined,
          scannedQr: current.scannedQr ?? undefined,
          qrOverrideReason: current.qrOverrideReason ?? undefined,
          clientRequestId: current.clientRequestId,
        });

        runItemIdMap = new Map(started.items.map((it) => [it.templateItemId, it.runItemId]));
        current = {
          ...current,
          serverRunId: started.runId,
          serverRunCode: started.runCode,
          baseRunSnapshot: started,
          items: current.items.map((it) => ({
            ...it,
            runItemId: runItemIdMap.get(it.templateItemId) ?? it.runItemId,
          })),
          updatedAt: now(),
        };
        await deps.saveChecklist(current);
      }

      // Step 2b: Upload remaining checklist photos one-by-one with clientPhotoId
      const photos = await deps.listPhotos(activeOwner, 'CHECKLIST', current.localId);
      for (const photo of photos) {
        if (photo.state === 'UPLOADED') continue;
        if (!deps.photoExists(photo.localUri)) {
          const missingErr = `File foto checklist "${photo.fileName}" tidak ditemukan di perangkat.`;
          await deps.savePhoto({
            ...photo,
            state: 'ERROR',
            lastError: missingErr,
          });
          throw Object.assign(new Error(missingErr), { status: 422 });
        }

        const resolvedRunItemId =
          photo.templateItemId !== null
            ? (runItemIdMap.get(photo.templateItemId) ??
              (photo.runItemId && photo.runItemId > 0 ? photo.runItemId : null))
            : null;

        const uploaded = await deps.uploadChecklistRunPhotos(
          current.serverRunId!,
          [{ uri: photo.localUri, fileName: photo.fileName, mimeType: photo.mimeType }],
          resolvedRunItemId,
          {
            templateItemId: photo.templateItemId,
            clientPhotoIds: [photo.clientPhotoId],
          },
        );

        const uploadedPhotoId = uploaded[0]?.id ?? null;
        await deps.savePhoto({
          ...photo,
          runItemId: resolvedRunItemId,
          uploadedPhotoId,
          state: 'UPLOADED',
          lastError: null,
        });
      }

      // Step 2c: Submit checklist run with clientSubmitId
      const submitItems: SaveChecklistRunItemInput[] = current.items.map((it) => {
        const mappedRunItemId =
          runItemIdMap.get(it.templateItemId) ?? (it.runItemId && it.runItemId > 0 ? it.runItemId : undefined);
        return {
          templateItemId: it.templateItemId,
          runItemId: mappedRunItemId,
          result: it.result,
          numericValue: it.numericValue,
          textValue: it.textValue,
          remark: it.remark,
        };
      });

      const submitted = await deps.submitChecklistRun(
        current.serverRunId!,
        submitItems,
        current.clientSubmitId,
      );

      await deps.saveChecklist({
        ...current,
        serverRunCode: submitted.run.runCode || current.serverRunCode,
        spawnedFindings: submitted.spawnedFindings ?? [],
        state: 'SYNCED',
        lastError: null,
        httpStatus: 200,
        updatedAt: now(),
      });

      for (const photo of photos) {
        deps.deletePhotoFile(photo.localUri);
      }
      result.syncedChecklists += 1;
    } catch (err) {
      const classified = classifyError(err, deps);
      if (classified.kind === 'AUTH') {
        await deps.saveChecklist({
          ...current,
          state: 'QUEUED',
          lastError: 'Sesi login berakhir. Masuk kembali untuk melanjutkan sinkronisasi.',
          httpStatus: 401,
          updatedAt: now(),
        });
        result.authExpired = true;
        return result;
      }
      if (classified.kind === 'NETWORK') {
        await deps.saveChecklist({
          ...current,
          state: 'QUEUED',
          lastError: 'Menunggu koneksi stabil untuk melanjutkan sinkronisasi.',
          httpStatus: classified.status,
          updatedAt: now(),
        });
        result.online = false;
        return result;
      }
      if (classified.kind === 'CONFLICT') {
        await deps.saveChecklist({
          ...current,
          state: 'CONFLICT',
          lastError: classified.message,
          httpStatus: 409,
          updatedAt: now(),
        });
        result.conflictCount += 1;
        result.errors.push(classified.message);
        continue;
      }
      await deps.saveChecklist({
        ...current,
        state: 'ERROR',
        lastError: classified.message,
        httpStatus: classified.status,
        updatedAt: now(),
      });
      result.failedCount += 1;
      result.errors.push(classified.message);
    }
  }

  return result;
}

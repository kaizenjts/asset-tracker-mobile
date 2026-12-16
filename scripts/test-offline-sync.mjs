import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const ts = require(path.join(projectRoot, 'node_modules', 'typescript'));

const tempOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bomms-offline-test-'));

function transpileFile(relSrcPath) {
  const fullSrc = path.join(projectRoot, 'src', relSrcPath);
  const fullDest = path.join(tempOutDir, relSrcPath.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(fullDest), { recursive: true });
  const source = fs.readFileSync(fullSrc, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullSrc,
  });
  fs.writeFileSync(fullDest, transpiled.outputText, 'utf8');
  return fullDest;
}

const permissionsJs = transpileFile(path.join('constants', 'permissions.ts'));
const offlineSyncCoreJs = transpileFile(path.join('services', 'offline', 'offlineSyncCore.ts'));

const { PERMISSIONS } = require(permissionsJs);
const {
  buildOfflineChecklistDetail,
  canAccessBuildingInScope,
  runOfflineSyncCycle,
  validateOfflineQrStart,
} = require(offlineSyncCoreJs);

test.after(() => {
  fs.rmSync(tempOutDir, { recursive: true, force: true });
});

function makeMe(overrides = {}) {
  return {
    userId: 'tech.budi',
    role: 'USER',
    isAdmin: false,
    permissions: [
      PERMISSIONS.FINDING_CREATE,
      PERMISSIONS.CHECKLIST_VIEW,
      PERMISSIONS.CHECKLIST_EXECUTE,
    ],
    propertyScope: {
      unrestricted: false,
      buildingIds: [1],
      buildings: [
        {
          buildingId: 1,
          code: 'BLD-A',
          name: 'Tower A',
          region: 'JKT',
          businessUnit: 'BU1',
          address: '',
          timezone: 'Asia/Jakarta',
          isActive: 'Y',
        },
      ],
    },
    ...overrides,
  };
}

function makeFinding(overrides = {}) {
  return {
    localId: 'local-fnd-1',
    ownerUserId: 'tech.budi',
    serverRowId: null,
    serverTicketNo: null,
    clientRequestId: 'fnd-req-1',
    buildingId: 1,
    buildingName: 'Tower A',
    locationId: 10,
    assetId: null,
    targetLabel: 'Tower A / Basement 2 / Pompa',
    department: 'ENGINEERING',
    issueCategory: 'PLUMBING',
    priority: 'HIGH',
    title: 'Pipa bocor B2',
    description: 'Pipa utama rembes di ruang pompa basement 2',
    state: 'QUEUED',
    lastError: null,
    httpStatus: null,
    createdAt: '2026-12-16T01:00:00.000Z',
    updatedAt: '2026-12-16T01:00:00.000Z',
    ...overrides,
  };
}

function makeChecklist(overrides = {}) {
  return {
    localId: 'local-chk-1',
    ownerUserId: 'tech.budi',
    serverRunId: null,
    serverRunCode: null,
    clientRequestId: 'chk-req-1',
    clientSubmitId: 'sub-req-1',
    scheduleId: 7,
    templateId: 3,
    templateName: 'Inspeksi Harian Basement',
    department: 'ENGINEERING',
    buildingId: 1,
    buildingName: 'Tower A',
    locationId: 10,
    locationFullPath: 'Tower A / Basement 2',
    assetId: null,
    assetName: '',
    scheduledDate: '2026-12-16',
    dueAt: '2026-12-16T17:00:00',
    requireQrScan: 'Y',
    autoVerifyOnPass: 'Y',
    autoCreateFinding: 'Y',
    scannedQr: 'LOC-B2-01',
    qrVerified: 'Y',
    qrOverrideReason: null,
    templateSnapshot: {
      templateId: 3,
      buildingId: 1,
      buildingName: 'Tower A',
      code: 'TPL-B2',
      name: 'Inspeksi Harian Basement',
      description: null,
      department: 'ENGINEERING',
      targetType: 'LOCATION',
      requireQrScan: 'Y',
      autoVerifyOnPass: 'Y',
      autoCreateFinding: 'Y',
      isActive: 'Y',
      items: [
        {
          itemId: 101,
          sortOrder: 1,
          label: 'Cek tekanan pompa',
          inputType: 'NUMERIC_RANGE',
          minValue: 2,
          maxValue: 5,
          unit: 'bar',
          requirePhotoAlways: 'N',
          requirePhotoOnFail: 'Y',
          defaultPriority: 'HIGH',
          defaultCategory: 'PLUMBING',
        },
        {
          itemId: 102,
          sortOrder: 2,
          label: 'Kondisi lantai kering',
          inputType: 'PASS_FAIL',
          minValue: null,
          maxValue: null,
          unit: null,
          requirePhotoAlways: 'N',
          requirePhotoOnFail: 'Y',
          defaultPriority: 'MEDIUM',
          defaultCategory: 'CLEANING',
        },
      ],
    },
    baseRunSnapshot: null,
    items: [
      {
        templateItemId: 101,
        runItemId: null,
        result: 'FAIL',
        numericValue: 0.8,
        textValue: null,
        remark: 'Tekanan turun drastis',
      },
      {
        templateItemId: 102,
        runItemId: null,
        result: 'PASS',
        numericValue: null,
        textValue: null,
        remark: null,
      },
    ],
    spawnedFindings: [],
    state: 'QUEUED',
    lastError: null,
    httpStatus: null,
    createdAt: '2026-12-16T01:00:00.000Z',
    updatedAt: '2026-12-16T01:00:00.000Z',
    ...overrides,
  };
}

function makePhoto(overrides = {}) {
  return {
    clientPhotoId: 'ph-1',
    ownerUserId: 'tech.budi',
    parentType: 'FINDING',
    parentLocalId: 'local-fnd-1',
    templateItemId: null,
    runItemId: null,
    phase: 'BEFORE',
    localUri: 'file:///docs/bomms-offline-photos/tech.budi/ph-1.jpg',
    fileName: 'ph-1.jpg',
    mimeType: 'image/jpeg',
    uploadedPhotoId: null,
    state: 'PENDING',
    lastError: null,
    createdAt: '2026-12-16T01:00:01.000Z',
    ...overrides,
  };
}

function makeStartedRunDetail(runId = 55) {
  return {
    runId,
    runCode: 'CHK-20261216-0055',
    scheduleId: 7,
    templateId: 3,
    templateName: 'Inspeksi Harian Basement',
    department: 'ENGINEERING',
    requireQrScan: 'Y',
    autoVerifyOnPass: 'Y',
    autoCreateFinding: 'Y',
    buildingId: 1,
    buildingName: 'Tower A',
    assetId: null,
    assetName: '',
    locationId: 10,
    locationName: 'Basement 2',
    locationFullPath: 'Tower A / Basement 2',
    scheduledDate: '2026-12-16',
    dueAt: '2026-12-16T17:00:00',
    status: 'IN_PROGRESS',
    isLate: 'N',
    qrVerified: 'Y',
    qrOverrideReason: null,
    executedBy: 'tech.budi',
    startedAt: '2026-12-16T01:10:00.000Z',
    submittedAt: null,
    verifiedBy: null,
    verifiedAt: null,
    verifyNotes: null,
    passCount: 0,
    failCount: 0,
    items: [
      {
        runItemId: 501,
        runId,
        templateItemId: 101,
        sortOrder: 1,
        label: 'Cek tekanan pompa',
        inputType: 'NUMERIC_RANGE',
        minValue: 2,
        maxValue: 5,
        unit: 'bar',
        requirePhotoAlways: 'N',
        requirePhotoOnFail: 'Y',
        defaultPriority: 'HIGH',
        defaultCategory: 'PLUMBING',
        result: null,
        numericValue: null,
        textValue: null,
        remark: null,
        linkedLogbookId: null,
        linkedTicketNo: null,
      },
      {
        runItemId: 502,
        runId,
        templateItemId: 102,
        sortOrder: 2,
        label: 'Kondisi lantai kering',
        inputType: 'PASS_FAIL',
        minValue: null,
        maxValue: null,
        unit: null,
        requirePhotoAlways: 'N',
        requirePhotoOnFail: 'Y',
        defaultPriority: 'MEDIUM',
        defaultCategory: 'CLEANING',
        result: null,
        numericValue: null,
        textValue: null,
        remark: null,
        linkedLogbookId: null,
        linkedTicketNo: null,
      },
    ],
    photos: [],
  };
}

function createHarness(initial) {
  const findings = new Map((initial.findings ?? []).map((f) => [f.localId, { ...f }]));
  const checklists = new Map((initial.checklists ?? []).map((c) => [c.localId, { ...c }]));
  const photos = new Map((initial.photos ?? []).map((p) => [p.clientPhotoId, { ...p }]));
  const deletedFiles = [];

  const deps = {
    activeUserId: 'tech.budi',
    fetchMe: async () => initial.me ?? makeMe(),
    listQueuedFindings: async (owner) =>
      [...findings.values()].filter(
        (f) => f.ownerUserId.toLowerCase() === owner && (f.state === 'QUEUED' || f.state === 'SYNCING'),
      ),
    saveFinding: async (rec) => {
      findings.set(rec.localId, { ...rec });
    },
    listQueuedChecklists: async (owner) =>
      [...checklists.values()].filter(
        (c) => c.ownerUserId.toLowerCase() === owner && (c.state === 'QUEUED' || c.state === 'SYNCING'),
      ),
    saveChecklist: async (rec) => {
      checklists.set(rec.localId, { ...rec });
    },
    listPhotos: async (owner, parentType, parentLocalId) =>
      [...photos.values()].filter(
        (p) =>
          p.ownerUserId.toLowerCase() === owner &&
          p.parentType === parentType &&
          p.parentLocalId === parentLocalId,
      ),
    savePhoto: async (rec) => {
      photos.set(rec.clientPhotoId, { ...rec });
    },
    photoExists: () => true,
    deletePhotoFile: (uri) => {
      deletedFiles.push(uri);
    },
    createWorkOrder: async (payload) => ({
      rowId: 900,
      noTransaksi: 'CM-0900',
      buildingId: payload.buildingId,
      buildingName: 'Tower A',
      locationId: payload.locationId ?? null,
      locationFullPath: 'Tower A / Basement 2',
      assetId: payload.assetId ?? null,
      assetDescs: '',
      sourceType: payload.sourceType,
      department: payload.department ?? 'ENGINEERING',
      issueCategory: payload.issueCategory ?? 'OTHER',
      priority: payload.priority ?? 'MEDIUM',
      status: 'OPEN',
      title: payload.title ?? '',
      description: payload.description,
      pic: '',
      createdAt: '2026-12-16T01:00:00.000Z',
      photoCount: 0,
    }),
    uploadWorkOrderPhotos: async (_rowId, _phase, _files, ids) => ({
      ok: true,
      photos: ids.map((_, idx) => ({ id: 700 + idx })),
    }),
    startChecklistRun: async () => makeStartedRunDetail(55),
    uploadChecklistRunPhotos: async (runId, _files, runItemId, opts) =>
      opts.clientPhotoIds.map((id, idx) => ({
        id: 800 + idx,
        runId,
        runItemId,
        originalFileName: `${id}.jpg`,
        mimeType: 'image/jpeg',
        fileSize: 1200,
        uploadedBy: 'tech.budi',
        uploadedAt: '2026-12-16T01:12:00.000Z',
        contentUrl: `/v1/checklists/runs/${runId}/photos/${800 + idx}/content`,
      })),
    submitChecklistRun: async (runId) => ({
      runId,
      status: 'SUBMITTED',
      passCount: 1,
      failCount: 1,
      spawnedFindings: [{ rowId: 901, noTransaksi: 'CM-0901', title: 'Cek tekanan pompa' }],
      run: { ...makeStartedRunDetail(runId), status: 'SUBMITTED', passCount: 1, failCount: 1 },
      message: 'OK',
    }),
    isNetworkError: (err) => err instanceof Error && err.message.includes('NETWORK_DOWN'),
    getErrorStatus: (err) =>
      err && typeof err === 'object' && 'status' in err ? Number(err.status) : null,
    getErrorMessage: (err) => (err instanceof Error ? err.message : String(err)),
    nowIso: () => '2026-12-16T02:00:00.000Z',
    ...initial.overrides,
  };

  return { deps, findings, checklists, photos, deletedFiles };
}

test('partial photo upload retry resumes only remaining photo without duplicating finding', async () => {
  let createCalls = 0;
  const uploadedPhotoIds = [];
  let failSecondPhotoOnce = true;

  const harness = createHarness({
    findings: [makeFinding()],
    photos: [
      makePhoto({ clientPhotoId: 'ph-1', localUri: 'file:///p1.jpg' }),
      makePhoto({ clientPhotoId: 'ph-2', localUri: 'file:///p2.jpg' }),
    ],
    overrides: {
      createWorkOrder: async (payload) => {
        createCalls += 1;
        assert.equal(payload.clientRequestId, 'fnd-req-1');
        return {
          rowId: 900,
          noTransaksi: 'CM-0900',
          buildingId: payload.buildingId,
          locationId: payload.locationId ?? null,
          assetId: payload.assetId ?? null,
          sourceType: payload.sourceType,
          department: payload.department ?? 'ENGINEERING',
          issueCategory: payload.issueCategory ?? 'OTHER',
          priority: payload.priority ?? 'MEDIUM',
          status: 'OPEN',
          title: payload.title ?? '',
          description: payload.description,
        };
      },
      uploadWorkOrderPhotos: async (rowId, _phase, _files, ids) => {
        assert.equal(rowId, 900);
        if (ids[0] === 'ph-2' && failSecondPhotoOnce) {
          failSecondPhotoOnce = false;
          throw new Error('NETWORK_DOWN');
        }
        uploadedPhotoIds.push(ids[0]);
        return { ok: true, photos: [{ id: ids[0] === 'ph-1' ? 701 : 702 }] };
      },
    },
  });

  const r1 = await runOfflineSyncCycle(harness.deps);
  assert.equal(r1.online, false);
  assert.equal(createCalls, 1);
  assert.deepEqual(uploadedPhotoIds, ['ph-1']);
  assert.equal(harness.findings.get('local-fnd-1')?.state, 'QUEUED');
  assert.equal(harness.findings.get('local-fnd-1')?.serverRowId, 900);
  assert.equal(harness.photos.get('ph-1')?.state, 'UPLOADED');
  assert.equal(harness.photos.get('ph-2')?.state, 'PENDING');

  const r2 = await runOfflineSyncCycle(harness.deps);
  assert.equal(r2.online, true);
  assert.equal(r2.syncedFindings, 1);
  assert.equal(createCalls, 1);
  assert.deepEqual(uploadedPhotoIds, ['ph-1', 'ph-2']);
  assert.equal(harness.findings.get('local-fnd-1')?.state, 'SYNCED');
  assert.equal(harness.deletedFiles.length, 2);
});

test('offline checklist sync preserves CHECKLIST_FAIL spawned findings and retries submit idempotently', async () => {
  let startCalls = 0;
  let photoCalls = 0;
  let submitCalls = 0;
  let dropSubmitOnce = true;

  const harness = createHarness({
    checklists: [makeChecklist()],
    photos: [
      makePhoto({
        clientPhotoId: 'ph-chk-1',
        parentType: 'CHECKLIST',
        parentLocalId: 'local-chk-1',
        templateItemId: 101,
        phase: 'CHECKLIST',
        localUri: 'file:///chk1.jpg',
      }),
    ],
    overrides: {
      startChecklistRun: async (payload) => {
        startCalls += 1;
        assert.equal(payload.clientRequestId, 'chk-req-1');
        assert.equal(payload.scannedQr, 'LOC-B2-01');
        return makeStartedRunDetail(55);
      },
      uploadChecklistRunPhotos: async (runId, _files, runItemId, opts) => {
        photoCalls += 1;
        assert.equal(runId, 55);
        assert.equal(runItemId, 501);
        assert.equal(opts.templateItemId, 101);
        assert.deepEqual(opts.clientPhotoIds, ['ph-chk-1']);
        return [
          {
            id: 801,
            runId,
            runItemId: 501,
            originalFileName: 'ph-chk-1.jpg',
            mimeType: 'image/jpeg',
            fileSize: 1024,
            uploadedBy: 'tech.budi',
            uploadedAt: '2026-12-16T01:12:00.000Z',
            contentUrl: '/v1/checklists/runs/55/photos/801/content',
          },
        ];
      },
      submitChecklistRun: async (runId, items, clientSubmitId) => {
        submitCalls += 1;
        assert.equal(runId, 55);
        assert.equal(clientSubmitId, 'sub-req-1');
        assert.equal(items.find((i) => i.templateItemId === 101)?.runItemId, 501);
        if (dropSubmitOnce) {
          dropSubmitOnce = false;
          throw new Error('NETWORK_DOWN');
        }
        return {
          runId,
          status: 'SUBMITTED',
          passCount: 1,
          failCount: 1,
          spawnedFindings: [{ rowId: 901, noTransaksi: 'CM-0901', title: 'Cek tekanan pompa' }],
          run: { ...makeStartedRunDetail(runId), status: 'SUBMITTED', passCount: 1, failCount: 1 },
          message: 'OK',
        };
      },
    },
  });

  const r1 = await runOfflineSyncCycle(harness.deps);
  assert.equal(r1.online, false);
  assert.equal(startCalls, 1);
  assert.equal(photoCalls, 1);
  assert.equal(submitCalls, 1);
  assert.equal(harness.checklists.get('local-chk-1')?.serverRunId, 55);
  assert.equal(harness.checklists.get('local-chk-1')?.state, 'QUEUED');

  const r2 = await runOfflineSyncCycle(harness.deps);
  assert.equal(r2.online, true);
  assert.equal(r2.syncedChecklists, 1);
  assert.equal(startCalls, 1);
  assert.equal(photoCalls, 1);
  assert.equal(submitCalls, 2);

  const synced = harness.checklists.get('local-chk-1');
  assert.equal(synced?.state, 'SYNCED');
  assert.equal(synced?.spawnedFindings.length, 1);
  assert.equal(synced?.spawnedFindings[0].noTransaksi, 'CM-0901');
});

test('server 409 conflict marks checklist as CONFLICT without retrying blindly', async () => {
  const harness = createHarness({
    checklists: [makeChecklist()],
    overrides: {
      startChecklistRun: async () => {
        throw Object.assign(
          new Error('Jadwal checklist pada tanggal 2026-12-16 sudah diselesaikan oleh teknisi lain.'),
          { status: 409 },
        );
      },
    },
  });

  const res = await runOfflineSyncCycle(harness.deps);
  assert.equal(res.conflictCount, 1);
  assert.equal(res.syncedChecklists, 0);
  const rec = harness.checklists.get('local-chk-1');
  assert.equal(rec?.state, 'CONFLICT');
  assert.equal(rec?.httpStatus, 409);
  assert.match(rec?.lastError ?? '', /sudah diselesaikan/);
});

test('revoked building scope or permission fails cleanly with 403 before calling server mutation', async () => {
  let findingCreateCalled = false;
  let checklistStartCalled = false;

  const harness = createHarness({
    me: makeMe({
      permissions: [PERMISSIONS.CHECKLIST_VIEW],
      propertyScope: { unrestricted: false, buildingIds: [2], buildings: [] },
    }),
    findings: [makeFinding({ buildingId: 1 })],
    checklists: [makeChecklist({ buildingId: 1 })],
    overrides: {
      createWorkOrder: async () => {
        findingCreateCalled = true;
        throw new Error('Should not be called');
      },
      startChecklistRun: async () => {
        checklistStartCalled = true;
        throw new Error('Should not be called');
      },
    },
  });

  const res = await runOfflineSyncCycle(harness.deps);
  assert.equal(findingCreateCalled, false);
  assert.equal(checklistStartCalled, false);
  assert.equal(res.failedCount, 2);
  assert.equal(harness.findings.get('local-fnd-1')?.state, 'ERROR');
  assert.equal(harness.findings.get('local-fnd-1')?.httpStatus, 403);
  assert.equal(harness.checklists.get('local-chk-1')?.state, 'ERROR');
  assert.equal(harness.checklists.get('local-chk-1')?.httpStatus, 403);
});

test('strict cross-account isolation blocks sync if server session belongs to another user', async () => {
  let mutationCalled = false;
  const harness = createHarness({
    me: makeMe({ userId: 'tech.andi' }),
    findings: [makeFinding({ ownerUserId: 'tech.budi' })],
    overrides: {
      createWorkOrder: async () => {
        mutationCalled = true;
        throw new Error('Must not sync another user item');
      },
    },
  });

  const res = await runOfflineSyncCycle(harness.deps);
  assert.equal(res.authExpired, true);
  assert.equal(mutationCalled, false);
  assert.equal(harness.findings.get('local-fnd-1')?.state, 'QUEUED');
});

test('validateOfflineQrStart enforces exact QR match and audited override >= 5 chars', () => {
  const okQr = validateOfflineQrStart({
    requireQrScan: 'Y',
    expectedQr: 'LOC-B2-01',
    scannedQr: 'loc-b2-01',
  });
  assert.equal(okQr.ok, true);
  assert.equal(okQr.qrVerified, 'Y');
  assert.equal(okQr.qrOverrideReason, null);

  const badQr = validateOfflineQrStart({
    requireQrScan: 'Y',
    expectedQr: 'LOC-B2-01',
    scannedQr: 'WRONG-QR',
  });
  assert.equal(badQr.ok, false);

  const shortOverride = validateOfflineQrStart({
    requireQrScan: 'Y',
    expectedQr: 'LOC-B2-01',
    qrOverrideReason: 'abc',
  });
  assert.equal(shortOverride.ok, false);

  const validOverride = validateOfflineQrStart({
    requireQrScan: 'Y',
    expectedQr: 'LOC-B2-01',
    qrOverrideReason: 'Stiker QR rusak di basement',
  });
  assert.equal(validOverride.ok, true);
  assert.equal(validOverride.qrVerified, 'N');
  assert.equal(validOverride.qrOverrideReason, 'Stiker QR rusak di basement');
});

test('buildOfflineChecklistDetail hydrates local items and maps photos to synthetic item IDs', () => {
  const record = makeChecklist();
  const detail = buildOfflineChecklistDetail(record, [
    makePhoto({
      clientPhotoId: 'ph-item-101',
      parentType: 'CHECKLIST',
      parentLocalId: record.localId,
      templateItemId: 101,
      localUri: 'file:///local-101.jpg',
    }),
  ]);

  assert.equal(detail.items.length, 2);
  assert.equal(detail.passCount, 1);
  assert.equal(detail.failCount, 1);
  assert.equal(detail.photos.length, 1);
  assert.equal(detail.photos[0].runItemId, detail.items[0].runItemId);
  assert.equal(detail.photos[0].contentUrl, 'file:///local-101.jpg');
  assert.equal(canAccessBuildingInScope(makeMe().propertyScope, 1), true);
  assert.equal(canAccessBuildingInScope(makeMe().propertyScope, 99), false);
});

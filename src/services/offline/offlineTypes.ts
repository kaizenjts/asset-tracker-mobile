import type {
  BommsDepartment,
  BuildingItem,
  ChecklistItemResult,
  ChecklistRunDetail,
  ChecklistRunSummary,
  ChecklistScheduleItem,
  ChecklistTemplate,
  IssueCategory,
  LocationItem,
  MeV1Response,
  SaveChecklistRunItemInput,
  SpawnedFindingSummary,
  WorkOrderPriority,
} from '@/services/bommsV1Service';

export type OfflineQueueState =
  | 'DRAFT'
  | 'QUEUED'
  | 'SYNCING'
  | 'SYNCED'
  | 'CONFLICT'
  | 'ERROR';

export type OfflinePhotoState = 'PENDING' | 'UPLOADED' | 'ERROR';

export type OfflinePhotoParentType = 'CHECKLIST' | 'FINDING';

export interface OfflineChecklistDraftItem {
  templateItemId: number;
  runItemId: number | null;
  result: ChecklistItemResult | null;
  numericValue: number | null;
  textValue: string | null;
  remark: string | null;
}

export interface OfflineChecklistRecord {
  localId: string;
  ownerUserId: string;
  serverRunId: number | null;
  serverRunCode: string | null;
  clientRequestId: string;
  clientSubmitId: string;
  scheduleId: number | null;
  templateId: number;
  templateName: string;
  department: string;
  buildingId: number;
  buildingName: string;
  locationId: number | null;
  locationFullPath: string;
  assetId: string | null;
  assetName: string;
  scheduledDate: string;
  dueAt: string;
  requireQrScan: 'Y' | 'N';
  autoVerifyOnPass: 'Y' | 'N';
  autoCreateFinding: 'Y' | 'N';
  scannedQr: string | null;
  qrVerified: 'Y' | 'N';
  qrOverrideReason: string | null;
  templateSnapshot: ChecklistTemplate | null;
  baseRunSnapshot: ChecklistRunDetail | null;
  items: OfflineChecklistDraftItem[];
  spawnedFindings: SpawnedFindingSummary[];
  state: OfflineQueueState;
  lastError: string | null;
  httpStatus: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfflineFindingRecord {
  localId: string;
  ownerUserId: string;
  serverRowId: number | null;
  serverTicketNo: string | null;
  clientRequestId: string;
  buildingId: number;
  buildingName: string;
  locationId: number | null;
  assetId: string | null;
  targetLabel: string;
  department: BommsDepartment;
  issueCategory: IssueCategory;
  priority: WorkOrderPriority;
  title: string | null;
  description: string;
  state: Exclude<OfflineQueueState, 'DRAFT'>;
  lastError: string | null;
  httpStatus: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfflinePhotoRecord {
  clientPhotoId: string;
  ownerUserId: string;
  parentType: OfflinePhotoParentType;
  parentLocalId: string;
  templateItemId: number | null;
  runItemId: number | null;
  phase: 'BEFORE' | 'AFTER' | 'CHECKLIST';
  localUri: string;
  fileName: string;
  mimeType: string;
  uploadedPhotoId: number | null;
  state: OfflinePhotoState;
  lastError: string | null;
  createdAt: string;
}

export interface CachedAssetOption {
  assetId: string;
  descs: string;
  category: string;
  location: string;
}

export interface OfflineMasterCacheBundle {
  me: MeV1Response | null;
  buildings: BuildingItem[];
  locations: LocationItem[];
  templates: ChecklistTemplate[];
  schedules: ChecklistScheduleItem[];
  runs: ChecklistRunSummary[];
  assets: CachedAssetOption[];
  updatedAt: string | null;
}

export interface OfflineQueueSummary {
  draftCount: number;
  queuedCount: number;
  syncingCount: number;
  errorCount: number;
  conflictCount: number;
  syncedCount: number;
  pendingTotal: number;
}

export interface OfflineSyncResult {
  online: boolean;
  authExpired: boolean;
  syncedChecklists: number;
  syncedFindings: number;
  failedCount: number;
  conflictCount: number;
  errors: string[];
}

export type SaveChecklistItemPayload = SaveChecklistRunItemInput;

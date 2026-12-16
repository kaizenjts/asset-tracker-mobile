import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '@/constants/api';
import { normalizePermissions, Permission } from '@/constants/permissions';
import { PaperTheme } from '@/constants/theme';
import type { LocalPhotoFile, PhotoPhase } from '@/services/logBookService';

export type LocationType = 'ZONE' | 'FLOOR' | 'AREA' | 'ROOM' | 'UNIT';

export type BommsDepartment =
  | 'ENGINEERING'
  | 'SECURITY'
  | 'HOUSEKEEPING'
  | 'HSE'
  | 'GENERAL';

export type IssueCategory =
  | 'ELECTRICAL'
  | 'PLUMBING'
  | 'MECHANICAL'
  | 'CIVIL'
  | 'CLEANING'
  | 'SAFETY'
  | 'OTHER';

export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type WorkOrderSourceType =
  | 'PM_SCHEDULE'
  | 'FIELD_FINDING'
  | 'CHECKLIST_FAIL'
  | 'TENANT_COMPLAINT'
  | 'MANUAL';

export interface WorkOrderSourceMeta {
  code: string;
  label: string;
  isTenantComplaint: boolean;
  badgeBg: string;
  badgeText: string;
}

export function getWorkOrderSourceMeta(sourceType?: string | null): WorkOrderSourceMeta {
  const code = String(sourceType ?? '').trim().toUpperCase();
  switch (code) {
    case 'TENANT_COMPLAINT':
      return {
        code,
        label: 'Keluhan Tenant',
        isTenantComplaint: true,
        badgeBg: PaperTheme.accentLight,
        badgeText: PaperTheme.accentColor,
      };
    case 'CHECKLIST_FAIL':
      return {
        code,
        label: 'Temuan Checklist',
        isTenantComplaint: false,
        badgeBg: PaperTheme.dangerLight,
        badgeText: PaperTheme.danger,
      };
    case 'FIELD_FINDING':
      return {
        code,
        label: 'Temuan Lapangan',
        isTenantComplaint: false,
        badgeBg: PaperTheme.warningLight,
        badgeText: PaperTheme.warning,
      };
    case 'PM_SCHEDULE':
      return {
        code,
        label: 'PM Terjadwal',
        isTenantComplaint: false,
        badgeBg: PaperTheme.infoLight,
        badgeText: PaperTheme.info,
      };
    case 'MANUAL':
    case '':
      return {
        code: 'MANUAL',
        label: 'Manual CM',
        isTenantComplaint: false,
        badgeBg: PaperTheme.inputBg,
        badgeText: PaperTheme.textSecondary,
      };
    default:
      return {
        code,
        label: code,
        isTenantComplaint: false,
        badgeBg: PaperTheme.inputBg,
        badgeText: PaperTheme.textSecondary,
      };
  }
}

export type ChecklistInputType = 'PASS_FAIL' | 'NUMERIC_RANGE' | 'TEXT';
export type ChecklistRunStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'OVERDUE';
export type ChecklistItemResult = 'PASS' | 'FAIL' | 'NA';

export const BOMMS_DEPARTMENTS: ReadonlyArray<{ value: BommsDepartment; label: string }> = [
  { value: 'ENGINEERING', label: 'Engineering' },
  { value: 'SECURITY', label: 'Security' },
  { value: 'HOUSEKEEPING', label: 'Housekeeping' },
  { value: 'HSE', label: 'HSE / K3' },
  { value: 'GENERAL', label: 'Umum' },
];

export const ISSUE_CATEGORIES: ReadonlyArray<{ value: IssueCategory; label: string }> = [
  { value: 'ELECTRICAL', label: 'Listrik' },
  { value: 'PLUMBING', label: 'Plumbing / Air' },
  { value: 'MECHANICAL', label: 'Mekanikal / HVAC' },
  { value: 'CIVIL', label: 'Sipil / Bangunan' },
  { value: 'CLEANING', label: 'Kebersihan' },
  { value: 'SAFETY', label: 'Keselamatan / K3' },
  { value: 'OTHER', label: 'Lainnya' },
];

export const WORK_ORDER_PRIORITIES: ReadonlyArray<{ value: WorkOrderPriority; label: string }> = [
  { value: 'LOW', label: 'Rendah' },
  { value: 'MEDIUM', label: 'Sedang' },
  { value: 'HIGH', label: 'Tinggi' },
  { value: 'CRITICAL', label: 'Kritis' },
];

export interface BuildingItem {
  buildingId: number;
  code: string;
  name: string;
  region: string;
  businessUnit: string;
  address: string;
  timezone: string;
  isActive: 'Y' | 'N';
}

export interface MeV1Response {
  userId: string;
  role: 'ADMIN' | 'USER';
  isAdmin: boolean;
  permissions: Permission[];
  propertyScope: {
    unrestricted: boolean;
    buildingIds: number[];
    buildings: BuildingItem[];
  };
}

export interface LocationItem {
  locationId: number;
  buildingId: number;
  buildingCode: string;
  buildingName: string;
  parentLocationId: number | null;
  locationType: LocationType;
  code: string;
  name: string;
  fullPath: string;
  qrCode: string | null;
  isActive: 'Y' | 'N';
}

export interface ResolvedAssetSummary {
  rowId: number;
  assetId: string;
  descs: string;
  category: string;
  region: string;
  businessUnit: string;
  location: string;
  pic: string;
  buildingId: number | null;
  locationId: number | null;
}

export interface ResolvedQrActiveChecklist {
  runId: number;
  runCode: string;
  templateId: number;
  templateName: string;
  department: string;
  status: string;
  dueAt: string;
  scheduledDate: string;
}

export interface ResolvedQrOpenWorkOrder {
  rowId: number;
  assetId: string | null;
  locationId: number | null;
  sourceType?: WorkOrderSourceType | string;
  title: string;
  issue: string;
  status: string;
  maintenanceType: string;
  priority: string;
  pic: string;
  reportedDate: string;
}

export type ResolvedQrV1Response =
  | {
      kind: 'ASSET';
      asset: ResolvedAssetSummary;
      activeChecklists: ResolvedQrActiveChecklist[];
      openWorkOrders: ResolvedQrOpenWorkOrder[];
    }
  | {
      kind: 'LOCATION';
      location: LocationItem;
      activeChecklists: ResolvedQrActiveChecklist[];
      openWorkOrders: ResolvedQrOpenWorkOrder[];
    };

export interface CreateWorkOrderV1Payload {
  buildingId: number;
  locationId?: number;
  assetId?: string;
  sourceType: 'FIELD_FINDING';
  department: BommsDepartment;
  issueCategory: IssueCategory;
  priority: WorkOrderPriority;
  description: string;
  title?: string;
  pic?: string;
  clientRequestId?: string;
}

export interface WorkOrderV1Item {
  rowId: number;
  noTransaksi: string;
  sourceType: WorkOrderSourceType | string;
  sourceRefId?: number | null;
  buildingId: number | null;
  buildingName: string;
  locationId: number | null;
  locationFullPath: string;
  assetId: string | null;
  assetDescs: string;
  department: string;
  issueCategory: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  pic: string;
  reportedBy: string;
  reportedDate: string;
  slaResponseDueAt?: string | null;
  slaResolutionDueAt?: string | null;
}

export interface ListWorkOrdersV1Params {
  buildingId?: number;
  locationId?: number;
  assetId?: string;
  sourceType?: WorkOrderSourceType;
  status?: string;
  department?: BommsDepartment;
  priority?: WorkOrderPriority;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ChecklistTemplateItem {
  itemId: number;
  templateId: number;
  sortOrder: number;
  label: string;
  inputType: ChecklistInputType;
  minValue: number | null;
  maxValue: number | null;
  unit: string | null;
  requirePhotoAlways: 'Y' | 'N';
  requirePhotoOnFail: 'Y' | 'N';
  defaultPriority: WorkOrderPriority;
  defaultCategory: string | null;
  isActive: 'Y' | 'N';
}

export interface ChecklistTemplate {
  templateId: number;
  buildingId: number | null;
  buildingName: string;
  code: string;
  name: string;
  department: string;
  targetType: 'ASSET' | 'LOCATION';
  requireQrScan: 'Y' | 'N';
  autoVerifyOnPass: 'Y' | 'N';
  autoCreateFinding: 'Y' | 'N';
  description: string;
  isActive: 'Y' | 'N';
  items: ChecklistTemplateItem[];
}

export interface ChecklistScheduleItem {
  scheduleId: number;
  templateId: number;
  templateCode: string;
  templateName: string;
  department: string;
  targetType: 'ASSET' | 'LOCATION';
  requireQrScan: 'Y' | 'N';
  buildingId: number;
  buildingName: string;
  assetId: string | null;
  assetName: string;
  locationId: number | null;
  locationName: string;
  locationFullPath: string;
  locationQrCode: string | null;
  frequency: string;
  shiftName: string | null;
  dueTime: string;
  assignedPic: string | null;
  isActive: 'Y' | 'N';
}

export interface ChecklistRunSummary {
  runId: number;
  runCode: string;
  scheduleId: number | null;
  templateId: number;
  templateName: string;
  department: string;
  requireQrScan: 'Y' | 'N';
  autoVerifyOnPass: 'Y' | 'N';
  autoCreateFinding: 'Y' | 'N';
  buildingId: number;
  buildingName: string;
  assetId: string | null;
  assetName: string;
  locationId: number | null;
  locationName: string;
  locationFullPath: string;
  scheduledDate: string;
  dueAt: string;
  status: ChecklistRunStatus;
  isLate: 'Y' | 'N';
  qrVerified: 'Y' | 'N';
  qrOverrideReason: string | null;
  executedBy: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  verifyNotes: string | null;
  passCount: number;
  failCount: number;
}

export interface ChecklistRunItem {
  runItemId: number;
  runId: number;
  templateItemId: number;
  sortOrder: number;
  label: string;
  inputType: ChecklistInputType;
  minValue: number | null;
  maxValue: number | null;
  unit: string | null;
  requirePhotoAlways: 'Y' | 'N';
  requirePhotoOnFail: 'Y' | 'N';
  defaultPriority: WorkOrderPriority;
  defaultCategory: string | null;
  result: ChecklistItemResult | null;
  numericValue: number | null;
  textValue: string | null;
  remark: string | null;
  linkedLogbookId: number | null;
  linkedTicketNo: string | null;
}

export interface ChecklistPhotoItem {
  id: number;
  runId: number;
  runItemId: number | null;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string;
  uploadedAt: string;
  contentUrl: string;
}

export interface ChecklistRunDetail extends ChecklistRunSummary {
  items: ChecklistRunItem[];
  photos: ChecklistPhotoItem[];
}

export interface ListChecklistRunsParams {
  buildingId?: number;
  locationId?: number;
  assetId?: string;
  dateFrom?: string;
  dateTo?: string;
  department?: string;
  status?: ChecklistRunStatus | string;
  mineOnly?: boolean;
}

export interface StartChecklistRunPayload {
  scheduleId?: number;
  scheduledDate?: string;
  templateId?: number;
  buildingId?: number;
  locationId?: number;
  assetId?: string;
  scannedQr?: string;
  qrOverrideReason?: string;
  clientRequestId?: string;
}

export interface SaveChecklistRunItemInput {
  templateItemId: number;
  runItemId?: number;
  result?: ChecklistItemResult | null;
  numericValue?: number | null;
  textValue?: string | null;
  remark?: string | null;
}

export interface SpawnedFindingSummary {
  rowId: number;
  noTransaksi: string;
  runItemId?: number;
  title?: string;
}

export interface SubmitChecklistRunResponse {
  run: ChecklistRunSummary;
  status: ChecklistRunStatus;
  passCount: number;
  failCount: number;
  spawnedFindings: SpawnedFindingSummary[];
  message: string;
}

export class BommsV1Error extends Error {
  readonly status: number;
  readonly isUnauthorized: boolean;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'BommsV1Error';
    this.status = status;
    this.isUnauthorized = status === 401;
  }
}

export function isOfflineNetworkError(error: unknown): boolean {
  if (error instanceof BommsV1Error) {
    return false;
  }
  if (!error) return false;
  const msg = String((error as { message?: unknown })?.message ?? error).toLowerCase();
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network error') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('offline') ||
    msg.includes('internet') ||
    error instanceof TypeError
  );
}

async function requireAuthToken(): Promise<string> {
  const token = await SecureStore.getItemAsync('user_token');
  if (!token) {
    throw new BommsV1Error(401, 'Sesi login telah berakhir. Silakan masuk kembali.');
  }
  return token;
}

function buildQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const entries: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    entries.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return entries.length > 0 ? `?${entries.join('&')}` : '';
}

async function requestV1Json<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
  },
): Promise<T> {
  const token = await requireAuthToken();
  const method = options?.method ?? 'GET';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  let body: string | undefined;
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body,
  });

  const rawText = await response.text();
  const isUnauthorized =
    response.status === 401 ||
    (response.status === 500 &&
      (rawText.includes('unauthorized') || rawText.includes('Token has expired')));

  if (isUnauthorized) {
    throw new BommsV1Error(401, 'Sesi login Anda telah berakhir. Silakan login kembali.');
  }

  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const message =
      parsed && typeof parsed === 'object' && 'message' in parsed && (parsed as { message?: unknown }).message
        ? String((parsed as { message?: unknown }).message)
        : `Permintaan gagal (${response.status})`;
    throw new BommsV1Error(response.status, message);
  }

  return parsed as T;
}

function toYN(value: unknown, fallback: 'Y' | 'N' = 'N'): 'Y' | 'N' {
  if (value === true) return 'Y';
  if (value === false) return 'N';
  const upper = String(value ?? '').trim().toUpperCase();
  if (upper === 'Y' || upper === 'N') return upper;
  return fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapBuilding(raw: any): BuildingItem {
  return {
    buildingId: Number(raw?.buildingId ?? 0),
    code: String(raw?.code ?? '').trim(),
    name: String(raw?.name ?? '').trim(),
    region: String(raw?.region ?? '').trim(),
    businessUnit: String(raw?.businessUnit ?? '').trim(),
    address: String(raw?.address ?? '').trim(),
    timezone: String(raw?.timezone ?? 'Asia/Jakarta').trim() || 'Asia/Jakarta',
    isActive: toYN(raw?.isActive, 'Y'),
  };
}

function mapLocation(raw: any): LocationItem {
  const rawType = String(raw?.locationType ?? 'AREA').trim().toUpperCase();
  const validTypes: LocationType[] = ['ZONE', 'FLOOR', 'AREA', 'ROOM', 'UNIT'];
  const locationType = validTypes.includes(rawType as LocationType)
    ? (rawType as LocationType)
    : 'AREA';
  const qr = String(raw?.qrCode ?? '').trim();
  return {
    locationId: Number(raw?.locationId ?? 0),
    buildingId: Number(raw?.buildingId ?? 0),
    buildingCode: String(raw?.buildingCode ?? '').trim(),
    buildingName: String(raw?.buildingName ?? '').trim(),
    parentLocationId: toNullableNumber(raw?.parentLocationId),
    locationType,
    code: String(raw?.code ?? '').trim(),
    name: String(raw?.name ?? '').trim(),
    fullPath: String(raw?.fullPath ?? raw?.name ?? '').trim(),
    qrCode: qr || null,
    isActive: toYN(raw?.isActive, 'Y'),
  };
}

function mapWorkOrder(raw: any): WorkOrderV1Item {
  return {
    rowId: Number(raw?.rowId ?? raw?.id ?? 0),
    noTransaksi: String(raw?.noTransaksi ?? raw?.ticketNo ?? '').trim(),
    sourceType: String(raw?.sourceType ?? 'MANUAL').trim(),
    sourceRefId: toNullableNumber(raw?.sourceRefId),
    buildingId: toNullableNumber(raw?.buildingId),
    buildingName: String(raw?.buildingName ?? '').trim(),
    locationId: toNullableNumber(raw?.locationId),
    locationFullPath: String(
      raw?.locationPath ?? raw?.locationFullPath ?? raw?.locationName ?? raw?.fullPath ?? '',
    ).trim(),
    assetId: raw?.assetId ? String(raw.assetId).trim() : null,
    assetDescs: String(raw?.assetDescs ?? raw?.descs ?? '').trim(),
    department: String(raw?.department ?? '').trim(),
    issueCategory: String(raw?.issueCategory ?? '').trim(),
    priority: String(raw?.priority ?? 'MEDIUM').trim(),
    status: String(raw?.status ?? 'OPEN').trim(),
    title: String(raw?.title ?? raw?.jadwalPerawatan ?? '').trim(),
    description: String(raw?.description ?? raw?.logMasalah ?? '').trim(),
    pic: String(raw?.pic ?? '').trim(),
    reportedBy: String(raw?.reportedBy ?? '').trim(),
    reportedDate: String(raw?.reportedDate ?? raw?.tglTransaksi ?? '').trim(),
    slaResponseDueAt: raw?.slaResponseDueAt ? String(raw.slaResponseDueAt).trim() : null,
    slaResolutionDueAt: raw?.slaResolutionDueAt ? String(raw.slaResolutionDueAt).trim() : null,
  };
}

function mapChecklistTemplateItem(raw: any): ChecklistTemplateItem {
  const inputRaw = String(raw?.inputType ?? 'PASS_FAIL').trim().toUpperCase();
  const inputType: ChecklistInputType =
    inputRaw === 'NUMERIC_RANGE' || inputRaw === 'TEXT' ? inputRaw : 'PASS_FAIL';
  const prioRaw = String(raw?.defaultPriority ?? 'MEDIUM').trim().toUpperCase();
  const defaultPriority: WorkOrderPriority =
    prioRaw === 'LOW' || prioRaw === 'MEDIUM' || prioRaw === 'HIGH' || prioRaw === 'CRITICAL'
      ? prioRaw
      : 'MEDIUM';
  return {
    itemId: Number(raw?.itemId ?? 0),
    templateId: Number(raw?.templateId ?? 0),
    sortOrder: Number(raw?.sortOrder ?? 0) || 0,
    label: String(raw?.label ?? '').trim(),
    inputType,
    minValue: toNullableNumber(raw?.minValue),
    maxValue: toNullableNumber(raw?.maxValue),
    unit: raw?.unit ? String(raw.unit).trim() : null,
    requirePhotoAlways: toYN(raw?.requirePhotoAlways, 'N'),
    requirePhotoOnFail: toYN(raw?.requirePhotoOnFail, 'Y'),
    defaultPriority,
    defaultCategory: raw?.defaultCategory ? String(raw.defaultCategory).trim() : null,
    isActive: toYN(raw?.isActive, 'Y'),
  };
}

function mapChecklistTemplate(raw: any): ChecklistTemplate {
  const targetRaw = String(raw?.targetType ?? 'LOCATION').trim().toUpperCase();
  const items = Array.isArray(raw?.items)
    ? raw.items.map(mapChecklistTemplateItem).sort((a: ChecklistTemplateItem, b: ChecklistTemplateItem) => a.sortOrder - b.sortOrder)
    : [];
  return {
    templateId: Number(raw?.templateId ?? 0),
    buildingId: toNullableNumber(raw?.buildingId),
    buildingName: String(raw?.buildingName ?? '').trim(),
    code: String(raw?.code ?? '').trim(),
    name: String(raw?.name ?? 'Checklist').trim(),
    department: String(raw?.department ?? 'GENERAL').trim().toUpperCase(),
    targetType: targetRaw === 'ASSET' ? 'ASSET' : 'LOCATION',
    requireQrScan: toYN(raw?.requireQrScan, 'Y'),
    autoVerifyOnPass: toYN(raw?.autoVerifyOnPass, 'Y'),
    autoCreateFinding: toYN(raw?.autoCreateFinding, 'Y'),
    description: String(raw?.description ?? '').trim(),
    isActive: toYN(raw?.isActive, 'Y'),
    items,
  };
}

function mapChecklistSchedule(raw: any): ChecklistScheduleItem {
  const targetRaw = String(raw?.targetType ?? (raw?.locationId ? 'LOCATION' : 'ASSET'))
    .trim()
    .toUpperCase();
  return {
    scheduleId: Number(raw?.scheduleId ?? 0),
    templateId: Number(raw?.templateId ?? 0),
    templateCode: String(raw?.templateCode ?? '').trim(),
    templateName: String(raw?.templateName ?? raw?.name ?? 'Checklist').trim(),
    department: String(raw?.department ?? 'GENERAL').trim(),
    targetType: targetRaw === 'ASSET' ? 'ASSET' : 'LOCATION',
    requireQrScan: toYN(raw?.requireQrScan, 'Y'),
    buildingId: Number(raw?.buildingId ?? 0),
    buildingName: String(raw?.buildingName ?? '').trim(),
    assetId: raw?.assetId ? String(raw.assetId).trim() : null,
    assetName: String(raw?.assetName ?? raw?.assetDescs ?? raw?.descs ?? '').trim(),
    locationId: toNullableNumber(raw?.locationId),
    locationName: String(raw?.locationName ?? '').trim(),
    locationFullPath: String(
      raw?.locationPath ?? raw?.locationFullPath ?? raw?.fullPath ?? raw?.locationName ?? '',
    ).trim(),
    locationQrCode: raw?.locationQrCode || raw?.qrCode ? String(raw.locationQrCode ?? raw.qrCode).trim() : null,
    frequency: String(raw?.frequency ?? 'DAILY').trim().toUpperCase(),
    shiftName: raw?.shiftName ? String(raw.shiftName).trim().toUpperCase() : null,
    dueTime: String(raw?.dueTime ?? '17:00').trim(),
    assignedPic: raw?.assignedPic ? String(raw.assignedPic).trim() : null,
    isActive: toYN(raw?.isActive, 'Y'),
  };
}

function mapChecklistRunSummary(raw: any): ChecklistRunSummary {
  const statusRaw = String(raw?.status ?? 'SCHEDULED').trim().toUpperCase();
  const validStatuses: ChecklistRunStatus[] = [
    'SCHEDULED',
    'IN_PROGRESS',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
    'OVERDUE',
  ];
  const status = validStatuses.includes(statusRaw as ChecklistRunStatus)
    ? (statusRaw as ChecklistRunStatus)
    : 'SCHEDULED';

  return {
    runId: Number(raw?.runId ?? 0),
    runCode: String(raw?.runCode ?? `CHK-${raw?.runId ?? ''}`).trim(),
    scheduleId: toNullableNumber(raw?.scheduleId),
    templateId: Number(raw?.templateId ?? 0),
    templateName: String(raw?.templateName ?? raw?.template?.name ?? 'Checklist Operasional').trim(),
    department: String(raw?.department ?? raw?.template?.department ?? 'GENERAL').trim(),
    requireQrScan: toYN(raw?.requireQrScan ?? raw?.template?.requireQrScan, 'Y'),
    autoVerifyOnPass: toYN(raw?.autoVerifyOnPass ?? raw?.template?.autoVerifyOnPass, 'Y'),
    autoCreateFinding: toYN(raw?.autoCreateFinding ?? raw?.template?.autoCreateFinding, 'Y'),
    buildingId: Number(raw?.buildingId ?? 0),
    buildingName: String(raw?.buildingName ?? '').trim(),
    assetId: raw?.assetId ? String(raw.assetId).trim() : null,
    assetName: String(raw?.assetName ?? raw?.assetDescs ?? raw?.descs ?? '').trim(),
    locationId: toNullableNumber(raw?.locationId),
    locationName: String(raw?.locationName ?? '').trim(),
    locationFullPath: String(
      raw?.locationPath ?? raw?.locationFullPath ?? raw?.fullPath ?? raw?.locationName ?? '',
    ).trim(),
    scheduledDate: String(raw?.scheduledDate ?? '').trim(),
    dueAt: String(raw?.dueAt ?? '').trim(),
    status,
    isLate: toYN(raw?.isLate, 'N'),
    qrVerified: toYN(raw?.qrVerified, 'N'),
    qrOverrideReason: raw?.qrOverrideReason ? String(raw.qrOverrideReason).trim() : null,
    executedBy: raw?.executedBy ? String(raw.executedBy).trim() : null,
    startedAt: raw?.startedAt ? String(raw.startedAt).trim() : null,
    submittedAt: raw?.submittedAt ? String(raw.submittedAt).trim() : null,
    verifiedBy: raw?.verifiedBy ? String(raw.verifiedBy).trim() : null,
    verifiedAt: raw?.verifiedAt ? String(raw.verifiedAt).trim() : null,
    verifyNotes: raw?.verifyNotes ? String(raw.verifyNotes).trim() : null,
    passCount: Number(raw?.passCount ?? 0) || 0,
    failCount: Number(raw?.failCount ?? 0) || 0,
  };
}

function mapChecklistRunItem(raw: any): ChecklistRunItem {
  const inputRaw = String(raw?.inputType ?? 'PASS_FAIL').trim().toUpperCase();
  const inputType: ChecklistInputType =
    inputRaw === 'NUMERIC_RANGE' || inputRaw === 'TEXT' ? inputRaw : 'PASS_FAIL';

  const resultRaw = String(raw?.result ?? '').trim().toUpperCase();
  const result: ChecklistItemResult | null =
    resultRaw === 'PASS' || resultRaw === 'FAIL' || resultRaw === 'NA' ? resultRaw : null;

  const prioRaw = String(raw?.defaultPriority ?? 'MEDIUM').trim().toUpperCase();
  const defaultPriority: WorkOrderPriority =
    prioRaw === 'LOW' || prioRaw === 'MEDIUM' || prioRaw === 'HIGH' || prioRaw === 'CRITICAL'
      ? prioRaw
      : 'MEDIUM';

  return {
    runItemId: Number(raw?.runItemId ?? 0),
    runId: Number(raw?.runId ?? 0),
    templateItemId: Number(raw?.templateItemId ?? raw?.itemId ?? 0),
    sortOrder: Number(raw?.sortOrder ?? 0) || 0,
    label: String(raw?.label ?? '').trim(),
    inputType,
    minValue: toNullableNumber(raw?.minValue),
    maxValue: toNullableNumber(raw?.maxValue),
    unit: raw?.unit ? String(raw.unit).trim() : null,
    requirePhotoAlways: toYN(raw?.requirePhotoAlways, 'N'),
    requirePhotoOnFail: toYN(raw?.requirePhotoOnFail, 'Y'),
    defaultPriority,
    defaultCategory: raw?.defaultCategory ? String(raw.defaultCategory).trim() : null,
    result,
    numericValue: toNullableNumber(raw?.numericValue),
    textValue: raw?.textValue !== null && raw?.textValue !== undefined ? String(raw.textValue) : null,
    remark: raw?.remark !== null && raw?.remark !== undefined ? String(raw.remark) : null,
    linkedLogbookId: toNullableNumber(raw?.linkedLogbookId),
    linkedTicketNo: raw?.linkedTicketNo ? String(raw.linkedTicketNo).trim() : null,
  };
}

function mapChecklistPhoto(raw: any, runIdFallback: number): ChecklistPhotoItem {
  const id = Number(raw?.id ?? raw?.photoId ?? 0);
  const runId = Number(raw?.runId ?? runIdFallback);
  const rawUrl = String(raw?.contentUrl ?? '').trim();
  const contentUrl = rawUrl || `/api/v1/checklists/photos/${id}/content`;
  return {
    id,
    runId,
    runItemId: toNullableNumber(raw?.runItemId),
    originalFileName: String(raw?.originalFileName ?? '').trim(),
    mimeType: String(raw?.mimeType ?? 'image/jpeg').trim(),
    fileSize: Number(raw?.fileSize ?? 0) || 0,
    uploadedBy: String(raw?.uploadedBy ?? '').trim(),
    uploadedAt: String(raw?.uploadedAt ?? '').trim(),
    contentUrl,
  };
}

function extractArray(data: unknown): any[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items;
    if (Array.isArray(obj.data)) return obj.data;
    if (Array.isArray(obj.runs)) return obj.runs;
    if (Array.isArray(obj.schedules)) return obj.schedules;
    if (Array.isArray(obj.photos)) return obj.photos;
  }
  return [];
}

export async function fetchMeV1(): Promise<MeV1Response> {
  const data = await requestV1Json<any>('/api/v1/me');
  const role: 'ADMIN' | 'USER' =
    String(data?.role ?? 'USER').trim().toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
  const buildings: BuildingItem[] = Array.isArray(data?.propertyScope?.buildings)
    ? data.propertyScope.buildings.map(mapBuilding)
    : [];
  const buildingIds: number[] = Array.isArray(data?.propertyScope?.buildingIds)
    ? data.propertyScope.buildingIds.map((id: unknown) => Number(id)).filter(Number.isFinite)
    : buildings.map((b) => b.buildingId);

  return {
    userId: String(data?.userId ?? '').trim(),
    role,
    isAdmin: Boolean(data?.isAdmin ?? role === 'ADMIN'),
    permissions: normalizePermissions(data?.permissions),
    propertyScope: {
      unrestricted: Boolean(data?.propertyScope?.unrestricted),
      buildingIds,
      buildings,
    },
  };
}

export async function listBuildings(): Promise<BuildingItem[]> {
  const data = await requestV1Json<any>('/api/v1/buildings');
  return extractArray(data).map(mapBuilding);
}

export async function listLocations(buildingId?: number): Promise<LocationItem[]> {
  const qs = buildQueryString({ buildingId });
  const data = await requestV1Json<any>(`/api/v1/locations${qs}`);
  return extractArray(data).map(mapLocation);
}

export async function resolveQrCodeV1(code: string): Promise<ResolvedQrV1Response> {
  const cleanCode = code.trim();
  const data = await requestV1Json<any>(
    `/api/v1/locations/resolve-qr/${encodeURIComponent(cleanCode)}`,
  );

  const activeChecklists: ResolvedQrActiveChecklist[] = Array.isArray(data?.activeChecklists)
    ? data.activeChecklists.map((c: any) => ({
        runId: Number(c?.runId ?? 0),
        runCode: String(c?.runCode ?? '').trim(),
        templateId: Number(c?.templateId ?? 0),
        templateName: String(c?.templateName ?? '').trim(),
        department: String(c?.department ?? '').trim(),
        status: String(c?.status ?? '').trim(),
        dueAt: String(c?.dueAt ?? '').trim(),
        scheduledDate: String(c?.scheduledDate ?? '').trim(),
      }))
    : [];

  const openWorkOrders: ResolvedQrOpenWorkOrder[] = Array.isArray(data?.openWorkOrders)
    ? data.openWorkOrders.map((w: any) => ({
        rowId: Number(w?.rowId ?? 0),
        assetId: w?.assetId ? String(w.assetId).trim() : null,
        locationId: toNullableNumber(w?.locationId),
        sourceType: w?.sourceType ? String(w.sourceType).trim() : undefined,
        title: String(w?.title ?? '').trim(),
        issue: String(w?.issue ?? '').trim(),
        status: String(w?.status ?? 'OPEN').trim(),
        maintenanceType: String(w?.maintenanceType ?? 'CORRECTIVE').trim(),
        priority: String(w?.priority ?? '').trim(),
        pic: String(w?.pic ?? '').trim(),
        reportedDate: String(w?.reportedDate ?? '').trim(),
      }))
    : [];

  const kind = String(data?.kind ?? '').trim().toUpperCase();
  if (kind === 'LOCATION' && data?.location) {
    return {
      kind: 'LOCATION',
      location: mapLocation(data.location),
      activeChecklists,
      openWorkOrders,
    };
  }

  if (kind === 'ASSET' && data?.asset) {
    return {
      kind: 'ASSET',
      asset: {
        rowId: Number(data.asset.rowId ?? 0),
        assetId: String(data.asset.assetId ?? cleanCode).trim(),
        descs: String(data.asset.descs ?? '').trim(),
        category: String(data.asset.category ?? '').trim(),
        region: String(data.asset.region ?? '').trim(),
        businessUnit: String(data.asset.businessUnit ?? '').trim(),
        location: String(data.asset.location ?? '').trim(),
        pic: String(data.asset.pic ?? '').trim(),
        buildingId: toNullableNumber(data.asset.buildingId),
        locationId: toNullableNumber(data.asset.locationId),
      },
      activeChecklists,
      openWorkOrders,
    };
  }

  throw new BommsV1Error(404, `Kode QR "${cleanCode}" tidak ditemukan`);
}

export async function createWorkOrderV1(
  payload: CreateWorkOrderV1Payload,
): Promise<WorkOrderV1Item> {
  const data = await requestV1Json<any>('/api/v1/work-orders', {
    method: 'POST',
    body: payload,
  });
  const raw = data?.workOrder ?? data?.item ?? data;
  return mapWorkOrder(raw);
}

export async function listWorkOrdersV1(
  params: ListWorkOrdersV1Params = {},
): Promise<WorkOrderV1Item[]> {
  const qs = buildQueryString({
    buildingId: params.buildingId,
    locationId: params.locationId,
    assetId: params.assetId,
    sourceType: params.sourceType,
    status: params.status,
    department: params.department,
    priority: params.priority,
    search: params.search,
    page: params.page,
    limit: params.limit,
  });
  const data = await requestV1Json<any>(`/api/v1/work-orders${qs}`);
  return extractArray(data).map(mapWorkOrder);
}

export async function uploadWorkOrderPhotosV1(
  rowId: number | string,
  phase: PhotoPhase,
  files: LocalPhotoFile[],
  clientPhotoIds?: string[],
): Promise<{ ok: boolean; message: string; uploadedCount: number; photos: Array<{ id: number; clientPhotoId?: string | null }> }> {
  const token = await requireAuthToken();
  const formData = new FormData();
  formData.append('phase', phase);
  if (clientPhotoIds && clientPhotoIds.length > 0) {
    formData.append('clientPhotoIds', JSON.stringify(clientPhotoIds));
  }
  for (const file of files) {
    formData.append('photos', {
      uri: file.uri,
      name: file.fileName,
      type: file.mimeType,
    } as any);
  }

  const response = await fetch(
    `${API_BASE_URL}/api/v1/work-orders/${encodeURIComponent(String(rowId))}/photos`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    },
  );

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message
      ? String(data.message)
      : `Gagal mengunggah foto (${response.status})`;
    throw new BommsV1Error(response.status, message);
  }

  const photos = extractArray(data);
  return {
    ok: true,
    message: data?.message ? String(data.message) : 'Foto berhasil diunggah',
    uploadedCount: photos.length || files.length,
    photos: photos.map((p: any) => ({
      id: Number(p?.id ?? 0),
      clientPhotoId: p?.clientPhotoId ? String(p.clientPhotoId) : null,
    })),
  };
}

export async function listChecklistTemplates(
  buildingId?: number,
): Promise<ChecklistTemplate[]> {
  const qs = buildQueryString({ buildingId });
  const data = await requestV1Json<any>(`/api/v1/checklists/templates${qs}`);
  return extractArray(data).map(mapChecklistTemplate);
}

export async function listChecklistSchedules(
  buildingId?: number,
): Promise<ChecklistScheduleItem[]> {
  const qs = buildQueryString({ buildingId });
  const data = await requestV1Json<any>(`/api/v1/checklists/schedules${qs}`);
  return extractArray(data).map(mapChecklistSchedule);
}

export interface OperationalAlert {
  alertId: number;
  buildingId: number;
  buildingName: string;
  kind: 'SLA_RESPONSE' | 'SLA_RESOLUTION' | 'CHECKLIST_OVERDUE' | 'PM_OVERDUE';
  severity: 'WARNING' | 'BREACH' | 'OVERDUE';
  mobileScreen: 'complaint' | 'work-order' | 'checklist-run' | 'checklist-schedule' | 'pm-schedule';
  mobileTarget: string;
  targetDate: string | null;
  createdAt: string;
  readAt: string | null;
}

export function listOperationalAlerts(beforeId?: number) {
  return requestV1Json<{ items: OperationalAlert[]; nextBeforeId: number | null }>(
    `/api/v1/operational-alerts${buildQueryString({ beforeId })}`,
  );
}

export function readOperationalAlert(alertId: string) {
  return requestV1Json<OperationalAlert>(`/api/v1/operational-alerts/${alertId}/read`, { method: 'PATCH' });
}

interface StaffTicketPreview {
  title: string;
  description: string;
  status: string;
}

export async function getOperationalAlertSubject(alert: OperationalAlert) {
  const target = encodeURIComponent(alert.mobileTarget);
  switch (alert.mobileScreen) {
    case 'complaint': {
      const { complaint } = await requestV1Json<{ complaint: StaffTicketPreview }>(
        `/api/v1/complaints/${target}`,
      );
      return { title: complaint.title, status: complaint.status, description: complaint.description };
    }
    case 'work-order': {
      const { workOrder } = await requestV1Json<{ workOrder: StaffTicketPreview }>(
        `/api/v1/work-orders/${target}`,
      );
      return { title: workOrder.title, status: workOrder.status, description: workOrder.description };
    }
    case 'pm-schedule': {
      const pm = await requestV1Json<{
        title: string | null; nextDueDate: string | null; pic: string | null;
        assetDescription: string | null; assetId: string; isActive: string;
      }>(`/api/v1/operations/pm-schedules/${target}`);
      return {
        title: pm.title || pm.assetDescription || pm.assetId,
        status: pm.isActive === 'Y' ? 'Aktif' : 'Nonaktif',
        description: [pm.assetId, pm.nextDueDate && `Tenggat saat ini ${pm.nextDueDate}`,
          pm.pic && `PIC ${pm.pic}`].filter(Boolean).join(' · '),
        assetId: pm.assetId,
      };
    }
    default: return null;
  }
}

export async function listChecklistRuns(
  params: ListChecklistRunsParams = {},
): Promise<ChecklistRunSummary[]> {
  const qs = buildQueryString({
    buildingId: params.buildingId,
    locationId: params.locationId,
    assetId: params.assetId,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    department: params.department,
    status: params.status,
    mineOnly: params.mineOnly ? 'true' : undefined,
  });
  const data = await requestV1Json<any>(`/api/v1/checklists/runs${qs}`);
  return extractArray(data).map(mapChecklistRunSummary);
}

export async function startChecklistRun(
  payload: StartChecklistRunPayload,
): Promise<ChecklistRunDetail> {
  const data = await requestV1Json<any>('/api/v1/checklists/runs/start', {
    method: 'POST',
    body: payload,
  });
  const rawRun = data?.run ?? data;
  const summary = mapChecklistRunSummary(rawRun);
  const rawItems = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(rawRun?.items)
      ? rawRun.items
      : [];
  const rawPhotos = Array.isArray(data?.photos)
    ? data.photos
    : Array.isArray(rawRun?.photos)
      ? rawRun.photos
      : [];
  return {
    ...summary,
    items: rawItems.map(mapChecklistRunItem),
    photos: rawPhotos.map((p: any) => mapChecklistPhoto(p, summary.runId)),
  };
}

export async function getChecklistRun(runId: number | string): Promise<ChecklistRunDetail> {
  const data = await requestV1Json<any>(
    `/api/v1/checklists/runs/${encodeURIComponent(String(runId))}`,
  );
  const rawRun = data?.run ?? data;
  const summary = mapChecklistRunSummary(rawRun);
  const rawItems = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(rawRun?.items)
      ? rawRun.items
      : [];
  const rawPhotos = Array.isArray(data?.photos)
    ? data.photos
    : Array.isArray(rawRun?.photos)
      ? rawRun.photos
      : [];
  return {
    ...summary,
    items: rawItems
      .map(mapChecklistRunItem)
      .sort((a: ChecklistRunItem, b: ChecklistRunItem) => a.sortOrder - b.sortOrder),
    photos: rawPhotos.map((p: any) => mapChecklistPhoto(p, summary.runId)),
  };
}

export async function saveChecklistRunItems(
  runId: number | string,
  items: SaveChecklistRunItemInput[],
  clientRequestId?: string,
): Promise<ChecklistRunDetail> {
  const data = await requestV1Json<any>(
    `/api/v1/checklists/runs/${encodeURIComponent(String(runId))}/items`,
    {
      method: 'PATCH',
      body: clientRequestId ? { items, clientRequestId } : { items },
    },
  );
  const rawRun = data?.run ?? data;
  const summary = mapChecklistRunSummary(rawRun);
  const rawItems = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(rawRun?.items)
      ? rawRun.items
      : [];
  const rawPhotos = Array.isArray(data?.photos)
    ? data.photos
    : Array.isArray(rawRun?.photos)
      ? rawRun.photos
      : [];
  return {
    ...summary,
    items: rawItems
      .map(mapChecklistRunItem)
      .sort((a: ChecklistRunItem, b: ChecklistRunItem) => a.sortOrder - b.sortOrder),
    photos: rawPhotos.map((p: any) => mapChecklistPhoto(p, summary.runId)),
  };
}

export async function uploadChecklistRunPhotos(
  runId: number | string,
  files: LocalPhotoFile[],
  runItemId?: number | null,
  options?: {
    templateItemId?: number | null;
    clientPhotoIds?: string[];
  },
): Promise<ChecklistPhotoItem[]> {
  const token = await requireAuthToken();
  const formData = new FormData();
  if (runItemId !== undefined && runItemId !== null) {
    formData.append('runItemId', String(runItemId));
  }
  if (options?.templateItemId !== undefined && options.templateItemId !== null) {
    formData.append('templateItemId', String(options.templateItemId));
  }
  if (options?.clientPhotoIds && options.clientPhotoIds.length > 0) {
    formData.append('clientPhotoIds', JSON.stringify(options.clientPhotoIds));
  }
  for (const file of files) {
    formData.append('photos', {
      uri: file.uri,
      name: file.fileName,
      type: file.mimeType,
    } as any);
  }

  const response = await fetch(
    `${API_BASE_URL}/api/v1/checklists/runs/${encodeURIComponent(String(runId))}/photos`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    },
  );

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data?.message
      ? String(data.message)
      : `Gagal mengunggah foto checklist (${response.status})`;
    throw new BommsV1Error(response.status, message);
  }

  return extractArray(data).map((p) => mapChecklistPhoto(p, Number(runId)));
}

export async function submitChecklistRun(
  runId: number | string,
  items?: SaveChecklistRunItemInput[],
  clientSubmitId?: string,
): Promise<SubmitChecklistRunResponse> {
  const payload: Record<string, unknown> = {};
  if (items && items.length > 0) {
    payload.items = items;
  }
  if (clientSubmitId) {
    payload.clientSubmitId = clientSubmitId;
  }
  const data = await requestV1Json<any>(
    `/api/v1/checklists/runs/${encodeURIComponent(String(runId))}/submit`,
    {
      method: 'POST',
      body: payload,
    },
  );
  const rawRun = data?.run ?? data;
  const run = mapChecklistRunSummary(rawRun);
  const rawSpawned = Array.isArray(data?.spawnedFindings)
    ? data.spawnedFindings
    : Array.isArray(data?.findings)
      ? data.findings
      : [];
  const spawnedFindings: SpawnedFindingSummary[] = rawSpawned.map((f: any) => ({
    rowId: Number(f?.rowId ?? f?.id ?? 0),
    noTransaksi: String(f?.noTransaksi ?? f?.ticketNo ?? (f?.rowId ? `#${f.rowId}` : '')).trim(),
    runItemId: toNullableNumber(f?.runItemId) ?? undefined,
    title: f?.title ? String(f.title).trim() : undefined,
  }));

  return {
    run,
    status: run.status,
    passCount: Number(data?.passCount ?? run.passCount ?? 0) || 0,
    failCount: Number(data?.failCount ?? run.failCount ?? 0) || 0,
    spawnedFindings,
    message: data?.message ? String(data.message) : 'Checklist berhasil disubmit.',
  };
}

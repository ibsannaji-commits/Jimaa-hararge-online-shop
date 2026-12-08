import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, SUPER_ADMIN_EMAIL } from '../lib/firebase';
import { logAdminAuditAction } from './auditExportService';
import {
  LiveEvent,
  LiveEventApprovalStatus,
  LiveEventClick,
  LiveEventReminder,
  LiveEventReport,
  LiveEventReportStatus,
  LiveEventScheduleState,
  Product,
  VerificationStatus,
} from '../types';
import { parseLiveStreamUrl } from '../utils/imageCompressor';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function generateLiveId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function mapLiveEventDoc(data: Record<string, any>): LiveEvent {
  return {
    id: String(data.id),
    supplierId: String(data.supplierId),
    supplierName: String(data.supplierName || 'Verified Supplier'),
    supplierTown: String(data.supplierTown || 'Booke'),
    creatorRole: data.creatorRole === 'super_admin' ? 'super_admin' : 'supplier',
    verificationStatus: (data.verificationStatus as VerificationStatus) || 'VERIFIED',
    title: String(data.title || ''),
    description: String(data.description || ''),
    scheduledAt: String(data.scheduledAt || ''),
    scheduledAtMs: Number(data.scheduledAtMs || 0),
    liveState:
      data.liveState === 'LIVE'
        ? 'LIVE'
        : data.liveState === 'REPLAY'
        ? 'REPLAY'
        : 'UPCOMING',
    productId: String(data.productId || ''),
    productCode: data.productCode ?? null,
    productName: String(data.productName || ''),
    productCategory: data.productCategory === 'basmati' ? 'basmati' : 'fresh',
    salesUnit: data.salesUnit === 'kg' ? 'kg' : 'firii',
    platform:
      data.platform === 'tiktok'
        ? 'tiktok'
        : data.platform === 'facebook'
        ? 'facebook'
        : 'youtube',
    sourceUrl: String(data.sourceUrl || ''),
    embedUrl: data.embedUrl ?? null,
    thumbnailUrl: data.thumbnailUrl ?? null,
    approvalStatus: (data.approvalStatus as LiveEventApprovalStatus) || 'PENDING',
    isHidden: Boolean(data.isHidden),
    adminNote: data.adminNote ?? null,
    reviewedByUid: data.reviewedByUid ?? null,
    reviewedAt: data.reviewedAt ?? null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapReminderDoc(data: Record<string, any>): LiveEventReminder {
  return {
    id: String(data.id),
    eventId: String(data.eventId),
    userId: String(data.userId),
    eventTitle: String(data.eventTitle || ''),
    scheduledAt: String(data.scheduledAt || ''),
    createdAt: tsToIso(data.createdAt),
  };
}

function mapClickDoc(data: Record<string, any>): LiveEventClick {
  return {
    id: String(data.id),
    eventId: String(data.eventId),
    clickType: data.clickType === 'WHATSAPP' ? 'WHATSAPP' : 'WEBSITE',
    productId: String(data.productId || ''),
    userId: String(data.userId || ''),
    createdAt: tsToIso(data.createdAt),
  };
}

function mapReportDoc(data: Record<string, any>): LiveEventReport {
  return {
    id: String(data.id),
    eventId: String(data.eventId),
    eventTitle: String(data.eventTitle || ''),
    supplierId: String(data.supplierId || ''),
    reporterId: String(data.reporterId || ''),
    reporterName: String(data.reporterName || ''),
    reason: String(data.reason || ''),
    status: (data.status as LiveEventReportStatus) || 'OPEN',
    adminNote: data.adminNote ?? null,
    resolvedByUid: data.resolvedByUid ?? null,
    resolvedAt: data.resolvedAt ?? null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

// =========================================================================
// 1. LIVE EVENTS QUERIES (PUBLIC / SUPPLIER / SUPER ADMIN)
// =========================================================================

export async function fetchPublicLiveEvents(): Promise<LiveEvent[]> {
  const path = 'live_events';
  try {
    const q = query(
      collection(db, 'live_events'),
      where('approvalStatus', '==', 'APPROVED'),
      where('isHidden', '==', false),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLiveEventDoc(d.data()))
      .sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMySupplierLiveEvents(supplierId: string): Promise<LiveEvent[]> {
  const path = 'live_events';
  try {
    const q = query(
      collection(db, 'live_events'),
      where('supplierId', '==', supplierId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLiveEventDoc(d.data()))
      .sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllLiveEvents(): Promise<LiveEvent[]> {
  const path = 'live_events';
  try {
    const snap = await getDocs(collection(db, 'live_events'));
    return snap.docs
      .map((d) => mapLiveEventDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =========================================================================
// 2. CREATE / UPDATE / MODERATE LIVE EVENTS
// =========================================================================

export async function createLiveEvent(params: {
  supplierId: string;
  supplierName: string;
  supplierTown: string;
  creatorRole: 'supplier' | 'super_admin';
  verificationStatus: VerificationStatus;
  title: string;
  description: string;
  scheduledAt: string; // ISO string or datetime-local string
  liveState?: LiveEventScheduleState;
  product: Product;
  streamUrl: string;
}): Promise<LiveEvent> {
  const cleanTitle = params.title.trim().slice(0, 140);
  if (cleanTitle.length < 2) {
    throw new Error('Event title must be at least 2 characters.');
  }

  const parsedDate = new Date(params.scheduledAt);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error('Please choose a valid event date and time.');
  }

  if (params.creatorRole === 'supplier' && params.verificationStatus !== 'VERIFIED') {
    throw new Error('Only VERIFIED ("Mirkanaa\'e") suppliers can create live events.');
  }

  const parsedStream = parseLiveStreamUrl(params.streamUrl);
  const eventId = generateLiveId('live');
  const nowIso = new Date().toISOString();
  const scheduledIso = parsedDate.toISOString();
  const approvalStatus: LiveEventApprovalStatus =
    params.creatorRole === 'super_admin' ? 'APPROVED' : 'PENDING';
  const initialLiveState: LiveEventScheduleState = params.liveState || 'UPCOMING';

  const payload = {
    id: eventId,
    supplierId: params.supplierId,
    supplierName: params.supplierName.trim().slice(0, 120) || 'Verified Supplier',
    supplierTown: params.supplierTown.trim().slice(0, 100) || 'Booke',
    creatorRole: params.creatorRole,
    verificationStatus: params.creatorRole === 'super_admin' ? 'VERIFIED' : params.verificationStatus,
    title: cleanTitle,
    description: params.description.trim().slice(0, 1200),
    scheduledAt: scheduledIso,
    scheduledAtMs: parsedDate.getTime(),
    liveState: initialLiveState,
    productId: params.product.id,
    productCode: params.product.code || null,
    productName: params.product.name.slice(0, 120),
    productCategory: params.product.category === 'basmati' ? 'basmati' : 'fresh',
    salesUnit: params.product.salesUnit === 'kg' ? 'kg' : 'firii',
    platform: parsedStream.platform,
    sourceUrl: parsedStream.canonicalUrl,
    embedUrl: parsedStream.embedUrl,
    thumbnailUrl: parsedStream.thumbnailUrl,
    approvalStatus,
    isHidden: false,
    adminNote: null,
    reviewedByUid: params.creatorRole === 'super_admin' ? params.supplierId : null,
    reviewedAt: params.creatorRole === 'super_admin' ? nowIso : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'live_events', eventId), payload);
    return {
      ...payload,
      createdAt: nowIso,
      updatedAt: nowIso,
    } as LiveEvent;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `live_events/${eventId}`);
  }
}

export async function updateOwnLiveEvent(params: {
  eventId: string;
  title?: string;
  description?: string;
  scheduledAt?: string;
  liveState?: LiveEventScheduleState;
  streamUrl?: string;
}): Promise<void> {
  const path = `live_events/${params.eventId}`;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof params.title === 'string') {
    const clean = params.title.trim().slice(0, 140);
    if (clean.length < 2) throw new Error('Title must be at least 2 characters.');
    patch.title = clean;
  }
  if (typeof params.description === 'string') {
    patch.description = params.description.trim().slice(0, 1200);
  }
  if (typeof params.scheduledAt === 'string') {
    const parsedDate = new Date(params.scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error('Invalid event date/time.');
    }
    patch.scheduledAt = parsedDate.toISOString();
    patch.scheduledAtMs = parsedDate.getTime();
  }
  if (params.liveState) {
    patch.liveState = params.liveState;
  }
  if (typeof params.streamUrl === 'string' && params.streamUrl.trim()) {
    const parsedStream = parseLiveStreamUrl(params.streamUrl);
    patch.platform = parsedStream.platform;
    patch.sourceUrl = parsedStream.canonicalUrl;
    patch.embedUrl = parsedStream.embedUrl;
    patch.thumbnailUrl = parsedStream.thumbnailUrl;
  }

  try {
    await updateDoc(doc(db, 'live_events', params.eventId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOwnDraftLiveEvent(eventId: string): Promise<void> {
  const path = `live_events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'live_events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminReviewLiveEvent(params: {
  eventId: string;
  decision: 'APPROVED' | 'REJECTED';
  adminUid: string;
  adminNote?: string;
}): Promise<void> {
  const path = `live_events/${params.eventId}`;
  try {
    await updateDoc(doc(db, 'live_events', params.eventId), {
      approvalStatus: params.decision,
      adminNote: params.adminNote?.trim().slice(0, 400) || null,
      reviewedByUid: params.adminUid,
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'MODERATION',
        action: params.decision === 'APPROVED' ? 'APPROVE_LIVE_EVENT' : 'REJECT_LIVE_EVENT',
        targetCollection: 'live_events',
        targetId: params.eventId,
        targetLabel: params.eventId,
        summary: `Live event ${params.decision}${params.adminNote ? `: ${params.adminNote}` : ''}`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateLiveEventState(
  eventId: string,
  liveState: LiveEventScheduleState
): Promise<void> {
  const path = `live_events/${eventId}`;
  try {
    await updateDoc(doc(db, 'live_events', eventId), {
      liveState,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminToggleLiveEventHidden(
  eventId: string,
  isHidden: boolean
): Promise<void> {
  const path = `live_events/${eventId}`;
  try {
    await updateDoc(doc(db, 'live_events', eventId), {
      isHidden,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteLiveEvent(eventId: string): Promise<void> {
  const path = `live_events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'live_events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 3. REMINDERS ("REMIND ME") & ORDER CLICKS ANALYTICS
// =========================================================================

export async function fetchMyLiveEventReminders(userId: string): Promise<LiveEventReminder[]> {
  const path = 'live_event_reminders';
  try {
    const q = query(
      collection(db, 'live_event_reminders'),
      where('userId', '==', userId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapReminderDoc(d.data()))
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleLiveEventReminder(params: {
  event: LiveEvent;
  userId: string;
  currentlySaved: boolean;
}): Promise<boolean> {
  const reminderId = `${params.event.id}_${params.userId}`;
  const path = `live_event_reminders/${reminderId}`;

  try {
    if (params.currentlySaved) {
      await deleteDoc(doc(db, 'live_event_reminders', reminderId));
      return false;
    }

    await setDoc(doc(db, 'live_event_reminders', reminderId), {
      id: reminderId,
      eventId: params.event.id,
      userId: params.userId,
      eventTitle: params.event.title.slice(0, 140),
      scheduledAt: params.event.scheduledAt,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminFetchAllLiveEventReminders(): Promise<LiveEventReminder[]> {
  const path = 'live_event_reminders';
  try {
    const snap = await getDocs(collection(db, 'live_event_reminders'));
    return snap.docs.map((d) => mapReminderDoc(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordLiveEventOrderClick(params: {
  eventId: string;
  clickType: 'WEBSITE' | 'WHATSAPP';
  productId: string;
  userId: string;
}): Promise<void> {
  const clickId = generateLiveId('lclk');
  try {
    await setDoc(doc(db, 'live_event_clicks', clickId), {
      id: clickId,
      eventId: params.eventId,
      clickType: params.clickType,
      productId: params.productId,
      userId: params.userId,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function adminFetchAllLiveEventClicks(): Promise<LiveEventClick[]> {
  const path = 'live_event_clicks';
  try {
    const snap = await getDocs(collection(db, 'live_event_clicks'));
    return snap.docs.map((d) => mapClickDoc(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =========================================================================
// 4. MODERATION REPORTS
// =========================================================================

export async function submitLiveEventReport(params: {
  event: LiveEvent;
  reporterId: string;
  reporterName: string;
  reason: string;
}): Promise<void> {
  const cleanReason = params.reason.trim().slice(0, 500);
  if (cleanReason.length < 4) {
    throw new Error('Please describe the issue (minimum 4 characters).');
  }

  const reportId = generateLiveId('lrep');
  const path = `live_event_reports/${reportId}`;
  try {
    await setDoc(doc(db, 'live_event_reports', reportId), {
      id: reportId,
      eventId: params.event.id,
      eventTitle: params.event.title.slice(0, 140),
      supplierId: params.event.supplierId,
      reporterId: params.reporterId,
      reporterName: params.reporterName.trim().slice(0, 120) || 'Marketplace User',
      reason: cleanReason,
      status: 'OPEN',
      adminNote: null,
      resolvedByUid: null,
      resolvedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminFetchAllLiveEventReports(): Promise<LiveEventReport[]> {
  const path = 'live_event_reports';
  try {
    const snap = await getDocs(collection(db, 'live_event_reports'));
    return snap.docs
      .map((d) => mapReportDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminResolveLiveEventReport(params: {
  reportId: string;
  status: 'RESOLVED' | 'DISMISSED';
  adminUid: string;
  adminNote?: string;
}): Promise<void> {
  const path = `live_event_reports/${params.reportId}`;
  try {
    await updateDoc(doc(db, 'live_event_reports', params.reportId), {
      status: params.status,
      adminNote: params.adminNote?.trim().slice(0, 400) || null,
      resolvedByUid: params.adminUid,
      resolvedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

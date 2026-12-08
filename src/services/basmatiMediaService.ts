import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage, SUPER_ADMIN_EMAIL } from '../lib/firebase';
import { logAdminAuditAction } from './auditExportService';
import {
  BasmatiMediaApprovalStatus,
  BasmatiMediaItem,
  BasmatiMediaScope,
} from '../types';
import {
  compressBasmatiPhotoToBlobs,
  parseExternalVideoUrl,
  validateAndInspectBasmatiVideo,
} from '../utils/imageCompressor';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function generateMediaId(): string {
  return `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function mapBasmatiMediaDoc(data: Record<string, any>): BasmatiMediaItem {
  return {
    id: String(data.id),
    scope: data.scope === 'page' ? 'page' : 'grade',
    gradeId: data.gradeId ?? null,
    gradeName: data.gradeName ?? null,
    mediaType:
      data.mediaType === 'video'
        ? 'video'
        : data.mediaType === 'video_link'
        ? 'video_link'
        : 'photo',
    videoPlatform: data.videoPlatform ?? null,
    storagePath: data.storagePath ?? null,
    thumbStoragePath: data.thumbStoragePath ?? null,
    mediaUrl: String(data.mediaUrl || ''),
    embedUrl: data.embedUrl ?? null,
    thumbnailUrl: data.thumbnailUrl ?? null,
    caption: data.caption ?? null,
    captionOm: data.captionOm ?? null,
    captionAm: data.captionAm ?? null,
    mimeType: data.mimeType ?? null,
    fileSizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : null,
    durationSeconds: typeof data.durationSeconds === 'number' ? data.durationSeconds : null,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 100,
    isHidden: Boolean(data.isHidden),
    approvalStatus:
      (data.approvalStatus as BasmatiMediaApprovalStatus) || 'PENDING',
    adminNote: data.adminNote ?? null,
    uploaderUid: String(data.uploaderUid || ''),
    uploaderName: String(data.uploaderName || 'Marketplace'),
    uploaderRole: data.uploaderRole === 'super_admin' ? 'super_admin' : 'supplier',
    reviewedByUid: data.reviewedByUid ?? null,
    reviewedAt: data.reviewedAt ?? null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function sortGalleryItems(items: BasmatiMediaItem[]): BasmatiMediaItem[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Public visitors & customers can ONLY query APPROVED + non-hidden media items.
 */
export async function fetchPublicApprovedBasmatiMedia(): Promise<BasmatiMediaItem[]> {
  const path = 'basmati_media';
  try {
    const q = query(
      collection(db, 'basmati_media'),
      where('approvalStatus', '==', 'APPROVED'),
      where('isHidden', '==', false)
    );
    const snap = await getDocs(q);
    return sortGalleryItems(snap.docs.map((d) => mapBasmatiMediaDoc(d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Suppliers query strictly their own uploaded Basmati media items (including PENDING & REJECTED).
 */
export async function fetchSupplierOwnBasmatiMedia(
  uid: string
): Promise<BasmatiMediaItem[]> {
  const path = 'basmati_media';
  try {
    const q = query(collection(db, 'basmati_media'), where('uploaderUid', '==', uid));
    const snap = await getDocs(q);
    return sortGalleryItems(snap.docs.map((d) => mapBasmatiMediaDoc(d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Super Admin fetches all Basmati media items across all statuses & hidden states.
 */
export async function adminFetchAllBasmatiMedia(): Promise<BasmatiMediaItem[]> {
  const path = 'basmati_media';
  try {
    const snap = await getDocs(collection(db, 'basmati_media'));
    return sortGalleryItems(snap.docs.map((d) => mapBasmatiMediaDoc(d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadBasmatiMediaFile(params: {
  file: File;
  scope: BasmatiMediaScope;
  gradeId?: string | null;
  gradeName?: string | null;
  caption?: string;
  captionOm?: string;
  captionAm?: string;
  sortOrder?: number;
  uploaderUid: string;
  uploaderName: string;
  uploaderRole: 'super_admin' | 'supplier';
}): Promise<BasmatiMediaItem> {
  const mediaId = generateMediaId();
  const path = `basmati_media/${mediaId}`;

  const isVideoFile =
    params.file.type.toLowerCase() === 'video/mp4' ||
    /\.mp4$/i.test(params.file.name);

  if (params.uploaderRole === 'supplier' && params.scope !== 'grade') {
    throw new Error('Suppliers can upload media for their own Basmati grades only.');
  }
  if (params.scope === 'grade' && (!params.gradeId || !params.gradeName)) {
    throw new Error('Please choose a Basmati grade for this upload.');
  }

  let storagePath: string;
  let thumbStoragePath: string | null = null;
  let mediaUrl: string;
  let thumbnailUrl: string | null = null;
  let mimeType: string;
  let fileSizeBytes: number;
  let durationSeconds: number | null = null;

  if (isVideoFile) {
    const inspected = await validateAndInspectBasmatiVideo(params.file);
    durationSeconds = inspected.durationSeconds;
    fileSizeBytes = params.file.size;
    mimeType = 'video/mp4';
    storagePath = `basmati_media/${params.uploaderUid}/${mediaId}.mp4`;

    const videoRef = ref(storage, storagePath);
    await uploadBytes(videoRef, params.file, { contentType: 'video/mp4' });
    mediaUrl = await getDownloadURL(videoRef);

    if (inspected.posterBlob && inspected.posterMime && inspected.posterExt) {
      thumbStoragePath = `basmati_media_thumbs/${params.uploaderUid}/${mediaId}_thumb.${inspected.posterExt}`;
      const posterRef = ref(storage, thumbStoragePath);
      await uploadBytes(posterRef, inspected.posterBlob, {
        contentType: inspected.posterMime,
      });
      thumbnailUrl = await getDownloadURL(posterRef);
    }
  } else {
    const compressed = await compressBasmatiPhotoToBlobs(params.file);
    mimeType = compressed.mainMime;
    fileSizeBytes = compressed.compressedBytes;

    storagePath = `basmati_media/${params.uploaderUid}/${mediaId}.${compressed.mainExt}`;
    thumbStoragePath = `basmati_media_thumbs/${params.uploaderUid}/${mediaId}_thumb.${compressed.thumbExt}`;

    const mainRef = ref(storage, storagePath);
    const thumbRef = ref(storage, thumbStoragePath);

    await Promise.all([
      uploadBytes(mainRef, compressed.mainBlob, { contentType: compressed.mainMime }),
      uploadBytes(thumbRef, compressed.thumbBlob, { contentType: compressed.thumbMime }),
    ]);

    const [mainUrl, tUrl] = await Promise.all([
      getDownloadURL(mainRef),
      getDownloadURL(thumbRef),
    ]);

    mediaUrl = mainUrl;
    thumbnailUrl = tUrl;
  }

  const approvalStatus: BasmatiMediaApprovalStatus =
    params.uploaderRole === 'super_admin' ? 'APPROVED' : 'PENDING';

  const nowIso = new Date().toISOString();
  const payload = {
    id: mediaId,
    scope: params.scope,
    gradeId: params.scope === 'grade' ? params.gradeId ?? null : null,
    gradeName: params.scope === 'grade' ? params.gradeName ?? null : null,
    mediaType: isVideoFile ? ('video' as const) : ('photo' as const),
    videoPlatform: null,
    storagePath,
    thumbStoragePath,
    mediaUrl,
    embedUrl: null,
    thumbnailUrl,
    caption: params.caption?.trim().slice(0, 300) || null,
    captionOm: params.captionOm?.trim().slice(0, 300) || null,
    captionAm: params.captionAm?.trim().slice(0, 300) || null,
    mimeType,
    fileSizeBytes,
    durationSeconds,
    sortOrder: Math.max(0, Math.min(100000, Math.round(Number(params.sortOrder ?? 100)))),
    isHidden: false,
    approvalStatus,
    adminNote: null,
    uploaderUid: params.uploaderUid,
    uploaderName: params.uploaderName.trim().slice(0, 120) || 'Marketplace',
    uploaderRole: params.uploaderRole,
    reviewedByUid: params.uploaderRole === 'super_admin' ? params.uploaderUid : null,
    reviewedAt: params.uploaderRole === 'super_admin' ? nowIso : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'basmati_media', mediaId), payload);
    return {
      ...payload,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    // Cleanup orphan storage objects if Firestore rejected creation (e.g. rules)
    await deleteStorageQuietly(storagePath);
    await deleteStorageQuietly(thumbStoragePath);
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addBasmatiExternalVideoLink(params: {
  url: string;
  scope: BasmatiMediaScope;
  gradeId?: string | null;
  gradeName?: string | null;
  caption?: string;
  captionOm?: string;
  captionAm?: string;
  sortOrder?: number;
  uploaderUid: string;
  uploaderName: string;
  uploaderRole: 'super_admin' | 'supplier';
}): Promise<BasmatiMediaItem> {
  if (params.uploaderRole === 'supplier' && params.scope !== 'grade') {
    throw new Error('Suppliers can attach video links for their own Basmati grades only.');
  }
  if (params.scope === 'grade' && (!params.gradeId || !params.gradeName)) {
    throw new Error('Please select a Basmati grade for this video link.');
  }

  const parsed = parseExternalVideoUrl(params.url);
  const mediaId = generateMediaId();
  const path = `basmati_media/${mediaId}`;
  const approvalStatus: BasmatiMediaApprovalStatus =
    params.uploaderRole === 'super_admin' ? 'APPROVED' : 'PENDING';
  const nowIso = new Date().toISOString();

  const payload = {
    id: mediaId,
    scope: params.scope,
    gradeId: params.scope === 'grade' ? params.gradeId ?? null : null,
    gradeName: params.scope === 'grade' ? params.gradeName ?? null : null,
    mediaType: 'video_link' as const,
    videoPlatform: parsed.platform,
    storagePath: null,
    thumbStoragePath: null,
    mediaUrl: parsed.canonicalUrl,
    embedUrl: parsed.embedUrl,
    thumbnailUrl: parsed.thumbnailUrl,
    caption: params.caption?.trim().slice(0, 300) || null,
    captionOm: params.captionOm?.trim().slice(0, 300) || null,
    captionAm: params.captionAm?.trim().slice(0, 300) || null,
    mimeType: 'text/html',
    fileSizeBytes: 0,
    durationSeconds: null,
    sortOrder: Math.max(0, Math.min(100000, Math.round(Number(params.sortOrder ?? 100)))),
    isHidden: false,
    approvalStatus,
    adminNote: null,
    uploaderUid: params.uploaderUid,
    uploaderName: params.uploaderName.trim().slice(0, 120) || 'Marketplace',
    uploaderRole: params.uploaderRole,
    reviewedByUid: params.uploaderRole === 'super_admin' ? params.uploaderUid : null,
    reviewedAt: params.uploaderRole === 'super_admin' ? nowIso : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'basmati_media', mediaId), payload);
    return {
      ...payload,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBasmatiMediaMeta(params: {
  mediaId: string;
  caption?: string | null;
  captionOm?: string | null;
  captionAm?: string | null;
  sortOrder?: number;
  isHidden?: boolean;
}): Promise<void> {
  const path = `basmati_media/${params.mediaId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.caption !== undefined) {
    updatePayload.caption = params.caption ? params.caption.trim().slice(0, 300) : null;
  }
  if (params.captionOm !== undefined) {
    updatePayload.captionOm = params.captionOm ? params.captionOm.trim().slice(0, 300) : null;
  }
  if (params.captionAm !== undefined) {
    updatePayload.captionAm = params.captionAm ? params.captionAm.trim().slice(0, 300) : null;
  }
  if (params.sortOrder !== undefined) {
    updatePayload.sortOrder = Math.max(0, Math.min(100000, Math.round(Number(params.sortOrder) || 0)));
  }
  if (params.isHidden !== undefined) {
    updatePayload.isHidden = Boolean(params.isHidden);
  }

  try {
    await updateDoc(doc(db, 'basmati_media', params.mediaId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminReviewBasmatiMedia(params: {
  mediaId: string;
  decision: 'APPROVED' | 'REJECTED';
  adminUid: string;
  adminNote?: string;
}): Promise<void> {
  const path = `basmati_media/${params.mediaId}`;
  try {
    await updateDoc(doc(db, 'basmati_media', params.mediaId), {
      approvalStatus: params.decision,
      adminNote: params.adminNote?.trim().slice(0, 400) || null,
      reviewedByUid: params.adminUid,
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'MODERATION',
        action: params.decision === 'APPROVED' ? 'APPROVE_BASMATI_MEDIA' : 'REJECT_BASMATI_MEDIA',
        targetCollection: 'basmati_media',
        targetId: params.mediaId,
        targetLabel: params.mediaId,
        summary: `Basmati media ${params.decision}${params.adminNote ? `: ${params.adminNote}` : ''}`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function deleteStorageQuietly(storagePath?: string | null): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Object already removed or unavailable
  }
}

export async function deleteBasmatiMedia(item: BasmatiMediaItem): Promise<void> {
  const path = `basmati_media/${item.id}`;
  try {
    await deleteDoc(doc(db, 'basmati_media', item.id));
    await Promise.all([
      deleteStorageQuietly(item.storagePath),
      deleteStorageQuietly(item.thumbStoragePath),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

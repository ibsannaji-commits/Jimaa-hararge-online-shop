import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, getBlob } from 'firebase/storage';
import {
  auth,
  db,
  storage,
  OperationType,
  handleFirestoreError,
  SUPER_ADMIN_EMAIL,
} from '../lib/firebase';
import { logAdminAuditAction } from './auditExportService';
import {
  P2PCommissionHistoryEntry,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  P2POrderContactPII,
  P2PSellerRating,
  P2PSellerReport,
  P2PSettings,
  P2PUnit,
} from '../types';
import { DEFAULT_P2P_SETTINGS } from '../data/initialData';
import { compressProductImage } from '../utils/imageCompressor';
import { normalizeTxId, validateProofImageFile } from './marketplaceService';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now()}-${rand}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

// =========================================================================
// 1. P2P COMMISSION SETTINGS (ADMIN-CONFIGURED ONLY — NEVER HARDCODED)
// =========================================================================

export async function fetchP2PSettings(): Promise<P2PSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'p2p'));
    if (!snap.exists()) {
      return DEFAULT_P2P_SETTINGS;
    }
    const d = snap.data();
    return {
      id: 'p2p',
      commissionRatePercent:
        typeof d.commissionRatePercent === 'number' ? d.commissionRatePercent : null,
      updatedByUid: d.updatedByUid ?? null,
      updatedByName: d.updatedByName ?? null,
      updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : null,
    };
  } catch {
    return DEFAULT_P2P_SETTINGS;
  }
}

export async function adminSaveP2PCommissionRate(params: {
  previousRatePercent: number | null;
  newRatePercent: number | null;
  adminUid: string;
  adminName: string;
  note?: string;
}): Promise<void> {
  const path = 'settings/p2p';
  const cleanRate =
    params.newRatePercent === null
      ? null
      : Math.min(100, Math.max(0, Number(params.newRatePercent)));

  if (cleanRate !== null && !Number.isFinite(cleanRate)) {
    throw new Error('Commission rate must be between 0% and 100%.');
  }

  const historyId = generateId('p2phist');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'p2p'), {
      id: 'p2p',
      commissionRatePercent: cleanRate,
      updatedByUid: params.adminUid,
      updatedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'p2p_commission_history', historyId), {
      id: historyId,
      previousRatePercent: params.previousRatePercent,
      newRatePercent: cleanRate,
      changedByUid: params.adminUid,
      changedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      note: params.note?.trim().slice(0, 300) || null,
      changedAt: serverTimestamp(),
    });
    await batch.commit();
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'COMMISSION_RATE',
        action: 'UPDATE_P2P_COMMISSION_RATE',
        targetCollection: 'settings',
        targetId: 'p2p',
        targetLabel: 'P2P Commission',
        summary: `P2P rate changed ${params.previousRatePercent ?? 'unset'}% -> ${cleanRate ?? 'unset'}%`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
        adminName: params.adminName,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchP2PCommissionHistory(): Promise<P2PCommissionHistoryEntry[]> {
  const path = 'p2p_commission_history';
  try {
    const q = query(collection(db, 'p2p_commission_history'), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          previousRatePercent:
            typeof data.previousRatePercent === 'number' ? data.previousRatePercent : null,
          newRatePercent: typeof data.newRatePercent === 'number' ? data.newRatePercent : null,
          changedByUid: data.changedByUid,
          changedByName: data.changedByName ?? null,
          note: data.note ?? null,
          changedAt: tsToIso(data.changedAt),
        } as P2PCommissionHistoryEntry;
      })
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =========================================================================
// 2. P2P LISTINGS (PHOTO UPLOAD, CREATION, SELLER MANAGEMENT, ADMIN APPROVAL)
// =========================================================================

function mapP2PListingDoc(data: Record<string, any>): P2PListing {
  return {
    id: data.id,
    sellerId: data.sellerId,
    sellerName: data.sellerName,
    title: data.title,
    description: data.description ?? null,
    quantity: Number(data.quantity ?? 0),
    unit: (data.unit as P2PUnit) || 'firii',
    location: data.location || '',
    photos: Array.isArray(data.photos) ? data.photos : [],
    sellerPrice: Number(data.sellerPrice ?? 0),
    approvedPrice: typeof data.approvedPrice === 'number' ? data.approvedPrice : null,
    approvalStatus: data.approvalStatus || 'PENDING_APPROVAL',
    adminNote: data.adminNote ?? null,
    reviewedByUid: data.reviewedByUid ?? null,
    reviewedByName: data.reviewedByName ?? null,
    reviewedAt: data.reviewedAt ?? null,
    sellerSuspended: Boolean(data.sellerSuspended),
    isActive: Boolean(data.isActive),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function uploadP2PListingPhoto(sellerUid: string, file: File): Promise<string> {
  validateProofImageFile(file);
  const compressedDataUrl = await compressProductImage(file, 900, 0.78);
  const blob = dataUrlToBlob(compressedDataUrl);
  const photoId = generateId('photo');
  const storagePath = `p2p_listings/${sellerUid}/${photoId}.jpg`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
  return await getDownloadURL(storageRef);
}

export async function createP2PListing(params: {
  sellerId: string;
  sellerName: string;
  title: string;
  description?: string;
  quantity: number;
  unit: P2PUnit;
  location: string;
  photos: string[];
  sellerPrice: number;
}): Promise<P2PListing> {
  if (!params.photos || params.photos.length === 0) {
    throw new Error('Please upload at least 1 product photo.');
  }
  const listingId = generateId('p2pl');
  const path = `p2p_listings/${listingId}`;
  try {
    await setDoc(doc(db, 'p2p_listings', listingId), {
      id: listingId,
      sellerId: params.sellerId,
      sellerName: params.sellerName.trim().slice(0, 120),
      title: params.title.trim().slice(0, 120),
      description: params.description?.trim().slice(0, 600) || null,
      quantity: Math.max(0, Number(params.quantity) || 0),
      unit: params.unit,
      location: params.location.trim().slice(0, 120),
      photos: params.photos.slice(0, 4),
      sellerPrice: Number(params.sellerPrice),
      approvedPrice: null, // Strictly null until Super Admin approves
      approvalStatus: 'PENDING_APPROVAL',
      adminNote: null,
      reviewedByUid: null,
      reviewedByName: null,
      reviewedAt: null,
      sellerSuspended: false,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'p2p_listings', listingId));
    return mapP2PListingDoc(snap.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sellerUpdateP2PListingStatusOrQty(params: {
  listingId: string;
  isActive: boolean;
  quantity: number;
}): Promise<void> {
  const path = `p2p_listings/${params.listingId}`;
  try {
    await updateDoc(doc(db, 'p2p_listings', params.listingId), {
      isActive: params.isActive,
      quantity: Math.max(0, Number(params.quantity) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sellerResubmitP2PListingPrice(params: {
  listingId: string;
  title: string;
  description?: string;
  quantity: number;
  unit: P2PUnit;
  location: string;
  photos: string[];
  sellerPrice: number;
}): Promise<void> {
  const path = `p2p_listings/${params.listingId}`;
  try {
    await updateDoc(doc(db, 'p2p_listings', params.listingId), {
      title: params.title.trim().slice(0, 120),
      description: params.description?.trim().slice(0, 600) || null,
      quantity: Math.max(0, Number(params.quantity) || 0),
      unit: params.unit,
      location: params.location.trim().slice(0, 120),
      photos: params.photos.slice(0, 4),
      sellerPrice: Number(params.sellerPrice),
      approvedPrice: null,
      approvalStatus: 'PENDING_APPROVAL',
      isActive: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sellerDeleteP2PListing(listingId: string): Promise<void> {
  const path = `p2p_listings/${listingId}`;
  try {
    await deleteDoc(doc(db, 'p2p_listings', listingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPublicP2PListings(): Promise<P2PListing[]> {
  const path = 'p2p_listings';
  try {
    const q = query(
      collection(db, 'p2p_listings'),
      where('approvalStatus', '==', 'APPROVED'),
      where('isActive', '==', true),
      where('sellerSuspended', '==', false),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PListingDoc(d.data()))
      .filter((l) => l.approvedPrice !== null && l.approvedPrice > 0)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSellerOwnP2PListings(sellerUid: string): Promise<P2PListing[]> {
  const path = 'p2p_listings';
  try {
    const q = query(
      collection(db, 'p2p_listings'),
      where('sellerId', '==', sellerUid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PListingDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllP2PListings(): Promise<P2PListing[]> {
  const path = 'p2p_listings';
  try {
    const q = query(collection(db, 'p2p_listings'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PListingDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminReviewP2PListing(params: {
  listing: P2PListing;
  decision: 'APPROVED' | 'REJECTED';
  approvedPrice?: number;
  adminNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const path = `p2p_listings/${params.listing.id}`;
  const finalPrice =
    params.decision === 'APPROVED'
      ? Number(params.approvedPrice ?? params.listing.sellerPrice)
      : null;

  if (params.decision === 'APPROVED' && (!finalPrice || !(finalPrice > 0))) {
    throw new Error('Approved price must be greater than 0 ETB.');
  }

  try {
    await updateDoc(doc(db, 'p2p_listings', params.listing.id), {
      approvalStatus: params.decision,
      approvedPrice: finalPrice,
      adminNote: params.adminNote?.trim().slice(0, 400) || null,
      reviewedByUid: params.adminUid,
      reviewedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'MODERATION',
        action: params.decision === 'APPROVED' ? 'APPROVE_P2P_LISTING' : 'REJECT_P2P_LISTING',
        targetCollection: 'p2p_listings',
        targetId: params.listing.id,
        targetLabel: params.listing.title,
        summary: `${params.decision} P2P price (${finalPrice ?? 'rejected'} ETB) for ${params.listing.sellerName}`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
        adminName: params.adminName,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 3. P2P ON-PLATFORM ORDERS, PHONE PRIVACY & ESCROW LEDGER
// =========================================================================

function mapP2POrderDoc(data: Record<string, any>): P2POrder {
  return {
    id: data.id,
    orderCode: data.orderCode,
    listingId: data.listingId,
    productTitle: data.productTitle,
    unit: (data.unit as P2PUnit) || 'firii',
    quantity: Number(data.quantity ?? 1),
    approvedUnitPrice: Number(data.approvedUnitPrice ?? 0),
    totalAmount: Number(data.totalAmount ?? 0),
    location: data.location || '',
    deliveryNotes: data.deliveryNotes ?? null,
    buyerId: data.buyerId,
    buyerName: data.buyerName,
    sellerId: data.sellerId,
    sellerName: data.sellerName,
    status: data.status,
    sellerDeliveredAt: data.sellerDeliveredAt ?? null,
    buyerConfirmedAt: data.buyerConfirmedAt ?? null,
    ratedByBuyer: Boolean(data.ratedByBuyer),
    statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapP2PEscrowDoc(data: Record<string, any>): P2PEscrowRecord {
  return {
    id: data.id,
    orderId: data.orderId,
    orderCode: data.orderCode,
    buyerId: data.buyerId,
    buyerName: data.buyerName,
    sellerId: data.sellerId,
    sellerName: data.sellerName,
    grossAmount: Number(data.grossAmount ?? 0),
    paymentMethod: data.paymentMethod,
    buyerTxId: data.buyerTxId,
    buyerPaymentDate: data.buyerPaymentDate ?? null,
    proofScreenshotPath: data.proofScreenshotPath ?? null,
    proofScreenshotUrl: data.proofScreenshotUrl ?? null,
    escrowStatus: data.escrowStatus,
    adminReceivedAt: data.adminReceivedAt ?? null,
    adminReceivedByUid: data.adminReceivedByUid ?? null,
    commissionRatePercent: Number(data.commissionRatePercent ?? 0),
    commissionRateWasSet: Boolean(data.commissionRateWasSet),
    commissionAmount: Number(data.commissionAmount ?? 0),
    netPayoutAmount: Number(data.netPayoutAmount ?? 0),
    payoutMethod: data.payoutMethod ?? null,
    payoutRef: data.payoutRef ?? null,
    payoutDate: data.payoutDate ?? null,
    payoutNote: data.payoutNote ?? null,
    payoutByUid: data.payoutByUid ?? null,
    history: Array.isArray(data.history) ? data.history : [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function createP2PPlatformOrderAndEscrow(params: {
  listing: P2PListing;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  deliveryLocation: string;
  deliveryAddress: string;
  deliveryNotes?: string;
  quantity: number;
  paymentMethod: 'telebirr' | 'cbe' | 'bank_transfer';
  buyerTxId: string;
  buyerPaymentDate: string;
  screenshotFile: File;
}): Promise<{ order: P2POrder; escrow: P2PEscrowRecord }> {
  if (params.listing.sellerId === params.buyerId) {
    throw new Error('You cannot buy your own P2P listing.');
  }
  if (params.listing.approvalStatus !== 'APPROVED' || !params.listing.approvedPrice) {
    throw new Error('This P2P listing price has not been approved by Super Admin yet.');
  }
  if (params.listing.sellerSuspended) {
    throw new Error('This seller is currently suspended.');
  }
  const qty = Number(params.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than 0.');
  }
  if (qty > params.listing.quantity) {
    throw new Error(`Requested quantity exceeds available stock (${params.listing.quantity} ${params.listing.unit}).`);
  }
  const cleanPhone = params.buyerPhone.trim();
  if (cleanPhone.length < 4) {
    throw new Error('Please enter a valid contact phone number.');
  }

  const txId = normalizeTxId(params.buyerTxId);
  if (!txId || txId.length < 4 || txId.length > 64) {
    throw new Error('Please enter a valid payment Transaction ID (4-64 alphanumeric characters).');
  }

  try {
    const existingTx = await getDoc(doc(db, 'p2p_used_tx_ids', txId));
    if (existingTx.exists()) {
      throw new Error(
        `Transaction ID "${txId}" has already been submitted for another order. Please use a unique payment receipt.`
      );
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      throw new Error(
        `Transaction ID "${txId}" has already been submitted by another account. Please use a unique payment receipt.`
      );
    }
    throw err;
  }

  validateProofImageFile(params.screenshotFile);
  const orderId = generateId('p2po');
  const escrowId = `esc-${orderId}`;
  const orderCode = `P2P-${Date.now().toString().slice(-6)}`;

  const rawExt = params.screenshotFile.name.split('.').pop()?.toLowerCase() || 'jpg';
  const ext = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
  const proofPath = `p2p_escrow_proofs/${params.buyerId}/${escrowId}.${ext}`;
  const storageRef = ref(storage, proofPath);
  await uploadBytes(storageRef, params.screenshotFile, { contentType: params.screenshotFile.type });
  const proofUrl = await getDownloadURL(storageRef);

  const unitPrice = Number(params.listing.approvedPrice);
  const totalAmount = Number((unitPrice * qty).toFixed(2));
  const nowIso = new Date().toISOString();

  const orderPath = `p2p_orders/${orderId}`;
  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'p2p_used_tx_ids', txId), {
      txId,
      ownerUid: params.buyerId,
      proofId: escrowId,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'p2p_orders', orderId), {
      id: orderId,
      orderCode,
      listingId: params.listing.id,
      productTitle: params.listing.title.slice(0, 120),
      unit: params.listing.unit,
      quantity: qty,
      approvedUnitPrice: unitPrice,
      totalAmount,
      location: params.deliveryLocation.trim().slice(0, 120),
      deliveryNotes: params.deliveryNotes?.trim().slice(0, 400) || null,
      buyerId: params.buyerId,
      buyerName: params.buyerName.trim().slice(0, 120),
      sellerId: params.listing.sellerId,
      sellerName: params.listing.sellerName.slice(0, 120),
      status: 'PENDING_ESCROW_PAYMENT',
      sellerDeliveredAt: null,
      buyerConfirmedAt: null,
      ratedByBuyer: false,
      statusHistory: [
        {
          status: 'PENDING_ESCROW_PAYMENT',
          changedAt: nowIso,
          changedByUid: params.buyerId,
          changedByName: params.buyerName.trim().slice(0, 120),
          note: `Escrow payment submitted (${txId})`,
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'p2p_orders', orderId, 'private', 'contact'), {
      orderId,
      buyerId: params.buyerId,
      sellerId: params.listing.sellerId,
      buyerPhone: cleanPhone.slice(0, 32),
      sellerPhone: null,
      deliveryAddress: params.deliveryAddress.trim().slice(0, 250) || null,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'p2p_escrow', escrowId), {
      id: escrowId,
      orderId,
      orderCode,
      buyerId: params.buyerId,
      buyerName: params.buyerName.trim().slice(0, 120),
      sellerId: params.listing.sellerId,
      sellerName: params.listing.sellerName.slice(0, 120),
      grossAmount: totalAmount,
      paymentMethod: params.paymentMethod,
      buyerTxId: txId,
      buyerPaymentDate: params.buyerPaymentDate.trim().slice(0, 64) || nowIso,
      proofScreenshotPath: proofPath,
      proofScreenshotUrl: proofUrl,
      escrowStatus: 'BUYER_PAID',
      adminReceivedAt: null,
      adminReceivedByUid: null,
      commissionRatePercent: 0,
      commissionRateWasSet: false,
      commissionAmount: 0,
      netPayoutAmount: 0,
      payoutMethod: null,
      payoutRef: null,
      payoutDate: null,
      payoutNote: null,
      payoutByUid: null,
      history: [
        {
          escrowStatus: 'BUYER_PAID',
          changedAt: nowIso,
          changedByUid: params.buyerId,
          changedByName: params.buyerName.trim().slice(0, 120),
          note: `Submitted ${params.paymentMethod} payment (${txId})`,
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const [orderSnap, escrowSnap] = await Promise.all([
      getDoc(doc(db, 'p2p_orders', orderId)),
      getDoc(doc(db, 'p2p_escrow', escrowId)),
    ]);

    return {
      order: mapP2POrderDoc(orderSnap.data() || {}),
      escrow: mapP2PEscrowDoc(escrowSnap.data() || {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, orderPath);
  }
}

export async function fetchP2POrdersForBuyer(buyerUid: string): Promise<P2POrder[]> {
  const path = 'p2p_orders';
  try {
    const q = query(collection(db, 'p2p_orders'), where('buyerId', '==', buyerUid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2POrderDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchP2POrdersForSeller(sellerUid: string): Promise<P2POrder[]> {
  const path = 'p2p_orders';
  try {
    const q = query(collection(db, 'p2p_orders'), where('sellerId', '==', sellerUid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2POrderDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllP2POrders(): Promise<P2POrder[]> {
  const path = 'p2p_orders';
  try {
    const q = query(collection(db, 'p2p_orders'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2POrderDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchP2PEscrowsForBuyer(buyerUid: string): Promise<P2PEscrowRecord[]> {
  const path = 'p2p_escrow';
  try {
    const q = query(collection(db, 'p2p_escrow'), where('buyerId', '==', buyerUid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PEscrowDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchP2PEscrowsForSeller(sellerUid: string): Promise<P2PEscrowRecord[]> {
  const path = 'p2p_escrow';
  try {
    const q = query(collection(db, 'p2p_escrow'), where('sellerId', '==', sellerUid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PEscrowDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllP2PEscrows(): Promise<P2PEscrowRecord[]> {
  const path = 'p2p_escrow';
  try {
    const q = query(collection(db, 'p2p_escrow'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapP2PEscrowDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Contact PII is locked in Firestore Rules until Admin confirms the order (CONFIRMED_ESCROW_HELD+).
 * Returns null if the order is still unconfirmed or access is denied.
 */
export async function fetchConfirmedP2POrderContact(
  orderId: string
): Promise<P2POrderContactPII | null> {
  try {
    const snap = await getDoc(doc(db, 'p2p_orders', orderId, 'private', 'contact'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      orderId: d.orderId,
      buyerId: d.buyerId,
      sellerId: d.sellerId,
      buyerPhone: d.buyerPhone,
      sellerPhone: d.sellerPhone ?? null,
      deliveryAddress: d.deliveryAddress ?? null,
      updatedAt: tsToIso(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function loadPrivateP2PEscrowProofUrl(
  proofPath: string,
  fallbackUrl?: string | null
): Promise<string> {
  try {
    const blob = await getBlob(ref(storage, proofPath));
    return URL.createObjectURL(blob);
  } catch {
    if (fallbackUrl) return fallbackUrl;
    return await getDownloadURL(ref(storage, proofPath));
  }
}

export async function adminMarkEscrowPaymentReceived(params: {
  order: P2POrder;
  escrow: P2PEscrowRecord;
  adminUid: string;
  adminName: string;
  note?: string;
}): Promise<void> {
  const path = `p2p_escrow/${params.escrow.id}`;
  const nowIso = new Date().toISOString();

  try {
    // Lookup seller phone from Admin-readable private PII so confirmed parties can coordinate delivery
    let sellerPhone: string | null = null;
    try {
      const sellerPiiSnap = await getDoc(doc(db, 'users', params.order.sellerId, 'private', 'pii'));
      if (sellerPiiSnap.exists()) {
        sellerPhone = sellerPiiSnap.data().phone || null;
      }
    } catch {
      // Optional
    }

    const orderRef = doc(db, 'p2p_orders', params.order.id);
    const escrowRef = doc(db, 'p2p_escrow', params.escrow.id);
    const contactRef = doc(db, 'p2p_orders', params.order.id, 'private', 'contact');
    const listingRef = doc(db, 'p2p_listings', params.order.listingId);

    await runTransaction(db, async (tx) => {
      const [escrowSnap, orderSnap, listingSnap] = await Promise.all([
        tx.get(escrowRef),
        tx.get(orderRef),
        tx.get(listingRef),
      ]);
      if (!escrowSnap.exists() || !orderSnap.exists()) {
        throw new Error('P2P order or escrow record not found.');
      }
      if (escrowSnap.data().escrowStatus !== 'BUYER_PAID') {
        throw new Error('Escrow payment has already been verified or processed.');
      }

      tx.update(orderRef, {
        status: 'CONFIRMED_ESCROW_HELD',
        statusHistory: [
          ...(params.order.statusHistory || []),
          {
            status: 'CONFIRMED_ESCROW_HELD',
            changedAt: nowIso,
            changedByUid: params.adminUid,
            changedByName: params.adminName.slice(0, 120) || 'Super Admin',
            note: params.note?.trim().slice(0, 200) || 'Escrow funds received & confirmed by Admin',
          },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });

      tx.update(escrowRef, {
        escrowStatus: 'ADMIN_RECEIVED',
        adminReceivedAt: nowIso,
        adminReceivedByUid: params.adminUid,
        history: [
          ...(params.escrow.history || []),
          {
            escrowStatus: 'ADMIN_RECEIVED',
            changedAt: nowIso,
            changedByUid: params.adminUid,
            changedByName: params.adminName.slice(0, 120) || 'Super Admin',
            note: params.note?.trim().slice(0, 200) || 'Payment verified & held in escrow',
          },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });

      if (sellerPhone) {
        tx.update(contactRef, {
          sellerPhone: String(sellerPhone).slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }

      if (listingSnap.exists()) {
        const currentQty = Number(listingSnap.data().quantity ?? 0);
        const nextQty = Math.max(0, Number((currentQty - params.order.quantity).toFixed(2)));
        tx.update(listingRef, {
          quantity: nextQty,
          updatedAt: serverTimestamp(),
        });
      }
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'PAYMENT_ESCROW',
        action: 'CONFIRM_P2P_ESCROW',
        targetCollection: 'p2p_escrow',
        targetId: params.escrow.id,
        targetLabel: params.order.orderCode,
        summary: `Confirmed buyer escrow ${params.escrow.grossAmount} ETB received (Tx: ${params.escrow.buyerTxId})`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
        adminName: params.adminName,
      });
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been verified')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sellerMarkP2PDelivered(params: {
  order: P2POrder;
  escrow: P2PEscrowRecord;
  sellerUid: string;
  sellerName: string;
}): Promise<void> {
  const path = `p2p_orders/${params.order.id}`;
  const nowIso = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'p2p_orders', params.order.id), {
      status: 'DELIVERED_BY_SELLER',
      sellerDeliveredAt: nowIso,
      statusHistory: [
        ...(params.order.statusHistory || []),
        {
          status: 'DELIVERED_BY_SELLER',
          changedAt: nowIso,
          changedByUid: params.sellerUid,
          changedByName: params.sellerName.slice(0, 120),
          note: 'Seller marked order delivered',
        },
      ].slice(-30),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'p2p_escrow', params.escrow.id), {
      escrowStatus: 'SELLER_DELIVERED',
      history: [
        ...(params.escrow.history || []),
        {
          escrowStatus: 'SELLER_DELIVERED',
          changedAt: nowIso,
          changedByUid: params.sellerUid,
          changedByName: params.sellerName.slice(0, 120),
          note: 'Seller confirmed delivery handoff',
        },
      ].slice(-30),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function buyerConfirmP2PDelivery(params: {
  order: P2POrder;
  escrow: P2PEscrowRecord;
  buyerUid: string;
  buyerName: string;
}): Promise<void> {
  const path = `p2p_orders/${params.order.id}`;
  const nowIso = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'p2p_orders', params.order.id), {
      status: 'COMPLETED_BY_BUYER',
      buyerConfirmedAt: nowIso,
      statusHistory: [
        ...(params.order.statusHistory || []),
        {
          status: 'COMPLETED_BY_BUYER',
          changedAt: nowIso,
          changedByUid: params.buyerUid,
          changedByName: params.buyerName.slice(0, 120),
          note: 'Buyer confirmed item received',
        },
      ].slice(-30),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'p2p_escrow', params.escrow.id), {
      escrowStatus: 'BUYER_CONFIRMED',
      history: [
        ...(params.escrow.history || []),
        {
          escrowStatus: 'BUYER_CONFIRMED',
          changedAt: nowIso,
          changedByUid: params.buyerUid,
          changedByName: params.buyerName.slice(0, 120),
          note: 'Buyer confirmed receipt — ready for seller payout',
        },
      ].slice(-30),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminReleaseP2PPayout(params: {
  order: P2POrder;
  escrow: P2PEscrowRecord;
  payoutMethod: string;
  payoutRef: string;
  payoutNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<{ rateUsed: number; commissionAmount: number; netPayoutAmount: number; rateWasSet: boolean }> {
  const path = `p2p_escrow/${params.escrow.id}`;
  const settings = await fetchP2PSettings();
  const rateWasSet = settings.commissionRatePercent !== null;
  const rateUsed = rateWasSet ? Number(settings.commissionRatePercent) : 0;
  const commissionAmount = Number(((params.escrow.grossAmount * rateUsed) / 100).toFixed(2));
  const netPayoutAmount = Number(Math.max(0, params.escrow.grossAmount - commissionAmount).toFixed(2));
  const nowIso = new Date().toISOString();

  try {
    const escrowRef = doc(db, 'p2p_escrow', params.escrow.id);
    const orderRef = doc(db, 'p2p_orders', params.order.id);

    await runTransaction(db, async (tx) => {
      const [escrowSnap, orderSnap] = await Promise.all([
        tx.get(escrowRef),
        tx.get(orderRef),
      ]);
      if (!escrowSnap.exists() || !orderSnap.exists()) {
        throw new Error('P2P escrow or order document not found.');
      }
      if (escrowSnap.data().escrowStatus === 'PAYOUT_COMPLETED') {
        throw new Error('Seller payout has already been released for this escrow order.');
      }

      tx.update(escrowRef, {
        escrowStatus: 'PAYOUT_COMPLETED',
        commissionRatePercent: rateUsed,
        commissionRateWasSet: rateWasSet,
        commissionAmount,
        netPayoutAmount,
        payoutMethod: params.payoutMethod.trim().slice(0, 40) || 'telebirr',
        payoutRef: params.payoutRef.trim().slice(0, 80) || null,
        payoutDate: nowIso.slice(0, 10),
        payoutNote: params.payoutNote?.trim().slice(0, 300) || null,
        payoutByUid: params.adminUid,
        history: [
          ...(params.escrow.history || []),
          {
            escrowStatus: 'PAYOUT_COMPLETED',
            changedAt: nowIso,
            changedByUid: params.adminUid,
            changedByName: params.adminName.slice(0, 120) || 'Super Admin',
            note: `Released ${netPayoutAmount} ETB to seller (Commission ${rateUsed}% = ${commissionAmount} ETB)`,
          },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });
      tx.update(orderRef, {
        status: 'PAYOUT_COMPLETED',
        statusHistory: [
          ...(params.order.statusHistory || []),
          {
            status: 'PAYOUT_COMPLETED',
            changedAt: nowIso,
            changedByUid: params.adminUid,
            changedByName: params.adminName.slice(0, 120) || 'Super Admin',
            note: `Escrow payout released (${netPayoutAmount} ETB net)`,
          },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'PAYMENT_ESCROW',
        action: 'RELEASE_P2P_PAYOUT',
        targetCollection: 'p2p_escrow',
        targetId: params.escrow.id,
        targetLabel: params.order.orderCode,
        summary: `Released ${netPayoutAmount} ETB payout to ${params.order.sellerName} (Commission ${rateUsed}% = ${commissionAmount} ETB)`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
        adminName: params.adminName,
      });
    }
    return { rateUsed, commissionAmount, netPayoutAmount, rateWasSet };
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been released')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminCancelP2POrder(params: {
  order: P2POrder;
  escrow?: P2PEscrowRecord;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const path = `p2p_orders/${params.order.id}`;
  const nowIso = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'p2p_orders', params.order.id), {
      status: 'CANCELLED',
      statusHistory: [
        ...(params.order.statusHistory || []),
        {
          status: 'CANCELLED',
          changedAt: nowIso,
          changedByUid: params.adminUid,
          changedByName: params.adminName.slice(0, 120) || 'Super Admin',
          note: params.reason.trim().slice(0, 200) || 'Cancelled by Admin',
        },
      ].slice(-30),
      updatedAt: serverTimestamp(),
    });
    if (params.escrow) {
      batch.update(doc(db, 'p2p_escrow', params.escrow.id), {
        escrowStatus: 'REFUNDED',
        history: [
          ...(params.escrow.history || []),
          {
            escrowStatus: 'REFUNDED',
            changedAt: nowIso,
            changedByUid: params.adminUid,
            changedByName: params.adminName.slice(0, 120) || 'Super Admin',
            note: params.reason.trim().slice(0, 200) || 'Order cancelled / refunded',
          },
        ].slice(-30),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 4. RATINGS, REPORTS & SELLER SUSPENSION
// =========================================================================

export async function fetchPublicP2PRatings(): Promise<P2PSellerRating[]> {
  const path = 'p2p_ratings';
  try {
    const q = query(collection(db, 'p2p_ratings'), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          orderId: data.orderId,
          listingId: data.listingId,
          sellerId: data.sellerId,
          buyerId: data.buyerId,
          buyerName: data.buyerName,
          rating: Number(data.rating ?? 5),
          comment: data.comment ?? null,
          createdAt: tsToIso(data.createdAt),
        } as P2PSellerRating;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitP2PSellerRating(params: {
  order: P2POrder;
  buyerId: string;
  buyerName: string;
  rating: number;
  comment?: string;
}): Promise<void> {
  const ratingId = `rating-${params.order.id}`;
  const path = `p2p_ratings/${ratingId}`;
  const cleanScore = Math.min(5, Math.max(1, Math.round(Number(params.rating) || 5)));
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'p2p_ratings', ratingId), {
      id: ratingId,
      orderId: params.order.id,
      listingId: params.order.listingId,
      sellerId: params.order.sellerId,
      buyerId: params.buyerId,
      buyerName: params.buyerName.trim().slice(0, 120),
      rating: cleanScore,
      comment: params.comment?.trim().slice(0, 400) || null,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'p2p_orders', params.order.id), {
      ratedByBuyer: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitP2PSellerReport(params: {
  reporterId: string;
  reporterName: string;
  sellerId: string;
  sellerName: string;
  listingId?: string | null;
  orderId?: string | null;
  reason: string;
}): Promise<void> {
  const cleanReason = params.reason.trim().slice(0, 500);
  if (!cleanReason) {
    throw new Error('Please describe the reason for reporting this seller.');
  }
  const reportId = generateId('p2prep');
  const path = `p2p_reports/${reportId}`;
  try {
    await setDoc(doc(db, 'p2p_reports', reportId), {
      id: reportId,
      reporterId: params.reporterId,
      reporterName: params.reporterName.trim().slice(0, 120),
      sellerId: params.sellerId,
      sellerName: params.sellerName.trim().slice(0, 120),
      listingId: params.listingId || null,
      orderId: params.orderId || null,
      reason: cleanReason,
      status: 'OPEN',
      adminNote: null,
      resolvedByUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminFetchAllP2PReports(): Promise<P2PSellerReport[]> {
  const path = 'p2p_reports';
  try {
    const q = query(collection(db, 'p2p_reports'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          reporterId: data.reporterId,
          reporterName: data.reporterName,
          sellerId: data.sellerId,
          sellerName: data.sellerName,
          listingId: data.listingId ?? null,
          orderId: data.orderId ?? null,
          reason: data.reason,
          status: data.status || 'OPEN',
          adminNote: data.adminNote ?? null,
          resolvedByUid: data.resolvedByUid ?? null,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as P2PSellerReport;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminResolveP2PReport(params: {
  reportId: string;
  status: 'RESOLVED' | 'DISMISSED';
  adminNote: string;
  adminUid: string;
}): Promise<void> {
  const path = `p2p_reports/${params.reportId}`;
  try {
    await updateDoc(doc(db, 'p2p_reports', params.reportId), {
      status: params.status,
      adminNote: params.adminNote.trim().slice(0, 400) || null,
      resolvedByUid: params.adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetPeerSellerSuspension(params: {
  sellerUid: string;
  suspend: boolean;
  reason?: string;
}): Promise<void> {
  const path = `users/${params.sellerUid}`;
  const nowIso = new Date().toISOString();
  try {
    const sellerListingsSnap = await getDocs(
      query(collection(db, 'p2p_listings'), where('sellerId', '==', params.sellerUid), limit(200))
    );

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.sellerUid), {
      isSuspended: params.suspend,
      suspendedReason: params.suspend ? (params.reason?.trim().slice(0, 400) || 'Suspended by Super Admin') : null,
      suspendedAt: params.suspend ? nowIso : null,
      updatedAt: serverTimestamp(),
    });

    sellerListingsSnap.docs.forEach((d) => {
      batch.update(d.ref, {
        sellerSuspended: params.suspend,
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'MODERATION',
        action: params.suspend ? 'SUSPEND_PEER_SELLER' : 'UNSUSPEND_PEER_SELLER',
        targetCollection: 'users',
        targetId: params.sellerUid,
        targetLabel: params.sellerUid,
        summary: `${params.suspend ? 'Suspended' : 'Restored'} peer seller${params.reason ? `: ${params.reason}` : ''}`,
        adminUid: auth.currentUser.uid,
        adminEmail: auth.currentUser.email,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function getP2PStatusLabel(status: P2POrder['status'], lang: 'om' | 'am' | 'en'): string {
  switch (status) {
    case 'PENDING_ESCROW_PAYMENT':
      return lang === 'om' ? 'Kaffaltii Escrow Eegaa' : lang === 'am' ? 'የኤስክሮ ክፍያ በመጠባበቅ ላይ' : 'Pending Escrow Verify';
    case 'CONFIRMED_ESCROW_HELD':
      return lang === 'om' ? 'Escrow Mirkanaa’e' : lang === 'am' ? 'ክፍያ በኤስክሮ ተረጋግጧል' : 'Confirmed · Escrow Held';
    case 'DELIVERED_BY_SELLER':
      return lang === 'om' ? 'Gurguraan Geessise' : lang === 'am' ? 'በሻጭ ተልኳል' : 'Delivered by Seller';
    case 'COMPLETED_BY_BUYER':
      return lang === 'om' ? 'Bitaan Mirkaneesse' : lang === 'am' ? 'ገዢው መቀበሉን አረጋግጧል' : 'Buyer Confirmed';
    case 'PAYOUT_COMPLETED':
      return lang === 'om' ? 'Kaffaltiin Gurguraaf Kenname' : lang === 'am' ? 'ለሻጭ ክፍያ ተፈጽሟል' : 'Seller Paid Out';
    case 'CANCELLED':
      return lang === 'om' ? 'Haqameera' : lang === 'am' ? 'ተሰርዟል' : 'Cancelled';
  }
}

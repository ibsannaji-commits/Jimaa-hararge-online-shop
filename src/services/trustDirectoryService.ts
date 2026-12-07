import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getBlob, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  ApprovedDirectoryOffer,
  ApprovedPriceHistoryEntry,
  DailyPriceBoardEntry,
  P2PSellerRating,
  ProductCategory,
  SalesUnit,
  SellerPublicProfile,
  VerificationStatus,
} from '../types';
import { getLocalDateStr } from '../utils/orderHelpers';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// =========================================================================
// 1. PRIVATE IDENTITY DOCS (ID PHOTO UPLOAD & SUPER_ADMIN-ONLY PREVIEW)
// =========================================================================

const ALLOWED_ID_MIME = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
const MAX_ID_BYTES = 5 * 1024 * 1024;

export function validateIdentityImageFile(file: File): void {
  if (!ALLOWED_ID_MIME.includes(file.type)) {
    throw new Error('Only PNG, JPG, WEBP, or GIF image files are allowed for ID verification.');
  }
  if (file.size > MAX_ID_BYTES) {
    throw new Error('ID photo exceeds the 5 MB maximum file size.');
  }
}

export async function compressIdentityImage(file: File): Promise<Blob> {
  validateIdentityImageFile(file);
  if (file.size <= 350 * 1024 || typeof createImageBitmap === 'undefined') {
    return file;
  }
  try {
    const bmp = await createImageBitmap(file);
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const width = Math.max(1, Math.round(bmp.width * scale));
    const height = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    );
    return blob && blob.size > 0 && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export async function uploadPrivateIdentityDoc(
  uid: string,
  file: File
): Promise<{ idPhotoPath: string }> {
  const compressed = await compressIdentityImage(file);
  const ext = compressed.type === 'image/png' ? 'png' : 'jpg';
  const idPhotoPath = `identity_docs/${uid}/id-${Date.now()}.${ext}`;
  const storageRef = ref(storage, idPhotoPath);
  await uploadBytes(storageRef, compressed, {
    contentType: compressed.type || 'image/jpeg',
  });
  return { idPhotoPath };
}

export async function adminLoadPrivateIdentityDocUrl(idPhotoPath: string): Promise<string> {
  const storageRef = ref(storage, idPhotoPath);
  try {
    const blob = await getBlob(storageRef);
    return URL.createObjectURL(blob);
  } catch {
    return await getDownloadURL(storageRef);
  }
}

// =========================================================================
// 2. PUBLIC NON-PII SELLER PROFILES & ADMIN VERIFICATION LIFECYCLE
// =========================================================================

function mapSellerProfile(id: string, d: Record<string, unknown>): SellerPublicProfile {
  return {
    uid: String(d.uid || id),
    displayName: String(d.displayName || 'Seller'),
    role: (d.role as SellerPublicProfile['role']) || 'supplier',
    businessType: (d.businessType as string | null) ?? null,
    town: String(d.town || 'Harargee'),
    productsSupplied: Array.isArray(d.productsSupplied) ? d.productsSupplied.map(String) : [],
    verificationStatus: (d.verificationStatus as VerificationStatus) || 'UNVERIFIED',
    averageRating: Number(d.averageRating ?? 0),
    ratingCount: Number(d.ratingCount ?? 0),
    completedOrdersCount: Number(d.completedOrdersCount ?? 0),
    isActive: d.isActive !== false,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function fetchPublicSellerProfiles(): Promise<SellerPublicProfile[]> {
  const path = 'seller_profiles';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSellerProfile(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (a.verificationStatus === 'VERIFIED' && b.verificationStatus !== 'VERIFIED') return -1;
        if (b.verificationStatus === 'VERIFIED' && a.verificationStatus !== 'VERIFIED') return 1;
        return b.completedOrdersCount - a.completedOrdersCount;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSellerProfileByUid(uid: string): Promise<SellerPublicProfile | null> {
  const path = `seller_profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'seller_profiles', uid));
    if (!snap.exists()) return null;
    return mapSellerProfile(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchSellerRatings(sellerId: string): Promise<P2PSellerRating[]> {
  const path = 'p2p_ratings';
  try {
    const q = query(
      collection(db, 'p2p_ratings'),
      where('sellerId', '==', sellerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id || d.id,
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
  } catch {
    return [];
  }
}

export async function adminSetUserVerificationStatus(params: {
  uid: string;
  displayName: string;
  role: string;
  town?: string;
  businessType?: string | null;
  productsSupplied?: string[];
  verificationStatus: VerificationStatus;
  reason?: string;
}): Promise<void> {
  const path = `users/${params.uid}`;
  const nowIso = new Date().toISOString();
  const isSuspended = params.verificationStatus === 'SUSPENDED';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.uid), {
      verificationStatus: params.verificationStatus,
      verificationReason: params.reason?.trim().slice(0, 400) || null,
      verificationUpdatedAt: nowIso,
      isSuspended,
      suspendedReason: isSuspended ? params.reason?.trim().slice(0, 400) || 'Suspended by Super Admin' : null,
      suspendedAt: isSuspended ? nowIso : null,
      updatedAt: serverTimestamp(),
    });

    if (
      params.role === 'supplier' ||
      params.role === 'peer_seller' ||
      params.role === 'agent'
    ) {
      const spRef = doc(db, 'seller_profiles', params.uid);
      const spSnap = await getDoc(spRef);
      if (spSnap.exists()) {
        batch.update(spRef, {
          verificationStatus: params.verificationStatus,
          isActive: !isSuspended,
          ...(params.town ? { town: params.town.trim().slice(0, 100) } : {}),
          ...(params.productsSupplied
            ? { productsSupplied: params.productsSupplied.slice(0, 20) }
            : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(spRef, {
          uid: params.uid,
          displayName: params.displayName.trim().slice(0, 120) || 'Seller',
          role: params.role,
          businessType: params.businessType?.trim().slice(0, 80) || null,
          town: params.town?.trim().slice(0, 100) || 'Harargee',
          productsSupplied: (params.productsSupplied || []).slice(0, 20),
          verificationStatus: params.verificationStatus,
          averageRating: 0,
          ratingCount: 0,
          completedOrdersCount: 0,
          isActive: !isSuspended,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    // Sync verification status across approved_directory_offers and p2p_listings
    try {
      const dirQ = query(
        collection(db, 'approved_directory_offers'),
        where('supplierId', '==', params.uid),
        limit(100)
      );
      const dirSnap = await getDocs(dirQ);
      for (const d of dirSnap.docs) {
        await updateDoc(d.ref, {
          verificationStatus: params.verificationStatus,
          isActive: !isSuspended,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking sync
    }

    if (params.role === 'peer_seller') {
      try {
        const p2pQ = query(
          collection(db, 'p2p_listings'),
          where('sellerId', '==', params.uid),
          limit(100)
        );
        const p2pSnap = await getDocs(p2pQ);
        for (const d of p2pSnap.docs) {
          await updateDoc(d.ref, {
            sellerSuspended: isSuspended,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking sync
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bestEffortIncrementSellerCompletedOrders(sellerId: string): Promise<void> {
  try {
    const spRef = doc(db, 'seller_profiles', sellerId);
    const snap = await getDoc(spRef);
    if (snap.exists()) {
      await updateDoc(spRef, {
        completedOrdersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking
  }
}

// =========================================================================
// 3. DAILY PRICE BOARD ("Gatii guyyaa") & 30-DAY APPROVED PRICE HISTORY
// =========================================================================

function mapDailyPriceBoardEntry(id: string, d: Record<string, unknown>): DailyPriceBoardEntry {
  return {
    id: String(d.id || id),
    productId: String(d.productId || ''),
    productCode: (d.productCode as string | null) ?? null,
    productName: String(d.productName || ''),
    category: (d.category as ProductCategory) || 'fresh',
    salesUnit: (d.salesUnit as SalesUnit) || 'firii',
    marketName: String(d.marketName || 'Merkato'),
    referencePriceETB: Number(d.referencePriceETB ?? 0),
    priceDate: String(d.priceDate || getLocalDateStr()),
    sourceNote: (d.sourceNote as string | null) ?? null,
    enteredByUid: String(d.enteredByUid || ''),
    enteredByName: (d.enteredByName as string | null) ?? null,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function fetchDailyPriceBoard(): Promise<DailyPriceBoardEntry[]> {
  const path = 'daily_price_board';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDailyPriceBoardEntry(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        const dateCmp = b.priceDate.localeCompare(a.priceDate);
        if (dateCmp !== 0) return dateCmp;
        return a.productName.localeCompare(b.productName);
      });
  } catch {
    return [];
  }
}

export async function adminSaveDailyPriceBoardEntry(params: {
  id?: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  category: ProductCategory;
  salesUnit: SalesUnit;
  marketName: string;
  referencePriceETB: number;
  priceDate: string;
  sourceNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const entryId = params.id || genId('dpb');
  const path = `daily_price_board/${entryId}`;
  const price = Number(params.referencePriceETB);
  if (!(price > 0)) {
    throw new Error('Reference price (ETB) must be greater than 0.');
  }
  if (!params.marketName.trim()) {
    throw new Error('Market name is required (e.g. Merkato, Aweday, Booke).');
  }

  try {
    const refDoc = doc(db, 'daily_price_board', entryId);
    const existing = await getDoc(refDoc);
    const basePayload = {
      id: entryId,
      productId: params.productId,
      productCode: params.productCode ?? null,
      productName: params.productName.trim().slice(0, 120),
      category: params.category,
      salesUnit: params.salesUnit,
      marketName: params.marketName.trim().slice(0, 80),
      referencePriceETB: price,
      priceDate: params.priceDate.slice(0, 10),
      sourceNote: params.sourceNote?.trim().slice(0, 300) || null,
      enteredByUid: params.adminUid,
      enteredByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(refDoc, basePayload);
    } else {
      await setDoc(refDoc, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteDailyPriceBoardEntry(entryId: string): Promise<void> {
  const path = `daily_price_board/${entryId}`;
  try {
    await deleteDoc(doc(db, 'daily_price_board', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchApprovedPriceHistory30Days(): Promise<ApprovedPriceHistoryEntry[]> {
  const path = 'approved_price_history';
  const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  try {
    const q = query(
      collection(db, path),
      where('recordedAtMs', '>=', thirtyDaysAgoMs),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          productId: String(data.productId || ''),
          productCode: data.productCode ?? null,
          productName: String(data.productName || ''),
          category: (data.category as ProductCategory) || 'fresh',
          salesUnit: (data.salesUnit as SalesUnit) || 'firii',
          approvedRetailPrice:
            typeof data.approvedRetailPrice === 'number' ? data.approvedRetailPrice : null,
          approvedWholesalePrice:
            typeof data.approvedWholesalePrice === 'number' ? data.approvedWholesalePrice : null,
          supplierId: data.supplierId ?? null,
          supplierName: data.supplierName ?? null,
          priceDate: String(data.priceDate || getLocalDateStr()),
          recordedAtMs: Number(data.recordedAtMs ?? Date.now()),
          recordedByUid: String(data.recordedByUid || ''),
          createdAt: tsToIso(data.createdAt),
        } as ApprovedPriceHistoryEntry;
      })
      .sort((a, b) => a.recordedAtMs - b.recordedAtMs);
  } catch {
    return [];
  }
}

// =========================================================================
// 4. PUBLIC APPROVED DIRECTORY OFFERS (BASMATI + FRESH)
// =========================================================================

export async function fetchApprovedDirectoryOffers(): Promise<ApprovedDirectoryOffer[]> {
  const path = 'approved_directory_offers';
  try {
    const q = query(
      collection(db, path),
      where('isActive', '==', true),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          offerId: String(data.offerId || d.id),
          productId: String(data.productId || ''),
          productCode: data.productCode ?? null,
          productName: String(data.productName || ''),
          category: (data.category as ProductCategory) || 'fresh',
          salesUnit: (data.salesUnit as SalesUnit) || 'firii',
          supplierId: String(data.supplierId || ''),
          supplierName: String(data.supplierName || ''),
          town: String(data.town || 'Harargee'),
          approvedRetailPrice:
            typeof data.approvedRetailPrice === 'number' ? data.approvedRetailPrice : null,
          approvedWholesalePrice:
            typeof data.approvedWholesalePrice === 'number' ? data.approvedWholesalePrice : null,
          availableQuantity: Number(data.availableQuantity ?? 0),
          minWholesaleQty:
            typeof data.minWholesaleQty === 'number' ? data.minWholesaleQty : null,
          verificationStatus: (data.verificationStatus as VerificationStatus) || 'UNVERIFIED',
          isActive: Boolean(data.isActive),
          approvedAtMs: Number(data.approvedAtMs ?? 0),
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as ApprovedDirectoryOffer;
      })
      .sort((a, b) => b.approvedAtMs - a.approvedAtMs);
  } catch {
    return [];
  }
}

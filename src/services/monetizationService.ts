import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  runTransaction,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage, SUPER_ADMIN_EMAIL } from '../lib/firebase';
import { logAdminAuditAction } from './auditExportService';
import { DEFAULT_MONETIZATION_SETTINGS } from '../data/initialData';
import {
  BannerPlacement,
  BannerRevenueRecord,
  CoinPaymentMethod,
  FeaturedListingRequest,
  FeaturedListingSlot,
  FeaturedPlacement,
  MonetizationSettings,
  PlanBillingCycle,
  ProductCategory,
  PublicPremiumBadge,
  SponsorBanner,
  SubscriptionRecord,
} from '../types';
import { compressProductImage } from '../utils/imageCompressor';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function getLocalDateKey(ms = Date.now()): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalMonthKey(ms = Date.now()): string {
  return getLocalDateKey(ms).slice(0, 7);
}

export function sanitizeMonetizationTxId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80);
}

export function validateStrictHttpsUrl(raw?: string | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid https:// URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('URL must begin with https:// for security.');
  }
  return parsed.toString().slice(0, 1200);
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const binary = atob(parts[1]);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    arr[i] = binary.charCodeAt(i);
  }
  return new Blob([arr], { type: mime });
}

async function uploadPrivateMonetizationProof(
  uid: string,
  recordId: string,
  file: File
): Promise<{ screenshotPath: string; screenshotUrl: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Payment proof must be an image file (PNG, JPG, WEBP).');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Payment proof image must be 5 MB or smaller.');
  }
  const compressedDataUrl = await compressProductImage(file, 1280, 0.84);
  const blob = dataUrlToBlob(compressedDataUrl);
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const screenshotPath = `monetization_proofs/${uid}/${recordId}.${ext}`;
  const storageRef = ref(storage, screenshotPath);
  await uploadBytes(storageRef, blob, { contentType: blob.type || 'image/jpeg' });
  const screenshotUrl = await getDownloadURL(storageRef);
  return { screenshotPath, screenshotUrl };
}

export async function uploadSponsorBannerImage(
  file: File,
  bannerId: string
): Promise<{ imageUrl: string; storagePath: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Banner image must be PNG, JPG, or WEBP.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Banner image must be 5 MB or smaller.');
  }
  const compressedDataUrl = await compressProductImage(file, 1400, 0.84);
  const blob = dataUrlToBlob(compressedDataUrl);
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const storagePath = `sponsor_banners/${bannerId}.${ext}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, blob, { contentType: blob.type || 'image/jpeg' });
  const imageUrl = await getDownloadURL(storageRef);
  return { imageUrl, storagePath };
}

export async function loadPrivateMonetizationProofUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    return await getDownloadURL(ref(storage, path));
  } catch {
    return null;
  }
}

// =========================================================================
// 1. MONETIZATION SETTINGS (PLANS & FEATURED SLOT PRICING)
// =========================================================================

export async function fetchMonetizationSettings(): Promise<MonetizationSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'monetization'));
    if (!snap.exists()) return DEFAULT_MONETIZATION_SETTINGS;
    const d = snap.data();
    return {
      id: 'monetization',
      receivingNumber: String(d.receivingNumber || DEFAULT_MONETIZATION_SETTINGS.receivingNumber),
      receivingAccountName: String(
        d.receivingAccountName || DEFAULT_MONETIZATION_SETTINGS.receivingAccountName
      ),
      freePlan: {
        ...DEFAULT_MONETIZATION_SETTINGS.freePlan,
        ...(d.freePlan || {}),
      },
      premiumPlan: {
        ...DEFAULT_MONETIZATION_SETTINGS.premiumPlan,
        ...(d.premiumPlan || {}),
        monthlyPriceETB:
          typeof d.premiumPlan?.monthlyPriceETB === 'number'
            ? Number(d.premiumPlan.monthlyPriceETB)
            : null,
        yearlyPriceETB:
          typeof d.premiumPlan?.yearlyPriceETB === 'number'
            ? Number(d.premiumPlan.yearlyPriceETB)
            : null,
      },
      featuredPricing: Array.isArray(d.featuredPricing)
        ? d.featuredPricing.map((item: Record<string, unknown>) => ({
            placement: (item.placement === 'CATEGORY_TOP' ? 'CATEGORY_TOP' : 'HOME_PAGE') as FeaturedPlacement,
            durationDays: Number(item.durationDays || 7),
            priceETB: typeof item.priceETB === 'number' ? Number(item.priceETB) : null,
          }))
        : DEFAULT_MONETIZATION_SETTINGS.featuredPricing,
      updatedByUid: d.updatedByUid ? String(d.updatedByUid) : null,
      updatedByName: d.updatedByName ? String(d.updatedByName) : null,
      updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : null,
    };
  } catch {
    return DEFAULT_MONETIZATION_SETTINGS;
  }
}

export async function adminSaveMonetizationSettings(params: {
  settings: MonetizationSettings;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { settings, adminUid, adminName } = params;
  await setDoc(doc(db, 'settings', 'monetization'), {
    id: 'monetization',
    receivingNumber: settings.receivingNumber.trim() || '0944 615 768',
    receivingAccountName: settings.receivingAccountName.trim() || 'Ibsa Naaji',
    freePlan: {
      nameEn: settings.freePlan.nameEn.trim() || 'Free Core Plan',
      nameOm: settings.freePlan.nameOm.trim() || 'Karoora Bilisaa',
      nameAm: settings.freePlan.nameAm.trim() || 'ነፃ ዕቅድ',
      monthlyPriceETB: 0,
      yearlyPriceETB: 0,
      featuresEn: settings.freePlan.featuresEn.filter((f) => f.trim().length > 0).slice(0, 20),
      featuresOm: settings.freePlan.featuresOm.filter((f) => f.trim().length > 0).slice(0, 20),
      featuresAm: settings.freePlan.featuresAm.filter((f) => f.trim().length > 0).slice(0, 20),
      priorityInSearch: Boolean(settings.freePlan.priorityInSearch),
      salesAnalytics: Boolean(settings.freePlan.salesAnalytics),
    },
    premiumPlan: {
      nameEn: settings.premiumPlan.nameEn.trim() || 'Premium Plan',
      nameOm: settings.premiumPlan.nameOm.trim() || 'Karoora Premium',
      nameAm: settings.premiumPlan.nameAm.trim() || 'ፕሪሚየም ዕቅድ',
      monthlyPriceETB:
        settings.premiumPlan.monthlyPriceETB !== null && settings.premiumPlan.monthlyPriceETB >= 0
          ? Number(settings.premiumPlan.monthlyPriceETB)
          : null,
      yearlyPriceETB:
        settings.premiumPlan.yearlyPriceETB !== null && settings.premiumPlan.yearlyPriceETB >= 0
          ? Number(settings.premiumPlan.yearlyPriceETB)
          : null,
      featuresEn: settings.premiumPlan.featuresEn.filter((f) => f.trim().length > 0).slice(0, 20),
      featuresOm: settings.premiumPlan.featuresOm.filter((f) => f.trim().length > 0).slice(0, 20),
      featuresAm: settings.premiumPlan.featuresAm.filter((f) => f.trim().length > 0).slice(0, 20),
      priorityInSearch: Boolean(settings.premiumPlan.priorityInSearch),
      salesAnalytics: Boolean(settings.premiumPlan.salesAnalytics),
    },
    featuredPricing: settings.featuredPricing.map((fp) => ({
      placement: fp.placement,
      durationDays: Math.max(1, Number(fp.durationDays || 7)),
      priceETB: fp.priceETB !== null && fp.priceETB >= 0 ? Number(fp.priceETB) : null,
    })),
    updatedByUid: adminUid,
    updatedByName: adminName,
    updatedAt: serverTimestamp(),
  });
  if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
    await logAdminAuditAction({
      category: 'MONETIZATION',
      action: 'UPDATE_MONETIZATION_SETTINGS',
      targetCollection: 'settings',
      targetId: 'monetization',
      targetLabel: 'Plans & Featured Rates',
      summary: `Updated Premium monthly/yearly & featured slot rates`,
      adminUid,
      adminEmail: auth.currentUser.email,
      adminName,
    });
  }
}

// =========================================================================
// 2. SUBSCRIPTION PAYMENTS, AUTO-EXPIRY & PUBLIC PRIORITY BADGES
// =========================================================================

function mapSubscriptionDoc(id: string, d: Record<string, unknown>): SubscriptionRecord {
  return {
    id,
    userId: String(d.userId || ''),
    userName: String(d.userName || ''),
    userRole: d.userRole === 'b2b_customer' ? 'b2b_customer' : 'supplier',
    plan: 'PREMIUM',
    billingCycle: d.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
    expectedPriceETB: Number(d.expectedPriceETB || 0),
    amountPaidETB: Number(d.amountPaidETB || 0),
    paymentMethod: d.paymentMethod === 'EBIRR' ? 'EBIRR' : 'TELEBIRR',
    receivingNumber: String(d.receivingNumber || '0944 615 768'),
    transactionId: String(d.transactionId || ''),
    paymentDateTime: String(d.paymentDateTime || ''),
    screenshotPath: String(d.screenshotPath || ''),
    screenshotUrl: d.screenshotUrl ? String(d.screenshotUrl) : null,
    status: (d.status as SubscriptionRecord['status']) || 'PENDING',
    startDate: d.startDate ? String(d.startDate) : null,
    startAtMs: typeof d.startAtMs === 'number' ? d.startAtMs : null,
    expiryDate: d.expiryDate ? String(d.expiryDate) : null,
    expiryAtMs: typeof d.expiryAtMs === 'number' ? d.expiryAtMs : null,
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : null,
    reviewedByUid: d.reviewedByUid ? String(d.reviewedByUid) : null,
    reviewedByName: d.reviewedByName ? String(d.reviewedByName) : null,
    reviewedAt: d.reviewedAt ? String(d.reviewedAt) : null,
    dateKey: String(d.dateKey || ''),
    monthKey: String(d.monthKey || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function submitSubscriptionPayment(params: {
  userId: string;
  userName: string;
  userRole: 'supplier' | 'b2b_customer';
  billingCycle: PlanBillingCycle;
  expectedPriceETB: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  receivingNumber: string;
  transactionId: string;
  paymentDateTime: string;
  screenshotFile: File;
}): Promise<string> {
  if (!Number.isFinite(params.expectedPriceETB) || params.expectedPriceETB <= 0) {
    throw new Error('Plan price is not configured by Admin yet.');
  }
  if (!Number.isFinite(params.amountPaidETB) || params.amountPaidETB <= 0) {
    throw new Error('Please enter a valid payment amount in ETB.');
  }
  const txId = sanitizeMonetizationTxId(params.transactionId);
  if (txId.length < 4) {
    throw new Error('Transaction ID must be at least 4 alphanumeric characters.');
  }

  // Check for reused transaction ID before uploading screenshot
  const txRef = doc(db, 'monetization_used_tx_ids', txId);
  try {
    const existingTx = await getDoc(txRef);
    if (existingTx.exists()) {
      throw new Error('This Transaction ID was already used for another payment.');
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      throw new Error('This Transaction ID was already used by another account.');
    }
    throw err;
  }

  const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { screenshotPath, screenshotUrl } = await uploadPrivateMonetizationProof(
    params.userId,
    subId,
    params.screenshotFile
  );

  const nowMs = Date.now();
  const batch = writeBatch(db);
  batch.set(txRef, {
    txId,
    ownerUid: params.userId,
    proofId: subId,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'subscriptions', subId), {
    id: subId,
    userId: params.userId,
    userName: params.userName.trim() || 'Member',
    userRole: params.userRole,
    plan: 'PREMIUM',
    billingCycle: params.billingCycle,
    expectedPriceETB: Number(params.expectedPriceETB),
    amountPaidETB: Number(params.amountPaidETB),
    paymentMethod: params.paymentMethod,
    receivingNumber: params.receivingNumber.trim() || '0944 615 768',
    transactionId: txId,
    paymentDateTime: params.paymentDateTime.trim() || new Date().toISOString(),
    screenshotPath,
    screenshotUrl,
    status: 'PENDING',
    startDate: null,
    startAtMs: null,
    expiryDate: null,
    expiryAtMs: null,
    rejectionReason: null,
    reviewedByUid: null,
    reviewedByName: null,
    reviewedAt: null,
    dateKey: getLocalDateKey(nowMs),
    monthKey: getLocalMonthKey(nowMs),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return subId;
}

export interface UserSubscriptionOverview {
  subscriptions: SubscriptionRecord[];
  activeSubscription: SubscriptionRecord | null;
  pendingSubscription: SubscriptionRecord | null;
  currentPlan: 'FREE' | 'PREMIUM';
  daysRemaining: number | null;
  showSevenDayReminder: boolean;
  wasAutoDowngraded: boolean;
}

export async function fetchUserSubscriptionsAndSyncExpiry(
  uid: string
): Promise<UserSubscriptionOverview> {
  const q = query(collection(db, 'subscriptions'), where('userId', '==', uid));
  const snap = await getDocs(q);
  const nowMs = Date.now();
  let wasAutoDowngraded = false;

  const list: SubscriptionRecord[] = [];
  for (const docSnap of snap.docs) {
    const rec = mapSubscriptionDoc(docSnap.id, docSnap.data());
    if (rec.status === 'ACTIVE' && rec.expiryAtMs && rec.expiryAtMs <= nowMs) {
      // Automatically downgrade expired subscription to FREE without deleting any user data
      try {
        await updateDoc(doc(db, 'subscriptions', rec.id), {
          status: 'EXPIRED',
          updatedAt: serverTimestamp(),
        });
        rec.status = 'EXPIRED';
        wasAutoDowngraded = true;
      } catch {
        // Fallback client mark if rule timing slightly off
      }
      try {
        const badgeRef = doc(db, 'premium_badges', uid);
        const badgeSnap = await getDoc(badgeRef);
        if (badgeSnap.exists() && badgeSnap.data().plan === 'PREMIUM') {
          await updateDoc(badgeRef, {
            plan: 'FREE',
            priorityInSearch: false,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking badge sync
      }
    }
    list.push(rec);
  }

  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const activeSubscription =
    list.find((s) => s.status === 'ACTIVE' && (s.expiryAtMs ?? 0) > nowMs) || null;
  const pendingSubscription = list.find((s) => s.status === 'PENDING') || null;
  const currentPlan: 'FREE' | 'PREMIUM' = activeSubscription ? 'PREMIUM' : 'FREE';

  const daysRemaining =
    activeSubscription && activeSubscription.expiryAtMs
      ? Math.max(0, Math.ceil((activeSubscription.expiryAtMs - nowMs) / ONE_DAY_MS))
      : null;

  const showSevenDayReminder =
    daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7;

  return {
    subscriptions: list,
    activeSubscription,
    pendingSubscription,
    currentPlan,
    daysRemaining,
    showSevenDayReminder,
    wasAutoDowngraded,
  };
}

export async function adminFetchAllSubscriptions(): Promise<SubscriptionRecord[]> {
  const snap = await getDocs(collection(db, 'subscriptions'));
  const nowMs = Date.now();
  const list: SubscriptionRecord[] = [];
  for (const docSnap of snap.docs) {
    const rec = mapSubscriptionDoc(docSnap.id, docSnap.data());
    if (rec.status === 'ACTIVE' && rec.expiryAtMs && rec.expiryAtMs <= nowMs) {
      try {
        await updateDoc(doc(db, 'subscriptions', rec.id), {
          status: 'EXPIRED',
          updatedAt: serverTimestamp(),
        });
        rec.status = 'EXPIRED';
      } catch {
        // Ignore if transient error
      }
      try {
        const badgeRef = doc(db, 'premium_badges', rec.userId);
        const badgeSnap = await getDoc(badgeRef);
        if (badgeSnap.exists() && badgeSnap.data().plan === 'PREMIUM') {
          await updateDoc(badgeRef, {
            plan: 'FREE',
            priorityInSearch: false,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Ignore
      }
    }
    list.push(rec);
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function adminApproveSubscription(params: {
  sub: SubscriptionRecord;
  priorityInSearch: boolean;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { sub, priorityInSearch, adminUid, adminName } = params;
  const nowMs = Date.now();
  const durationDays = sub.billingCycle === 'YEARLY' ? 365 : 30;
  const expiryMs = nowMs + durationDays * ONE_DAY_MS;
  const startDate = getLocalDateKey(nowMs);
  const expiryDate = getLocalDateKey(expiryMs);

  const subRef = doc(db, 'subscriptions', sub.id);
  const badgeRef = doc(db, 'premium_badges', sub.userId);

  await runTransaction(db, async (tx) => {
    const liveSubSnap = await tx.get(subRef);
    if (!liveSubSnap.exists()) {
      throw new Error('Subscription request not found.');
    }
    if (liveSubSnap.data().status !== 'PENDING') {
      throw new Error('This subscription request has already been processed.');
    }

    tx.update(subRef, {
      status: 'ACTIVE',
      startDate,
      startAtMs: nowMs,
      expiryDate,
      expiryAtMs: expiryMs,
      rejectionReason: null,
      reviewedByUid: adminUid,
      reviewedByName: adminName,
      reviewedAt: new Date(nowMs).toISOString(),
      updatedAt: serverTimestamp(),
    });

    tx.set(badgeRef, {
      uid: sub.userId,
      plan: 'PREMIUM',
      priorityInSearch,
      expiryAtMs: expiryMs,
      updatedAt: serverTimestamp(),
    });
  });
  if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
    await logAdminAuditAction({
      category: 'MONETIZATION',
      action: 'APPROVE_SUBSCRIPTION',
      targetCollection: 'subscriptions',
      targetId: sub.id,
      targetLabel: sub.userName,
      summary: `Approved ${sub.billingCycle} Premium plan (${sub.amountPaidETB} ETB, Tx: ${sub.transactionId})`,
      adminUid,
      adminEmail: auth.currentUser.email,
      adminName,
    });
  }
}

export async function adminRejectSubscription(params: {
  subId: string;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  await updateDoc(doc(db, 'subscriptions', params.subId), {
    status: 'REJECTED',
    rejectionReason: params.reason.trim() || 'Payment proof could not be verified.',
    reviewedByUid: params.adminUid,
    reviewedByName: params.adminName,
    reviewedAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function adminDowngradeSubscriptionToFree(params: {
  sub: SubscriptionRecord;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'subscriptions', params.sub.id), {
    status: 'EXPIRED',
    reviewedByUid: params.adminUid,
    reviewedByName: params.adminName,
    reviewedAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'premium_badges', params.sub.userId), {
    uid: params.sub.userId,
    plan: 'FREE',
    priorityInSearch: false,
    expiryAtMs: null,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function fetchPublicActivePremiumMap(): Promise<Record<string, PublicPremiumBadge>> {
  try {
    const snap = await getDocs(collection(db, 'premium_badges'));
    const nowMs = Date.now();
    const map: Record<string, PublicPremiumBadge> = {};
    snap.docs.forEach((docSnap) => {
      const d = docSnap.data();
      const expiryMs = typeof d.expiryAtMs === 'number' ? d.expiryAtMs : null;
      const isValidActive = d.plan === 'PREMIUM' && (expiryMs === null || expiryMs > nowMs);
      if (isValidActive) {
        map[docSnap.id] = {
          uid: String(d.uid || docSnap.id),
          plan: 'PREMIUM',
          priorityInSearch: Boolean(d.priorityInSearch),
          expiryAtMs: expiryMs,
          updatedAt: tsToIso(d.updatedAt),
        };
      }
    });
    return map;
  } catch {
    return {};
  }
}

// =========================================================================
// 3. FEATURED LISTINGS ("FILATAMAA") & FAIR ROTATION
// =========================================================================

function mapFeaturedRequestDoc(id: string, d: Record<string, unknown>): FeaturedListingRequest {
  return {
    id,
    supplierId: String(d.supplierId || ''),
    supplierName: String(d.supplierName || ''),
    productId: String(d.productId || ''),
    productCode: d.productCode ? String(d.productCode) : null,
    productName: String(d.productName || ''),
    productCategory: d.productCategory === 'basmati' ? 'basmati' : 'fresh',
    placement: d.placement === 'CATEGORY_TOP' ? 'CATEGORY_TOP' : 'HOME_PAGE',
    durationDays: Number(d.durationDays || 7),
    expectedPriceETB: Number(d.expectedPriceETB || 0),
    amountPaidETB: Number(d.amountPaidETB || 0),
    paymentMethod: d.paymentMethod === 'EBIRR' ? 'EBIRR' : 'TELEBIRR',
    receivingNumber: String(d.receivingNumber || '0944 615 768'),
    transactionId: String(d.transactionId || ''),
    paymentDateTime: String(d.paymentDateTime || ''),
    screenshotPath: String(d.screenshotPath || ''),
    screenshotUrl: d.screenshotUrl ? String(d.screenshotUrl) : null,
    status: (d.status as FeaturedListingRequest['status']) || 'PENDING',
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : null,
    featuredSlotId: d.featuredSlotId ? String(d.featuredSlotId) : null,
    reviewedByUid: d.reviewedByUid ? String(d.reviewedByUid) : null,
    reviewedByName: d.reviewedByName ? String(d.reviewedByName) : null,
    reviewedAt: d.reviewedAt ? String(d.reviewedAt) : null,
    dateKey: String(d.dateKey || ''),
    monthKey: String(d.monthKey || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapFeaturedSlotDoc(id: string, d: Record<string, unknown>): FeaturedListingSlot {
  return {
    id,
    requestId: String(d.requestId || ''),
    supplierId: String(d.supplierId || ''),
    supplierName: String(d.supplierName || ''),
    productId: String(d.productId || ''),
    productCode: d.productCode ? String(d.productCode) : null,
    productName: String(d.productName || ''),
    productCategory: d.productCategory === 'basmati' ? 'basmati' : 'fresh',
    placement: d.placement === 'CATEGORY_TOP' ? 'CATEGORY_TOP' : 'HOME_PAGE',
    durationDays: Number(d.durationDays || 7),
    startDate: String(d.startDate || ''),
    startAtMs: Number(d.startAtMs || 0),
    endDate: String(d.endDate || ''),
    endAtMs: Number(d.endAtMs || 0),
    approvalStatus: 'APPROVED',
    isActive: Boolean(d.isActive),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

/**
 * Rotates approved featured slots fairly among paying suppliers using 2-minute rotation buckets
 * and supplier-interleaved round-robin so every paying supplier takes turns in top slots.
 */
export function rotateFeaturedSlotsFairly(slots: FeaturedListingSlot[]): FeaturedListingSlot[] {
  if (slots.length <= 1) return slots;
  // Group slots by supplier to prevent one supplier monopolizing every consecutive position
  const bySupplier = new Map<string, FeaturedListingSlot[]>();
  slots.forEach((s) => {
    const arr = bySupplier.get(s.supplierId) || [];
    arr.push(s);
    bySupplier.set(s.supplierId, arr);
  });

  const suppliers = Array.from(bySupplier.keys()).sort();
  const rotationBucket = Math.floor(Date.now() / (2 * 60 * 1000));
  const offset = rotationBucket % suppliers.length;
  const rotatedSuppliers = [...suppliers.slice(offset), ...suppliers.slice(0, offset)];

  const interleaved: FeaturedListingSlot[] = [];
  let added = true;
  let round = 0;
  while (added) {
    added = false;
    for (const supId of rotatedSuppliers) {
      const list = bySupplier.get(supId) || [];
      if (round < list.length) {
        interleaved.push(list[round]);
        added = true;
      }
    }
    round += 1;
  }
  return interleaved;
}

export async function submitFeaturedListingRequest(params: {
  supplierId: string;
  supplierName: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  productCategory: ProductCategory;
  placement: FeaturedPlacement;
  durationDays: number;
  expectedPriceETB: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  receivingNumber: string;
  transactionId: string;
  paymentDateTime: string;
  screenshotFile: File;
}): Promise<string> {
  if (!Number.isFinite(params.expectedPriceETB) || params.expectedPriceETB <= 0) {
    throw new Error('Featured slot price is not configured by Admin yet.');
  }
  if (!Number.isFinite(params.amountPaidETB) || params.amountPaidETB <= 0) {
    throw new Error('Please enter a valid payment amount.');
  }
  const txId = sanitizeMonetizationTxId(params.transactionId);
  if (txId.length < 4) {
    throw new Error('Transaction ID must be at least 4 alphanumeric characters.');
  }

  const txRef = doc(db, 'monetization_used_tx_ids', txId);
  try {
    const existingTx = await getDoc(txRef);
    if (existingTx.exists()) {
      throw new Error('This Transaction ID was already used.');
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      throw new Error('This Transaction ID was already used by another account.');
    }
    throw err;
  }

  const reqId = `freq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const { screenshotPath, screenshotUrl } = await uploadPrivateMonetizationProof(
    params.supplierId,
    reqId,
    params.screenshotFile
  );

  const nowMs = Date.now();
  const batch = writeBatch(db);
  batch.set(txRef, {
    txId,
    ownerUid: params.supplierId,
    proofId: reqId,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'featured_requests', reqId), {
    id: reqId,
    supplierId: params.supplierId,
    supplierName: params.supplierName.trim() || 'Supplier',
    productId: params.productId,
    productCode: params.productCode || null,
    productName: params.productName,
    productCategory: params.productCategory,
    placement: params.placement,
    durationDays: Number(params.durationDays),
    expectedPriceETB: Number(params.expectedPriceETB),
    amountPaidETB: Number(params.amountPaidETB),
    paymentMethod: params.paymentMethod,
    receivingNumber: params.receivingNumber.trim() || '0944 615 768',
    transactionId: txId,
    paymentDateTime: params.paymentDateTime.trim() || new Date().toISOString(),
    screenshotPath,
    screenshotUrl,
    status: 'PENDING',
    rejectionReason: null,
    featuredSlotId: null,
    reviewedByUid: null,
    reviewedByName: null,
    reviewedAt: null,
    dateKey: getLocalDateKey(nowMs),
    monthKey: getLocalMonthKey(nowMs),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return reqId;
}

export async function fetchSupplierFeaturedRequestsAndSlots(supplierId: string): Promise<{
  requests: FeaturedListingRequest[];
  slots: FeaturedListingSlot[];
}> {
  const [reqSnap, slotSnap] = await Promise.all([
    getDocs(query(collection(db, 'featured_requests'), where('supplierId', '==', supplierId))),
    getDocs(query(collection(db, 'featured_listings'), where('supplierId', '==', supplierId))),
  ]);

  const nowMs = Date.now();
  const requests = reqSnap.docs
    .map((d) => mapFeaturedRequestDoc(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const slots: FeaturedListingSlot[] = [];
  for (const docSnap of slotSnap.docs) {
    const slot = mapFeaturedSlotDoc(docSnap.id, docSnap.data());
    if (slot.isActive && slot.endAtMs <= nowMs) {
      try {
        await updateDoc(doc(db, 'featured_listings', slot.id), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        slot.isActive = false;
      } catch {
        // Non-blocking
      }
    }
    slots.push(slot);
  }
  slots.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { requests, slots };
}

export async function fetchPublicActiveFeaturedListings(
  placement?: FeaturedPlacement
): Promise<FeaturedListingSlot[]> {
  try {
    const q = query(
      collection(db, 'featured_listings'),
      where('approvalStatus', '==', 'APPROVED'),
      where('isActive', '==', true)
    );
    const snap = await getDocs(q);
    const nowMs = Date.now();
    const active = snap.docs
      .map((d) => mapFeaturedSlotDoc(d.id, d.data()))
      .filter((s) => s.startAtMs <= nowMs && s.endAtMs > nowMs)
      .filter((s) => (!placement ? true : s.placement === placement));
    return rotateFeaturedSlotsFairly(active);
  } catch {
    return [];
  }
}

export async function adminFetchAllFeaturedData(): Promise<{
  requests: FeaturedListingRequest[];
  slots: FeaturedListingSlot[];
}> {
  const [reqSnap, slotSnap] = await Promise.all([
    getDocs(collection(db, 'featured_requests')),
    getDocs(collection(db, 'featured_listings')),
  ]);
  const nowMs = Date.now();
  const requests = reqSnap.docs
    .map((d) => mapFeaturedRequestDoc(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const slots: FeaturedListingSlot[] = [];
  for (const docSnap of slotSnap.docs) {
    const slot = mapFeaturedSlotDoc(docSnap.id, docSnap.data());
    if (slot.isActive && slot.endAtMs <= nowMs) {
      try {
        await updateDoc(doc(db, 'featured_listings', slot.id), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        slot.isActive = false;
      } catch {
        // Non-blocking
      }
    }
    slots.push(slot);
  }
  slots.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { requests, slots };
}

export async function adminApproveFeaturedRequest(params: {
  req: FeaturedListingRequest;
  adminUid: string;
  adminName: string;
}): Promise<string> {
  const { req, adminUid, adminName } = params;
  const nowMs = Date.now();
  const endAtMs = nowMs + req.durationDays * ONE_DAY_MS;
  const slotId = `fslot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const reqRef = doc(db, 'featured_requests', req.id);
  const slotRef = doc(db, 'featured_listings', slotId);

  await runTransaction(db, async (tx) => {
    const liveReqSnap = await tx.get(reqRef);
    if (!liveReqSnap.exists()) {
      throw new Error('Featured listing request not found.');
    }
    if (liveReqSnap.data().status !== 'PENDING') {
      throw new Error('This featured listing request has already been processed.');
    }

    tx.set(slotRef, {
      id: slotId,
      requestId: req.id,
      supplierId: req.supplierId,
      supplierName: req.supplierName,
      productId: req.productId,
      productCode: req.productCode || null,
      productName: req.productName,
      productCategory: req.productCategory,
      placement: req.placement,
      durationDays: req.durationDays,
      startDate: getLocalDateKey(nowMs),
      startAtMs: nowMs,
      endDate: getLocalDateKey(endAtMs),
      endAtMs,
      approvalStatus: 'APPROVED',
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(reqRef, {
      status: 'APPROVED',
      featuredSlotId: slotId,
      rejectionReason: null,
      reviewedByUid: adminUid,
      reviewedByName: adminName,
      reviewedAt: new Date(nowMs).toISOString(),
      updatedAt: serverTimestamp(),
    });
  });

  if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
    await logAdminAuditAction({
      category: 'MONETIZATION',
      action: 'APPROVE_FEATURED_SLOT',
      targetCollection: 'featured_requests',
      targetId: req.id,
      targetLabel: req.productName,
      summary: `Approved featured slot (${req.placement}, ${req.durationDays}d, ${req.amountPaidETB} ETB)`,
      adminUid,
      adminEmail: auth.currentUser.email,
      adminName,
    });
  }

  return slotId;
}

export async function adminRejectFeaturedRequest(params: {
  reqId: string;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  await updateDoc(doc(db, 'featured_requests', params.reqId), {
    status: 'REJECTED',
    rejectionReason: params.reason.trim() || 'Featured request proof could not be verified.',
    reviewedByUid: params.adminUid,
    reviewedByName: params.adminName,
    reviewedAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function adminToggleFeaturedSlotActive(slotId: string, isActive: boolean): Promise<void> {
  await updateDoc(doc(db, 'featured_listings', slotId), {
    isActive,
    updatedAt: serverTimestamp(),
  });
}

// =========================================================================
// 4. ADMIN-MANAGED SPONSOR BANNERS ("BEEKSISA" — NO SELF-SERVE ADS)
// =========================================================================

function mapSponsorBannerDoc(id: string, d: Record<string, unknown>): SponsorBanner {
  return {
    id,
    sponsorName: String(d.sponsorName || ''),
    imageUrl: String(d.imageUrl || ''),
    storagePath: d.storagePath ? String(d.storagePath) : null,
    linkUrl: d.linkUrl ? String(d.linkUrl) : null,
    placement: (d.placement as BannerPlacement) || 'HOME_PAGE',
    labelText: 'Beeksisa',
    startDate: String(d.startDate || ''),
    startAtMs: Number(d.startAtMs || 0),
    endDate: String(d.endDate || ''),
    endAtMs: Number(d.endAtMs || 0),
    isActive: Boolean(d.isActive),
    createdByUid: String(d.createdByUid || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapBannerRevenueDoc(id: string, d: Record<string, unknown>): BannerRevenueRecord {
  return {
    id,
    bannerId: String(d.bannerId || id),
    sponsorName: String(d.sponsorName || ''),
    placement: (d.placement as BannerPlacement) || 'HOME_PAGE',
    feeETB: Number(d.feeETB || 0),
    startDate: String(d.startDate || ''),
    endDate: String(d.endDate || ''),
    dateKey: String(d.dateKey || ''),
    monthKey: String(d.monthKey || ''),
    recordedByUid: String(d.recordedByUid || ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function fetchPublicActiveSponsorBanners(
  placement?: BannerPlacement
): Promise<SponsorBanner[]> {
  try {
    const q = query(collection(db, 'sponsor_banners'), where('isActive', '==', true));
    const snap = await getDocs(q);
    const nowMs = Date.now();
    return snap.docs
      .map((d) => mapSponsorBannerDoc(d.id, d.data()))
      .filter((b) => b.startAtMs <= nowMs && nowMs <= b.endAtMs)
      .filter((b) => (!placement ? true : b.placement === placement));
  } catch {
    return [];
  }
}

export async function adminFetchAllSponsorBannersAndRevenues(): Promise<{
  banners: SponsorBanner[];
  revenues: BannerRevenueRecord[];
}> {
  const [bSnap, rSnap] = await Promise.all([
    getDocs(collection(db, 'sponsor_banners')),
    getDocs(collection(db, 'banner_revenues')),
  ]);
  const banners = bSnap.docs
    .map((d) => mapSponsorBannerDoc(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const revenues = rSnap.docs
    .map((d) => mapBannerRevenueDoc(d.id, d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { banners, revenues };
}

export async function adminSaveSponsorBanner(params: {
  existingBanner?: SponsorBanner | null;
  sponsorName: string;
  imageFile?: File | null;
  imageUrlInput?: string;
  linkUrl?: string;
  placement: BannerPlacement;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  feeETB: number;
  isActive: boolean;
  adminUid: string;
}): Promise<string> {
  const name = params.sponsorName.trim();
  if (!name) throw new Error('Sponsor name is required.');
  if (!params.startDate || !params.endDate) throw new Error('Start and end dates are required.');

  const startAtMs = new Date(`${params.startDate}T00:00:00`).getTime();
  const endAtMs = new Date(`${params.endDate}T23:59:59`).getTime();
  if (!Number.isFinite(startAtMs) || !Number.isFinite(endAtMs) || endAtMs < startAtMs) {
    throw new Error('End date must be on or after start date.');
  }

  const safeLink = validateStrictHttpsUrl(params.linkUrl);
  const bannerId =
    params.existingBanner?.id || `ban_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let imageUrl = params.existingBanner?.imageUrl || '';
  let storagePath = params.existingBanner?.storagePath ?? null;

  if (params.imageFile) {
    const uploaded = await uploadSponsorBannerImage(params.imageFile, bannerId);
    imageUrl = uploaded.imageUrl;
    storagePath = uploaded.storagePath;
  } else if (params.imageUrlInput && params.imageUrlInput.trim()) {
    const validatedImg = validateStrictHttpsUrl(params.imageUrlInput);
    if (!validatedImg) throw new Error('Valid https:// image URL or image upload is required.');
    imageUrl = validatedImg;
    storagePath = null;
  }

  if (!imageUrl || !imageUrl.startsWith('https://')) {
    throw new Error('Banner image must be uploaded or use a valid https:// URL.');
  }

  const feeVal = Math.max(0, Number(params.feeETB || 0));
  const nowMs = Date.now();
  const batch = writeBatch(db);

  if (params.existingBanner) {
    batch.update(doc(db, 'sponsor_banners', bannerId), {
      sponsorName: name,
      imageUrl,
      storagePath,
      linkUrl: safeLink,
      placement: params.placement,
      labelText: 'Beeksisa',
      startDate: params.startDate,
      startAtMs,
      endDate: params.endDate,
      endAtMs,
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'sponsor_banners', bannerId), {
      id: bannerId,
      sponsorName: name,
      imageUrl,
      storagePath,
      linkUrl: safeLink,
      placement: params.placement,
      labelText: 'Beeksisa',
      startDate: params.startDate,
      startAtMs,
      endDate: params.endDate,
      endAtMs,
      isActive: params.isActive,
      createdByUid: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'banner_revenues', bannerId), {
    id: bannerId,
    bannerId,
    sponsorName: name,
    placement: params.placement,
    feeETB: feeVal,
    startDate: params.startDate,
    endDate: params.endDate,
    dateKey: params.startDate.slice(0, 10) || getLocalDateKey(nowMs),
    monthKey: params.startDate.slice(0, 7) || getLocalMonthKey(nowMs),
    recordedByUid: params.adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
    await logAdminAuditAction({
      category: 'MONETIZATION',
      action: params.existingBanner ? 'UPDATE_SPONSOR_BANNER' : 'CREATE_SPONSOR_BANNER',
      targetCollection: 'sponsor_banners',
      targetId: bannerId,
      targetLabel: name,
      summary: `Saved sponsor banner "${name}" (${params.placement}, ${feeVal} ETB)`,
      adminUid: params.adminUid,
      adminEmail: auth.currentUser.email,
    });
  }
  return bannerId;
}

export async function adminToggleSponsorBannerActive(bannerId: string, isActive: boolean): Promise<void> {
  await updateDoc(doc(db, 'sponsor_banners', bannerId), {
    isActive,
    updatedAt: serverTimestamp(),
  });
}

export async function adminDeleteSponsorBanner(bannerId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'sponsor_banners', bannerId));
  batch.delete(doc(db, 'banner_revenues', bannerId));
  await batch.commit();
}

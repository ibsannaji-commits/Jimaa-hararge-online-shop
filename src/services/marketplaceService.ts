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
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  db,
  auth,
  storage,
  SUPER_ADMIN_EMAIL,
  OperationType,
  handleFirestoreError,
  provisionAuthAccountViaSecondaryApp,
} from '../lib/firebase';
import {
  hashIdentityKey,
  validateEmailInput,
  validateEthiopianPhoneInput,
} from '../utils/rateLimiter';
import {
  Product,
  UserAccount,
  AccountStatus,
  VerificationStatus,
  UserPrivatePII,
  DirectoryUserRecord,
  UserRole,
  ApprovalStatus,
  RegistrationFeeSettings,
  RegistrationPaymentProof,
  ProofDecisionHistoryEntry,
  SupplierOffer,
  MarketplaceOrder,
  MarketplaceOrderItem,
  OrderStatusHistoryEntry,
  PreferredTime,
  CommissionCategory,
  CommissionRateChangeEntry,
  CommissionRateRule,
  CommissionRecord,
  DeliveryRecord,
  DeliveryStatusValue,
  ExpenseCategory,
  ExpenseRecord,
  PaymentMethodValue,
  PaymentRecord,
  ProductCommissionSetting,
  OrderType,
  OrderChannel,
  OrderStatus,
  SalesUnit,
  CommissionRatesConfig,
  LanguageCode,
} from '../types';
import {
  DEFAULT_COMMISSION_RATES,
  DEFAULT_REGISTRATION_SETTINGS,
  INITIAL_PRODUCTS,
  BASMATI_GRADES_CATALOG,
} from '../data/initialData';
import { fetchProducts as fetchLocalProducts, saveProductRecord } from './productService';
import { getLocalDateStr, getOrderItems } from '../utils/orderHelpers';
import {
  getOrderTotalWithDelivery,
  isOrderCancelled,
  isOrderCompleted,
} from '../utils/financeHelpers';
import {
  bestEffortIncrementSellerCompletedOrders,
  uploadPrivateIdentityDoc,
} from './trustDirectoryService';

const COMMISSION_RATES_KEY = 'jimaa_hararge_commission_rates_v1';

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

export function getCommissionRates(): CommissionRatesConfig {
  try {
    const raw = localStorage.getItem(COMMISSION_RATES_KEY);
    if (!raw) return DEFAULT_COMMISSION_RATES;
    return { ...DEFAULT_COMMISSION_RATES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_COMMISSION_RATES;
  }
}

export function saveCommissionRates(rates: CommissionRatesConfig): void {
  localStorage.setItem(COMMISSION_RATES_KEY, JSON.stringify(rates));
}

// =========================================================================
// 1. AUTHENTICATION, ROLE & PROFILE MANAGEMENT (PII SPLIT COLLECTION)
// =========================================================================

export async function fetchUserProfile(uid: string): Promise<DirectoryUserRecord | null> {
  const userPath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    const isSuperAdminEmail =
      auth.currentUser?.email === SUPER_ADMIN_EMAIL && auth.currentUser?.emailVerified === true;

    if (!userSnap.exists()) {
      if (isSuperAdminEmail) {
        const nowIso = new Date().toISOString();
        const adminAccount: UserAccount = {
          uid,
          displayName: auth.currentUser?.displayName || 'Ibsa Naaji (Super Admin)',
          role: 'super_admin',
          approvalStatus: 'approved',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await setDoc(doc(db, 'users', uid), {
          uid,
          displayName: adminAccount.displayName,
          role: 'super_admin',
          approvalStatus: 'approved',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'users', uid, 'private', 'pii'), {
          uid,
          email: auth.currentUser?.email || SUPER_ADMIN_EMAIL,
          phone: '0944615768',
          businessName: 'Jimaa Hararge HQ',
          regionOrSubcity: 'Addis Ababa',
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email: auth.currentUser?.email || SUPER_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
        });
        return {
          account: adminAccount,
          pii: {
            uid,
            email: auth.currentUser?.email || SUPER_ADMIN_EMAIL,
            phone: '0944615768',
            businessName: 'Jimaa Hararge HQ',
            regionOrSubcity: 'Addis Ababa',
          },
        };
      }
      return null;
    }

    const rawAcc = userSnap.data();
    const account: UserAccount = {
      uid: rawAcc.uid,
      displayName: rawAcc.displayName,
      role: isSuperAdminEmail ? 'super_admin' : rawAcc.role,
      requestedRole: rawAcc.requestedRole,
      approvalStatus: isSuperAdminEmail ? 'approved' : rawAcc.approvalStatus,
      accountStatus: isSuperAdminEmail
        ? 'ACTIVE'
        : (rawAcc.accountStatus as AccountStatus | undefined),
      verificationStatus: isSuperAdminEmail
        ? 'VERIFIED'
        : ((rawAcc.verificationStatus as VerificationStatus | undefined) || 'UNVERIFIED'),
      verificationReason: rawAcc.verificationReason ?? null,
      verificationUpdatedAt: rawAcc.verificationUpdatedAt ?? null,
      businessType: rawAcc.businessType ?? null,
      isSuspended: Boolean(rawAcc.isSuspended),
      suspendedReason: rawAcc.suspendedReason ?? null,
      suspendedAt: rawAcc.suspendedAt ?? null,
      latestProofId: rawAcc.latestProofId ?? null,
      paymentRejectionReason: rawAcc.paymentRejectionReason ?? null,
      agentId: rawAcc.agentId ?? null,
      referralCode: rawAcc.referralCode,
      referredByCode: rawAcc.referredByCode,
      legalTermsAcceptedAt: rawAcc.legalTermsAcceptedAt ?? null,
      privacyAcceptedAt: rawAcc.privacyAcceptedAt ?? null,
      preferredLang: (rawAcc.preferredLang as LanguageCode | undefined) || undefined,
      createdAt: tsToIso(rawAcc.createdAt),
      updatedAt: tsToIso(rawAcc.updatedAt),
    };

    let pii: UserPrivatePII | undefined;
    try {
      const piiSnap = await getDoc(doc(db, 'users', uid, 'private', 'pii'));
      if (piiSnap.exists()) {
        const d = piiSnap.data();
        pii = {
          uid: d.uid,
          email: d.email,
          phone: d.phone,
          businessName: d.businessName,
          businessType: d.businessType,
          licenseNumber: d.licenseNumber,
          idPhotoPath: d.idPhotoPath ?? null,
          hasIdPhoto: Boolean(d.hasIdPhoto || d.idPhotoPath),
          regionOrSubcity: d.regionOrSubcity,
          town: d.town,
          productsSupplied: Array.isArray(d.productsSupplied) ? d.productsSupplied : undefined,
          address: d.address,
          payoutAccount: d.payoutAccount,
          updatedAt: tsToIso(d.updatedAt),
        };
      }
    } catch {
      // PII read failure handled gracefully
    }

    return { account, pii };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export const MAX_PROOF_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function normalizeTxId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function validateProofImageFile(file: File): void {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
  if (!file.type || !allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Only image screenshots (PNG, JPG, WEBP, GIF) are allowed.');
  }
  if (file.size > MAX_PROOF_IMAGE_BYTES) {
    throw new Error('Screenshot file exceeds the maximum 5 MB limit.');
  }
}

export async function fetchRegistrationSettings(): Promise<RegistrationFeeSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'registration'));
    if (!snap.exists()) {
      return DEFAULT_REGISTRATION_SETTINGS;
    }
    const d = snap.data();
    return {
      id: 'registration',
      telebirrNumber: String(d.telebirrNumber || DEFAULT_REGISTRATION_SETTINGS.telebirrNumber),
      telebirrAccountName: String(
        d.telebirrAccountName || DEFAULT_REGISTRATION_SETTINGS.telebirrAccountName
      ),
      fees: {
        supplier: Number(d.fees?.supplier ?? DEFAULT_REGISTRATION_SETTINGS.fees.supplier),
        b2b_customer: Number(
          d.fees?.b2b_customer ?? DEFAULT_REGISTRATION_SETTINGS.fees.b2b_customer
        ),
        b2c_customer: Number(
          d.fees?.b2c_customer ?? DEFAULT_REGISTRATION_SETTINGS.fees.b2c_customer
        ),
        agent: Number(d.fees?.agent ?? DEFAULT_REGISTRATION_SETTINGS.fees.agent),
        peer_seller: Number(
          d.fees?.peer_seller ?? DEFAULT_REGISTRATION_SETTINGS.fees.peer_seller ?? 200
        ),
      },
      updatedBy: d.updatedBy ?? undefined,
      updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : undefined,
    };
  } catch {
    return DEFAULT_REGISTRATION_SETTINGS;
  }
}

export async function adminSaveRegistrationSettings(
  settings: RegistrationFeeSettings,
  adminUid: string
): Promise<void> {
  const path = 'settings/registration';
  try {
    await setDoc(doc(db, 'settings', 'registration'), {
      id: 'registration',
      telebirrNumber: settings.telebirrNumber.trim().slice(0, 32),
      telebirrAccountName: settings.telebirrAccountName.trim().slice(0, 120),
      fees: {
        supplier: Math.max(0, Number(settings.fees.supplier) || 0),
        b2b_customer: Math.max(0, Number(settings.fees.b2b_customer) || 0),
        b2c_customer: Math.max(0, Number(settings.fees.b2c_customer) || 0),
        agent: Math.max(0, Number(settings.fees.agent) || 0),
        peer_seller: Math.max(0, Number(settings.fees.peer_seller ?? 200) || 0),
      },
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function prepareUniqueTxIdRecord(
  rawTxId: string,
  uid: string
): Promise<{ txId: string; alreadyOwnedBySameUser: boolean }> {
  const txId = normalizeTxId(rawTxId);
  if (!txId || txId.length < 4 || txId.length > 64) {
    throw new Error('Please enter a valid Telebirr transaction ID (4-64 alphanumeric characters).');
  }
  try {
    const existingTx = await getDoc(doc(db, 'used_tx_ids', txId));
    if (existingTx.exists()) {
      if (existingTx.data().ownerUid !== uid) {
        throw new Error(
          `Transaction ID "${txId}" has already been used by another account. Each Telebirr receipt can only be used once.`
        );
      }
      return { txId, alreadyOwnedBySameUser: true };
    }
    return { txId, alreadyOwnedBySameUser: false };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      throw new Error(
        `Transaction ID "${txId}" has already been used by another account. Each Telebirr receipt can only be used once.`
      );
    }
    throw err;
  }
}

export async function uploadRegistrationScreenshot(
  uid: string,
  proofId: string,
  file: File
): Promise<{ screenshotPath: string; screenshotUrl: string }> {
  validateProofImageFile(file);
  const rawExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const ext = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
  const screenshotPath = `registration_proofs/${uid}/${proofId}.${ext}`;
  const storageRef = ref(storage, screenshotPath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  const screenshotUrl = await getDownloadURL(storageRef);
  return { screenshotPath, screenshotUrl };
}

export async function loadPrivateProofScreenshotUrl(
  screenshotPath: string,
  fallbackUrl?: string | null
): Promise<string> {
  try {
    const blob = await getBlob(ref(storage, screenshotPath));
    return URL.createObjectURL(blob);
  } catch {
    if (fallbackUrl) return fallbackUrl;
    return await getDownloadURL(ref(storage, screenshotPath));
  }
}

export async function checkUniqueIdentityAvailability(params: {
  uid: string;
  email?: string;
  phone?: string;
}): Promise<{ emailIdentityId: string | null; phoneIdentityId: string | null }> {
  let emailIdentityId: string | null = null;
  let phoneIdentityId: string | null = null;

  const cleanEmail = params.email?.trim().toLowerCase() || '';
  if (cleanEmail && cleanEmail.includes('@')) {
    const id = await hashIdentityKey('email', cleanEmail);
    try {
      const snap = await getDoc(doc(db, 'unique_identities', id));
      if (snap.exists() && snap.data().ownerUid !== params.uid) {
        throw new Error(
          'An account with this email already exists (auth/duplicate-identity). Sign in with your existing account to access or link it.'
        );
      }
      if (!snap.exists()) {
        emailIdentityId = id;
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
        throw new Error(
          'An account with this email already exists (auth/duplicate-identity). Sign in with your existing account to access or link it.'
        );
      }
      throw err;
    }
  }

  const cleanPhone = params.phone?.trim() || '';
  if (cleanPhone) {
    const id = await hashIdentityKey('phone', cleanPhone);
    try {
      const snap = await getDoc(doc(db, 'unique_identities', id));
      if (snap.exists() && snap.data().ownerUid !== params.uid) {
        throw new Error(
          'An account with this phone number already exists (auth/duplicate-identity). Sign in with your existing account instead of creating a duplicate.'
        );
      }
      if (!snap.exists()) {
        phoneIdentityId = id;
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
        throw new Error(
          'An account with this phone number already exists (auth/duplicate-identity). Sign in with your existing account instead of creating a duplicate.'
        );
      }
      throw err;
    }
  }

  return { emailIdentityId, phoneIdentityId };
}

export async function registerMarketplaceAccount(params: {
  uid: string;
  displayName: string;
  requestedRole: Exclude<UserRole, 'super_admin'>;
  email: string;
  phone: string;
  preferredLang?: LanguageCode;
  deferPaymentProof?: boolean;
  businessName?: string;
  businessType?: string;
  licenseNumber?: string;
  idPhotoFile?: File | null;
  regionOrSubcity?: string;
  town?: string;
  productsSupplied?: string[];
  address?: string;
  payoutAccount?: string;
  agentId?: string | null;
  referredByCode?: string;
  legalTermsAcceptedAt?: string;
  privacyAcceptedAt?: string;
  transactionId?: string;
  paymentDateTime?: string;
  amountPaidETB?: number;
  screenshotFile?: File | null;
}): Promise<DirectoryUserRecord> {
  const userPath = `users/${params.uid}`;
  const isSuperAdminEmail =
    auth.currentUser?.email === SUPER_ADMIN_EMAIL && auth.currentUser?.emailVerified === true;

  const identityLocks = await checkUniqueIdentityAvailability({
    uid: params.uid,
    email: params.email,
    phone: params.phone,
  });

  const settings = await fetchRegistrationSettings();
  const expectedFee = isSuperAdminEmail
    ? 0
    : Number(settings.fees[params.requestedRole] ?? (params.requestedRole === 'agent' ? 0 : 200));

  const requiresPayment = !isSuperAdminEmail && !params.deferPaymentProof && expectedFee > 0;

  let preparedTx: { txId: string; alreadyOwnedBySameUser: boolean } | null = null;
  let proofId: string | null = null;
  let uploadedScreenshot: { screenshotPath: string; screenshotUrl: string } | null = null;

  if (requiresPayment) {
    if (!params.transactionId?.trim()) {
      throw new Error('Telebirr transaction ID is required.');
    }
    if (!params.paymentDateTime?.trim()) {
      throw new Error('Payment date & time is required.');
    }
    const paidAmount = Number(params.amountPaidETB);
    if (!Number.isFinite(paidAmount) || paidAmount < expectedFee) {
      throw new Error(`Minimum required registration fee is ${expectedFee} ETB.`);
    }
    if (!params.screenshotFile) {
      throw new Error('Please upload your Telebirr payment screenshot (image only, max 5 MB).');
    }

    validateProofImageFile(params.screenshotFile);
    preparedTx = await prepareUniqueTxIdRecord(params.transactionId, params.uid);
    proofId = generateId('prf');
    uploadedScreenshot = await uploadRegistrationScreenshot(
      params.uid,
      proofId,
      params.screenshotFile
    );
  }

  // Self-registration ALWAYS starts as b2c_customer; elevated roles wait PENDING for SUPER_ADMIN approval.
  const assignedRole: UserRole = isSuperAdminEmail ? 'super_admin' : 'b2c_customer';

  const approvalStatus: ApprovalStatus = isSuperAdminEmail
    ? 'approved'
    : params.requestedRole === 'b2c_customer' && !requiresPayment
    ? 'approved'
    : 'pending';

  const accountStatus: AccountStatus =
    isSuperAdminEmail || !requiresPayment ? 'ACTIVE' : 'PENDING_PAYMENT_REVIEW';

  const referralCode =
    params.requestedRole === 'agent'
      ? `AGT-${params.displayName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'JH'}-${params.uid.slice(0, 4).toUpperCase()}`
      : undefined;

  let resolvedAgentId: string | null = params.agentId ?? null;
  const cleanRefCode = params.referredByCode?.trim().toUpperCase();
  if (!resolvedAgentId && cleanRefCode) {
    try {
      const codeSnap = await getDoc(doc(db, 'agent_codes', cleanRefCode));
      if (codeSnap.exists()) {
        resolvedAgentId = codeSnap.data().agentId ?? null;
      }
    } catch {
      // Optional referral code lookup fallback
    }
  }

  let uploadedIdPhoto: { idPhotoPath: string } | null = null;
  if (params.idPhotoFile) {
    uploadedIdPhoto = await uploadPrivateIdentityDoc(params.uid, params.idPhotoFile);
  }

  const cleanBusinessType = params.businessType?.trim().slice(0, 80) || null;
  const cleanTown = (params.town?.trim() || params.regionOrSubcity?.trim() || 'Booke').slice(0, 100);

  const userPayload: Record<string, unknown> = {
    uid: params.uid,
    displayName: params.displayName.trim().slice(0, 120),
    role: assignedRole,
    requestedRole: params.requestedRole,
    approvalStatus,
    accountStatus,
    verificationStatus: isSuperAdminEmail ? 'VERIFIED' : 'UNVERIFIED',
    verificationReason: null,
    verificationUpdatedAt: null,
    businessType: cleanBusinessType,
    latestProofId: proofId,
    paymentRejectionReason: null,
    legalTermsAcceptedAt: params.legalTermsAcceptedAt || new Date().toISOString(),
    privacyAcceptedAt: params.privacyAcceptedAt || new Date().toISOString(),
    preferredLang: params.preferredLang || 'om',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (referralCode) userPayload.referralCode = referralCode;
  if (cleanRefCode) {
    userPayload.referredByCode = cleanRefCode.slice(0, 32);
  }
  if (resolvedAgentId) {
    userPayload.agentId = resolvedAgentId;
  }

  const piiPayload: Record<string, unknown> = {
    uid: params.uid,
    email: params.email.trim().slice(0, 160),
    phone: params.phone.trim().slice(0, 32),
    updatedAt: serverTimestamp(),
  };

  if (params.businessName?.trim()) piiPayload.businessName = params.businessName.trim().slice(0, 140);
  if (cleanBusinessType) piiPayload.businessType = cleanBusinessType;
  if (params.licenseNumber?.trim()) piiPayload.licenseNumber = params.licenseNumber.trim().slice(0, 80);
  if (uploadedIdPhoto) {
    piiPayload.idPhotoPath = uploadedIdPhoto.idPhotoPath;
    piiPayload.hasIdPhoto = true;
  }
  if (params.regionOrSubcity?.trim()) piiPayload.regionOrSubcity = params.regionOrSubcity.trim().slice(0, 100);
  if (params.town?.trim()) piiPayload.town = params.town.trim().slice(0, 100);
  if (params.productsSupplied && params.productsSupplied.length > 0) {
    piiPayload.productsSupplied = params.productsSupplied.slice(0, 20);
  }
  if (params.address?.trim()) piiPayload.address = params.address.trim().slice(0, 250);
  if (params.payoutAccount?.trim()) piiPayload.payoutAccount = params.payoutAccount.trim().slice(0, 140);

  try {
    const batch = writeBatch(db);

    if (requiresPayment && preparedTx && proofId && uploadedScreenshot) {
      const txRef = doc(db, 'used_tx_ids', preparedTx.txId);
      if (preparedTx.alreadyOwnedBySameUser) {
        batch.update(txRef, { proofId });
      } else {
        batch.set(txRef, {
          txId: preparedTx.txId,
          ownerUid: params.uid,
          proofId,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'registration_proofs', proofId), {
        id: proofId,
        uid: params.uid,
        applicantName: params.displayName.trim().slice(0, 120),
        role: params.requestedRole,
        expectedFeeETB: expectedFee,
        amountPaidETB: Number(params.amountPaidETB),
        transactionId: preparedTx.txId,
        paymentDateTime: params.paymentDateTime!.trim().slice(0, 64),
        telebirrNumber: settings.telebirrNumber.trim().slice(0, 32),
        screenshotPath: uploadedScreenshot.screenshotPath,
        screenshotUrl: uploadedScreenshot.screenshotUrl,
        status: 'PENDING_PAYMENT_REVIEW',
        rejectionReason: null,
        reviewedByUid: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionHistory: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'users', params.uid), userPayload);
    batch.set(doc(db, 'users', params.uid, 'private', 'pii'), piiPayload);

    if (identityLocks.emailIdentityId) {
      batch.set(doc(db, 'unique_identities', identityLocks.emailIdentityId), {
        id: identityLocks.emailIdentityId,
        kind: 'email',
        ownerUid: params.uid,
        updatedAt: serverTimestamp(),
      });
    }
    if (identityLocks.phoneIdentityId) {
      batch.set(doc(db, 'unique_identities', identityLocks.phoneIdentityId), {
        id: identityLocks.phoneIdentityId,
        kind: 'phone',
        ownerUid: params.uid,
        updatedAt: serverTimestamp(),
      });
    }

    // Public non-PII Seller Profile (zero phone, zero email, zero TIN/ID photo)
    if (
      params.requestedRole === 'supplier' ||
      params.requestedRole === 'peer_seller' ||
      params.requestedRole === 'agent'
    ) {
      batch.set(doc(db, 'seller_profiles', params.uid), {
        uid: params.uid,
        displayName: (params.businessName?.trim() || params.displayName.trim()).slice(0, 120),
        role: params.requestedRole,
        businessType: cleanBusinessType,
        town: cleanTown,
        productsSupplied: (params.productsSupplied || []).slice(0, 20),
        verificationStatus: isSuperAdminEmail ? 'VERIFIED' : 'UNVERIFIED',
        averageRating: 0,
        ratingCount: 0,
        completedOrdersCount: 0,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    const created = await fetchUserProfile(params.uid);
    if (!created) throw new Error('Account creation verification failed.');
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function resubmitRegistrationProof(params: {
  uid: string;
  applicantName: string;
  role: Exclude<UserRole, 'super_admin'>;
  transactionId: string;
  paymentDateTime: string;
  amountPaidETB: number;
  screenshotFile: File;
}): Promise<void> {
  const settings = await fetchRegistrationSettings();
  const expectedFee = Number(
    settings.fees[params.role] ?? (params.role === 'agent' ? 0 : 200)
  );
  const paidAmount = Number(params.amountPaidETB);
  if (!Number.isFinite(paidAmount) || (expectedFee > 0 && paidAmount < expectedFee)) {
    throw new Error(`Minimum required registration fee is ${expectedFee} ETB.`);
  }
  validateProofImageFile(params.screenshotFile);
  const preparedTx = await prepareUniqueTxIdRecord(params.transactionId, params.uid);
  const proofId = generateId('prf');
  const uploaded = await uploadRegistrationScreenshot(params.uid, proofId, params.screenshotFile);

  const path = `registration_proofs/${proofId}`;
  try {
    const batch = writeBatch(db);
    const txRef = doc(db, 'used_tx_ids', preparedTx.txId);
    if (preparedTx.alreadyOwnedBySameUser) {
      batch.update(txRef, { proofId });
    } else {
      batch.set(txRef, {
        txId: preparedTx.txId,
        ownerUid: params.uid,
        proofId,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'registration_proofs', proofId), {
      id: proofId,
      uid: params.uid,
      applicantName: params.applicantName.trim().slice(0, 120),
      role: params.role,
      expectedFeeETB: expectedFee,
      amountPaidETB: paidAmount,
      transactionId: preparedTx.txId,
      paymentDateTime: params.paymentDateTime.trim().slice(0, 64),
      telebirrNumber: settings.telebirrNumber.trim().slice(0, 32),
      screenshotPath: uploaded.screenshotPath,
      screenshotUrl: uploaded.screenshotUrl,
      status: 'PENDING_PAYMENT_REVIEW',
      rejectionReason: null,
      reviewedByUid: null,
      reviewedByName: null,
      reviewedAt: null,
      decisionHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', params.uid), {
      requestedRole: params.role,
      latestProofId: proofId,
      paymentRejectionReason: null,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapRegistrationProofDoc(data: Record<string, any>): RegistrationPaymentProof {
  return {
    id: data.id,
    uid: data.uid,
    applicantName: data.applicantName,
    role: data.role,
    expectedFeeETB: Number(data.expectedFeeETB ?? 0),
    amountPaidETB: Number(data.amountPaidETB ?? 0),
    transactionId: data.transactionId,
    paymentDateTime: data.paymentDateTime,
    telebirrNumber: data.telebirrNumber,
    screenshotPath: data.screenshotPath,
    screenshotUrl: data.screenshotUrl ?? null,
    status: data.status,
    rejectionReason: data.rejectionReason ?? null,
    reviewedByUid: data.reviewedByUid ?? null,
    reviewedByName: data.reviewedByName ?? null,
    reviewedAt: data.reviewedAt ?? null,
    decisionHistory: Array.isArray(data.decisionHistory) ? data.decisionHistory : [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function fetchMyRegistrationProofs(
  uid: string
): Promise<RegistrationPaymentProof[]> {
  const path = 'registration_proofs';
  try {
    const q = query(collection(db, 'registration_proofs'), where('uid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapRegistrationProofDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllRegistrationProofs(): Promise<RegistrationPaymentProof[]> {
  const path = 'registration_proofs';
  try {
    const snap = await getDocs(collection(db, 'registration_proofs'));
    return snap.docs
      .map((d) => mapRegistrationProofDoc(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminReviewRegistrationProof(params: {
  proof: RegistrationPaymentProof;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const path = `registration_proofs/${params.proof.id}`;
  const cleanReason = params.reason?.trim().slice(0, 400) || '';
  if (params.decision === 'REJECTED' && !cleanReason) {
    throw new Error('Please provide a rejection reason before rejecting payment proof.');
  }

  const nowIso = new Date().toISOString();
  const nextHistory: ProofDecisionHistoryEntry[] = [
    ...(Array.isArray(params.proof.decisionHistory) ? params.proof.decisionHistory : []),
    {
      status: params.decision,
      decidedAt: nowIso,
      decidedByUid: params.adminUid,
      decidedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      ...(cleanReason ? { reason: cleanReason } : {}),
    },
  ];

  try {
    const proofRef = doc(db, 'registration_proofs', params.proof.id);
    const userRef = doc(db, 'users', params.proof.uid);

    await runTransaction(db, async (tx) => {
      const liveProofSnap = await tx.get(proofRef);
      if (!liveProofSnap.exists()) {
        throw new Error('Registration payment proof not found.');
      }
      if (liveProofSnap.data().status === 'APPROVED') {
        throw new Error('This registration payment proof has already been approved.');
      }

      tx.update(proofRef, {
        status: params.decision,
        rejectionReason: params.decision === 'REJECTED' ? cleanReason : null,
        reviewedByUid: params.adminUid,
        reviewedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
        reviewedAt: nowIso,
        decisionHistory: nextHistory.slice(-50),
        updatedAt: serverTimestamp(),
      });

      if (params.decision === 'APPROVED') {
        const userUpdate: Record<string, unknown> = {
          accountStatus: 'ACTIVE',
          paymentRejectionReason: null,
          latestProofId: params.proof.id,
          updatedAt: serverTimestamp(),
        };
        if (params.proof.role === 'b2c_customer') {
          userUpdate.approvalStatus = 'approved';
        }
        tx.update(userRef, userUpdate);
      } else {
        tx.update(userRef, {
          accountStatus: 'PAYMENT_REJECTED',
          paymentRejectionReason: cleanReason,
          latestProofId: params.proof.id,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been approved')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsersForAdmin(): Promise<DirectoryUserRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(collection(db, 'users'));
    const results: DirectoryUserRecord[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      const account: UserAccount = {
        uid: data.uid,
        displayName: data.displayName,
        role: data.role,
        requestedRole: data.requestedRole,
        approvalStatus: data.approvalStatus,
        accountStatus: data.accountStatus as AccountStatus | undefined,
        verificationStatus: (data.verificationStatus as VerificationStatus | undefined) || 'UNVERIFIED',
        verificationReason: data.verificationReason ?? null,
        verificationUpdatedAt: data.verificationUpdatedAt ?? null,
        businessType: data.businessType ?? null,
        isSuspended: Boolean(data.isSuspended),
        suspendedReason: data.suspendedReason ?? null,
        suspendedAt: data.suspendedAt ?? null,
        latestProofId: data.latestProofId ?? null,
        paymentRejectionReason: data.paymentRejectionReason ?? null,
        agentId: data.agentId ?? null,
        referralCode: data.referralCode,
        referredByCode: data.referredByCode,
        legalTermsAcceptedAt: data.legalTermsAcceptedAt ?? null,
        privacyAcceptedAt: data.privacyAcceptedAt ?? null,
        preferredLang: (data.preferredLang as LanguageCode | undefined) || undefined,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };

      let pii: UserPrivatePII | undefined;
      try {
        const piiSnap = await getDoc(doc(db, 'users', data.uid, 'private', 'pii'));
        if (piiSnap.exists()) {
          const p = piiSnap.data();
          pii = {
            uid: p.uid,
            email: p.email,
            phone: p.phone,
            businessName: p.businessName,
            businessType: p.businessType,
            licenseNumber: p.licenseNumber,
            idPhotoPath: p.idPhotoPath ?? null,
            hasIdPhoto: Boolean(p.hasIdPhoto || p.idPhotoPath),
            regionOrSubcity: p.regionOrSubcity,
            town: p.town,
            productsSupplied: Array.isArray(p.productsSupplied) ? p.productsSupplied : undefined,
            address: p.address,
            payoutAccount: p.payoutAccount,
            updatedAt: tsToIso(p.updatedAt),
          };
        }
      } catch {
        // Ignore missing PII doc
      }

      results.push({ account, pii });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserApproval(
  uid: string,
  approvalStatus: ApprovalStatus,
  role?: UserRole
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    const currentData = userSnap.exists() ? userSnap.data() : null;
    const promotedRole: UserRole | undefined =
      role ||
      (approvalStatus === 'approved' && currentData?.requestedRole
        ? (currentData.requestedRole as UserRole)
        : undefined);

    const payload: Record<string, unknown> = {
      approvalStatus,
      updatedAt: serverTimestamp(),
    };
    if (promotedRole) {
      payload.role = promotedRole;
    }
    if (approvalStatus === 'approved') {
      payload.accountStatus = 'ACTIVE';
      payload.isSuspended = false;
      payload.suspendedReason = null;
      payload.paymentRejectionReason = null;
      if (promotedRole === 'agent' && !currentData?.referralCode) {
        const cleanPrefix =
          String(currentData?.displayName || 'JH')
            .replace(/[^a-zA-Z0-9]/g, '')
            .slice(0, 4)
            .toUpperCase() || 'JH';
        payload.referralCode = `AGT-${cleanPrefix}-${uid.slice(0, 4).toUpperCase()}`;
      }
    }
    await updateDoc(doc(db, 'users', uid), payload);

    if (approvalStatus === 'approved') {
      const updatedSnap = await getDoc(doc(db, 'users', uid));
      if (updatedSnap.exists()) {
        const u = updatedSnap.data();
        if (u.role === 'agent' && u.referralCode) {
          await setDoc(doc(db, 'agent_codes', String(u.referralCode).toUpperCase()), {
            code: String(u.referralCode).toUpperCase(),
            agentId: uid,
            agentDisplayName: String(u.displayName || 'Agent').slice(0, 120),
            updatedAt: serverTimestamp(),
          });
        }
        if (u.role === 'supplier' || u.role === 'peer_seller' || u.role === 'agent') {
          const spRef = doc(db, 'seller_profiles', uid);
          const spSnap = await getDoc(spRef);
          if (spSnap.exists()) {
            await updateDoc(spRef, {
              role: u.role,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(spRef, {
              uid,
              displayName: String(u.displayName || 'Seller').slice(0, 120),
              role: u.role,
              businessType: u.businessType ?? null,
              town: 'Booke',
              productsSupplied: [],
              verificationStatus: u.verificationStatus || 'UNVERIFIED',
              averageRating: 0,
              ratingCount: 0,
              completedOrdersCount: 0,
              isActive: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Updates only the signed-in user's own safe profile fields and private PII.
 * Role, approvalStatus, verificationStatus, accountStatus, and isSuspended are never modified here.
 */
export async function updateMyAccountProfile(params: {
  uid: string;
  displayName: string;
  phone?: string;
  previousPhone?: string;
  town?: string;
  preferredLang: LanguageCode;
  businessName?: string;
  address?: string;
  payoutAccount?: string;
}): Promise<void> {
  const cleanName = params.displayName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Display name is required.');
  }
  let normalizedPhone = '';
  if (params.phone?.trim()) {
    const check = validateEthiopianPhoneInput(params.phone, params.preferredLang);
    if (!check.valid) {
      throw new Error(check.error || 'Enter a valid phone number.');
    }
    normalizedPhone = check.normalized;
  }

  const prevNormPhone = params.previousPhone?.trim() || '';
  const phoneChanged = Boolean(normalizedPhone && normalizedPhone !== prevNormPhone);
  if (phoneChanged) {
    await checkUniqueIdentityAvailability({ uid: params.uid, phone: normalizedPhone });
  }

  const path = `users/${params.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.uid), {
      displayName: cleanName,
      preferredLang: params.preferredLang,
      updatedAt: serverTimestamp(),
    });

    const piiUpdate: Record<string, unknown> = {
      uid: params.uid,
      updatedAt: serverTimestamp(),
    };
    if (normalizedPhone) piiUpdate.phone = normalizedPhone.slice(0, 32);
    if (params.town !== undefined) piiUpdate.town = params.town.trim().slice(0, 100);
    if (params.businessName !== undefined) piiUpdate.businessName = params.businessName.trim().slice(0, 140);
    if (params.address !== undefined) piiUpdate.address = params.address.trim().slice(0, 250);
    if (params.payoutAccount !== undefined) piiUpdate.payoutAccount = params.payoutAccount.trim().slice(0, 140);

    batch.set(doc(db, 'users', params.uid, 'private', 'pii'), piiUpdate, { merge: true });

    if (phoneChanged && normalizedPhone) {
      const newPhoneId = await hashIdentityKey('phone', normalizedPhone);
      batch.set(doc(db, 'unique_identities', newPhoneId), {
        id: newPhoneId,
        kind: 'phone',
        ownerUid: params.uid,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (phoneChanged && prevNormPhone) {
      try {
        const oldPhoneId = await hashIdentityKey('phone', prevNormPhone);
        await deleteDoc(doc(db, 'unique_identities', oldPhoneId));
      } catch {
        // Non-fatal cleanup
      }
    }

    try {
      const spRef = doc(db, 'seller_profiles', params.uid);
      const spSnap = await getDoc(spRef);
      if (spSnap.exists()) {
        await updateDoc(spRef, {
          displayName: (params.businessName?.trim() || cleanName).slice(0, 120),
          ...(params.town?.trim() ? { town: params.town.trim().slice(0, 100) } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal sync
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Allows an active B2C customer to submit a role upgrade request (SUPPLIER, AGENT, B2B_CUSTOMER, PEER_SELLER)
 * without touching their current role field; stays PENDING until SUPER_ADMIN approves.
 */
export async function submitRoleUpgradeRequest(params: {
  uid: string;
  applicantName: string;
  requestedRole: Exclude<UserRole, 'super_admin' | 'b2c_customer'>;
  businessName?: string;
  businessType?: string;
  licenseNumber?: string;
  town?: string;
  payoutAccount?: string;
  transactionId?: string;
  paymentDateTime?: string;
  amountPaidETB?: number;
  screenshotFile?: File | null;
}): Promise<void> {
  const settings = await fetchRegistrationSettings();
  const expectedFee = Number(
    settings.fees[params.requestedRole] ?? (params.requestedRole === 'agent' ? 0 : 200)
  );
  const requiresPayment = expectedFee > 0;

  let preparedTx: { txId: string; alreadyOwnedBySameUser: boolean } | null = null;
  let proofId: string | null = null;
  let uploadedScreenshot: { screenshotPath: string; screenshotUrl: string } | null = null;

  if (requiresPayment) {
    if (!params.transactionId?.trim()) {
      throw new Error('Telebirr Transaction ID is required.');
    }
    const paidAmount = Number(params.amountPaidETB);
    if (!Number.isFinite(paidAmount) || paidAmount < expectedFee) {
      throw new Error(`Minimum required registration fee is ${expectedFee} ETB.`);
    }
    if (!params.screenshotFile) {
      throw new Error('Please upload your Telebirr payment screenshot.');
    }
    validateProofImageFile(params.screenshotFile);
    preparedTx = await prepareUniqueTxIdRecord(params.transactionId, params.uid);
    proofId = generateId('prf');
    uploadedScreenshot = await uploadRegistrationScreenshot(params.uid, proofId, params.screenshotFile);
  }

  const path = `users/${params.uid}`;
  try {
    const batch = writeBatch(db);
    if (requiresPayment && preparedTx && proofId && uploadedScreenshot) {
      const txRef = doc(db, 'used_tx_ids', preparedTx.txId);
      if (preparedTx.alreadyOwnedBySameUser) {
        batch.update(txRef, { proofId });
      } else {
        batch.set(txRef, {
          txId: preparedTx.txId,
          ownerUid: params.uid,
          proofId,
          createdAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'registration_proofs', proofId), {
        id: proofId,
        uid: params.uid,
        applicantName: params.applicantName.trim().slice(0, 120),
        role: params.requestedRole,
        expectedFeeETB: expectedFee,
        amountPaidETB: Number(params.amountPaidETB),
        transactionId: preparedTx.txId,
        paymentDateTime: (params.paymentDateTime || new Date().toISOString()).trim().slice(0, 64),
        telebirrNumber: settings.telebirrNumber.trim().slice(0, 32),
        screenshotPath: uploadedScreenshot.screenshotPath,
        screenshotUrl: uploadedScreenshot.screenshotUrl,
        status: 'PENDING_PAYMENT_REVIEW',
        rejectionReason: null,
        reviewedByUid: null,
        reviewedByName: null,
        reviewedAt: null,
        decisionHistory: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const userUpdate: Record<string, unknown> = {
      requestedRole: params.requestedRole,
      ...(params.businessType ? { businessType: params.businessType.slice(0, 80) } : {}),
      ...(proofId ? { latestProofId: proofId, paymentRejectionReason: null } : {}),
      updatedAt: serverTimestamp(),
    };
    batch.update(doc(db, 'users', params.uid), userUpdate);

    const piiPatch: Record<string, unknown> = {
      uid: params.uid,
      updatedAt: serverTimestamp(),
    };
    if (params.businessName?.trim()) piiPatch.businessName = params.businessName.trim().slice(0, 140);
    if (params.businessType?.trim()) piiPatch.businessType = params.businessType.trim().slice(0, 80);
    if (params.licenseNumber?.trim()) piiPatch.licenseNumber = params.licenseNumber.trim().slice(0, 80);
    if (params.town?.trim()) piiPatch.town = params.town.trim().slice(0, 100);
    if (params.payoutAccount?.trim()) piiPatch.payoutAccount = params.payoutAccount.trim().slice(0, 140);
    batch.set(doc(db, 'users', params.uid, 'private', 'pii'), piiPatch, { merge: true });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * SUPER_ADMIN assisted onboarding: creates a Firebase Auth login + Firestore profile/PII
 * using an isolated secondary Firebase App so the Admin stays logged in.
 */
export async function adminProvisionUserAccount(params: {
  displayName: string;
  email?: string;
  password: string;
  phone?: string;
  town?: string;
  role: Exclude<UserRole, 'super_admin'>;
  businessName?: string;
  businessType?: string;
  preferredLang?: LanguageCode;
  verifyImmediately?: boolean;
}): Promise<{ uid: string; loginEmail: string; temporaryPassword: string }> {
  const cleanName = params.displayName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Full name is required.');
  if (!params.password || params.password.length < 6) {
    throw new Error('Initial password must be at least 6 characters.');
  }

  let normalizedPhone = '';
  if (params.phone?.trim()) {
    const check = validateEthiopianPhoneInput(params.phone, params.preferredLang || 'en');
    if (!check.valid) throw new Error(check.error || 'Invalid phone number.');
    normalizedPhone = check.normalized;
  }

  let loginEmail = '';
  if (params.email?.trim()) {
    const eCheck = validateEmailInput(params.email, params.preferredLang || 'en');
    if (!eCheck.valid) throw new Error(eCheck.error || 'Invalid email address.');
    loginEmail = eCheck.normalized;
  } else if (normalizedPhone) {
    const digits = normalizedPhone.replace(/\D/g, '');
    loginEmail = `u${digits}@account.jimaahararge.local`;
  } else {
    throw new Error('Provide either an email address or a phone number for the new account.');
  }

  const provisioned = await provisionAuthAccountViaSecondaryApp({
    email: loginEmail,
    password: params.password,
    displayName: cleanName,
  });

  const uid = provisioned.uid;
  const referralCode =
    params.role === 'agent'
      ? `AGT-${cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'JH'}-${uid.slice(0, 4).toUpperCase()}`
      : undefined;

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), {
    uid,
    displayName: cleanName,
    role: params.role,
    requestedRole: params.role,
    approvalStatus: 'approved',
    accountStatus: 'ACTIVE',
    verificationStatus: params.verifyImmediately ? 'VERIFIED' : 'UNVERIFIED',
    verificationReason: params.verifyImmediately ? 'Verified during Admin assisted onboarding' : null,
    verificationUpdatedAt: params.verifyImmediately ? new Date().toISOString() : null,
    businessType: params.businessType?.trim().slice(0, 80) || 'individual_buyer',
    isSuspended: false,
    latestProofId: null,
    paymentRejectionReason: null,
    preferredLang: params.preferredLang || 'om',
    legalTermsAcceptedAt: new Date().toISOString(),
    privacyAcceptedAt: new Date().toISOString(),
    ...(referralCode ? { referralCode } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'private', 'pii'), {
    uid,
    email: loginEmail,
    ...(normalizedPhone ? { phone: normalizedPhone } : {}),
    ...(params.businessName?.trim() ? { businessName: params.businessName.trim().slice(0, 140) } : {}),
    ...(params.businessType?.trim() ? { businessType: params.businessType.trim().slice(0, 80) } : {}),
    ...(params.town?.trim() ? { town: params.town.trim().slice(0, 100) } : {}),
    updatedAt: serverTimestamp(),
  });

  const emailHash = await hashIdentityKey('email', loginEmail);
  batch.set(doc(db, 'unique_identities', emailHash), {
    id: emailHash,
    kind: 'email',
    ownerUid: uid,
    updatedAt: serverTimestamp(),
  });

  if (normalizedPhone) {
    const phoneHash = await hashIdentityKey('phone', normalizedPhone);
    batch.set(doc(db, 'unique_identities', phoneHash), {
      id: phoneHash,
      kind: 'phone',
      ownerUid: uid,
      updatedAt: serverTimestamp(),
    });
  }

  if (params.role === 'supplier' || params.role === 'peer_seller' || params.role === 'agent') {
    batch.set(doc(db, 'seller_profiles', uid), {
      uid,
      displayName: (params.businessName?.trim() || cleanName).slice(0, 120),
      role: params.role,
      businessType: params.businessType?.trim().slice(0, 80) || null,
      town: (params.town?.trim() || 'Booke').slice(0, 100),
      productsSupplied: [],
      verificationStatus: params.verifyImmediately ? 'VERIFIED' : 'UNVERIFIED',
      averageRating: 0,
      ratingCount: 0,
      completedOrdersCount: 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (params.role === 'agent' && referralCode) {
    batch.set(doc(db, 'agent_codes', referralCode), {
      code: referralCode,
      agentId: uid,
      agentDisplayName: cleanName,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { uid, loginEmail, temporaryPassword: params.password };
}

/**
 * SUPER_ADMIN recovery tool: sends password reset email (when valid real email exists)
 * and/or unlocks, unsuspends, and activates an existing user's account.
 */
export async function adminResetOrUnlockUserAccess(params: {
  uid: string;
  email?: string;
  sendPasswordReset?: boolean;
  unlockAccount?: boolean;
  roleToSet?: Exclude<UserRole, 'super_admin'>;
}): Promise<{ resetEmailSent: boolean }> {
  let resetEmailSent = false;
  if (
    params.sendPasswordReset &&
    params.email &&
    params.email.includes('@') &&
    !params.email.endsWith('.local')
  ) {
    await sendPasswordResetEmail(auth, params.email.trim().toLowerCase());
    resetEmailSent = true;
  }

  if (params.unlockAccount || params.roleToSet) {
    const path = `users/${params.uid}`;
    try {
      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (params.unlockAccount) {
        patch.accountStatus = 'ACTIVE';
        patch.approvalStatus = 'approved';
        patch.isSuspended = false;
        patch.suspendedReason = null;
        patch.suspendedAt = null;
        patch.paymentRejectionReason = null;
      }
      if (params.roleToSet) {
        patch.role = params.roleToSet;
        patch.requestedRole = params.roleToSet;
      }
      await updateDoc(doc(db, 'users', params.uid), patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { resetEmailSent };
}

export async function adminAssignAgentToCustomer(
  customerUid: string,
  agentId: string | null,
  agentReferralCode?: string | null
): Promise<void> {
  const path = `users/${customerUid}`;
  try {
    const payload: Record<string, unknown> = {
      agentId: agentId || null,
      updatedAt: serverTimestamp(),
    };
    if (agentReferralCode !== undefined) {
      payload.referredByCode = agentReferralCode || '';
    }
    await updateDoc(doc(db, 'users', customerUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function supplierUpdateSuppliedProducts(
  uid: string,
  productsSupplied: string[]
): Promise<void> {
  const path = `users/${uid}/private/pii`;
  const sliced = productsSupplied.slice(0, 20);
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'pii'),
      {
        uid,
        productsSupplied: sliced,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    try {
      const spRef = doc(db, 'seller_profiles', uid);
      const spSnap = await getDoc(spRef);
      if (spSnap.exists()) {
        await updateDoc(spRef, {
          productsSupplied: sliced,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking sync
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================================
// 2. PRODUCT CATALOG & NON-DESTRUCTIVE FIRESTORE SEEDING
// =========================================================================

function mapProductDoc(data: Record<string, any>): Product {
  const isBasmati = data.category === 'basmati' || String(data.id || '').startsWith('bas-');
  const salesUnit: SalesUnit = isBasmati || data.salesUnit === 'kg' ? 'kg' : 'firii';
  const retailPrice =
    typeof data.approvedRetailPrice === 'number' ? data.approvedRetailPrice : null;

  return {
    id: data.id,
    code: data.code,
    name: data.name,
    description: data.description ?? null,
    origin: data.origin || 'Harargee',
    image_url: data.imageUrl || '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg',
    salesUnit,
    category: isBasmati ? 'basmati' : 'fresh',
    gradeLabel: data.gradeLabel ?? (isBasmati ? data.name : undefined),
    minOrderKg: typeof data.minOrderKg === 'number' ? data.minOrderKg : isBasmati ? 1 : undefined,
    is_available: Boolean(data.isActive),
    approvedRetailPrice: retailPrice,
    approvedWholesalePrice:
      typeof data.approvedWholesalePrice === 'number' ? data.approvedWholesalePrice : null,
    wholesaleMinQty: typeof data.wholesaleMinQty === 'number' ? data.wholesaleMinQty : isBasmati ? 5 : 10,
    approvedOfferId: data.approvedOfferId ?? null,
    approvedSupplierId: data.approvedSupplierId ?? null,
    approvedSupplierName: data.approvedSupplierName ?? null,
    legacyBundlePrice: data.legacyBundlePrice ?? null,
    legacyKgPrice: data.legacyKgPrice ?? null,
    product_variants: [
      {
        id: `var-${data.id}-${salesUnit}`,
        product_id: data.id,
        unit: salesUnit,
        price: retailPrice,
        stock_quantity: data.approvedOfferId ? 100 : 0,
        min_order_quantity: typeof data.minOrderKg === 'number' ? data.minOrderKg : 1,
        is_available: retailPrice !== null && Boolean(data.isActive),
      },
    ],
  };
}

export async function fetchMarketplaceProducts(): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), where('isActive', '==', true));
    const snap = await getDocs(q);

    if (snap.empty) {
      // Fallback to local non-destructively migrated catalog until Admin seeds Firestore
      return await fetchLocalProducts();
    }

    const firestoreProducts: Product[] = snap.docs.map((d) => mapProductDoc(d.data()));

    // If Basmati grades haven't been synced into Firestore yet, include seed grades safely with null prices
    const hasAnyBasmati = firestoreProducts.some((p) => p.category === 'basmati');
    if (!hasAnyBasmati) {
      let basSyncedInFirestore = false;
      try {
        const bas001Snap = await getDoc(doc(db, 'products', 'bas-001'));
        basSyncedInFirestore = bas001Snap.exists();
      } catch {
        basSyncedInFirestore = false;
      }
      if (!basSyncedInFirestore) {
        firestoreProducts.push(...BASMATI_GRADES_CATALOG);
      }
    }

    return firestoreProducts.sort((a, b) => a.code.localeCompare(b.code));
  } catch {
    return await fetchLocalProducts();
  }
}

export async function adminFetchAllProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const snap = await getDocs(collection(db, 'products'));
    if (snap.empty) {
      return await fetchLocalProducts();
    }
    const list: Product[] = snap.docs.map((d) => mapProductDoc(d.data()));
    return list.sort((a, b) => a.code.localeCompare(b.code));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Non-destructive migration of local products + 7 fresh varieties + 5 Basmati grades into Firestore.
 * Existing Firestore documents are NOT overwritten.
 */
export async function syncLocalCatalogToFirestore(): Promise<number> {
  const path = 'products';
  try {
    const localList = await fetchLocalProducts();
    const existingSnap = await getDocs(collection(db, 'products'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    const mergedMap = new Map<string, Product>();
    for (const p of INITIAL_PRODUCTS) mergedMap.set(p.id, { ...p, category: 'fresh' });
    for (const p of localList) mergedMap.set(p.id, p);
    for (const p of BASMATI_GRADES_CATALOG) {
      if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
    }

    let addedCount = 0;

    for (const p of mergedMap.values()) {
      if (existingIds.has(p.id)) continue;
      const isBasmati = p.category === 'basmati' || p.id.startsWith('bas-');

      await setDoc(doc(db, 'products', p.id), {
        id: p.id,
        code: p.code,
        name: p.name,
        description: p.description ?? null,
        origin: p.origin || 'Harargee',
        imageUrl: p.image_url,
        salesUnit: isBasmati ? 'kg' : p.salesUnit || (p.code === 'JH-003' ? 'kg' : 'firii'),
        category: isBasmati ? 'basmati' : 'fresh',
        gradeLabel: p.gradeLabel ?? (isBasmati ? p.name : null),
        minOrderKg: p.minOrderKg ?? (isBasmati ? 1 : null),
        isActive: p.is_available,
        approvedRetailPrice: p.approvedRetailPrice ?? null,
        approvedWholesalePrice: p.approvedWholesalePrice ?? null,
        wholesaleMinQty: p.wholesaleMinQty ?? (p.salesUnit === 'kg' ? 5 : 10),
        approvedOfferId: p.approvedOfferId ?? null,
        approvedSupplierId: p.approvedSupplierId ?? null,
        approvedSupplierName: p.approvedSupplierName ?? null,
        legacyBundlePrice: p.legacyBundlePrice ?? null,
        legacyKgPrice: p.legacyKgPrice ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedCount++;
    }
    return addedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminSaveProduct(product: Product): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const prodRef = doc(db, 'products', product.id);
    const existingSnap = await getDoc(prodRef);
    const isBasmati = product.category === 'basmati' || product.id.startsWith('bas-');

    const basePayload = {
      id: product.id,
      code: product.code,
      name: product.name,
      description: product.description ?? null,
      origin: product.origin || 'Harargee',
      imageUrl: product.image_url,
      salesUnit: isBasmati ? 'kg' : product.salesUnit,
      category: isBasmati ? 'basmati' : 'fresh',
      gradeLabel: product.gradeLabel ?? (isBasmati ? product.name : null),
      minOrderKg: product.minOrderKg ?? (isBasmati ? 1 : null),
      isActive: product.is_available,
      approvedRetailPrice: product.approvedRetailPrice ?? null,
      approvedWholesalePrice: product.approvedWholesalePrice ?? null,
      wholesaleMinQty: product.wholesaleMinQty ?? (product.salesUnit === 'kg' ? 5 : 10),
      approvedOfferId: product.approvedOfferId ?? null,
      approvedSupplierId: product.approvedSupplierId ?? null,
      approvedSupplierName: product.approvedSupplierName ?? null,
      legacyBundlePrice: product.legacyBundlePrice ?? null,
      legacyKgPrice: product.legacyKgPrice ?? null,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(prodRef, basePayload);
    } else {
      await setDoc(prodRef, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }

    // Record 30-day approved price history if Admin published a price directly on the product
    if (
      (product.approvedRetailPrice !== null && product.approvedRetailPrice !== undefined) ||
      (product.approvedWholesalePrice !== null && product.approvedWholesalePrice !== undefined)
    ) {
      const histId = generateId('aph');
      await setDoc(doc(db, 'approved_price_history', histId), {
        id: histId,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        category: isBasmati ? 'basmati' : 'fresh',
        salesUnit: isBasmati ? 'kg' : product.salesUnit,
        approvedRetailPrice: product.approvedRetailPrice ?? null,
        approvedWholesalePrice: product.approvedWholesalePrice ?? null,
        supplierId: product.approvedSupplierId ?? null,
        supplierName: product.approvedSupplierName ?? null,
        priceDate: getLocalDateStr(),
        recordedAtMs: Date.now(),
        recordedByUid: auth.currentUser?.uid || 'super_admin',
        createdAt: serverTimestamp(),
      });
    }

    await saveProductRecord(
      {
        id: product.id,
        code: product.code,
        name: product.name,
        description: product.description,
        origin: product.origin,
        image_url: product.image_url,
        salesUnit: isBasmati ? 'kg' : product.salesUnit,
        is_available: product.is_available,
        approvedRetailPrice: product.approvedRetailPrice,
        approvedWholesalePrice: product.approvedWholesalePrice,
        wholesaleMinQty: product.wholesaleMinQty,
      },
      product.product_variants
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminToggleProductActive(product: Product, isActive: boolean): Promise<void> {
  await adminSaveProduct({
    ...product,
    is_available: isActive,
  });
}

// =========================================================================
// 3. SUPPLIER PRICE SUBMISSIONS & ADMIN APPROVAL WORKFLOW
// =========================================================================

export async function submitSupplierOffer(params: {
  supplierId: string;
  supplierName: string;
  product: Product;
  submittedWholesalePrice: number;
  submittedRetailPrice: number;
  availableCapacity: number;
  minWholesaleQty: number;
  notes?: string;
}): Promise<SupplierOffer> {
  const offerId = generateId('off');
  const path = `supplier_offers/${offerId}`;

  try {
    // Ensure parent product exists in Firestore so exists() in rules passes
    const prodSnap = await getDoc(doc(db, 'products', params.product.id));
    if (!prodSnap.exists()) {
      throw new Error('Catalog product must be synced to Firestore by Admin first.');
    }

    const payload = {
      id: offerId,
      supplierId: params.supplierId,
      supplierName: params.supplierName.trim().slice(0, 120),
      productId: params.product.id,
      productCode: params.product.code,
      productName: params.product.name,
      salesUnit: params.product.salesUnit,
      submittedWholesalePrice: Number(params.submittedWholesalePrice),
      submittedRetailPrice: Number(params.submittedRetailPrice),
      approvedWholesalePrice: null,
      approvedRetailPrice: null,
      availableCapacity: Number(params.availableCapacity),
      minWholesaleQty: Math.max(1, Number(params.minWholesaleQty)),
      notes: params.notes?.trim().slice(0, 400) || null,
      adminNote: null,
      status: 'PENDING_APPROVAL' as const,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'supplier_offers', offerId), payload);

    const now = new Date().toISOString();
    return {
      ...payload,
      notes: payload.notes ?? undefined,
      adminNote: undefined,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchSupplierOffersForRole(
  role: UserRole,
  uid: string
): Promise<SupplierOffer[]> {
  const path = 'supplier_offers';
  try {
    const q =
      role === 'super_admin'
        ? collection(db, 'supplier_offers')
        : query(collection(db, 'supplier_offers'), where('supplierId', '==', uid));

    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          supplierId: data.supplierId,
          supplierName: data.supplierName,
          productId: data.productId,
          productCode: data.productCode,
          productName: data.productName,
          salesUnit: data.salesUnit,
          submittedWholesalePrice: data.submittedWholesalePrice,
          submittedRetailPrice: data.submittedRetailPrice,
          approvedWholesalePrice: data.approvedWholesalePrice ?? null,
          approvedRetailPrice: data.approvedRetailPrice ?? null,
          availableCapacity: data.availableCapacity,
          minWholesaleQty: data.minWholesaleQty,
          notes: data.notes ?? undefined,
          adminNote: data.adminNote ?? undefined,
          status: data.status,
          reviewedBy: data.reviewedBy ?? null,
          reviewedAt: data.reviewedAt ? tsToIso(data.reviewedAt) : null,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as SupplierOffer;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminApproveOfferAndPublishPrice(params: {
  offer: SupplierOffer;
  approvedWholesalePrice: number;
  approvedRetailPrice: number;
  adminNote?: string;
  adminUid: string;
}): Promise<void> {
  const offerPath = `supplier_offers/${params.offer.id}`;
  const productPath = `products/${params.offer.productId}`;
  const wPrice = Number(params.approvedWholesalePrice);
  const rPrice = Number(params.approvedRetailPrice);
  const isBasmati = params.offer.productId.startsWith('bas-');
  const category = isBasmati ? 'basmati' : 'fresh';

  try {
    await updateDoc(doc(db, 'supplier_offers', params.offer.id), {
      status: 'approved',
      approvedWholesalePrice: wPrice,
      approvedRetailPrice: rPrice,
      adminNote: params.adminNote?.trim().slice(0, 400) || null,
      reviewedBy: params.adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'products', params.offer.productId), {
      approvedWholesalePrice: wPrice,
      approvedRetailPrice: rPrice,
      wholesaleMinQty: params.offer.minWholesaleQty,
      approvedOfferId: params.offer.id,
      approvedSupplierId: params.offer.supplierId,
      approvedSupplierName: params.offer.supplierName,
      updatedAt: serverTimestamp(),
    });

    // Record 30-day approved supplier price history point
    const histId = generateId('aph');
    await setDoc(doc(db, 'approved_price_history', histId), {
      id: histId,
      productId: params.offer.productId,
      productCode: params.offer.productCode || null,
      productName: params.offer.productName,
      category,
      salesUnit: params.offer.salesUnit,
      approvedRetailPrice: rPrice,
      approvedWholesalePrice: wPrice,
      supplierId: params.offer.supplierId,
      supplierName: params.offer.supplierName,
      priceDate: getLocalDateStr(),
      recordedAtMs: Date.now(),
      recordedByUid: params.adminUid,
      createdAt: serverTimestamp(),
    });

    // Resolve supplier town & verificationStatus for public zero-PII directory
    let supplierTown = 'Booke';
    let verificationStatus: VerificationStatus = 'UNVERIFIED';
    try {
      const spSnap = await getDoc(doc(db, 'seller_profiles', params.offer.supplierId));
      if (spSnap.exists()) {
        supplierTown = String(spSnap.data().town || 'Booke');
        verificationStatus =
          (spSnap.data().verificationStatus as VerificationStatus) || 'UNVERIFIED';
      } else {
        const userSnap = await getDoc(doc(db, 'users', params.offer.supplierId));
        if (userSnap.exists()) {
          verificationStatus =
            (userSnap.data().verificationStatus as VerificationStatus) || 'UNVERIFIED';
        }
        const piiSnap = await getDoc(doc(db, 'users', params.offer.supplierId, 'private', 'pii'));
        if (piiSnap.exists()) {
          supplierTown = String(
            piiSnap.data().town || piiSnap.data().regionOrSubcity || 'Booke'
          );
        }
      }
    } catch {
      // Non-blocking fallback
    }

    const dirRef = doc(db, 'approved_directory_offers', params.offer.id);
    const dirSnap = await getDoc(dirRef);
    const dirPayload = {
      id: params.offer.id,
      offerId: params.offer.id,
      productId: params.offer.productId,
      productCode: params.offer.productCode || null,
      productName: params.offer.productName,
      category,
      salesUnit: params.offer.salesUnit,
      supplierId: params.offer.supplierId,
      supplierName: params.offer.supplierName,
      town: supplierTown.slice(0, 100),
      approvedRetailPrice: rPrice,
      approvedWholesalePrice: wPrice,
      availableQuantity: Math.max(0, Number(params.offer.availableCapacity ?? 0)),
      minWholesaleQty: Math.max(1, Number(params.offer.minWholesaleQty ?? 1)),
      verificationStatus,
      isActive: verificationStatus !== 'SUSPENDED',
      approvedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    };
    if (dirSnap.exists()) {
      await updateDoc(dirRef, dirPayload);
    } else {
      await setDoc(dirRef, { ...dirPayload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${offerPath} -> ${productPath}`);
  }
}

export async function adminRejectOffer(
  offerId: string,
  adminUid: string,
  adminNote?: string
): Promise<void> {
  const path = `supplier_offers/${offerId}`;
  try {
    await updateDoc(doc(db, 'supplier_offers', offerId), {
      status: 'rejected',
      adminNote: adminNote?.trim().slice(0, 400) || null,
      reviewedBy: adminUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      const dirRef = doc(db, 'approved_directory_offers', offerId);
      const dirSnap = await getDoc(dirRef);
      if (dirSnap.exists()) {
        await updateDoc(dirRef, { isActive: false, updatedAt: serverTimestamp() });
      }
    } catch {
      // Optional
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminClearPublishedPrice(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      approvedRetailPrice: null,
      approvedWholesalePrice: null,
      approvedOfferId: null,
      approvedSupplierId: null,
      approvedSupplierName: null,
      updatedAt: serverTimestamp(),
    });

    try {
      const q = query(
        collection(db, 'approved_directory_offers'),
        where('productId', '==', productId),
        limit(50)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await updateDoc(d.ref, { isActive: false, updatedAt: serverTimestamp() });
      }
    } catch {
      // Optional directory sync
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 4. B2B & B2C ORDERS, COMMISSIONS & DELIVERIES
// =========================================================================

export async function createMarketplaceOrder(params: {
  orderType: OrderType;
  channel: OrderChannel;
  customerId: string;
  customerName: string;
  customerPhone: string;
  subcity: string;
  specificAddress: string;
  preferredTime?: PreferredTime;
  orderDate?: string;
  notes: string;
  product?: Product;
  quantity?: number;
  unitPrice?: number | null;
  items?: MarketplaceOrderItem[];
  agentId?: string | null;
  referralCode?: string | null;
  assignedSupplierId?: string | null;
  assignedSupplierName?: string | null;
  statusOverride?: OrderStatus;
  createdByUid?: string;
  createdByName?: string;
  liveEventId?: string | null;
}): Promise<MarketplaceOrder> {
  const orderId = generateId('ord');
  const prefix = params.orderType === 'b2b' ? 'B2B' : 'B2C';
  const orderCode = `${prefix}-${Date.now().toString().slice(-6)}`;
  const path = `orders/${orderId}`;

  const normalizedItems: MarketplaceOrderItem[] =
    params.items && params.items.length > 0
      ? params.items.map((it) => {
          const qty = Math.max(1, Number(it.quantity) || 1);
          const up = it.unitPrice !== null && it.unitPrice !== undefined ? Number(it.unitPrice) : null;
          return {
            productId: it.productId,
            productCode: it.productCode,
            productName: it.productName,
            salesUnit: it.salesUnit,
            quantity: qty,
            unitPrice: up,
            subtotal: up !== null ? up * qty : null,
          };
        })
      : params.product
      ? [
          {
            productId: params.product.id,
            productCode: params.product.code,
            productName: params.product.name,
            salesUnit: params.product.salesUnit,
            quantity: Math.max(1, Number(params.quantity) || 1),
            unitPrice:
              params.unitPrice !== null && params.unitPrice !== undefined
                ? Number(params.unitPrice)
                : null,
            subtotal:
              params.unitPrice !== null && params.unitPrice !== undefined
                ? Number(params.unitPrice) * Math.max(1, Number(params.quantity) || 1)
                : null,
          },
        ]
      : [];

  if (normalizedItems.length === 0) {
    throw new Error('Order must contain at least one product item.');
  }

  const hasUnpricedItem = normalizedItems.some((it) => it.unitPrice === null);
  const totalQty = normalizedItems.reduce((sum, it) => sum + it.quantity, 0);
  const subtotal = hasUnpricedItem
    ? null
    : normalizedItems.reduce((sum, it) => sum + (it.subtotal ?? 0), 0);

  const primaryItem = normalizedItems[0];
  const summaryProductName =
    normalizedItems.length === 1
      ? primaryItem.productName
      : `${primaryItem.productName} (+${normalizedItems.length - 1})`;

  const initialStatus: OrderStatus =
    params.statusOverride || (hasUnpricedItem ? 'PRICE_REQUEST' : 'pending');

  const nowIso = new Date().toISOString();
  const orderDate = params.orderDate || getLocalDateStr();
  const preferredTime: PreferredTime = params.preferredTime || 'morning';

  // Resolve agentId via non-PII agent_codes lookup if referralCode is provided
  let resolvedAgentId: string | null = params.agentId ?? null;
  const cleanRef = params.referralCode?.trim().toUpperCase() || null;
  if (!resolvedAgentId && cleanRef) {
    try {
      const codeSnap = await getDoc(doc(db, 'agent_codes', cleanRef));
      if (codeSnap.exists()) {
        resolvedAgentId = codeSnap.data().agentId ?? null;
      }
    } catch {
      // Ignore if lookup unavailable
    }
  }

  const initialHistory: OrderStatusHistoryEntry[] = [
    {
      status: initialStatus,
      changedAt: nowIso,
      changedByUid: params.createdByUid || auth.currentUser?.uid || params.customerId,
      changedByName: (params.createdByName || params.customerName).trim().slice(0, 80),
      note: `Created via ${params.channel}`,
    },
  ];

  try {
    // Store order WITHOUT customerPhone on /orders/{orderId} so Suppliers never receive customer phone
    const orderPayload: Record<string, unknown> = {
      id: orderId,
      orderCode,
      orderType: params.orderType,
      channel: params.channel,
      customerId: params.customerId,
      customerName: params.customerName.trim().slice(0, 120),
      subcity: params.subcity.trim().slice(0, 100),
      specificAddress: params.specificAddress.trim().slice(0, 250) || null,
      preferredTime,
      orderDate,
      notes: params.notes.trim().slice(0, 500) || null,
      productId: primaryItem.productId,
      productCode: primaryItem.productCode,
      productName: summaryProductName.slice(0, 140),
      salesUnit: primaryItem.salesUnit,
      quantity: totalQty,
      unitPrice: normalizedItems.length === 1 ? primaryItem.unitPrice : null,
      subtotal,
      items: normalizedItems,
      assignedSupplierId: params.assignedSupplierId ?? null,
      assignedSupplierName: params.assignedSupplierName ?? null,
      agentId: resolvedAgentId,
      referralCode: cleanRef ? cleanRef.slice(0, 32) : null,
      deliveryFee: null,
      deliveryStatus: params.assignedSupplierId ? 'assigned' : 'unassigned',
      status: initialStatus,
      statusHistory: initialHistory,
      paymentStatus: 'unpaid',
      liveEventId: params.liveEventId ?? null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'orders', orderId), orderPayload);

    // Store private customerPhone strictly isolated under /orders/{orderId}/private/contact (denied to Suppliers)
    await setDoc(doc(db, 'orders', orderId, 'private', 'contact'), {
      orderId,
      customerId: params.customerId,
      customerPhone: params.customerPhone.trim().slice(0, 32),
      specificAddress: params.specificAddress.trim().slice(0, 250) || null,
      updatedAt: serverTimestamp(),
    });

    return {
      ...(orderPayload as unknown as MarketplaceOrder),
      customerPhone: params.customerPhone.trim(),
      specificAddress: params.specificAddress.trim(),
      notes: params.notes.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOrdersForRole(
  role: UserRole,
  uid: string
): Promise<MarketplaceOrder[]> {
  const path = 'orders';
  try {
    let q;
    if (role === 'super_admin') {
      q = collection(db, 'orders');
    } else if (role === 'supplier') {
      q = query(collection(db, 'orders'), where('assignedSupplierId', '==', uid));
    } else if (role === 'agent') {
      q = query(collection(db, 'orders'), where('agentId', '==', uid));
    } else {
      q = query(collection(db, 'orders'), where('customerId', '==', uid));
    }

    const snap = await getDocs(q);
    const mapped = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        let customerPhone: string | undefined;

        const isConfirmedOrder = ['confirmed', 'in_delivery', 'completed', 'delivered'].includes(
          String(data.status || '')
        );

        // Contact details stay hidden from suppliers BEFORE order confirmation;
        // once confirmed+, assigned supplier can coordinate delivery.
        if (role !== 'supplier' || isConfirmedOrder) {
          customerPhone = typeof data.customerPhone === 'string' ? data.customerPhone : undefined;
          try {
            const contactSnap = await getDoc(doc(db, 'orders', data.id, 'private', 'contact'));
            if (contactSnap.exists()) {
              customerPhone = contactSnap.data().customerPhone;
            }
          } catch {
            // Legacy or unconfirmed contact doc
          }
        }

        const createdIso = tsToIso(data.createdAt);
        return {
          id: data.id,
          orderCode: data.orderCode,
          orderType: data.orderType,
          channel: data.channel,
          customerId: data.customerId,
          customerName: data.customerName,
          customerPhone,
          subcity: data.subcity,
          specificAddress: data.specificAddress ?? '',
          preferredTime: data.preferredTime ?? 'morning',
          orderDate: data.orderDate || createdIso.slice(0, 10),
          notes: data.notes ?? '',
          productId: data.productId,
          productCode: data.productCode ?? '',
          productName: data.productName,
          salesUnit: data.salesUnit,
          quantity: data.quantity,
          unitPrice: data.unitPrice ?? null,
          subtotal: data.subtotal ?? null,
          items: Array.isArray(data.items) ? data.items : undefined,
          assignedSupplierId: data.assignedSupplierId ?? null,
          assignedSupplierName: data.assignedSupplierName ?? null,
          agentId: data.agentId ?? null,
          referralCode: data.referralCode ?? null,
          deliveryFee: data.deliveryFee ?? null,
          deliveryStatus: data.deliveryStatus ?? 'unassigned',
          deliveryBatchId: data.deliveryBatchId ?? null,
          courierName: data.courierName ?? null,
          courierPhone: data.courierPhone ?? null,
          status: data.status,
          statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : undefined,
          paymentStatus: data.paymentStatus,
          paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : 0,
          isCredit: Boolean(data.isCredit),
          paymentDueDate: data.paymentDueDate ?? null,
          liveEventId: data.liveEventId ?? null,
          createdAt: createdIso,
          updatedAt: tsToIso(data.updatedAt),
        } as MarketplaceOrder;
      })
    );

    return mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateOrderPhase3(params: {
  order: MarketplaceOrder;
  status: OrderStatus;
  assignedSupplierId: string | null;
  assignedSupplierName: string | null;
  agentId?: string | null;
  adminUid: string;
  adminName: string;
  statusNote?: string;
}): Promise<void> {
  const path = `orders/${params.order.id}`;
  try {
    const existingHistory: OrderStatusHistoryEntry[] = Array.isArray(params.order.statusHistory)
      ? [...params.order.statusHistory]
      : [
          {
            status: params.order.status,
            changedAt: params.order.createdAt,
            changedByUid: params.order.customerId,
            changedByName: params.order.customerName,
            note: 'Initial order state',
          },
        ];

    const statusChanged = params.status !== params.order.status;
    const supplierChanged =
      (params.assignedSupplierId ?? null) !== (params.order.assignedSupplierId ?? null);

    if (statusChanged || supplierChanged || params.statusNote?.trim()) {
      existingHistory.push({
        status: params.status,
        changedAt: new Date().toISOString(),
        changedByUid: params.adminUid,
        changedByName: params.adminName,
        note:
          params.statusNote?.trim() ||
          (supplierChanged && params.assignedSupplierName
            ? `Assigned supplier: ${params.assignedSupplierName}`
            : undefined),
      });
    }

    const nextDeliveryStatus =
      params.status === 'completed' || params.status === 'delivered'
        ? 'Geessame'
        : params.status === 'in_delivery' || params.status === 'in_fulfillment'
        ? 'Konkolaataa irra'
        : params.assignedSupplierId
        ? "Qophaa'e"
        : params.order.deliveryStatus;

    const resolvedAgentId =
      params.agentId !== undefined ? params.agentId : (params.order.agentId ?? null);

    await updateDoc(doc(db, 'orders', params.order.id), {
      status: params.status,
      assignedSupplierId: params.assignedSupplierId ?? null,
      assignedSupplierName: params.assignedSupplierName ?? null,
      agentId: resolvedAgentId,
      deliveryStatus: nextDeliveryStatus,
      statusHistory: existingHistory.slice(-50),
      updatedAt: serverTimestamp(),
    });

    // Keep linked delivery record status synced if one exists
    try {
      const delRef = doc(db, 'deliveries', `del-${params.order.id}`);
      const delSnap = await getDoc(delRef);
      if (delSnap.exists()) {
        const syncedDelStatus: DeliveryStatusValue =
          params.status === 'completed' || params.status === 'delivered'
            ? 'Geessame'
            : params.status === 'in_delivery' || params.status === 'in_fulfillment'
            ? 'Konkolaataa irra'
            : delSnap.data().status;
        await updateDoc(delRef, {
          status: syncedDelStatus,
          assignedSupplierId: params.assignedSupplierId ?? null,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Optional delivery sync
    }

    // Automatically generate commission records ONLY when completed (Xumurame) AND fully paid
    const updatedOrder: MarketplaceOrder = {
      ...params.order,
      status: params.status,
      assignedSupplierId: params.assignedSupplierId ?? null,
      assignedSupplierName: params.assignedSupplierName ?? null,
      agentId: resolvedAgentId,
    };
    if (isOrderCompleted(updatedOrder.status) && updatedOrder.paymentStatus === 'paid') {
      await ensureCommissionsForCompletedPaidOrder(updatedOrder);
    }

    if (
      !isOrderCompleted(params.order.status) &&
      isOrderCompleted(updatedOrder.status) &&
      updatedOrder.assignedSupplierId
    ) {
      await bestEffortIncrementSellerCompletedOrders(updatedOrder.assignedSupplierId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function upsertLedgerDoc(
  colName: string,
  docId: string,
  payloadWithoutTimestamps: Record<string, unknown>
): Promise<void> {
  const docRef = doc(db, colName, docId);
  const existing = await getDoc(docRef);
  if (existing.exists()) {
    await updateDoc(docRef, {
      ...payloadWithoutTimestamps,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(docRef, {
      ...payloadWithoutTimestamps,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function adminUpdateOrderAndGenerateLedgers(params: {
  order: MarketplaceOrder;
  status: OrderStatus;
  unitPrice: number | null;
  deliveryFee: number | null;
  assignedSupplierId: string | null;
  assignedSupplierName: string | null;
  agentId?: string | null;
  courierName?: string;
  courierPhone?: string;
  generateLedgers?: boolean;
}): Promise<void> {
  const path = `orders/${params.order.id}`;
  const subtotal =
    params.unitPrice !== null ? Number(params.unitPrice) * params.order.quantity : params.order.subtotal;
  const resolvedAgentId = params.agentId !== undefined ? params.agentId : (params.order.agentId ?? null);

  const nextHistory: OrderStatusHistoryEntry[] = Array.isArray(params.order.statusHistory)
    ? [...params.order.statusHistory]
    : [];
  if (params.status !== params.order.status) {
    nextHistory.push({
      status: params.status,
      changedAt: new Date().toISOString(),
      changedByUid: auth.currentUser?.uid || 'super_admin',
      changedByName: auth.currentUser?.displayName || 'Super Admin',
    });
  }

  try {
    await updateDoc(doc(db, 'orders', params.order.id), {
      status: params.status,
      unitPrice: params.unitPrice,
      subtotal,
      deliveryFee: params.deliveryFee,
      assignedSupplierId: params.assignedSupplierId,
      assignedSupplierName: params.assignedSupplierName,
      agentId: resolvedAgentId,
      deliveryStatus: params.deliveryFee !== null ? "Qophaa'e" : params.order.deliveryStatus,
      ...(nextHistory.length > 0 ? { statusHistory: nextHistory.slice(-50) } : {}),
      updatedAt: serverTimestamp(),
    });

    if (params.generateLedgers && params.deliveryFee !== null && params.deliveryFee >= 0) {
      const delId = `del-${params.order.id}`;
      await upsertLedgerDoc('deliveries', delId, {
        id: delId,
        orderId: params.order.id,
        orderCode: params.order.orderCode,
        customerId: params.order.customerId,
        customerName: params.order.customerName,
        assignedSupplierId: params.assignedSupplierId ?? null,
        subcity: params.order.subcity,
        specificAddress: params.order.specificAddress || '',
        courierName: params.courierName?.trim() || 'Jimaa Hararge Dispatch',
        courierPhone: params.courierPhone?.trim() || '0944615768',
        timeSlot: params.order.preferredTime || 'morning',
        deliveryDate: params.order.orderDate || getLocalDateStr(),
        deliveryFee: Number(params.deliveryFee),
        status: "Qophaa'e",
        notes: `Scheduled for ${params.order.orderCode}`,
      });
    }

    const updatedOrder: MarketplaceOrder = {
      ...params.order,
      status: params.status,
      unitPrice: params.unitPrice,
      subtotal,
      deliveryFee: params.deliveryFee,
      assignedSupplierId: params.assignedSupplierId,
      assignedSupplierName: params.assignedSupplierName,
      agentId: resolvedAgentId,
    };

    if (isOrderCompleted(updatedOrder.status) && updatedOrder.paymentStatus === 'paid') {
      await ensureCommissionsForCompletedPaidOrder(updatedOrder);
    }

    if (
      !isOrderCompleted(params.order.status) &&
      isOrderCompleted(updatedOrder.status) &&
      updatedOrder.assignedSupplierId
    ) {
      await bestEffortIncrementSellerCompletedOrders(updatedOrder.assignedSupplierId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function supplierUpdateOrderFulfillment(
  orderId: string,
  status: 'confirmed' | 'in_fulfillment' | 'delivered',
  deliveryStatus: 'assigned' | 'in_transit' | 'delivered'
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      deliveryStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 5. PHASE 4: PER-PRODUCT COMMISSION SETTINGS, RATE HISTORY & AUTO-COMMISSIONS
// =========================================================================

export async function fetchProductCommissionSettings(): Promise<ProductCommissionSetting[]> {
  const path = 'commission_settings';
  try {
    const snap = await getDocs(collection(db, 'commission_settings'));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        productId: data.productId,
        productCode: data.productCode || '',
        productName: data.productName,
        salesUnit: data.salesUnit === 'kg' ? 'kg' : 'firii',
        supplierRate: data.supplierRate ?? null,
        b2bRate: data.b2bRate ?? null,
        agentRate: data.agentRate ?? null,
        updatedByUid: data.updatedByUid ?? undefined,
        updatedByName: data.updatedByName ?? undefined,
        updatedAt: tsToIso(data.updatedAt),
      } as ProductCommissionSetting;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCommissionRateHistory(): Promise<CommissionRateChangeEntry[]> {
  const path = 'commission_rate_history';
  try {
    const snap = await getDocs(collection(db, 'commission_rate_history'));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          productId: data.productId,
          productName: data.productName,
          commissionCategory: data.commissionCategory,
          previousRate: data.previousRate ?? null,
          newRate: data.newRate ?? null,
          changedByUid: data.changedByUid,
          changedByName: data.changedByName || 'Super Admin',
          changedAt: tsToIso(data.changedAt),
          note: data.note ?? undefined,
        } as CommissionRateChangeEntry;
      })
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSaveProductCommissionRate(params: {
  product: Product;
  existingSetting?: ProductCommissionSetting | null;
  category: CommissionCategory;
  newRate: CommissionRateRule | null;
  adminUid: string;
  adminName: string;
  note?: string;
}): Promise<void> {
  const settingPath = `commission_settings/${params.product.id}`;
  const histId = generateId('crh');

  if (params.newRate !== null) {
    if (!Number.isFinite(params.newRate.rateValue) || params.newRate.rateValue < 0) {
      throw new Error('Commission rate value must be 0 or greater.');
    }
    if (params.newRate.rateType === 'percentage' && params.newRate.rateValue > 100) {
      throw new Error('Percentage commission rate cannot exceed 100%.');
    }
  }

  const fieldKey =
    params.category === 'supplier'
      ? 'supplierRate'
      : params.category === 'b2b'
      ? 'b2bRate'
      : 'agentRate';
  const previousRate = params.existingSetting ? params.existingSetting[fieldKey] ?? null : null;

  try {
    const batch = writeBatch(db);
    const nextSettingPayload = {
      productId: params.product.id,
      productCode: params.product.code,
      productName: params.product.name,
      salesUnit: params.product.salesUnit,
      supplierRate:
        params.category === 'supplier'
          ? params.newRate
          : (params.existingSetting?.supplierRate ?? null),
      b2bRate:
        params.category === 'b2b'
          ? params.newRate
          : (params.existingSetting?.b2bRate ?? null),
      agentRate:
        params.category === 'agent'
          ? params.newRate
          : (params.existingSetting?.agentRate ?? null),
      updatedByUid: params.adminUid,
      updatedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, 'commission_settings', params.product.id), nextSettingPayload);
    batch.set(doc(db, 'commission_rate_history', histId), {
      id: histId,
      productId: params.product.id,
      productName: params.product.name,
      commissionCategory: params.category,
      previousRate,
      newRate: params.newRate,
      changedByUid: params.adminUid,
      changedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      changedAt: serverTimestamp(),
      note: params.note?.trim().slice(0, 300) || null,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingPath);
  }
}

function computeCommissionForOrderItems(
  items: MarketplaceOrderItem[],
  settingsByProductId: Map<string, ProductCommissionSetting>,
  category: CommissionCategory
): {
  amount: number;
  grossAmount: number;
  rateNotSet: boolean;
  rateType: 'fixed_per_unit' | 'percentage' | 'unset';
  rateValue: number;
  ratePercentForCompat: number;
} {
  let amount = 0;
  let grossAmount = 0;
  let rateNotSet = false;
  let primaryRule: CommissionRateRule | null = null;

  for (const it of items) {
    const itemSubtotal = Number(it.subtotal ?? 0);
    grossAmount += itemSubtotal;

    const setting = settingsByProductId.get(it.productId);
    const rule = setting
      ? category === 'supplier'
        ? setting.supplierRate
        : category === 'b2b'
        ? setting.b2bRate
        : setting.agentRate
      : null;

    if (!rule) {
      rateNotSet = true;
      continue;
    }

    if (!primaryRule) primaryRule = rule;
    if (rule.rateType === 'fixed_per_unit') {
      amount += rule.rateValue * Number(it.quantity || 0);
    } else {
      amount += (itemSubtotal * rule.rateValue) / 100;
    }
  }

  return {
    amount: Number(amount.toFixed(2)),
    grossAmount: Number(grossAmount.toFixed(2)),
    rateNotSet,
    rateType: primaryRule ? primaryRule.rateType : 'unset',
    rateValue: primaryRule ? primaryRule.rateValue : 0,
    ratePercentForCompat:
      primaryRule && primaryRule.rateType === 'percentage'
        ? Math.min(100, primaryRule.rateValue)
        : 0,
  };
}

/**
 * Automatically creates EARNED commission records ONLY when an order is
 * Xumurame (completed) AND fully paid, and NEVER for cancelled orders.
 * Uses Admin per-product rates only (never invents/hardcodes rates).
 */
export async function ensureCommissionsForCompletedPaidOrder(
  order: MarketplaceOrder
): Promise<{ createdCount: number; hasUnsetRates: boolean }> {
  if (isOrderCancelled(order.status)) {
    return { createdCount: 0, hasUnsetRates: false };
  }
  if (!isOrderCompleted(order.status) || order.paymentStatus !== 'paid') {
    return { createdCount: 0, hasUnsetRates: false };
  }

  const settingsList = await fetchProductCommissionSettings();
  const settingsMap = new Map<string, ProductCommissionSetting>();
  settingsList.forEach((s) => settingsMap.set(s.productId, s));

  const items = getOrderItems(order);
  const orderDate = (order.orderDate || order.createdAt || getLocalDateStr()).slice(0, 10);
  let createdCount = 0;
  let hasUnsetRates = false;

  const createIfMissing = async (params: {
    commId: string;
    category: CommissionCategory;
    commissionType: CommissionRecord['commissionType'];
    recipientId: string;
    recipientRole: CommissionRecord['recipientRole'];
    recipientName: string;
  }) => {
    const existingSnap = await getDoc(doc(db, 'commissions', params.commId));
    if (existingSnap.exists()) return;

    const calc = computeCommissionForOrderItems(items, settingsMap, params.category);
    if (calc.rateNotSet) hasUnsetRates = true;

    await setDoc(doc(db, 'commissions', params.commId), {
      id: params.commId,
      orderId: order.id,
      orderCode: order.orderCode,
      orderType: order.orderType,
      orderDate,
      productId: order.productId,
      productName: order.productName,
      recipientId: params.recipientId,
      recipientRole: params.recipientRole,
      recipientName: params.recipientName.trim().slice(0, 120) || 'Marketplace',
      commissionType: params.commissionType,
      grossAmount: calc.grossAmount,
      ratePercent: calc.ratePercentForCompat,
      rateType: calc.rateType,
      rateValue: calc.rateValue,
      rateNotSet: calc.rateNotSet,
      commissionAmount: calc.amount,
      status: 'EARNED',
      payoutDate: null,
      payoutNote: null,
      paidByUid: null,
      paidByName: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdCount += 1;
  };

  // 1. Supplier Commission (if assignedSupplierId is set)
  if (order.assignedSupplierId) {
    await createIfMissing({
      commId: `com-sup-${order.id}`,
      category: 'supplier',
      commissionType: 'supplier_commission',
      recipientId: order.assignedSupplierId,
      recipientRole: 'supplier',
      recipientName: order.assignedSupplierName || 'Assigned Supplier',
    });
  }

  // 2. B2B Commission (when orderType === 'b2b')
  if (order.orderType === 'b2b') {
    await createIfMissing({
      commId: `com-b2b-${order.id}`,
      category: 'b2b',
      commissionType: 'b2b_transaction',
      recipientId: 'platform',
      recipientRole: 'platform',
      recipientName: 'Jimaa Hararge B2B',
    });
  }

  // 3. Agent Referral Commission (if agentId is linked to this customer/order)
  if (order.agentId) {
    let agentName = order.referralCode ? `Agent (${order.referralCode})` : 'Marketplace Agent';
    try {
      const agSnap = await getDoc(doc(db, 'users', order.agentId));
      if (agSnap.exists()) {
        const d = agSnap.data();
        agentName = d.referralCode ? `${d.displayName} (${d.referralCode})` : d.displayName;
      }
    } catch {
      // Optional lookup fallback
    }

    await createIfMissing({
      commId: `com-agt-${order.id}`,
      category: 'agent',
      commissionType: 'agent_referral',
      recipientId: order.agentId,
      recipientRole: 'agent',
      recipientName: agentName,
    });
  }

  return { createdCount, hasUnsetRates };
}

export async function fetchCommissionsForRole(
  role: UserRole,
  uid: string
): Promise<CommissionRecord[]> {
  const path = 'commissions';
  try {
    if (role !== 'super_admin' && role !== 'agent') {
      return [];
    }
    const q =
      role === 'super_admin'
        ? collection(db, 'commissions')
        : query(
            collection(db, 'commissions'),
            where('recipientId', '==', uid),
            where('recipientRole', '==', 'agent')
          );

    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          ...data,
          orderDate: data.orderDate || tsToIso(data.createdAt).slice(0, 10),
          rateType: data.rateType ?? undefined,
          rateValue: typeof data.rateValue === 'number' ? data.rateValue : undefined,
          rateNotSet: Boolean(data.rateNotSet),
          payoutDate: data.payoutDate ?? null,
          payoutNote: data.payoutNote ?? null,
          paidByUid: data.paidByUid ?? null,
          paidByName: data.paidByName ?? null,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as CommissionRecord;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminMarkCommissionPaidOut(params: {
  commissionId: string;
  payoutDate: string;
  payoutNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const path = `commissions/${params.commissionId}`;
  try {
    await updateDoc(doc(db, 'commissions', params.commissionId), {
      status: 'PAID_OUT',
      payoutDate: params.payoutDate.trim().slice(0, 32) || getLocalDateStr(),
      payoutNote: params.payoutNote?.trim().slice(0, 300) || null,
      paidByUid: params.adminUid,
      paidByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateCommissionStatus(
  commissionId: string,
  status: CommissionRecord['status']
): Promise<void> {
  const path = `commissions/${commissionId}`;
  try {
    await updateDoc(doc(db, 'commissions', commissionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 6. PHASE 4: DELIVERY MANAGEMENT (LINKED TO ORDER FLOW)
// =========================================================================

export async function fetchDeliveriesForRole(
  role: UserRole,
  uid: string
): Promise<DeliveryRecord[]> {
  const path = 'deliveries';
  try {
    let q;
    if (role === 'super_admin') {
      q = collection(db, 'deliveries');
    } else if (role === 'supplier') {
      q = query(collection(db, 'deliveries'), where('assignedSupplierId', '==', uid));
    } else {
      q = query(collection(db, 'deliveries'), where('customerId', '==', uid));
    }

    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          ...data,
          batchId: data.batchId ?? null,
          timeSlot: data.timeSlot ?? 'morning',
          deliveryDate: data.deliveryDate || tsToIso(data.createdAt).slice(0, 10),
          problemNote: data.problemNote ?? null,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as DeliveryRecord;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminAssignSingleOrBatchDelivery(params: {
  orders: MarketplaceOrder[];
  courierName: string;
  courierPhone: string;
  timeSlot: PreferredTime;
  deliveryFee: number;
  feeMode: 'per_order' | 'total_for_batch';
  deliveryDate: string;
  initialStatus: DeliveryStatusValue;
  problemNote?: string;
  notes?: string;
  adminUid: string;
  adminName: string;
}): Promise<{ batchId: string | null; count: number }> {
  if (params.orders.length === 0) {
    throw new Error('Select at least one order to assign delivery.');
  }
  if (!params.courierName.trim() || !params.courierPhone.trim()) {
    throw new Error('Driver name and phone number are required.');
  }
  const cleanProblemNote = params.problemNote?.trim().slice(0, 300) || '';
  if (params.initialStatus === 'Rakkoo' && !cleanProblemNote) {
    throw new Error('Please enter a problem note when status is Rakkoo.');
  }

  const batchId = params.orders.length > 1 ? generateId('BATCH') : null;
  const totalFee = Math.max(0, Number(params.deliveryFee) || 0);
  const count = params.orders.length;

  for (let idx = 0; idx < count; idx++) {
    const ord = params.orders[idx];
    // Split batch fee accurately so report sum equals exact batch fee (remainder on index 0)
    let orderDeliveryFee = totalFee;
    if (params.feeMode === 'total_for_batch' && count > 1) {
      const perItemFloor = Math.floor((totalFee / count) * 100) / 100;
      const remainder = Number((totalFee - perItemFloor * count).toFixed(2));
      orderDeliveryFee = idx === 0 ? Number((perItemFloor + remainder).toFixed(2)) : perItemFloor;
    }

    const delId = `del-${ord.id}`;
    await upsertLedgerDoc('deliveries', delId, {
      id: delId,
      orderId: ord.id,
      orderCode: ord.orderCode,
      customerId: ord.customerId,
      customerName: ord.customerName,
      assignedSupplierId: ord.assignedSupplierId ?? null,
      batchId,
      subcity: ord.subcity,
      specificAddress: ord.specificAddress || '',
      courierName: params.courierName.trim().slice(0, 120),
      courierPhone: params.courierPhone.trim().slice(0, 32),
      timeSlot: params.timeSlot,
      deliveryDate: params.deliveryDate || ord.orderDate || getLocalDateStr(),
      deliveryFee: orderDeliveryFee,
      status: params.initialStatus,
      problemNote: params.initialStatus === 'Rakkoo' ? cleanProblemNote : null,
      notes: params.notes?.trim().slice(0, 300) || (batchId ? `Batch ${batchId}` : ''),
    });

    // Link back to Order status flow
    let nextOrderStatus: OrderStatus = ord.status;
    if (!isOrderCancelled(ord.status)) {
      if (params.initialStatus === 'Geessame') {
        nextOrderStatus = 'completed';
      } else if (params.initialStatus === 'Konkolaataa irra' && !isOrderCompleted(ord.status)) {
        nextOrderStatus = 'in_delivery';
      } else if (
        params.initialStatus === "Qophaa'e" &&
        (ord.status === 'pending' || ord.status === 'PRICE_REQUEST')
      ) {
        nextOrderStatus = 'confirmed';
      }
    }

    const existingHistory: OrderStatusHistoryEntry[] = Array.isArray(ord.statusHistory)
      ? [...ord.statusHistory]
      : [];
    existingHistory.push({
      status: nextOrderStatus,
      changedAt: new Date().toISOString(),
      changedByUid: params.adminUid,
      changedByName: params.adminName,
      note:
        params.initialStatus === 'Rakkoo'
          ? `Delivery Rakkoo: ${cleanProblemNote}`
          : `Delivery ${params.initialStatus} · Driver: ${params.courierName.trim()} (${params.timeSlot})`,
    });

    await updateDoc(doc(db, 'orders', ord.id), {
      deliveryFee: orderDeliveryFee,
      deliveryStatus: params.initialStatus,
      deliveryBatchId: batchId,
      courierName: params.courierName.trim().slice(0, 120),
      courierPhone: params.courierPhone.trim().slice(0, 32),
      preferredTime: params.timeSlot,
      status: nextOrderStatus,
      statusHistory: existingHistory.slice(-50),
      updatedAt: serverTimestamp(),
    });

    if (isOrderCompleted(nextOrderStatus) && ord.paymentStatus === 'paid') {
      await ensureCommissionsForCompletedPaidOrder({
        ...ord,
        status: nextOrderStatus,
        deliveryFee: orderDeliveryFee,
      });
    }
  }

  return { batchId, count };
}

export async function adminUpdateDeliveryPhase4(params: {
  delivery: DeliveryRecord;
  order?: MarketplaceOrder;
  status: DeliveryStatusValue;
  courierName?: string;
  courierPhone?: string;
  timeSlot?: PreferredTime;
  deliveryFee?: number;
  problemNote?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const path = `deliveries/${params.delivery.id}`;
  const cleanProblem = params.problemNote?.trim().slice(0, 300) || '';
  if (params.status === 'Rakkoo' && !cleanProblem) {
    throw new Error('Please enter a problem note when marking delivery as Rakkoo.');
  }

  try {
    const nextFee =
      params.deliveryFee !== undefined
        ? Math.max(0, Number(params.deliveryFee) || 0)
        : params.delivery.deliveryFee;
    const nextCourier = (params.courierName ?? params.delivery.courierName).trim().slice(0, 120);
    const nextPhone = (params.courierPhone ?? params.delivery.courierPhone).trim().slice(0, 32);
    const nextSlot = params.timeSlot ?? params.delivery.timeSlot ?? 'morning';

    await updateDoc(doc(db, 'deliveries', params.delivery.id), {
      status: params.status,
      courierName: nextCourier,
      courierPhone: nextPhone,
      timeSlot: nextSlot,
      deliveryFee: nextFee,
      problemNote: params.status === 'Rakkoo' ? cleanProblem : null,
      updatedAt: serverTimestamp(),
    });

    // Sync linked Order
    const ordRef = doc(db, 'orders', params.delivery.orderId);
    const ordSnap = await getDoc(ordRef);
    if (ordSnap.exists()) {
      const ordData = ordSnap.data();
      let nextOrderStatus: OrderStatus = ordData.status;
      if (!isOrderCancelled(ordData.status)) {
        if (params.status === 'Geessame' || params.status === 'delivered') {
          nextOrderStatus = 'completed';
        } else if (
          (params.status === 'Konkolaataa irra' || params.status === 'in_transit') &&
          !isOrderCompleted(ordData.status)
        ) {
          nextOrderStatus = 'in_delivery';
        } else if (
          (params.status === "Qophaa'e" || params.status === 'scheduled') &&
          (ordData.status === 'pending' || ordData.status === 'PRICE_REQUEST')
        ) {
          nextOrderStatus = 'confirmed';
        }
      }

      const history: OrderStatusHistoryEntry[] = Array.isArray(ordData.statusHistory)
        ? [...ordData.statusHistory]
        : [];
      history.push({
        status: nextOrderStatus,
        changedAt: new Date().toISOString(),
        changedByUid: params.adminUid,
        changedByName: params.adminName,
        note:
          params.status === 'Rakkoo'
            ? `Delivery Rakkoo: ${cleanProblem}`
            : `Delivery updated to ${params.status}`,
      });

      await updateDoc(ordRef, {
        deliveryFee: nextFee,
        deliveryStatus: params.status,
        courierName: nextCourier,
        courierPhone: nextPhone,
        preferredTime: nextSlot,
        status: nextOrderStatus,
        statusHistory: history.slice(-50),
        updatedAt: serverTimestamp(),
      });

      if (
        isOrderCompleted(nextOrderStatus) &&
        ordData.paymentStatus === 'paid' &&
        params.order
      ) {
        await ensureCommissionsForCompletedPaidOrder({
          ...params.order,
          status: nextOrderStatus,
          deliveryFee: nextFee,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateDeliveryStatus(
  deliveryId: string,
  status: DeliveryRecord['status'],
  courierName?: string,
  courierPhone?: string
): Promise<void> {
  const path = `deliveries/${deliveryId}`;
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (courierName !== undefined) payload.courierName = courierName;
    if (courierPhone !== undefined) payload.courierPhone = courierPhone;
    await updateDoc(doc(db, 'deliveries', deliveryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 7. PHASE 4: PAYMENT RECORDS (PARTIAL, CREDIT, SUPPLIER PAYOUTS, SCREENSHOTS, EXPENSES)
// =========================================================================

export async function uploadPaymentScreenshot(
  ownerUid: string,
  paymentId: string,
  file: File
): Promise<{ screenshotPath: string; screenshotUrl: string }> {
  validateProofImageFile(file);
  const rawExt = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const ext = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(rawExt) ? rawExt : 'jpg';
  const screenshotPath = `payment_proofs/${ownerUid}/${paymentId}.${ext}`;
  const storageRef = ref(storage, screenshotPath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  const screenshotUrl = await getDownloadURL(storageRef);
  return { screenshotPath, screenshotUrl };
}

export async function loadPrivatePaymentScreenshotUrl(
  screenshotPath: string,
  fallbackUrl?: string | null
): Promise<string> {
  try {
    const blob = await getBlob(ref(storage, screenshotPath));
    return URL.createObjectURL(blob);
  } catch {
    if (fallbackUrl) return fallbackUrl;
    return await getDownloadURL(ref(storage, screenshotPath));
  }
}

async function ensureUniquePaymentReferenceId(rawRef: string): Promise<string> {
  const cleanRef = normalizeTxId(rawRef);
  if (!cleanRef || cleanRef.length < 3 || cleanRef.length > 64) {
    throw new Error('Reference / Transaction ID must be 3-64 alphanumeric characters.');
  }

  const [usedPayRef, usedRegTx] = await Promise.all([
    getDoc(doc(db, 'used_payment_refs', cleanRef)),
    getDoc(doc(db, 'used_tx_ids', cleanRef)),
  ]);

  if (usedPayRef.exists() || usedRegTx.exists()) {
    throw new Error(
      `Reference / Transaction ID "${cleanRef}" has already been used. Duplicate references are blocked.`
    );
  }
  return cleanRef;
}

export async function fetchPaymentsForRole(
  role: UserRole,
  uid: string
): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    if (role === 'agent') {
      return [];
    }

    let q;
    if (role === 'super_admin') {
      q = collection(db, 'payments');
    } else if (role === 'supplier') {
      q = query(
        collection(db, 'payments'),
        where('direction', '==', 'supplier_payout'),
        where('supplierId', '==', uid)
      );
    } else {
      q = query(
        collection(db, 'payments'),
        where('direction', '==', 'inbound'),
        where('customerId', '==', uid)
      );
    }

    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          ...data,
          customerId: data.customerId ?? null,
          supplierId: data.supplierId ?? null,
          paymentDate: data.paymentDate || tsToIso(data.createdAt).slice(0, 10),
          screenshotPath: data.screenshotPath ?? null,
          screenshotUrl: data.screenshotUrl ?? null,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as PaymentRecord;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminRecordOrderPayment(params: {
  order: MarketplaceOrder;
  method: PaymentMethodValue;
  amount: number;
  paymentDate: string;
  referenceCode?: string;
  screenshotFile?: File | null;
  notes?: string;
  adminUid: string;
}): Promise<{ newPaymentStatus: MarketplaceOrder['paymentStatus']; totalPaid: number }> {
  const paymentId = generateId('pay');
  const path = `payments/${paymentId}`;
  const amt = Number(params.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Payment amount must be greater than 0 ETB.');
  }

  let cleanRef = '';
  if (params.referenceCode?.trim()) {
    cleanRef = await ensureUniquePaymentReferenceId(params.referenceCode);
  }

  let screenshotData: { screenshotPath: string; screenshotUrl: string } | null = null;
  if (params.screenshotFile) {
    screenshotData = await uploadPaymentScreenshot(
      params.order.customerId,
      paymentId,
      params.screenshotFile
    );
  }

  try {
    // Check existing inbound payments for this order to calculate partial vs full payment
    const existingPaySnap = await getDocs(
      query(
        collection(db, 'payments'),
        where('orderId', '==', params.order.id),
        where('direction', '==', 'inbound')
      )
    );
    const prevPaid = existingPaySnap.docs
      .map((d) => d.data())
      .filter((d) => d.status === 'verified' || d.status === 'settled')
      .reduce((sum, d) => sum + Number(d.amount || 0), 0);

    const newTotalPaid = Number((prevPaid + amt).toFixed(2));
    const expectedTotal = getOrderTotalWithDelivery(params.order);
    const newPaymentStatus: MarketplaceOrder['paymentStatus'] =
      expectedTotal > 0 && newTotalPaid >= expectedTotal
        ? 'paid'
        : newTotalPaid > 0
        ? 'partial'
        : 'unpaid';

    const batch = writeBatch(db);
    if (cleanRef) {
      batch.set(doc(db, 'used_payment_refs', cleanRef), {
        refId: cleanRef,
        paymentId,
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'payments', paymentId), {
      id: paymentId,
      orderId: params.order.id,
      orderCode: params.order.orderCode,
      customerId: params.order.customerId,
      supplierId: null,
      payerId: params.order.customerId,
      payerName: params.order.customerName.trim().slice(0, 120),
      direction: 'inbound',
      method: params.method,
      amount: amt,
      paymentDate: params.paymentDate.slice(0, 10) || getLocalDateStr(),
      referenceCode: cleanRef,
      screenshotPath: screenshotData?.screenshotPath || null,
      screenshotUrl: screenshotData?.screenshotUrl || null,
      status: 'verified',
      notes: params.notes?.trim().slice(0, 300) || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'orders', params.order.id), {
      paymentStatus: newPaymentStatus,
      paidAmount: newTotalPaid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // Auto-create commissions if order is now both Xumurame (completed) AND paid
    if (newPaymentStatus === 'paid' && isOrderCompleted(params.order.status)) {
      await ensureCommissionsForCompletedPaidOrder({
        ...params.order,
        paymentStatus: 'paid',
        paidAmount: newTotalPaid,
      });
    }

    return { newPaymentStatus, totalPaid: newTotalPaid };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminSetOrderCreditTerms(params: {
  orderId: string;
  isCredit: boolean;
  paymentDueDate: string | null;
}): Promise<void> {
  const path = `orders/${params.orderId}`;
  try {
    await updateDoc(doc(db, 'orders', params.orderId), {
      isCredit: params.isCredit,
      paymentDueDate: params.paymentDueDate ? params.paymentDueDate.slice(0, 10) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRecordSupplierPayout(params: {
  supplierId: string;
  supplierName: string;
  orderId?: string;
  orderCode?: string;
  method: PaymentMethodValue;
  amount: number;
  paymentDate: string;
  referenceCode?: string;
  screenshotFile?: File | null;
  notes?: string;
  adminUid: string;
}): Promise<void> {
  const paymentId = generateId('pay');
  const path = `payments/${paymentId}`;
  const amt = Number(params.amount);
  if (!params.supplierId) throw new Error('Please select a supplier.');
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Payout amount must be greater than 0 ETB.');
  }

  let cleanRef = '';
  if (params.referenceCode?.trim()) {
    cleanRef = await ensureUniquePaymentReferenceId(params.referenceCode);
  }

  let screenshotData: { screenshotPath: string; screenshotUrl: string } | null = null;
  if (params.screenshotFile) {
    screenshotData = await uploadPaymentScreenshot(
      params.supplierId,
      paymentId,
      params.screenshotFile
    );
  }

  try {
    const batch = writeBatch(db);
    if (cleanRef) {
      batch.set(doc(db, 'used_payment_refs', cleanRef), {
        refId: cleanRef,
        paymentId,
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'payments', paymentId), {
      id: paymentId,
      orderId: params.orderId || 'SUPPLIER_SETTLEMENT',
      orderCode: params.orderCode || 'SUP-PAYOUT',
      customerId: null,
      supplierId: params.supplierId,
      payerId: params.supplierId,
      payerName: params.supplierName.trim().slice(0, 120),
      direction: 'supplier_payout',
      method: params.method,
      amount: amt,
      paymentDate: params.paymentDate.slice(0, 10) || getLocalDateStr(),
      referenceCode: cleanRef,
      screenshotPath: screenshotData?.screenshotPath || null,
      screenshotUrl: screenshotData?.screenshotUrl || null,
      status: 'settled',
      notes: params.notes?.trim().slice(0, 300) || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminRecordPayment(params: {
  orderId: string;
  orderCode: string;
  payerId: string;
  payerName: string;
  direction: PaymentRecord['direction'];
  method: PaymentRecord['method'];
  amount: number;
  referenceCode?: string;
  status: PaymentRecord['status'];
  notes?: string;
}): Promise<void> {
  const paymentId = generateId('pay');
  const path = `payments/${paymentId}`;
  let cleanRef = '';
  if (params.referenceCode?.trim()) {
    cleanRef = await ensureUniquePaymentReferenceId(params.referenceCode);
  }
  try {
    const batch = writeBatch(db);
    if (cleanRef) {
      batch.set(doc(db, 'used_payment_refs', cleanRef), {
        refId: cleanRef,
        paymentId,
        createdByUid: auth.currentUser?.uid || 'super_admin',
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'payments', paymentId), {
      id: paymentId,
      orderId: params.orderId,
      orderCode: params.orderCode,
      customerId: params.direction === 'inbound' ? params.payerId : null,
      supplierId: params.direction === 'supplier_payout' ? params.payerId : null,
      payerId: params.payerId,
      payerName: params.payerName.trim().slice(0, 120),
      direction: params.direction,
      method: params.method,
      amount: Number(params.amount),
      paymentDate: getLocalDateStr(),
      referenceCode: cleanRef,
      screenshotPath: null,
      screenshotUrl: null,
      status: params.status,
      notes: params.notes?.trim().slice(0, 300) || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdatePaymentStatus(
  paymentId: string,
  status: PaymentRecord['status']
): Promise<void> {
  const path = `payments/${paymentId}`;
  try {
    await updateDoc(doc(db, 'payments', paymentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// 8. PHASE 4: EXPENSES (ADMIN ONLY)
// =========================================================================

export async function fetchExpensesForAdmin(): Promise<ExpenseRecord[]> {
  const path = 'expenses';
  try {
    const snap = await getDocs(collection(db, 'expenses'));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id,
          category: data.category,
          description: data.description,
          amount: Number(data.amount || 0),
          expenseDate: data.expenseDate,
          recordedByUid: data.recordedByUid,
          recordedByName: data.recordedByName || 'Super Admin',
          notes: data.notes ?? undefined,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        } as ExpenseRecord;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminCreateExpense(params: {
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate: string;
  notes?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const expenseId = generateId('exp');
  const path = `expenses/${expenseId}`;
  const amt = Number(params.amount);
  if (!params.description.trim()) throw new Error('Expense description is required.');
  if (!Number.isFinite(amt) || amt <= 0) throw new Error('Expense amount must be greater than 0.');

  try {
    await setDoc(doc(db, 'expenses', expenseId), {
      id: expenseId,
      category: params.category,
      description: params.description.trim().slice(0, 240),
      amount: amt,
      expenseDate: params.expenseDate.slice(0, 10) || getLocalDateStr(),
      recordedByUid: params.adminUid,
      recordedByName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      notes: params.notes?.trim().slice(0, 300) || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminDeleteExpense(expenseId: string): Promise<void> {
  const path = `expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

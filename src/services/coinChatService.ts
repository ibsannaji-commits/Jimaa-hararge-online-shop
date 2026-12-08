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
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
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
  ChatAdminReadLog,
  CoinFinanceReportSummary,
  CoinLedgerEntry,
  CoinPaymentMethod,
  CoinPurchaseRequest,
  CoinSettings,
  CoinWallet,
  LanguageCode,
  P2PChat,
  P2PChatMessage,
  P2PChatReport,
  P2PListing,
  P2PUserBlock,
} from '../types';
import { DEFAULT_COIN_SETTINGS } from '../data/initialData';
import { compressProductImage } from '../utils/imageCompressor';
import { normalizeTxId, validateProofImageFile } from './marketplaceService';
import { getLocalDateStr } from '../utils/orderHelpers';
import { matchesReportPeriod, ReportPeriodMode } from '../utils/financeHelpers';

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
// 1. UNICODE CHARACTER COUNTER, COST CALCULATOR & ANTI-BYPASS DETECTOR
// =========================================================================

/**
 * Counts Unicode code points accurately for Afaan Oromoo, Amharic (Ethiopic), and English.
 */
export function countUnicodeChars(text: string): number {
  return Array.from(text).length;
}

export function calculateMessageCoinCost(
  text: string,
  charsPerCoin: number = DEFAULT_COIN_SETTINGS.charsPerCoin
): { charCount: number; coinCost: number } {
  const charCount = countUnicodeChars(text);
  if (charCount <= 0) return { charCount: 0, coinCost: 0 };
  const divisor = Math.max(1, Math.floor(charsPerCoin || 160));
  return {
    charCount,
    coinCost: Math.ceil(charCount / divisor),
  };
}

export interface BypassDetectionResult {
  blocked: boolean;
  category?: 'phone' | 'link' | 'email';
  reason: string | null;
}

/**
 * Detects phone numbers, WhatsApp/Telegram/social links, and emails before sending.
 * Used when a P2P chat does not yet have an Admin-confirmed escrow order.
 * Returns blocked: true WITHOUT deducting any coins.
 */
export function detectContactBypassAttempt(
  rawText: string,
  lang: LanguageCode
): BypassDetectionResult {
  const text = rawText.trim();
  if (!text) return { blocked: false, reason: null };

  // 1. Email address check
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i;
  if (emailRegex.test(text)) {
    return {
      blocked: true,
      category: 'email',
      reason:
        lang === 'om'
          ? 'Teessoo imeelii erguun dhorkameera (kooyiniin hin hir’atu) hanga ajajni sirnaan mirkanaa’utti.'
          : lang === 'am'
          ? 'ትዕዛዝ በመድረኩ እስኪረጋገጥ ድረስ ኢሜይል መላክ የተከለከለ ነው (ኮይን አይቀነስም)።'
          : 'Sharing email addresses is blocked until an escrow order is confirmed on-platform (0 coins charged).',
    };
  }

  // 2. WhatsApp / Telegram / social handles / URLs
  const socialLinkRegex =
    /(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|telegram\.me\/|telegram\.dog\/|bit\.ly\/|fb\.com\/|instagram\.com\/|tiktok\.com\/|@[a-zA-Z0-9_]{3,}|\b(?:whatsapp|whats\s*app|watsapp|telegram|tele\s*gram|viber|imo\s*app|snapchat)\b)/i;
  if (socialLinkRegex.test(text)) {
    return {
      blocked: true,
      category: 'link',
      reason:
        lang === 'om'
          ? 'Liinkii WhatsApp, Telegram ykn weebsaayitii erguun dhorkameera (kooyiniin hin hir’atu) hanga ajajni mirkanaa’utti.'
          : lang === 'am'
          ? 'ትዕዛዝ እስኪረጋገጥ ድረስ የWhatsApp፣ Telegram ወይም የማህበራዊ ሚዲያ ሊንክ መላክ የተከለከለ ነው (ኮይን አይቀነስም)።'
          : 'WhatsApp, Telegram, social handles, and external links are blocked until your order is confirmed (0 coins charged).',
    };
  }

  // 3. Phone numbers (Ethiopian 09..., 07..., +251..., 251..., spaced/dashed 8+ digit strings)
  // Normalize Ethiopic/Arabic-Indic numerals too just in case
  const ethioZeroDigitMap: Record<string, string> = {
    '፩': '1', '፪': '2', '፫': '3', '፬': '4', '፭': '5',
    '፮': '6', '፯': '7', '፰': '8', '፱': '9',
  };
  const normalizedNumerals = text.replace(/[፩-፱]/g, (ch) => ethioZeroDigitMap[ch] || ch);

  const ethPhoneRegex = /(?:\+?251|0\s*[79])[\s.\-()/]*\d(?:[\s.\-()/]*\d){6,}/;
  const genericPhoneRunRegex = /(?:\+?\d[\s.\-()/]*){8,}/;

  if (ethPhoneRegex.test(normalizedNumerals) || genericPhoneRunRegex.test(normalizedNumerals)) {
    return {
      blocked: true,
      category: 'phone',
      reason:
        lang === 'om'
          ? 'Lakkoofsa bilbilaa erguun dhorkameera (kooyiniin hin hir’atu) hanga ajajni sirnaan mirkanaa’utti. Itti fufuuf “Ajaja Uumi” cuqaasi.'
          : lang === 'am'
          ? 'ትዕዛዝ በመድረኩ እስኪረጋገጥ ድረስ ስልክ ቁጥር መላክ የተከለከለ ነው (ኮይን አይቀነስም)። ለመቀጠል “ትዕዛዝ ይፍጠሩ” የሚለውን ይጫኑ።'
          : 'Sharing phone numbers is blocked until an escrow order is confirmed (0 coins charged). Use "Create order" to unlock contact.',
    };
  }

  return { blocked: false, reason: null };
}

// =========================================================================
// 2. COIN SETTINGS (ADMIN-EDITABLE)
// =========================================================================

export async function fetchCoinSettings(): Promise<CoinSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'coins'));
    if (!snap.exists()) return DEFAULT_COIN_SETTINGS;
    const d = snap.data();
    return {
      id: 'coins',
      coinPriceETB: Number(d.coinPriceETB) > 0 ? Number(d.coinPriceETB) : DEFAULT_COIN_SETTINGS.coinPriceETB,
      charsPerCoin: Number(d.charsPerCoin) >= 10 ? Math.floor(Number(d.charsPerCoin)) : DEFAULT_COIN_SETTINGS.charsPerCoin,
      receivingNumber: d.receivingNumber || DEFAULT_COIN_SETTINGS.receivingNumber,
      receivingAccountName: d.receivingAccountName || DEFAULT_COIN_SETTINGS.receivingAccountName,
      allowedMethods: Array.isArray(d.allowedMethods) && d.allowedMethods.length > 0
        ? (d.allowedMethods as CoinPaymentMethod[])
        : ['TELEBIRR', 'EBIRR'],
      maxMessageChars: Number(d.maxMessageChars) >= 160 ? Math.floor(Number(d.maxMessageChars)) : DEFAULT_COIN_SETTINGS.maxMessageChars,
      sendCooldownSeconds: Number(d.sendCooldownSeconds) >= 1 ? Math.floor(Number(d.sendCooldownSeconds)) : DEFAULT_COIN_SETTINGS.sendCooldownSeconds,
      updatedByUid: d.updatedByUid ?? null,
      updatedByName: d.updatedByName ?? null,
      updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : null,
    };
  } catch {
    return DEFAULT_COIN_SETTINGS;
  }
}

export async function adminSaveCoinSettings(
  settings: CoinSettings,
  adminUid: string,
  adminName: string
): Promise<void> {
  const path = 'settings/coins';
  const coinPriceETB = Number(settings.coinPriceETB);
  const charsPerCoin = Math.floor(Number(settings.charsPerCoin));
  const maxMessageChars = Math.floor(Number(settings.maxMessageChars));
  const sendCooldownSeconds = Math.floor(Number(settings.sendCooldownSeconds));

  if (!(coinPriceETB > 0)) throw new Error('Coin price (ETB) must be greater than 0.');
  if (charsPerCoin < 10 || charsPerCoin > 1000) throw new Error('Characters per coin must be between 10 and 1000.');
  if (maxMessageChars < 160 || maxMessageChars > 5000) throw new Error('Max message length must be between 160 and 5000.');
  if (sendCooldownSeconds < 1 || sendCooldownSeconds > 60) throw new Error('Send cooldown must be between 1 and 60 seconds.');
  if (!settings.receivingNumber.trim() || !settings.receivingAccountName.trim()) {
    throw new Error('Receiving number and account name are required.');
  }

  try {
    await setDoc(doc(db, 'settings', 'coins'), {
      id: 'coins',
      coinPriceETB,
      charsPerCoin,
      receivingNumber: settings.receivingNumber.trim().slice(0, 32),
      receivingAccountName: settings.receivingAccountName.trim().slice(0, 120),
      allowedMethods: ['TELEBIRR', 'EBIRR'],
      maxMessageChars,
      sendCooldownSeconds,
      updatedByUid: adminUid,
      updatedByName: adminName.trim().slice(0, 120) || 'Super Admin',
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'SETTINGS',
        action: 'UPDATE_COIN_SETTINGS',
        targetCollection: 'settings',
        targetId: 'coins',
        targetLabel: 'Coin Settings',
        summary: `Coin rate ${coinPriceETB} ETB/coin, ${charsPerCoin} chars/coin`,
        adminUid,
        adminEmail: auth.currentUser.email,
        adminName,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =========================================================================
// 3. COIN WALLET & APPEND-ONLY LEDGER
// =========================================================================

function mapCoinWallet(uid: string, d: Record<string, unknown>): CoinWallet {
  return {
    uid: String(d.uid || uid),
    balance: Number(d.balance ?? 0),
    totalPurchased: Number(d.totalPurchased ?? 0),
    totalSpent: Number(d.totalSpent ?? 0),
    totalRefunded: Number(d.totalRefunded ?? 0),
    lastSpendTxId: (d.lastSpendTxId as string | null) ?? null,
    coinTermsAcceptedAt: (d.coinTermsAcceptedAt as string | null) ?? null,
    coinTermsVersion: (d.coinTermsVersion as string | null) ?? null,
    updatedAt: d.updatedAt ? tsToIso(d.updatedAt) : '',
  };
}

export function subscribeCoinWallet(
  uid: string,
  onChange: (wallet: CoinWallet) => void
): Unsubscribe {
  const walletRef = doc(db, 'coin_wallets', uid);
  return onSnapshot(
    walletRef,
    (snap) => {
      if (!snap.exists()) {
        onChange({
          uid,
          balance: 0,
          totalPurchased: 0,
          totalSpent: 0,
          totalRefunded: 0,
          coinTermsAcceptedAt: null,
          coinTermsVersion: null,
          updatedAt: '',
        });
        return;
      }
      onChange(mapCoinWallet(uid, snap.data() as Record<string, unknown>));
    },
    (err) => {
      console.warn('Wallet listener warning:', err.message);
    }
  );
}

export async function fetchCoinWallet(uid: string): Promise<CoinWallet> {
  const snap = await getDoc(doc(db, 'coin_wallets', uid));
  if (!snap.exists()) {
    return {
      uid,
      balance: 0,
      totalPurchased: 0,
      totalSpent: 0,
      totalRefunded: 0,
      coinTermsAcceptedAt: null,
      coinTermsVersion: null,
      updatedAt: '',
    };
  }
  return mapCoinWallet(uid, snap.data() as Record<string, unknown>);
}

export async function acceptCoinTermsOnWallet(
  uid: string,
  version = 'v1-draft'
): Promise<void> {
  const path = `coin_wallets/${uid}`;
  const walletRef = doc(db, 'coin_wallets', uid);
  const nowIso = new Date().toISOString();
  try {
    const snap = await getDoc(walletRef);
    if (!snap.exists()) {
      await setDoc(walletRef, {
        uid,
        balance: 0,
        totalPurchased: 0,
        totalSpent: 0,
        totalRefunded: 0,
        coinTermsAcceptedAt: nowIso,
        coinTermsVersion: version,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(walletRef, {
        coinTermsAcceptedAt: nowIso,
        coinTermsVersion: version,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function mapLedgerDoc(id: string, d: Record<string, unknown>): CoinLedgerEntry {
  return {
    id: String(d.id || id),
    uid: String(d.uid || ''),
    userName: (d.userName as string | null) ?? null,
    entryType: d.entryType as CoinLedgerEntry['entryType'],
    coinDelta: Number(d.coinDelta ?? 0),
    balanceAfter: Number(d.balanceAfter ?? 0),
    etbValue: typeof d.etbValue === 'number' ? d.etbValue : null,
    reason: String(d.reason || ''),
    chatId: (d.chatId as string | null) ?? null,
    messageId: (d.messageId as string | null) ?? null,
    purchaseId: (d.purchaseId as string | null) ?? null,
    dateKey: String(d.dateKey || ''),
    monthKey: String(d.monthKey || ''),
    createdByUid: String(d.createdByUid || ''),
    createdAt: tsToIso(d.createdAt),
  };
}

export async function fetchMyCoinLedger(uid: string): Promise<CoinLedgerEntry[]> {
  try {
    const q = query(collection(db, 'coin_ledger'), where('uid', '==', uid), limit(150));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapLedgerDoc(d.id, d.data() as Record<string, unknown>));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coin_ledger');
  }
}

export async function adminFetchAllCoinWallets(): Promise<CoinWallet[]> {
  try {
    const q = query(collection(db, 'coin_wallets'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapCoinWallet(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coin_wallets');
  }
}

export async function adminFetchAllCoinLedger(): Promise<CoinLedgerEntry[]> {
  try {
    const q = query(collection(db, 'coin_ledger'), limit(500));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapLedgerDoc(d.id, d.data() as Record<string, unknown>));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coin_ledger');
  }
}

// =========================================================================
// 4. BUYING COINS (TELEBIRR & EBIRR ONLY + PRIVATE SCREENSHOT + TXID LOCK)
// =========================================================================

export async function uploadCoinPurchaseProof(
  uid: string,
  file: File
): Promise<{ screenshotPath: string; screenshotUrl: string }> {
  validateProofImageFile(file);
  const compressedDataUrl = await compressProductImage(file, 1280, 0.84);
  const blob = dataUrlToBlob(compressedDataUrl);
  const fileName = `coin-proof-${Date.now()}.jpg`;
  const storagePath = `coin_purchase_proofs/${uid}/${fileName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
  const url = await getDownloadURL(storageRef);
  return { screenshotPath: storagePath, screenshotUrl: url };
}

export async function loadPrivateCoinProofUrl(
  screenshotPath?: string | null,
  fallbackUrl?: string | null
): Promise<string> {
  if (screenshotPath) {
    try {
      const storageRef = ref(storage, screenshotPath);
      const blob = await getBlob(storageRef);
      return URL.createObjectURL(blob);
    } catch {
      if (fallbackUrl) return fallbackUrl;
    }
  }
  return fallbackUrl || '';
}

function mapCoinPurchase(id: string, d: Record<string, unknown>): CoinPurchaseRequest {
  return {
    id: String(d.id || id),
    uid: String(d.uid || ''),
    userName: String(d.userName || ''),
    coinAmount: Number(d.coinAmount ?? 0),
    unitPriceETB: Number(d.unitPriceETB ?? 10),
    expectedAmountETB: Number(d.expectedAmountETB ?? 0),
    amountPaidETB: Number(d.amountPaidETB ?? 0),
    paymentMethod: d.paymentMethod === 'EBIRR' ? 'EBIRR' : 'TELEBIRR',
    receivingNumber: String(d.receivingNumber || DEFAULT_COIN_SETTINGS.receivingNumber),
    transactionId: String(d.transactionId || ''),
    paymentDateTime: String(d.paymentDateTime || ''),
    screenshotPath: String(d.screenshotPath || ''),
    screenshotUrl: (d.screenshotUrl as string | null) ?? null,
    status: d.status as CoinPurchaseRequest['status'],
    rejectionReason: (d.rejectionReason as string | null) ?? null,
    reviewedByUid: (d.reviewedByUid as string | null) ?? null,
    reviewedByName: (d.reviewedByName as string | null) ?? null,
    reviewedAt: (d.reviewedAt as string | null) ?? null,
    dateKey: String(d.dateKey || ''),
    monthKey: String(d.monthKey || ''),
    decisionHistory: Array.isArray(d.decisionHistory) ? d.decisionHistory : [],
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function fetchMyCoinPurchases(uid: string): Promise<CoinPurchaseRequest[]> {
  try {
    const q = query(collection(db, 'coin_purchases'), where('uid', '==', uid), limit(80));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapCoinPurchase(d.id, d.data() as Record<string, unknown>));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coin_purchases');
  }
}

export async function adminFetchAllCoinPurchases(): Promise<CoinPurchaseRequest[]> {
  try {
    const q = query(collection(db, 'coin_purchases'), limit(300));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => mapCoinPurchase(d.id, d.data() as Record<string, unknown>));
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coin_purchases');
  }
}

export async function submitCoinPurchaseRequest(params: {
  uid: string;
  userName: string;
  coinAmount: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  transactionId: string;
  paymentDateTime: string;
  screenshotFile: File;
  coinSettings: CoinSettings;
}): Promise<CoinPurchaseRequest> {
  if (params.paymentMethod !== 'TELEBIRR' && params.paymentMethod !== 'EBIRR') {
    throw new Error('Only Telebirr and EBIRR are accepted for coin purchases.');
  }

  const coinAmount = Math.floor(Number(params.coinAmount));
  if (!Number.isInteger(coinAmount) || coinAmount < 1 || coinAmount > 100000) {
    throw new Error('Coin amount must be a whole number >= 1.');
  }
  const amountPaidETB = Number(params.amountPaidETB);
  if (!(amountPaidETB > 0)) {
    throw new Error('Amount paid (ETB) must be greater than 0.');
  }

  const wallet = await fetchCoinWallet(params.uid);
  if (!wallet.coinTermsAcceptedAt) {
    throw new Error('Please accept the Coin & Chat Terms (Draft) before buying coins.');
  }

  const normTx = normalizeTxId(params.transactionId);
  if (!normTx || normTx.length < 4 || normTx.length > 64) {
    throw new Error('Please enter a valid payment Transaction ID (4-64 alphanumeric characters).');
  }
  try {
    const existingTx = await getDoc(doc(db, 'coin_used_tx_ids', normTx));
    if (existingTx.exists()) {
      throw new Error(
        `Transaction ID "${normTx}" has already been used. Reusing transaction IDs is blocked.`
      );
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      throw new Error(
        `Transaction ID "${normTx}" has already been used by another account. Reusing transaction IDs is blocked.`
      );
    }
    throw err;
  }

  const { screenshotPath, screenshotUrl } = await uploadCoinPurchaseProof(
    params.uid,
    params.screenshotFile
  );

  const purchaseId = generateId('coinbuy');
  const expectedAmountETB = Number((coinAmount * params.coinSettings.coinPriceETB).toFixed(2));
  const dateKey = getLocalDateStr();
  const monthKey = dateKey.slice(0, 7);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'coin_used_tx_ids', normTx), {
      txId: normTx,
      ownerUid: params.uid,
      proofId: purchaseId,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'coin_purchases', purchaseId), {
      id: purchaseId,
      uid: params.uid,
      userName: params.userName.trim().slice(0, 120) || 'User',
      coinAmount,
      unitPriceETB: params.coinSettings.coinPriceETB,
      expectedAmountETB,
      amountPaidETB,
      paymentMethod: params.paymentMethod,
      receivingNumber: params.coinSettings.receivingNumber,
      transactionId: normTx,
      paymentDateTime: params.paymentDateTime.trim().slice(0, 64),
      screenshotPath,
      screenshotUrl,
      status: 'PENDING',
      rejectionReason: null,
      reviewedByUid: null,
      reviewedByName: null,
      reviewedAt: null,
      dateKey,
      monthKey,
      decisionHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const nowIso = new Date().toISOString();
    return {
      id: purchaseId,
      uid: params.uid,
      userName: params.userName,
      coinAmount,
      unitPriceETB: params.coinSettings.coinPriceETB,
      expectedAmountETB,
      amountPaidETB,
      paymentMethod: params.paymentMethod,
      receivingNumber: params.coinSettings.receivingNumber,
      transactionId: normTx,
      paymentDateTime: params.paymentDateTime,
      screenshotPath,
      screenshotUrl,
      status: 'PENDING',
      dateKey,
      monthKey,
      decisionHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coin_purchases/${purchaseId}`);
  }
}

export async function resubmitCoinPurchaseRequest(params: {
  existingPurchase: CoinPurchaseRequest;
  coinAmount: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  transactionId: string;
  paymentDateTime: string;
  screenshotFile?: File | null;
  coinSettings: CoinSettings;
}): Promise<void> {
  const { existingPurchase } = params;
  if (existingPurchase.status !== 'REJECTED') {
    throw new Error('Only rejected coin purchases can be resubmitted.');
  }

  const normTx = normalizeTxId(params.transactionId);
  if (!normTx || normTx.length < 4 || normTx.length > 64) {
    throw new Error('Please enter a valid payment Transaction ID (4-64 alphanumeric characters).');
  }
  if (normTx !== existingPurchase.transactionId) {
    try {
      const txSnap = await getDoc(doc(db, 'coin_used_tx_ids', normTx));
      if (txSnap.exists()) {
        throw new Error(`Transaction ID "${normTx}" is already registered.`);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
        throw new Error(`Transaction ID "${normTx}" has already been used by another account.`);
      }
      throw err;
    }
  }

  let screenshotPath = existingPurchase.screenshotPath;
  let screenshotUrl = existingPurchase.screenshotUrl ?? null;
  if (params.screenshotFile) {
    const uploaded = await uploadCoinPurchaseProof(existingPurchase.uid, params.screenshotFile);
    screenshotPath = uploaded.screenshotPath;
    screenshotUrl = uploaded.screenshotUrl;
  }

  const coinAmount = Math.floor(Number(params.coinAmount));
  const expectedAmountETB = Number((coinAmount * params.coinSettings.coinPriceETB).toFixed(2));
  const dateKey = getLocalDateStr();
  const monthKey = dateKey.slice(0, 7);

  try {
    const batch = writeBatch(db);
    if (normTx !== existingPurchase.transactionId) {
      batch.set(doc(db, 'coin_used_tx_ids', normTx), {
        txId: normTx,
        ownerUid: existingPurchase.uid,
        proofId: existingPurchase.id,
        createdAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'coin_purchases', existingPurchase.id), {
      coinAmount,
      unitPriceETB: params.coinSettings.coinPriceETB,
      expectedAmountETB,
      amountPaidETB: Number(params.amountPaidETB),
      paymentMethod: params.paymentMethod,
      receivingNumber: params.coinSettings.receivingNumber,
      transactionId: normTx,
      paymentDateTime: params.paymentDateTime.trim().slice(0, 64),
      screenshotPath,
      screenshotUrl,
      status: 'PENDING',
      rejectionReason: null,
      dateKey,
      monthKey,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coin_purchases/${existingPurchase.id}`);
  }
}

export async function adminReviewCoinPurchase(params: {
  purchase: CoinPurchaseRequest;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { purchase, decision, adminUid, adminName } = params;
  if (purchase.status === 'APPROVED') {
    throw new Error('This coin purchase has already been approved and credited.');
  }
  const cleanReason = params.reason?.trim() || '';
  if (decision === 'REJECTED' && !cleanReason) {
    throw new Error('Please enter a rejection reason.');
  }

  const nowIso = new Date().toISOString();
  const decisionEntry = {
    decision,
    decidedByUid: adminUid,
    decidedByName: adminName.trim().slice(0, 120) || 'Super Admin',
    reason: cleanReason || undefined,
    decidedAt: nowIso,
  };
  const nextHistory = [...(purchase.decisionHistory || []), decisionEntry].slice(-30);

  try {
    const purchaseRef = doc(db, 'coin_purchases', purchase.id);
    const walletRef = doc(db, 'coin_wallets', purchase.uid);

    await runTransaction(db, async (tx) => {
      const livePurchaseSnap = await tx.get(purchaseRef);
      if (!livePurchaseSnap.exists()) {
        throw new Error('Coin purchase request not found.');
      }
      const livePurchase = livePurchaseSnap.data() as Record<string, unknown>;
      if (livePurchase.status === 'APPROVED') {
        throw new Error('This coin purchase has already been approved and credited.');
      }

      const walletSnap = decision === 'APPROVED' ? await tx.get(walletRef) : null;

      tx.update(purchaseRef, {
        status: decision,
        rejectionReason: decision === 'REJECTED' ? cleanReason : null,
        reviewedByUid: adminUid,
        reviewedByName: adminName.trim().slice(0, 120) || 'Super Admin',
        reviewedAt: nowIso,
        decisionHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });

      if (decision === 'APPROVED') {
        const existingData = walletSnap && walletSnap.exists()
          ? (walletSnap.data() as Record<string, unknown>)
          : null;
        const oldBalance = Number(existingData?.balance ?? 0);
        const oldPurchased = Number(existingData?.totalPurchased ?? 0);
        const oldSpent = Number(existingData?.totalSpent ?? 0);
        const oldRefunded = Number(existingData?.totalRefunded ?? 0);
        const creditAmount = Number(livePurchase.coinAmount ?? purchase.coinAmount);
        const newBalance = oldBalance + creditAmount;

        tx.set(walletRef, {
          uid: purchase.uid,
          balance: newBalance,
          totalPurchased: oldPurchased + creditAmount,
          totalSpent: oldSpent,
          totalRefunded: oldRefunded,
          lastSpendTxId: (existingData?.lastSpendTxId as string | null) ?? null,
          coinTermsAcceptedAt: (existingData?.coinTermsAcceptedAt as string | null) ?? nowIso,
          coinTermsVersion: (existingData?.coinTermsVersion as string | null) ?? 'v1-draft',
          updatedAt: serverTimestamp(),
        });

        const ledgerId = generateId('cbuy');
        const dateKey = getLocalDateStr();
        tx.set(doc(db, 'coin_ledger', ledgerId), {
          id: ledgerId,
          uid: purchase.uid,
          userName: purchase.userName,
          entryType: 'BUY',
          coinDelta: creditAmount,
          balanceAfter: newBalance,
          etbValue: purchase.amountPaidETB,
          reason: `Coin purchase approved (${purchase.paymentMethod} Tx: ${purchase.transactionId})`,
          chatId: null,
          messageId: null,
          purchaseId: purchase.id,
          dateKey,
          monthKey: dateKey.slice(0, 7),
          createdByUid: adminUid,
          createdAt: serverTimestamp(),
        });
      }
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'COIN_WALLET',
        action: decision === 'APPROVED' ? 'APPROVE_COIN_PURCHASE' : 'REJECT_COIN_PURCHASE',
        targetCollection: 'coin_purchases',
        targetId: purchase.id,
        targetLabel: purchase.userName,
        summary: `${decision} ${purchase.coinAmount} coins (${purchase.amountPaidETB} ETB, Tx: ${purchase.transactionId})`,
        adminUid,
        adminEmail: auth.currentUser.email,
        adminName,
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already been approved')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `coin_purchases/${purchase.id}`);
  }
}

export async function adminAdjustUserCoins(params: {
  targetUid: string;
  targetName: string;
  entryType: 'REFUND' | 'ADMIN_ADJUSTMENT';
  coinDelta: number;
  reason: string;
  adminUid: string;
}): Promise<void> {
  const delta = Math.trunc(Number(params.coinDelta));
  if (!Number.isInteger(delta) || delta === 0) {
    throw new Error('Coin adjustment must be a non-zero whole number.');
  }
  if (!params.reason.trim()) {
    throw new Error('Please provide a reason for the coin wallet change.');
  }

  const walletRef = doc(db, 'coin_wallets', params.targetUid);
  const ledgerId = generateId(params.entryType === 'REFUND' ? 'cref' : 'cadj');
  const dateKey = getLocalDateStr();

  try {
    await runTransaction(db, async (tx) => {
      const walletSnap = await tx.get(walletRef);
      const existingData = walletSnap.exists() ? (walletSnap.data() as Record<string, unknown>) : null;
      const oldBalance = Number(existingData?.balance ?? 0);
      const newBalance = oldBalance + delta;
      if (newBalance < 0) {
        throw new Error(`Adjustment cannot bring balance below 0 (current balance: ${oldBalance}).`);
      }

      const oldPurchased = Number(existingData?.totalPurchased ?? 0);
      const oldSpent = Number(existingData?.totalSpent ?? 0);
      const oldRefunded = Number(existingData?.totalRefunded ?? 0);
      const nextRefunded =
        params.entryType === 'REFUND' && delta > 0 ? oldRefunded + delta : oldRefunded;

      tx.set(walletRef, {
        uid: params.targetUid,
        balance: newBalance,
        totalPurchased: oldPurchased,
        totalSpent: oldSpent,
        totalRefunded: nextRefunded,
        lastSpendTxId: (existingData?.lastSpendTxId as string | null) ?? null,
        coinTermsAcceptedAt: (existingData?.coinTermsAcceptedAt as string | null) ?? null,
        coinTermsVersion: (existingData?.coinTermsVersion as string | null) ?? null,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'coin_ledger', ledgerId), {
        id: ledgerId,
        uid: params.targetUid,
        userName: params.targetName.trim().slice(0, 120) || 'User',
        entryType: params.entryType,
        coinDelta: delta,
        balanceAfter: newBalance,
        etbValue: null,
        reason: params.reason.trim().slice(0, 300),
        chatId: null,
        messageId: null,
        purchaseId: null,
        dateKey,
        monthKey: dateKey.slice(0, 7),
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
      });
    });
    if (auth.currentUser?.email === SUPER_ADMIN_EMAIL) {
      await logAdminAuditAction({
        category: 'COIN_WALLET',
        action: params.entryType === 'REFUND' ? 'REFUND_USER_COINS' : 'ADJUST_USER_COINS',
        targetCollection: 'coin_wallets',
        targetId: params.targetUid,
        targetLabel: params.targetName,
        summary: `${delta > 0 ? `+${delta}` : delta} coins (${params.reason.trim().slice(0, 180)})`,
        adminUid: params.adminUid,
        adminEmail: auth.currentUser.email,
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('cannot bring balance below 0')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `coin_wallets/${params.targetUid}`);
  }
}

// =========================================================================
// 5. PAID P2P CHAT, ATOMIC SEND, BLOCKS, REPORTS & ADMIN READ LOGS
// =========================================================================

function mapP2PChat(id: string, d: Record<string, unknown>): P2PChat {
  return {
    id: String(d.id || id),
    listingId: String(d.listingId || ''),
    listingTitle: String(d.listingTitle || ''),
    listingUnit: (d.listingUnit as P2PChat['listingUnit']) || 'firii',
    approvedPrice: typeof d.approvedPrice === 'number' ? d.approvedPrice : null,
    buyerId: String(d.buyerId || ''),
    buyerName: String(d.buyerName || ''),
    sellerId: String(d.sellerId || ''),
    sellerName: String(d.sellerName || ''),
    participantUids: Array.isArray(d.participantUids) ? d.participantUids.map(String) : [],
    lastMessageText: (d.lastMessageText as string | null) ?? null,
    lastSenderId: (d.lastSenderId as string | null) ?? null,
    lastSenderAt: d.lastSenderAt ? tsToIso(d.lastSenderAt) : null,
    lastSentMsByBuyer: typeof d.lastSentMsByBuyer === 'number' ? d.lastSentMsByBuyer : null,
    lastSentMsBySeller: typeof d.lastSentMsBySeller === 'number' ? d.lastSentMsBySeller : null,
    unreadByBuyer: Number(d.unreadByBuyer ?? 0),
    unreadBySeller: Number(d.unreadBySeller ?? 0),
    linkedOrderId: (d.linkedOrderId as string | null) ?? null,
    hasConfirmedOrder: Boolean(d.hasConfirmedOrder),
    isReported: Boolean(d.isReported),
    reportedByUid: (d.reportedByUid as string | null) ?? null,
    reportedAt: (d.reportedAt as string | null) ?? null,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapChatMessage(id: string, d: Record<string, unknown>): P2PChatMessage {
  return {
    id: String(d.id || id),
    chatId: String(d.chatId || ''),
    senderId: String(d.senderId || ''),
    senderName: String(d.senderName || ''),
    text: String(d.text || ''),
    unicodeCharCount: Number(d.unicodeCharCount ?? 0),
    coinCost: Number(d.coinCost ?? 0),
    isSystem: Boolean(d.isSystem),
    ledgerEntryId: (d.ledgerEntryId as string | null) ?? null,
    createdAtMs: Number(d.createdAtMs ?? 0),
    createdAt: tsToIso(d.createdAt),
  };
}

export async function startOrGetP2PChat(params: {
  listing: P2PListing;
  buyerUid: string;
  buyerName: string;
  hasConfirmedOrder?: boolean;
  linkedOrderId?: string | null;
}): Promise<P2PChat> {
  const { listing, buyerUid, buyerName } = params;
  if (buyerUid === listing.sellerId) {
    throw new Error('You cannot start a buyer chat on your own P2P listing.');
  }
  const chatId = `chat_${listing.id}_${buyerUid}`.slice(0, 128);
  const chatRef = doc(db, 'p2p_chats', chatId);

  try {
    const snap = await getDoc(chatRef);
    if (snap.exists()) {
      return mapP2PChat(snap.id, snap.data() as Record<string, unknown>);
    }

    await setDoc(chatRef, {
      id: chatId,
      listingId: listing.id,
      listingTitle: listing.title.slice(0, 140),
      listingUnit: listing.unit,
      approvedPrice: listing.approvedPrice ?? null,
      buyerId: buyerUid,
      buyerName: buyerName.trim().slice(0, 120) || 'Buyer',
      sellerId: listing.sellerId,
      sellerName: listing.sellerName.trim().slice(0, 120) || 'Seller',
      participantUids: [buyerUid, listing.sellerId],
      lastMessageText: null,
      lastSenderId: null,
      lastSenderAt: null,
      lastSentMsByBuyer: null,
      lastSentMsBySeller: null,
      unreadByBuyer: 0,
      unreadBySeller: 0,
      linkedOrderId: params.linkedOrderId ?? null,
      hasConfirmedOrder: Boolean(params.hasConfirmedOrder),
      isReported: false,
      reportedByUid: null,
      reportedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(chatRef);
    return mapP2PChat(createdSnap.id, createdSnap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2p_chats/${chatId}`);
  }
}

export async function startOrGetSellerCoinChat(params: {
  referenceId: string; // productId (e.g. bas-001, jh-001) or sellerId
  title: string;
  unit: 'firii' | 'kg' | 'piece';
  approvedPrice: number | null;
  sellerId: string;
  sellerName: string;
  buyerUid: string;
  buyerName: string;
}): Promise<P2PChat> {
  if (params.buyerUid === params.sellerId) {
    throw new Error('You cannot start a buyer chat with your own seller account.');
  }
  const chatId = `chat_${params.referenceId}_${params.sellerId}_${params.buyerUid}`.slice(0, 128);
  const chatRef = doc(db, 'p2p_chats', chatId);

  try {
    const snap = await getDoc(chatRef);
    if (snap.exists()) {
      return mapP2PChat(snap.id, snap.data() as Record<string, unknown>);
    }

    await setDoc(chatRef, {
      id: chatId,
      listingId: params.referenceId,
      listingTitle: params.title.trim().slice(0, 140) || 'Hararghe Khat Inquiry',
      listingUnit: params.unit,
      approvedPrice: params.approvedPrice ?? null,
      buyerId: params.buyerUid,
      buyerName: params.buyerName.trim().slice(0, 120) || 'Buyer',
      sellerId: params.sellerId,
      sellerName: params.sellerName.trim().slice(0, 120) || 'Seller',
      participantUids: [params.buyerUid, params.sellerId],
      lastMessageText: null,
      lastSenderId: null,
      lastSenderAt: null,
      lastSentMsByBuyer: null,
      lastSentMsBySeller: null,
      unreadByBuyer: 0,
      unreadBySeller: 0,
      linkedOrderId: null,
      hasConfirmedOrder: false,
      isReported: false,
      reportedByUid: null,
      reportedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(chatRef);
    return mapP2PChat(createdSnap.id, createdSnap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2p_chats/${chatId}`);
  }
}

export function subscribeMyP2PChats(
  uid: string,
  onChange: (chats: P2PChat[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'p2p_chats'),
    where('participantUids', 'array-contains', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapP2PChat(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onChange(list);
    },
    (err) => {
      console.warn('subscribeMyP2PChats error:', err.message);
    }
  );
}

export function subscribeChatMessages(
  chatId: string,
  onChange: (messages: P2PChatMessage[]) => void
): Unsubscribe {
  const q = query(collection(db, 'p2p_chats', chatId, 'messages'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapChatMessage(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onChange(list);
    },
    (err) => {
      console.warn('subscribeChatMessages error:', err.message);
    }
  );
}

export async function markChatAsRead(chat: P2PChat, viewerUid: string): Promise<void> {
  const isBuyer = chat.buyerId === viewerUid;
  const isSeller = chat.sellerId === viewerUid;
  if (!isBuyer && !isSeller) return;
  if (isBuyer && chat.unreadByBuyer === 0) return;
  if (isSeller && chat.unreadBySeller === 0) return;

  try {
    await updateDoc(doc(db, 'p2p_chats', chat.id), {
      ...(isBuyer ? { unreadByBuyer: 0 } : { unreadBySeller: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal unread clear
  }
}

export async function linkOrderToP2PChat(params: {
  chat: P2PChat;
  orderId: string;
  orderCode: string;
  hasConfirmedOrder: boolean;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const { chat, orderId, orderCode, hasConfirmedOrder, actorUid, actorName } = params;
  const msgId = generateId('sys');
  const nowMs = Date.now();
  const sysText = hasConfirmedOrder
    ? `Escrow order ${orderCode} confirmed on-platform. Direct contact details are now unlocked.`
    : `Escrow order ${orderCode} created on-platform (awaiting Admin payment verification).`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'p2p_chats', chat.id, 'messages', msgId), {
      id: msgId,
      chatId: chat.id,
      senderId: actorUid,
      senderName: actorName.trim().slice(0, 120) || 'System',
      text: sysText,
      unicodeCharCount: countUnicodeChars(sysText),
      coinCost: 0,
      isSystem: true,
      ledgerEntryId: null,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'p2p_chats', chat.id), {
      linkedOrderId: orderId,
      hasConfirmedOrder: chat.hasConfirmedOrder || hasConfirmedOrder,
      lastMessageText: sysText.slice(0, 200),
      lastSenderId: actorUid,
      lastSenderAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2p_chats/${chat.id}`);
  }
}

/**
 * Atomically deducts coins from wallet, appends SPEND ledger entry,
 * saves the message, and updates chat preview & unread count in one Firestore writeBatch.
 */
export async function sendPaidP2PChatMessage(params: {
  chat: P2PChat;
  senderId: string;
  senderName: string;
  rawText: string;
  coinSettings: CoinSettings;
  hasConfirmedOrder: boolean;
  lang: LanguageCode;
}): Promise<void> {
  const { chat, senderId, senderName, coinSettings, hasConfirmedOrder, lang } = params;
  const text = params.rawText.trim();
  if (!text) {
    throw new Error('Message cannot be empty.');
  }

  const { charCount, coinCost } = calculateMessageCoinCost(text, coinSettings.charsPerCoin);
  if (charCount > coinSettings.maxMessageChars) {
    throw new Error(
      `Message exceeds max limit of ${coinSettings.maxMessageChars} characters (${charCount}).`
    );
  }

  // 1. Anti-bypass check BEFORE touching coins or sending
  if (!hasConfirmedOrder && !chat.hasConfirmedOrder) {
    const bypass = detectContactBypassAttempt(text, lang);
    if (bypass.blocked && bypass.reason) {
      throw new Error(bypass.reason);
    }
  }

  // 2. Rate-limit spam cooldown check
  const nowMs = Date.now();
  const isBuyerSender = chat.buyerId === senderId;
  const lastSentMs = isBuyerSender ? (chat.lastSentMsByBuyer ?? 0) : (chat.lastSentMsBySeller ?? 0);
  const cooldownMs = Math.max(1, coinSettings.sendCooldownSeconds) * 1000;
  if (lastSentMs > 0 && nowMs - lastSentMs < cooldownMs) {
    const waitSec = Math.ceil((cooldownMs - (nowMs - lastSentMs)) / 1000);
    throw new Error(
      lang === 'om'
        ? `Maaloo sekondii ${waitSec} eegi osoo ergaa biroo hin ergin.`
        : lang === 'am'
        ? `እባክዎ ሌላ መልዕክት ከመላክዎ በፊት ${waitSec} ሰከንድ ይጠብቁ።`
        : `Please wait ${waitSec}s before sending another message.`
    );
  }

  // 3 & 4. Block check + Atomic coin deduction + ledger + message in ONE Firestore transaction
  const otherUid = isBuyerSender ? chat.sellerId : chat.buyerId;
  const walletRef = doc(db, 'coin_wallets', senderId);
  const chatRef = doc(db, 'p2p_chats', chat.id);
  const blockedMeRef = doc(db, 'p2p_user_blocks', `${otherUid}_${senderId}`);
  const iBlockedRef = doc(db, 'p2p_user_blocks', `${senderId}_${otherUid}`);

  const messageId = generateId('msg');
  const ledgerId = `led_${messageId}`.slice(0, 128);
  const dateKey = getLocalDateStr();
  const monthKey = dateKey.slice(0, 7);

  try {
    await runTransaction(db, async (tx) => {
      const [blockedMeSnap, iBlockedSnap, walletSnap, liveChatSnap] = await Promise.all([
        tx.get(blockedMeRef),
        tx.get(iBlockedRef),
        tx.get(walletRef),
        tx.get(chatRef),
      ]);

      if (blockedMeSnap.exists()) {
        throw new Error('You cannot send messages because the other user blocked this conversation.');
      }
      if (iBlockedSnap.exists()) {
        throw new Error('Unblock this user first before sending a message.');
      }
      if (!walletSnap.exists()) {
        throw new Error('ZERO_COINS_BUY_REQUIRED');
      }

      const walletData = walletSnap.data() as Record<string, unknown>;
      const currentBalance = Number(walletData.balance ?? 0);
      const currentSpent = Number(walletData.totalSpent ?? 0);
      if (currentBalance < coinCost) {
        throw new Error(`INSUFFICIENT_COINS:${coinCost}:${currentBalance}`);
      }

      const liveChatData = liveChatSnap.exists()
        ? (liveChatSnap.data() as Record<string, unknown>)
        : {};
      const liveUnreadBuyer = Number(liveChatData.unreadByBuyer ?? chat.unreadByBuyer ?? 0);
      const liveUnreadSeller = Number(liveChatData.unreadBySeller ?? chat.unreadBySeller ?? 0);
      const newBalance = currentBalance - coinCost;

      // 1) Append-only SPEND ledger entry
      tx.set(doc(db, 'coin_ledger', ledgerId), {
        id: ledgerId,
        uid: senderId,
        userName: senderName.trim().slice(0, 120) || 'User',
        entryType: 'SPEND',
        coinDelta: -coinCost,
        balanceAfter: newBalance,
        etbValue: Number((coinCost * coinSettings.coinPriceETB).toFixed(2)),
        reason: `Paid P2P chat (${chat.listingTitle}) · ${charCount} chars`,
        chatId: chat.id,
        messageId,
        purchaseId: null,
        dateKey,
        monthKey,
        createdByUid: senderId,
        createdAt: serverTimestamp(),
      });

      // 2) Atomic wallet deduction linked to ledgerId & messageId
      tx.update(walletRef, {
        balance: newBalance,
        totalSpent: currentSpent + coinCost,
        lastSpendTxId: ledgerId,
        updatedAt: serverTimestamp(),
      });

      // 3) Chat message document
      tx.set(doc(db, 'p2p_chats', chat.id, 'messages', messageId), {
        id: messageId,
        chatId: chat.id,
        senderId,
        senderName: senderName.trim().slice(0, 120) || 'User',
        text,
        unicodeCharCount: charCount,
        coinCost,
        isSystem: false,
        ledgerEntryId: ledgerId,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      // 4) Chat summary, timestamps & unread counter
      tx.update(chatRef, {
        lastMessageText: text.slice(0, 180),
        lastSenderId: senderId,
        lastSenderAt: serverTimestamp(),
        ...(isBuyerSender
          ? {
              lastSentMsByBuyer: nowMs,
              unreadBySeller: liveUnreadSeller + 1,
            }
          : {
              lastSentMsBySeller: nowMs,
              unreadByBuyer: liveUnreadBuyer + 1,
            }),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'ZERO_COINS_BUY_REQUIRED' ||
        err.message.startsWith('INSUFFICIENT_COINS:') ||
        err.message.includes('blocked') ||
        err.message.includes('Unblock'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `p2p_chats/${chat.id}/messages/${messageId}`);
  }
}

// =========================================================================
// 6. USER BLOCKING, CHAT REPORTING & LOGGED ADMIN READS
// =========================================================================

export async function fetchMyUserBlocks(uid: string): Promise<P2PUserBlock[]> {
  try {
    const q = query(collection(db, 'p2p_user_blocks'), where('blockerUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        blockerUid: String(data.blockerUid || ''),
        blockedUid: String(data.blockedUid || ''),
        blockedName: (data.blockedName as string | null) ?? null,
        reason: (data.reason as string | null) ?? null,
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch {
    return [];
  }
}

export async function blockP2PUser(params: {
  blockerUid: string;
  blockedUid: string;
  blockedName: string;
  reason?: string;
}): Promise<void> {
  const blockId = `${params.blockerUid}_${params.blockedUid}`.slice(0, 128);
  try {
    await setDoc(doc(db, 'p2p_user_blocks', blockId), {
      id: blockId,
      blockerUid: params.blockerUid,
      blockedUid: params.blockedUid,
      blockedName: params.blockedName.trim().slice(0, 120) || 'User',
      reason: params.reason?.trim().slice(0, 300) || null,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2p_user_blocks/${blockId}`);
  }
}

export async function unblockP2PUser(blockerUid: string, blockedUid: string): Promise<void> {
  const blockId = `${blockerUid}_${blockedUid}`.slice(0, 128);
  try {
    await deleteDoc(doc(db, 'p2p_user_blocks', blockId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `p2p_user_blocks/${blockId}`);
  }
}

export async function reportP2PChat(params: {
  chat: P2PChat;
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedUserName: string;
  reason: string;
}): Promise<void> {
  if (!params.reason.trim()) {
    throw new Error('Please enter a reason for reporting this chat.');
  }
  const reportId = generateId('creport');
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'p2p_chats', params.chat.id), {
      isReported: true,
      reportedByUid: params.reporterId,
      reportedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'p2p_chat_reports', reportId), {
      id: reportId,
      chatId: params.chat.id,
      listingId: params.chat.listingId,
      listingTitle: params.chat.listingTitle,
      reporterId: params.reporterId,
      reporterName: params.reporterName.trim().slice(0, 120) || 'User',
      reportedUserId: params.reportedUserId,
      reportedUserName: params.reportedUserName.trim().slice(0, 120) || 'User',
      reason: params.reason.trim().slice(0, 500),
      status: 'OPEN',
      adminNote: null,
      resolvedByUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `p2p_chat_reports/${reportId}`);
  }
}

/**
 * Admin-only: strictly queries ONLY reported chats (isReported == true).
 */
export async function adminFetchReportedP2PChats(): Promise<P2PChat[]> {
  try {
    const q = query(
      collection(db, 'p2p_chats'),
      where('isReported', '==', true),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapP2PChat(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'p2p_chats (reported only)');
  }
}

export async function adminFetchAllChatReports(): Promise<P2PChatReport[]> {
  try {
    const q = query(collection(db, 'p2p_chat_reports'), limit(200));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        chatId: String(data.chatId || ''),
        listingId: (data.listingId as string | null) ?? null,
        listingTitle: (data.listingTitle as string | null) ?? null,
        reporterId: String(data.reporterId || ''),
        reporterName: String(data.reporterName || ''),
        reportedUserId: String(data.reportedUserId || ''),
        reportedUserName: String(data.reportedUserName || ''),
        reason: String(data.reason || ''),
        status: (data.status as P2PChatReport['status']) || 'OPEN',
        adminNote: (data.adminNote as string | null) ?? null,
        resolvedByUid: (data.resolvedByUid as string | null) ?? null,
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'p2p_chat_reports');
  }
}

export async function adminFetchChatReadAuditLogs(): Promise<ChatAdminReadLog[]> {
  try {
    const q = query(collection(db, 'chat_admin_read_logs'), limit(200));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id || d.id),
        chatId: String(data.chatId || ''),
        reportId: (data.reportId as string | null) ?? null,
        adminUid: String(data.adminUid || ''),
        adminEmail: (data.adminEmail as string | null) ?? null,
        adminName: (data.adminName as string | null) ?? null,
        reason: (data.reason as string | null) ?? null,
        readAt: tsToIso(data.readAt),
      };
    });
    return list.sort((a, b) => new Date(b.readAt).getTime() - new Date(a.readAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'chat_admin_read_logs');
  }
}

/**
 * Logs an immutable audit entry in /chat_admin_read_logs BEFORE returning messages
 * of a strictly reported chat (`isReported === true`).
 */
export async function adminOpenReportedChatWithAudit(params: {
  chat: P2PChat;
  reportId?: string | null;
  adminUid: string;
  adminEmail: string;
  adminName: string;
  reason?: string;
}): Promise<P2PChatMessage[]> {
  if (!params.chat.isReported) {
    throw new Error('Private chats cannot be read by Admin unless reported by a participant.');
  }

  const logId = generateId('cread');
  try {
    await setDoc(doc(db, 'chat_admin_read_logs', logId), {
      id: logId,
      chatId: params.chat.id,
      reportId: params.reportId ?? null,
      adminUid: params.adminUid,
      adminEmail: params.adminEmail.trim().slice(0, 160),
      adminName: params.adminName.trim().slice(0, 120) || 'Super Admin',
      reason: params.reason?.trim().slice(0, 300) || 'Reviewing reported P2P chat',
      readAt: serverTimestamp(),
    });

    const msgSnap = await getDocs(
      query(collection(db, 'p2p_chats', params.chat.id, 'messages'), limit(200))
    );
    const list = msgSnap.docs.map((d) => mapChatMessage(d.id, d.data() as Record<string, unknown>));
    return list.sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `p2p_chats/${params.chat.id}/messages`);
  }
}

export async function adminResolveChatReport(params: {
  reportId: string;
  status: 'RESOLVED' | 'DISMISSED';
  adminNote: string;
  adminUid: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'p2p_chat_reports', params.reportId), {
      status: params.status,
      adminNote: params.adminNote.trim().slice(0, 400) || null,
      resolvedByUid: params.adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `p2p_chat_reports/${params.reportId}`);
  }
}

// =========================================================================
// 7. COINS & PAID CHAT FINANCIAL REPORT SUMMARY
// =========================================================================

export function computeCoinFinanceSummary(params: {
  coinSettings: CoinSettings;
  coinPurchases: CoinPurchaseRequest[];
  coinLedger: CoinLedgerEntry[];
  coinWallets: CoinWallet[];
  periodMode: ReportPeriodMode;
  selectedDate: string;
  selectedMonth: string;
}): CoinFinanceReportSummary {
  const {
    coinSettings,
    coinPurchases,
    coinLedger,
    coinWallets,
    periodMode,
    selectedDate,
    selectedMonth,
  } = params;

  const approvedPurchases = coinPurchases.filter((p) => p.status === 'APPROVED');

  const periodApproved = approvedPurchases.filter((p) =>
    matchesReportPeriod(
      (p.reviewedAt || p.dateKey || p.createdAt).slice(0, 10),
      periodMode,
      selectedDate,
      selectedMonth
    )
  );

  const coinsSoldCount = periodApproved.reduce((s, p) => s + Number(p.coinAmount || 0), 0);
  const coinsSoldETB = periodApproved.reduce((s, p) => s + Number(p.amountPaidETB || 0), 0);

  const spendEntries = coinLedger.filter((l) => l.entryType === 'SPEND');
  const periodSpends = spendEntries.filter((l) =>
    matchesReportPeriod(l.dateKey || l.createdAt, periodMode, selectedDate, selectedMonth)
  );
  const coinsSpentCount = periodSpends.reduce((s, l) => s + Math.abs(Number(l.coinDelta || 0)), 0);
  const coinsSpentETB = Number((coinsSpentCount * coinSettings.coinPriceETB).toFixed(2));
  const paidMessagesCount = periodSpends.length;

  const outstandingCoinsCount = coinWallets.reduce((s, w) => s + Math.max(0, Number(w.balance || 0)), 0);
  const outstandingCoinsETB = Number((outstandingCoinsCount * coinSettings.coinPriceETB).toFixed(2));

  // Daily breakdown (within period)
  const dailyMap = new Map<string, { dateKey: string; etb: number; coinsSold: number; messagesSent: number }>();
  for (const p of periodApproved) {
    const dk = (p.reviewedAt || p.dateKey || p.createdAt).slice(0, 10);
    const cur = dailyMap.get(dk) || { dateKey: dk, etb: 0, coinsSold: 0, messagesSent: 0 };
    cur.etb += Number(p.amountPaidETB || 0);
    cur.coinsSold += Number(p.coinAmount || 0);
    dailyMap.set(dk, cur);
  }
  for (const l of periodSpends) {
    const dk = (l.dateKey || l.createdAt).slice(0, 10);
    const cur = dailyMap.get(dk) || { dateKey: dk, etb: 0, coinsSold: 0, messagesSent: 0 };
    cur.messagesSent += 1;
    dailyMap.set(dk, cur);
  }
  const dailyIncomeRows = Array.from(dailyMap.values()).sort((a, b) =>
    b.dateKey.localeCompare(a.dateKey)
  );

  // Monthly breakdown (within period)
  const monthlyMap = new Map<string, { monthKey: string; etb: number; coinsSold: number; messagesSent: number }>();
  for (const p of periodApproved) {
    const mk = (p.reviewedAt || p.monthKey || p.createdAt).slice(0, 7);
    const cur = monthlyMap.get(mk) || { monthKey: mk, etb: 0, coinsSold: 0, messagesSent: 0 };
    cur.etb += Number(p.amountPaidETB || 0);
    cur.coinsSold += Number(p.coinAmount || 0);
    monthlyMap.set(mk, cur);
  }
  for (const l of periodSpends) {
    const mk = (l.monthKey || l.dateKey || l.createdAt).slice(0, 7);
    const cur = monthlyMap.get(mk) || { monthKey: mk, etb: 0, coinsSold: 0, messagesSent: 0 };
    cur.messagesSent += 1;
    monthlyMap.set(mk, cur);
  }
  const monthlyIncomeRows = Array.from(monthlyMap.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  return {
    coinsSoldCount,
    coinsSoldETB,
    coinsSpentCount,
    coinsSpentETB,
    outstandingCoinsCount,
    outstandingCoinsETB,
    paidMessagesCount,
    dailyIncomeRows,
    monthlyIncomeRows,
  };
}

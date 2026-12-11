import { LanguageCode } from '../types';

const RATE_PREFIX = 'jh_rate_v1_';
const memoryBuckets = new Map<string, number[]>();

function readTimestamps(key: string): number[] {
  const fullKey = `${RATE_PREFIX}${key}`;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((n) => typeof n === 'number' && Number.isFinite(n));
        }
      }
    } catch {
      // Fallback to in-memory bucket
    }
  }
  return memoryBuckets.get(fullKey) || [];
}

function writeTimestamps(key: string, timestamps: number[]): void {
  const fullKey = `${RATE_PREFIX}${key}`;
  memoryBuckets.set(fullKey, timestamps);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(fullKey, JSON.stringify(timestamps));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

export interface RateCheckResult {
  allowed: boolean;
  waitSeconds: number;
  remainingAttempts: number;
}

export function checkSlidingRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  minCooldownMs = 0,
  nowMs: number = Date.now()
): RateCheckResult {
  const active = readTimestamps(key).filter((ts) => nowMs - ts < windowMs);
  if (minCooldownMs > 0 && active.length > 0) {
    const lastTs = active[active.length - 1];
    const diff = nowMs - lastTs;
    if (diff < minCooldownMs) {
      return {
        allowed: false,
        waitSeconds: Math.max(1, Math.ceil((minCooldownMs - diff) / 1000)),
        remainingAttempts: Math.max(0, maxAttempts - active.length),
      };
    }
  }

  if (active.length >= maxAttempts) {
    const oldest = active[0];
    const waitMs = Math.max(1000, windowMs - (nowMs - oldest));
    return {
      allowed: false,
      waitSeconds: Math.ceil(waitMs / 1000),
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    waitSeconds: 0,
    remainingAttempts: maxAttempts - active.length,
  };
}

export function recordSlidingRateAttempt(
  key: string,
  windowMs: number,
  nowMs: number = Date.now()
): void {
  const active = readTimestamps(key).filter((ts) => nowMs - ts < windowMs);
  active.push(nowMs);
  writeTimestamps(key, active);
}

export function resetSlidingRateLimit(key: string): void {
  const fullKey = `${RATE_PREFIX}${key}`;
  memoryBuckets.delete(fullKey);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // Ignore
    }
  }
}

export function assertOtpSendAllowed(phoneKey: string, lang: LanguageCode): void {
  const normalized = phoneKey.replace(/\s+/g, '').slice(-10) || 'default';
  const check = checkSlidingRateLimit(`otp_send_${normalized}`, 5, 15 * 60 * 1000, 45 * 1000);
  if (!check.allowed) {
    throw new Error(
      lang === 'om'
        ? `Yaa'ii ergaa SMS baay'ateera. Maaloo sekondii ${check.waitSeconds} eegi.`
        : lang === 'am'
        ? `የSMS ጥያቄ በዝቷል። እባክዎ ${check.waitSeconds} ሰከንድ ይጠብቁ።`
        : `Too many SMS verification requests. Please wait ${check.waitSeconds}s before retrying.`
    );
  }
  recordSlidingRateAttempt(`otp_send_${normalized}`, 15 * 60 * 1000);
}

export function assertSignInAllowed(
  method: 'google' | 'otp_confirm' | 'email_login' | 'email_signup' | 'password_reset' | 'email_verify' | 'link_method',
  lang: LanguageCode
): void {
  const maxAttempts = method === 'password_reset' || method === 'email_verify' ? 4 : 10;
  const windowMs = method === 'password_reset' || method === 'email_verify' ? 15 * 60 * 1000 : 5 * 60 * 1000;
  const cooldownMs = method === 'password_reset' || method === 'email_verify' ? 30 * 1000 : 1500;
  const check = checkSlidingRateLimit(`auth_${method}`, maxAttempts, windowMs, cooldownMs);
  if (!check.allowed) {
    throw new Error(
      lang === 'om'
        ? `Yaaliin yeroo gabaabaatti baay'ateera. Maaloo sekondii ${check.waitSeconds} eegi (rate-limited).`
        : lang === 'am'
        ? `በአጭር ጊዜ ውስጥ ብዙ ሙከራ ተደርጓል። እባክዎ ${check.waitSeconds} ሰከንድ ይጠብቁ (rate-limited)።`
        : `Too many attempts in a short time. Please wait ${check.waitSeconds}s before trying again (rate-limited).`
    );
  }
  recordSlidingRateAttempt(`auth_${method}`, windowMs);
}

export function assertUploadAllowed(uid: string, category: string, lang: LanguageCode): void {
  const check = checkSlidingRateLimit(`upload_${uid}_${category}`, 12, 5 * 60 * 1000, 1500);
  if (!check.allowed) {
    throw new Error(
      lang === 'om'
        ? `Suuraa olkaa'uun ariitiin baay'ateera. Sekondii ${check.waitSeconds} eegi.`
        : lang === 'am'
        ? `ብዙ ፋይሎች በተከታታይ ተልከዋል። እባክዎ ${check.waitSeconds} ሰከንድ ይጠብቁ።`
        : `Upload rate limit reached. Please wait ${check.waitSeconds}s before uploading again.`
    );
  }
  recordSlidingRateAttempt(`upload_${uid}_${category}`, 5 * 60 * 1000);
}

export function validateEthiopianPhoneInput(
  raw: string,
  lang: LanguageCode
): { valid: boolean; normalized: string; error?: string } {
  const cleaned = raw.replace(/[\s\-()]+/g, '').trim();
  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      error:
        lang === 'om'
          ? 'Lakkoofsi bilbilaa dirqama guutamuu qaba.'
          : lang === 'am'
          ? 'የስልክ ቁጥር ማስገባት ግዴታ ነው።'
          : 'Phone number is required.',
    };
  }
  if (/^0[79]\d{8}$/.test(cleaned)) {
    return { valid: true, normalized: `+251${cleaned.slice(1)}` };
  }
  if (/^251[79]\d{8}$/.test(cleaned)) {
    return { valid: true, normalized: `+${cleaned}` };
  }
  if (/^\+251[79]\d{8}$/.test(cleaned)) {
    return { valid: true, normalized: cleaned };
  }
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return { valid: true, normalized: cleaned };
  }
  return {
    valid: false,
    normalized: cleaned,
    error:
      lang === 'om'
        ? 'Lakkoofsa bilbilaa sirrii galchi (fakkeenyaaf 0944615768 ykn +251944615768).'
        : lang === 'am'
        ? 'ትክክለኛ የኢትዮጵያ ስልክ ቁጥር ያስገቡ (ለምሳሌ 0944615768 ወይም +251944615768)።'
        : 'Enter a valid Ethiopian phone number (e.g. 0944615768 or +251944615768).',
  };
}

export function validateEmailInput(
  raw: string,
  lang: LanguageCode
): { valid: boolean; normalized: string; error?: string } {
  const normalized = raw.trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        lang === 'om'
          ? 'Teessoo imeelii sirrii ta’e galchi (fkn: maqaa@gmail.com).'
          : lang === 'am'
          ? 'ትክክለኛ የኢሜይል አድራሻ ያስገቡ (ለምሳሌ name@gmail.com)።'
          : 'Please enter a valid email address (e.g. name@gmail.com).',
    };
  }
  return { valid: true, normalized };
}

export function validatePositiveNumberField(
  value: string | number,
  minValue: number,
  fieldLabel: string,
  lang: LanguageCode
): { valid: boolean; numericValue: number; error?: string } {
  const num = Number(value);
  if (!Number.isFinite(num) || num < minValue) {
    return {
      valid: false,
      numericValue: 0,
      error:
        lang === 'om'
          ? `${fieldLabel} yoo xiqqaate ${minValue} ta'uu qaba.`
          : lang === 'am'
          ? `${fieldLabel} ቢያንስ ${minValue} መሆን አለበት።`
          : `${fieldLabel} must be at least ${minValue}.`,
    };
  }
  return { valid: true, numericValue: num };
}

export function maskPhoneForLocalCache(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `***${digits.slice(-4)}`;
}

/**
 * Computes a deterministic, privacy-safe SHA-256 Firestore doc ID for
 * /unique_identities/{id} so raw PII (email/phone) is never stored publicly.
 */
export async function hashIdentityKey(
  kind: 'email' | 'phone',
  rawNormalizedValue: string
): Promise<string> {
  const clean =
    kind === 'email'
      ? rawNormalizedValue.trim().toLowerCase()
      : rawNormalizedValue.replace(/[\s\-()]+/g, '').trim();
  const payload = `${kind}:${clean}`;

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32);
    return `${kind === 'email' ? 'em' : 'ph'}_${hex}`;
  }

  // Deterministic fallback hash for environments without subtle crypto
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${kind === 'email' ? 'em' : 'ph'}_${part1}${part2}`;
}

export interface TranslatedAuthError {
  code: string;
  message: string;
  suggestedAction: 'google' | 'email' | 'phone' | 'reset' | 'link' | 'whatsapp';
}

export function extractFirebaseAuthCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/\((auth\/[a-zA-Z0-9-]+)\)/);
  if (match?.[1]) return match[1];
  if (msg.toLowerCase().includes('rate-limited') || msg.toLowerCase().includes('too many')) {
    return 'auth/rate-limited-local';
  }
  if (msg.toLowerCase().includes('duplicate-identity') || msg.toLowerCase().includes('already exists for another')) {
    return 'auth/duplicate-identity';
  }
  return 'auth/unknown';
}

export function translateFirebaseAuthError(
  err: unknown,
  lang: LanguageCode,
  contextMethod: 'email' | 'google' | 'phone' = 'email'
): TranslatedAuthError {
  const code = extractFirebaseAuthCode(err);
  const fallbackOther =
    contextMethod === 'phone'
      ? lang === 'om'
        ? 'Imeelii + Jecha Darbii ykn Google fayyadami.'
        : lang === 'am'
        ? 'በኢሜይል + የይለፍ ቃል ወይም በGoogle ይሞክሩ።'
        : 'Try Email + Password or Google Sign-In instead.'
      : contextMethod === 'google'
      ? lang === 'om'
        ? 'Imeelii + Jecha Darbii ykn Bilbila (OTP) fayyadami.'
        : lang === 'am'
        ? 'በኢሜይል + የይለፍ ቃል ወይም በስልክ (OTP) ይሞክሩ።'
        : 'Try Email + Password or Phone OTP instead.'
      : lang === 'om'
      ? 'Google Sign-In ykn Bilbila (OTP) fayyadami.'
      : lang === 'am'
      ? 'በGoogle ወይም በስልክ (OTP) መግባት ይችላሉ።'
      : 'Try Google Sign-In or Phone OTP instead.';

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        code,
        suggestedAction: 'email',
        message:
          lang === 'om'
            ? `Imeeliin kun duraan galmaa'eera. Akkaawuntii haaraa hin uumin — Imeelii + Jecha Darbii, "Jecha Darbii Dagadhe", ykn Google Sign-In fayyadamii seeni.`
            : lang === 'am'
            ? `ይህ ኢሜይል አስቀድሞ ተመዝግቧል። አዲስ መለያ ከመፍጠር ይልቅ በኢሜይል + የይለፍ ቃል፣ "የይለፍ ቃል ረሳሁ" ወይም በGoogle ይግቡ።`
            : `This email already has an account. Sign in with your password, use "Forgot password", or continue with Google instead of creating a duplicate.`,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        suggestedAction: 'link',
        message:
          lang === 'om'
            ? `Imeeliin kun karaa biraatiin (fkn Imeelii + Jecha Darbii) duraan galmaa'eera. Akkaawuntii walfakkaatu walitti hidhuuf karaa duraatiin seeni.`
            : lang === 'am'
            ? `ይህ ኢሜይል በሌላ የመግቢያ ዘዴ አስቀድሞ ተመዝግቧል። ዘዴዎቹን ወደ አንድ መለያ ለማጣመር በቀድሞው ዘዴ ይግቡ።`
            : `An account already exists with this email using a different sign-in method. Sign in with that method below and we will link them to the same account.`,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        suggestedAction: 'reset',
        message:
          lang === 'om'
            ? `Imeeliin ykn jechi darbii sirrii miti. "Jecha Darbii Dagadhe" cuqaasi ykn ${fallbackOther}`
            : lang === 'am'
            ? `ኢሜይሉ ወይም የይለፍ ቃሉ ትክክል አይደለም። "የይለፍ ቃል ረሳሁ" ይጫኑ ወይም ${fallbackOther}`
            : `Incorrect email or password. Use "Forgot password" to reset it, or ${fallbackOther}`,
      };
    case 'auth/weak-password':
      return {
        code,
        suggestedAction: 'email',
        message:
          lang === 'om'
            ? 'Jechi darbii yoo xiqqaate qubee fi lakkoofsa 6 qabaachuu qaba.'
            : lang === 'am'
            ? 'የይለፍ ቃል ቢያንስ 6 ፊደላት/ቁጥሮች መሆን አለበት።'
            : 'Password must be at least 6 characters long.',
      };
    case 'auth/too-many-requests':
    case 'auth/rate-limited-local':
      return {
        code,
        suggestedAction: contextMethod === 'phone' ? 'email' : 'phone',
        message:
          lang === 'om'
            ? `Yaaliin yeroo gabaabaatti baay'ateera. Daqiiqaa muraasa eegi ykn ${fallbackOther}`
            : lang === 'am'
            ? `ብዙ ሙከራ ተደርጓል። ትንሽ ይጠብቁ ወይም ${fallbackOther}`
            : `Too many requests right now. Wait a moment or ${fallbackOther}`,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        suggestedAction: contextMethod === 'google' ? 'email' : 'google',
        message:
          lang === 'om'
            ? `Tajaajilli kun Firebase Console keessatti ammaaf hin banamne. ${fallbackOther} Ykn gargaarsa WhatsApp (+251706615768) gaafadhu.`
            : lang === 'am'
            ? `ይህ የመግቢያ ዘዴ በFirebase Console ገና አልበራም። ${fallbackOther} ወይም በWhatsApp (+251706615768) እርዳታ ይጠይቁ።`
            : `This sign-in provider is not enabled in Firebase Console yet. ${fallbackOther}`,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/popup-blocked':
      return {
        code,
        suggestedAction: 'email',
        message:
          lang === 'om'
            ? `Foddaan Google cufameera ykn dhorkameera. ${fallbackOther}`
            : lang === 'am'
            ? `የGoogle መግቢያ መስኮቱ ተዘግቷል ወይም ታግዷል። ${fallbackOther}`
            : `Google sign-in popup was closed or blocked. ${fallbackOther}`,
      };
    case 'auth/quota-exceeded':
    case 'auth/captcha-check-failed':
    case 'auth/invalid-phone-number':
      return {
        code,
        suggestedAction: 'email',
        message:
          lang === 'om'
            ? `Ergaan SMS / reCAPTCHA hin milkoofne. ${fallbackOther}`
            : lang === 'am'
            ? `የSMS ወይም የreCAPTCHA ማረጋገጫ አልተሳካም። ${fallbackOther}`
            : `SMS verification could not be sent. ${fallbackOther}`,
      };
    case 'auth/requires-recent-login':
      return {
        code,
        suggestedAction: 'reset',
        message:
          lang === 'om'
            ? 'Jijjiirama nageenyaa kanaaf maaloo jecha darbii duraa galchii mirkaneessi ykn irra deebi’ii seeni.'
            : lang === 'am'
            ? 'ይህን የደህንነት ለውጥ ለማድረግ እባክዎ የቀድሞ የይለፍ ቃልዎን ያረጋግጡ ወይም እንደገና ይግቡ።'
            : 'For security, please re-enter your current password or sign in again first.',
      };
    default: {
      const rawMsg = err instanceof Error ? err.message : String(err || 'Authentication failed.');
      return {
        code,
        suggestedAction: contextMethod === 'email' ? 'google' : 'email',
        message: `${rawMsg} (${fallbackOther})`,
      };
    }
  }
}

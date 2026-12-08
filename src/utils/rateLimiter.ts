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

export function assertSignInAllowed(method: 'google' | 'otp_confirm', lang: LanguageCode): void {
  const check = checkSlidingRateLimit(`auth_${method}`, 10, 5 * 60 * 1000, 2 * 1000);
  if (!check.allowed) {
    throw new Error(
      lang === 'om'
        ? `Yaaliin seenuu yeroo gabaabaatti baay'ateera. Sekondii ${check.waitSeconds} eegi.`
        : lang === 'am'
        ? `የመግቢያ ሙከራ በዝቷል። እባክዎ ${check.waitSeconds} ሰከንድ ይጠብቁ።`
        : `Too many sign-in attempts. Please wait ${check.waitSeconds}s and try again.`
    );
  }
  recordSlidingRateAttempt(`auth_${method}`, 5 * 60 * 1000);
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

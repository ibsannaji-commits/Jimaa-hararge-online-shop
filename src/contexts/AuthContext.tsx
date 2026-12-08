import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  User,
  onAuthStateChanged,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  auth,
  googleProvider,
  isAuthUserVerified,
  normalizeEthiopianPhoneE164,
  SUPER_ADMIN_EMAIL,
} from '../lib/firebase';
import { CoinWallet, DirectoryUserRecord, LanguageCode, UserRole, VerificationStatus } from '../types';
import { fetchUserProfile } from '../services/marketplaceService';
import { fetchCoinWallet, subscribeCoinWallet } from '../services/coinChatService';
import { assertOtpSendAllowed, assertSignInAllowed } from '../utils/rateLimiter';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: DirectoryUserRecord | null;
  coinWallet: CoinWallet | null;
  coinBalance: number;
  loading: boolean;
  effectiveRole: UserRole | 'guest';
  isAuthVerified: boolean;
  isSuperAdmin: boolean;
  isApproved: boolean;
  isVerifiedAccount: boolean;
  verificationStatus: VerificationStatus;
  isAccountActive: boolean;
  isPaymentPending: boolean;
  isPaymentRejected: boolean;
  isSuspended: boolean;
  signInWithGoogle: (lang?: LanguageCode) => Promise<void>;
  sendPhoneOtp: (phoneRaw: string, containerId: string, lang?: LanguageCode) => Promise<ConfirmationResult>;
  confirmPhoneOtp: (confirmation: ConfirmationResult, code: string, lang?: LanguageCode) => Promise<void>;
  resetRecaptcha: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshWallet: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<DirectoryUserRecord | null>(null);
  const [coinWallet, setCoinWallet] = useState<CoinWallet | null>(null);
  const [loading, setLoading] = useState(true);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const loadProfile = async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setCoinWallet(null);
      setLoading(false);
      return;
    }
    try {
      const p = await fetchUserProfile(user.uid);
      setProfile(p);
    } catch (e) {
      console.error('Error loading user profile:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setLoading(true);
      await loadProfile(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setCoinWallet(null);
      return;
    }
    const unsubWallet = subscribeCoinWallet(firebaseUser.uid, (w) => {
      setCoinWallet(w);
    });
    return () => unsubWallet();
  }, [firebaseUser?.uid]);

  const resetRecaptcha = () => {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // Ignore cleanup errors
    }
    recaptchaRef.current = null;
  };

  const sendPhoneOtp = async (
    phoneRaw: string,
    containerId: string,
    lang: LanguageCode = 'en'
  ): Promise<ConfirmationResult> => {
    const normalized = normalizeEthiopianPhoneE164(phoneRaw);
    assertOtpSendAllowed(normalized, lang);
    resetRecaptcha();
    const containerEl = document.getElementById(containerId);
    if (!containerEl) {
      throw new Error('Verification challenge container is missing. Refresh and retry.');
    }
    const verifier = new RecaptchaVerifier(auth, containerEl, {
      size: 'invisible',
    });
    recaptchaRef.current = verifier;
    try {
      return await signInWithPhoneNumber(auth, normalized, verifier);
    } catch (err) {
      resetRecaptcha();
      throw err;
    }
  };

  const confirmPhoneOtp = async (
    confirmation: ConfirmationResult,
    code: string,
    lang: LanguageCode = 'en'
  ): Promise<void> => {
    assertSignInAllowed('otp_confirm', lang);
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      throw new Error('Enter the 6-digit SMS verification code.');
    }
    await confirmation.confirm(trimmed);
    resetRecaptcha();
  };

  const signInWithGoogle = async (lang: LanguageCode = 'en') => {
    assertSignInAllowed('google', lang);
    await signInWithPopup(auth, googleProvider);
  };

  const signOut = async () => {
    resetRecaptcha();
    await firebaseSignOut(auth);
    setProfile(null);
    setCoinWallet(null);
  };

  const refreshProfile = async () => {
    await loadProfile(firebaseUser);
  };

  const refreshWallet = async () => {
    if (!firebaseUser) return;
    const w = await fetchCoinWallet(firebaseUser.uid);
    setCoinWallet(w);
  };

  const isAuthVerified = isAuthUserVerified(firebaseUser);
  const isSuperAdminEmail =
    Boolean(firebaseUser?.emailVerified) && firebaseUser?.email === SUPER_ADMIN_EMAIL;

  const effectiveRole: UserRole | 'guest' = isSuperAdminEmail
    ? 'super_admin'
    : profile?.account.role ?? 'guest';

  const isSuperAdmin = effectiveRole === 'super_admin';
  const accountStatus = profile?.account.accountStatus;
  const isPaymentPending = !isSuperAdmin && accountStatus === 'PENDING_PAYMENT_REVIEW';
  const isPaymentRejected = !isSuperAdmin && accountStatus === 'PAYMENT_REJECTED';
  const isAccountActive =
    isSuperAdmin || (Boolean(profile) && (!accountStatus || accountStatus === 'ACTIVE'));
  const isSuspended =
    !isSuperAdmin &&
    (Boolean(profile?.account.isSuspended) || profile?.account.verificationStatus === 'SUSPENDED');

  const verificationStatus: VerificationStatus = isSuperAdmin
    ? 'VERIFIED'
    : profile?.account.isSuspended
    ? 'SUSPENDED'
    : profile?.account.verificationStatus || 'UNVERIFIED';

  const isVerifiedAccount = isSuperAdmin || (verificationStatus === 'VERIFIED' && !isSuspended);

  const isApproved =
    isSuperAdmin || (isAccountActive && !isSuspended && profile?.account.approvalStatus === 'approved');
  const coinBalance = coinWallet?.balance ?? 0;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        coinWallet,
        coinBalance,
        loading,
        effectiveRole,
        isAuthVerified,
        isSuperAdmin,
        isApproved,
        isVerifiedAccount,
        verificationStatus,
        isAccountActive,
        isPaymentPending,
        isPaymentRejected,
        isSuspended,
        signInWithGoogle,
        sendPhoneOtp,
        confirmPhoneOtp,
        resetRecaptcha,
        signOut,
        refreshProfile,
        refreshWallet,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

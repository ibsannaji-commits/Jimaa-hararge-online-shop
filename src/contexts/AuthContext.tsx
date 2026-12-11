import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AuthCredential,
  ConfirmationResult,
  EmailAuthProvider,
  GoogleAuthProvider,
  RecaptchaVerifier,
  User,
  createUserWithEmailAndPassword,
  deleteUser,
  linkWithCredential,
  linkWithPhoneNumber,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  isAuthUserVerified,
  normalizeEthiopianPhoneE164,
  SUPER_ADMIN_EMAIL,
} from '../lib/firebase';
import {
  CoinWallet,
  DirectoryUserRecord,
  LanguageCode,
  UserRole,
  VerificationStatus,
} from '../types';
import {
  checkUniqueIdentityAvailability,
  fetchUserProfile,
  registerMarketplaceAccount,
} from '../services/marketplaceService';
import { fetchCoinWallet, subscribeCoinWallet } from '../services/coinChatService';
import {
  assertOtpSendAllowed,
  assertSignInAllowed,
  hashIdentityKey,
  validateEmailInput,
  validateEthiopianPhoneInput,
} from '../utils/rateLimiter';

export interface PendingCredentialLink {
  email: string;
  providerId: string;
  credential: AuthCredential;
}

export interface EmailSignUpParams {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  town?: string;
  requestedRole: Exclude<UserRole, 'super_admin'>;
  preferredLang: LanguageCode;
  acceptedLegal: boolean;
}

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
  pendingLink: PendingCredentialLink | null;
  clearPendingLink: () => void;
  linkedProviderIds: string[];
  signInWithEmailPassword: (email: string, password: string, lang?: LanguageCode) => Promise<void>;
  signUpWithEmailPassword: (params: EmailSignUpParams) => Promise<void>;
  sendPasswordReset: (email: string, lang?: LanguageCode) => Promise<void>;
  resendVerificationEmail: (lang?: LanguageCode) => Promise<void>;
  reloadAuthUser: () => Promise<boolean>;
  signInWithGoogle: (lang?: LanguageCode) => Promise<void>;
  sendPhoneOtp: (
    phoneRaw: string,
    containerId: string,
    lang?: LanguageCode
  ) => Promise<ConfirmationResult>;
  confirmPhoneOtp: (
    confirmation: ConfirmationResult,
    code: string,
    lang?: LanguageCode
  ) => Promise<void>;
  changeCurrentUserPassword: (
    currentPassword: string,
    newPassword: string,
    lang?: LanguageCode
  ) => Promise<void>;
  setPasswordForCurrentUser: (
    email: string,
    newPassword: string,
    lang?: LanguageCode
  ) => Promise<void>;
  linkGoogleToCurrentUser: (lang?: LanguageCode) => Promise<void>;
  sendPhoneLinkOtp: (
    phoneRaw: string,
    containerId: string,
    lang?: LanguageCode
  ) => Promise<ConfirmationResult>;
  confirmPhoneLinkOtp: (
    confirmation: ConfirmationResult,
    code: string,
    phoneRaw?: string,
    lang?: LanguageCode
  ) => Promise<void>;
  resetRecaptcha: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshWallet: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userSyncVersion, setUserSyncVersion] = useState(0);
  const [profile, setProfile] = useState<DirectoryUserRecord | null>(null);
  const [coinWallet, setCoinWallet] = useState<CoinWallet | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingLink, setPendingLink] = useState<PendingCredentialLink | null>(null);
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

  const clearPendingLink = () => setPendingLink(null);

  const attachPendingCredentialIfMatching = async (user: User): Promise<void> => {
    if (!pendingLink) return;
    try {
      await linkWithCredential(user, pendingLink.credential);
      setPendingLink(null);
      setUserSyncVersion((v) => v + 1);
    } catch (err) {
      console.warn('Could not auto-link pending credential:', err);
    }
  };

  const signInWithEmailPassword = async (
    emailRaw: string,
    password: string,
    lang: LanguageCode = 'en'
  ): Promise<void> => {
    assertSignInAllowed('email_login', lang);
    const emailCheck = validateEmailInput(emailRaw, lang);
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || 'Invalid email address.');
    }
    if (!password) {
      throw new Error(
        lang === 'om'
          ? 'Jecha darbii galchi.'
          : lang === 'am'
          ? 'እባክዎ የይለፍ ቃል ያስገቡ።'
          : 'Please enter your password.'
      );
    }
    const cred = await signInWithEmailAndPassword(auth, emailCheck.normalized, password);
    await attachPendingCredentialIfMatching(cred.user);
    await loadProfile(cred.user);
  };

  const signUpWithEmailPassword = async (params: EmailSignUpParams): Promise<void> => {
    const { preferredLang } = params;
    assertSignInAllowed('email_signup', preferredLang);

    if (!params.acceptedLegal) {
      throw new Error(
        preferredLang === 'om'
          ? 'Akkaawuntii uumuuf Seera fi Haalduree fi Imaammata Mateenyaa mirkaneessuu qabda.'
          : preferredLang === 'am'
          ? 'መለያ ለመፍጠር የአገልግሎት ውሉን እና የግላዊነት ፖሊሲውን መቀበል አለብዎት።'
          : 'Please accept the Terms & Conditions and Privacy Policy before creating an account.'
      );
    }

    const emailCheck = validateEmailInput(params.email, preferredLang);
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || 'Invalid email address.');
    }
    const cleanName = params.displayName.trim();
    if (cleanName.length < 2) {
      throw new Error(
        preferredLang === 'om'
          ? 'Maqaan guutuu yoo xiqqaate qubee 2 ta’uu qaba.'
          : preferredLang === 'am'
          ? 'ሙሉ ስም ቢያንስ 2 ፊደል መሆን አለበት።'
          : 'Please enter your full name.'
      );
    }
    if (!params.password || params.password.length < 6) {
      const err = new Error('Password must be at least 6 characters.') as Error & { code?: string };
      err.code = 'auth/weak-password';
      throw err;
    }

    let normalizedPhone = '';
    if (params.phone?.trim()) {
      const phoneCheck = validateEthiopianPhoneInput(params.phone, preferredLang);
      if (!phoneCheck.valid) {
        throw new Error(phoneCheck.error || 'Invalid phone number.');
      }
      normalizedPhone = phoneCheck.normalized;
    }

    const cred = await createUserWithEmailAndPassword(auth, emailCheck.normalized, params.password);
    try {
      await updateProfile(cred.user, { displayName: cleanName.slice(0, 120) });

      await checkUniqueIdentityAvailability({
        uid: cred.user.uid,
        email: emailCheck.normalized,
        phone: normalizedPhone,
      });

      const nowIso = new Date().toISOString();
      await registerMarketplaceAccount({
        uid: cred.user.uid,
        displayName: cleanName,
        requestedRole: params.requestedRole || 'b2c_customer',
        email: emailCheck.normalized,
        phone: normalizedPhone,
        preferredLang,
        town: params.town?.trim() || 'Addis Ababa',
        regionOrSubcity: params.town?.trim() || 'Addis Ababa',
        deferPaymentProof: true,
        legalTermsAcceptedAt: nowIso,
        privacyAcceptedAt: nowIso,
      });

      await sendEmailVerification(cred.user).catch((vErr) => {
        console.warn('Initial verification email send deferred:', vErr);
      });

      await loadProfile(cred.user);
    } catch (innerErr) {
      // Prevent orphaned auth accounts if duplicate phone identity or profile setup failed
      const msg = innerErr instanceof Error ? innerErr.message : String(innerErr);
      if (msg.includes('duplicate-identity') || msg.includes('already exists')) {
        await deleteUser(cred.user).catch(() => {});
      }
      throw innerErr;
    }
  };

  const sendPasswordReset = async (emailRaw: string, lang: LanguageCode = 'en'): Promise<void> => {
    assertSignInAllowed('password_reset', lang);
    const emailCheck = validateEmailInput(emailRaw, lang);
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || 'Invalid email address.');
    }
    await sendPasswordResetEmail(auth, emailCheck.normalized);
  };

  const resendVerificationEmail = async (lang: LanguageCode = 'en'): Promise<void> => {
    if (!auth.currentUser) {
      throw new Error('Sign in first.');
    }
    assertSignInAllowed('email_verify', lang);
    await sendEmailVerification(auth.currentUser);
  };

  const reloadAuthUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    setFirebaseUser(auth.currentUser);
    setUserSyncVersion((v) => v + 1);
    await loadProfile(auth.currentUser);
    return Boolean(auth.currentUser.emailVerified);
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
    const cred = await confirmation.confirm(trimmed);
    resetRecaptcha();
    await attachPendingCredentialIfMatching(cred.user);
    await loadProfile(cred.user);
  };

  const signInWithGoogle = async (lang: LanguageCode = 'en') => {
    assertSignInAllowed('google', lang);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await attachPendingCredentialIfMatching(cred.user);
    } catch (err: unknown) {
      const authCode =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code) : '';
      if (authCode === 'auth/account-exists-with-different-credential') {
        const pendingCred = GoogleAuthProvider.credentialFromError(err as any);
        const emailFromErr =
          err &&
          typeof err === 'object' &&
          'customData' in err &&
          (err as { customData?: { email?: string } }).customData?.email;
        if (pendingCred && emailFromErr) {
          setPendingLink({
            email: String(emailFromErr),
            providerId: 'google.com',
            credential: pendingCred,
          });
        }
      }
      throw err;
    }
  };

  const changeCurrentUserPassword = async (
    currentPassword: string,
    newPassword: string,
    lang: LanguageCode = 'en'
  ): Promise<void> => {
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('No email login found for this account.');
    }
    assertSignInAllowed('link_method', lang);
    if (!newPassword || newPassword.length < 6) {
      const err = new Error('New password must be at least 6 characters.') as Error & { code?: string };
      err.code = 'auth/weak-password';
      throw err;
    }
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, newPassword);
  };

  const setPasswordForCurrentUser = async (
    emailRaw: string,
    newPassword: string,
    lang: LanguageCode = 'en'
  ): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first.');
    assertSignInAllowed('link_method', lang);
    const emailCheck = validateEmailInput(emailRaw, lang);
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || 'Enter a valid email address.');
    }
    if (!newPassword || newPassword.length < 6) {
      const err = new Error('Password must be at least 6 characters.') as Error & { code?: string };
      err.code = 'auth/weak-password';
      throw err;
    }

    await checkUniqueIdentityAvailability({ uid: user.uid, email: emailCheck.normalized });
    const cred = EmailAuthProvider.credential(emailCheck.normalized, newPassword);
    const linked = await linkWithCredential(user, cred);

    // Record email identity lock and PII email
    const emailId = await hashIdentityKey('email', emailCheck.normalized);
    await setDoc(doc(db, 'unique_identities', emailId), {
      id: emailId,
      kind: 'email',
      ownerUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(
      doc(db, 'users', user.uid, 'private', 'pii'),
      { uid: user.uid, email: emailCheck.normalized, updatedAt: serverTimestamp() },
      { merge: true }
    );

    if (!linked.user.emailVerified) {
      await sendEmailVerification(linked.user).catch(() => {});
    }
    await linked.user.reload();
    setFirebaseUser(auth.currentUser);
    setUserSyncVersion((v) => v + 1);
    await loadProfile(auth.currentUser);
  };

  const linkGoogleToCurrentUser = async (lang: LanguageCode = 'en'): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first.');
    assertSignInAllowed('link_method', lang);
    const res = await linkWithPopup(user, googleProvider);
    const linkedEmail = res.user.email?.trim().toLowerCase();
    if (linkedEmail) {
      try {
        await checkUniqueIdentityAvailability({ uid: user.uid, email: linkedEmail });
        const emailId = await hashIdentityKey('email', linkedEmail);
        await setDoc(doc(db, 'unique_identities', emailId), {
          id: emailId,
          kind: 'email',
          ownerUid: user.uid,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking lock if already owned by user
      }
    }
    await res.user.reload();
    setFirebaseUser(auth.currentUser);
    setUserSyncVersion((v) => v + 1);
    await loadProfile(auth.currentUser);
  };

  const sendPhoneLinkOtp = async (
    phoneRaw: string,
    containerId: string,
    lang: LanguageCode = 'en'
  ): Promise<ConfirmationResult> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first.');
    const normalized = normalizeEthiopianPhoneE164(phoneRaw);
    await checkUniqueIdentityAvailability({ uid: user.uid, phone: normalized });
    assertOtpSendAllowed(normalized, lang);
    resetRecaptcha();
    const containerEl = document.getElementById(containerId);
    if (!containerEl) {
      throw new Error('Verification challenge container is missing. Refresh and retry.');
    }
    const verifier = new RecaptchaVerifier(auth, containerEl, { size: 'invisible' });
    recaptchaRef.current = verifier;
    try {
      return await linkWithPhoneNumber(user, normalized, verifier);
    } catch (err) {
      resetRecaptcha();
      throw err;
    }
  };

  const confirmPhoneLinkOtp = async (
    confirmation: ConfirmationResult,
    code: string,
    phoneRaw?: string,
    lang: LanguageCode = 'en'
  ): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first.');
    assertSignInAllowed('link_method', lang);
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      throw new Error('Enter the 6-digit SMS verification code.');
    }
    const res = await confirmation.confirm(trimmed);
    resetRecaptcha();

    const finalPhone = res.user.phoneNumber || (phoneRaw ? normalizeEthiopianPhoneE164(phoneRaw) : '');
    if (finalPhone) {
      const phoneId = await hashIdentityKey('phone', finalPhone);
      await setDoc(doc(db, 'unique_identities', phoneId), {
        id: phoneId,
        kind: 'phone',
        ownerUid: user.uid,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'users', user.uid, 'private', 'pii'),
        { uid: user.uid, phone: finalPhone, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
    await res.user.reload();
    setFirebaseUser(auth.currentUser);
    setUserSyncVersion((v) => v + 1);
    await loadProfile(auth.currentUser);
  };

  const signOut = async () => {
    resetRecaptcha();
    setPendingLink(null);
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
  const linkedProviderIds = React.useMemo(
    () => (firebaseUser?.providerData || []).map((p) => p.providerId).filter(Boolean),
    [firebaseUser, userSyncVersion]
  );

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
    isSuperAdmin ||
    (isAccountActive && !isSuspended && profile?.account.approvalStatus === 'approved');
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
        pendingLink,
        clearPendingLink,
        linkedProviderIds,
        signInWithEmailPassword,
        signUpWithEmailPassword,
        sendPasswordReset,
        resendVerificationEmail,
        reloadAuthUser,
        signInWithGoogle,
        sendPhoneOtp,
        confirmPhoneOtp,
        changeCurrentUserPassword,
        setPasswordForCurrentUser,
        linkGoogleToCurrentUser,
        sendPhoneLinkOtp,
        confirmPhoneLinkOtp,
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

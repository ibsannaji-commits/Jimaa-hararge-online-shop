import React, { useId, useState } from 'react';
import { ConfirmationResult } from 'firebase/auth';
import { LanguageCode, UserRole } from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import {
  translateFirebaseAuthError,
  validateEmailInput,
  validateEthiopianPhoneInput,
} from '../utils/rateLimiter';
import { BUSINESS_CONFIG } from '../data/initialData';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Link2,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';

interface PhoneAuthPanelProps {
  lang: LanguageCode;
  title?: string;
  subtitle?: string;
  onSuccess?: () => void;
  onOpenLegal?: (docTab: 'terms' | 'privacy') => void;
}

type AuthTabMode = 'email_signin' | 'email_signup' | 'phone' | 'google';

export const PhoneAuthPanel: React.FC<PhoneAuthPanelProps> = ({
  lang,
  title,
  subtitle,
  onSuccess,
  onOpenLegal,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    isAuthVerified,
    pendingLink,
    clearPendingLink,
    signInWithEmailPassword,
    signUpWithEmailPassword,
    sendPasswordReset,
    resendVerificationEmail,
    reloadAuthUser,
    signInWithGoogle,
    sendPhoneOtp,
    confirmPhoneOtp,
    sendPhoneLinkOtp,
    confirmPhoneLinkOtp,
    resetRecaptcha,
    signOut,
  } = useAuth();

  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const recaptchaContainerId = `recaptcha-box-${rawUid}`;

  const [mode, setMode] = useState<AuthTabMode>('email_signin');
  const [forgotMode, setForgotMode] = useState(false);

  // Email Login / Reset State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Email Signup State
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupTown, setSignupTown] = useState('Addis Ababa');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [signupRole, setSignupRole] = useState<Exclude<UserRole, 'super_admin'>>('b2c_customer');
  const [acceptedLegal, setAcceptedLegal] = useState(false);

  // Phone OTP State
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [linkPhoneMode, setLinkPhoneMode] = useState(false);

  // Feedback & Debug Error Code
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [suggestedFallback, setSuggestedFallback] = useState<
    'google' | 'email' | 'phone' | 'reset' | 'link' | 'whatsapp' | null
  >(null);
  const [infoMsg, setInfoMsg] = useState('');

  const clearAlerts = () => {
    setErrorMsg('');
    setErrorCode('');
    setSuggestedFallback(null);
    setInfoMsg('');
  };

  const applyTranslatedError = (err: unknown, ctx: 'email' | 'google' | 'phone') => {
    const tr = translateFirebaseAuthError(err, lang, ctx);
    setErrorMsg(tr.message);
    setErrorCode(tr.code);
    setSuggestedFallback(tr.suggestedAction);
  };

  const helpWhatsAppUrl = (() => {
    const msg =
      lang === 'om'
        ? 'Akkam! Akkaawuntii Jimaa Hararge seenuu/banachuuf gargaarsa barbaada (imeelii ykn SMS hin qabu).'
        : lang === 'am'
        ? 'ሰላም! የJimaa Hararge መለያ ለመክፈት/ለመግባት እርዳታ እፈልጋለሁ (ኢሜይል ወይም SMS የለኝም)።'
        : 'Hello! I need help accessing or creating my Jimaa Hararge account (no email or SMS available).';
    return `https://wa.me/${BUSINESS_CONFIG.whatsappWaMe}?text=${encodeURIComponent(msg)}`;
  })();

  // Already signed in (e.g. from Order modal when email is still awaiting verification)
  if (firebaseUser && !isAuthVerified) {
    const handleResendVerification = async () => {
      clearAlerts();
      setBusy(true);
      try {
        await resendVerificationEmail(lang);
        setInfoMsg(
          lang === 'om'
            ? `Ergaan mirkaneessaa gara ${firebaseUser.email} ergameera. Imeelii kee ilaali!`
            : lang === 'am'
            ? `የማረጋገጫ ኢሜይል ወደ ${firebaseUser.email} ተልኳል። ኢሜይልዎን ይመልከቱ!`
            : `Verification email sent to ${firebaseUser.email}. Check your inbox or spam folder.`
        );
      } catch (err) {
        applyTranslatedError(err, 'email');
      } finally {
        setBusy(false);
      }
    };

    const handleCheckVerification = async () => {
      clearAlerts();
      setBusy(true);
      try {
        const verifiedNow = await reloadAuthUser();
        if (verifiedNow) {
          onSuccess?.();
        } else {
          setInfoMsg(
            lang === 'om'
              ? 'Imeeliin ammayyuu hin mirkanoofne. Linkii ergame cuqaasiitii irra deebi’i.'
              : lang === 'am'
              ? 'ኢሜይሉ ገና አልተረጋገጠም። የተላከውን ማስፈንጠሪያ ይጫኑና እንደገና ይሞክሩ።'
              : 'Email not verified yet. Open the verification link in your inbox, then tap Refresh.'
          );
        }
      } catch (err) {
        applyTranslatedError(err, 'email');
      } finally {
        setBusy(false);
      }
    };

    const handleSendLinkOtp = async (e: React.FormEvent) => {
      e.preventDefault();
      clearAlerts();
      const phoneCheck = validateEthiopianPhoneInput(phoneInput, lang);
      if (!phoneCheck.valid) {
        setErrorMsg(phoneCheck.error || 'Invalid phone');
        return;
      }
      setBusy(true);
      try {
        const conf = await sendPhoneLinkOtp(phoneCheck.normalized, recaptchaContainerId, lang);
        setConfirmation(conf);
        setInfoMsg(
          lang === 'om'
            ? 'Koodiin SMS ergameera.'
            : lang === 'am'
            ? 'የSMS ማረጋገጫ ኮድ ተልኳል።'
            : '6-digit SMS code sent.'
        );
      } catch (err) {
        applyTranslatedError(err, 'phone');
      } finally {
        setBusy(false);
      }
    };

    const handleConfirmLinkOtp = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!confirmation) return;
      clearAlerts();
      setBusy(true);
      try {
        await confirmPhoneLinkOtp(confirmation, otpInput, phoneInput, lang);
        onSuccess?.();
      } catch (err) {
        applyTranslatedError(err, 'phone');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4 text-left">
        <div id={recaptchaContainerId} />
        <div className="p-4 rounded-2xl bg-[#fef8e6] border border-[#ebd08a] space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#143521] text-sm">
            <Mail className="w-4 h-4 text-[#9a6f1e]" />
            <span>
              {lang === 'om'
                ? 'Imeelii Kee Mirkaneessi'
                : lang === 'am'
                ? 'ኢሜይልዎን ያረጋግጡ'
                : 'Verify Your Email to Continue'}
            </span>
          </div>
          <p className="text-[#5d6a60] leading-relaxed">
            {firebaseUser.email}
          </p>
        </div>

        {infoMsg && (
          <div className="p-3 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] text-xs text-[#1e582e] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] space-y-1">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {errorCode && (
              <div className="pl-6 font-mono-numbers text-[11px] opacity-85">
                Code: <strong>{errorCode}</strong>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheckVerification}
            className="flex-1 min-h-[44px] px-3 py-2.5 rounded-xl bg-[#006B3F] text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>
              {lang === 'om'
                ? 'Mirkanaa’uu Ilaali'
                : lang === 'am'
                ? 'መረጋገጡን አረጋግጥ'
                : 'I Verified — Refresh'}
            </span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResendVerification}
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F2] border border-[#d6cec0] text-[#143521] text-xs font-bold"
          >
            {lang === 'om' ? 'Ergaa Haaraa' : lang === 'am' ? 'እንደገና ላክ' : 'Resend Email'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setLinkPhoneMode((v) => !v)}
          className="w-full min-h-[44px] py-2 px-3 rounded-xl border border-[#c4e4c8] bg-[#ecf7ed] text-[#143521] text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>
            {lang === 'om'
              ? 'Ykn Lakkoofsa Bilbilaa (OTP) Hidhadhu'
              : lang === 'am'
              ? 'ወይም ስልክ ቁጥር (OTP) ያገናኙ'
              : 'Or Link Phone OTP Instead'}
          </span>
        </button>

        {linkPhoneMode && (
          <form onSubmit={confirmation ? handleConfirmLinkOtp : handleSendLinkOtp} className="space-y-2.5 p-3 rounded-xl bg-[#FAF8F2] border border-[#ded7ca]">
            {!confirmation ? (
              <>
                <input
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="0912345678"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[44px]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] py-2 bg-[#143521] text-white rounded-xl text-xs font-bold"
                >
                  {t.sendOtpBtn}
                </button>
              </>
            ) : (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-3 py-2 text-center font-mono-numbers font-bold bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] py-2 bg-[#143521] text-white rounded-xl text-xs font-bold"
                >
                  {t.verifyOtpBtn}
                </button>
              </>
            )}
          </form>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[#eee8db] text-xs">
          <a
            href={helpWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#006B3F] font-bold flex items-center gap-1 min-h-[44px]"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{lang === 'om' ? 'Gargaarsa barbaaddaa?' : lang === 'am' ? 'እርዳታ ይፈልጋሉ?' : 'Need help?'}</span>
          </a>
          <button
            type="button"
            onClick={() => signOut()}
            className="text-[#991b1b] font-bold min-h-[44px]"
          >
            {t.signOutBtn}
          </button>
        </div>
      </div>
    );
  }

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const emailCheck = validateEmailInput(loginEmail, lang);
    if (!emailCheck.valid) {
      setErrorMsg(emailCheck.error || 'Enter a valid email.');
      setErrorCode('auth/invalid-email');
      return;
    }
    setBusy(true);
    try {
      await signInWithEmailPassword(emailCheck.normalized, loginPassword, lang);
      onSuccess?.();
    } catch (err) {
      applyTranslatedError(err, 'email');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const emailCheck = validateEmailInput(loginEmail, lang);
    if (!emailCheck.valid) {
      setErrorMsg(emailCheck.error || 'Enter your email address.');
      setErrorCode('auth/invalid-email');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(emailCheck.normalized, lang);
      setInfoMsg(
        lang === 'om'
          ? `Linkiin jecha darbii haaromsuu gara ${emailCheck.normalized} ergameera.`
          : lang === 'am'
          ? `የይለፍ ቃል ማስተካከያ ሊንክ ወደ ${emailCheck.normalized} ተልኳል።`
          : `Password reset email sent to ${emailCheck.normalized}. Check your inbox or spam folder.`
      );
      setForgotMode(false);
    } catch (err) {
      applyTranslatedError(err, 'email');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    try {
      await signUpWithEmailPassword({
        email: signupEmail,
        password: signupPassword,
        displayName: signupName,
        phone: signupPhone,
        town: signupTown,
        requestedRole: signupRole,
        preferredLang: lang,
        acceptedLegal,
      });
      setInfoMsg(
        lang === 'om'
          ? `Akkaawuntiin uumameera! Ergaan mirkaneessaa gara ${signupEmail.trim()} ergameera.`
          : lang === 'am'
          ? `መለያ ተፈጥሯል! የማረጋገጫ ኢሜይል ወደ ${signupEmail.trim()} ተልኳል።`
          : `Account created! Check ${signupEmail.trim()} to verify your email.`
      );
      onSuccess?.();
    } catch (err) {
      applyTranslatedError(err, 'email');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    clearAlerts();
    setBusy(true);
    try {
      await signInWithGoogle(lang);
      onSuccess?.();
    } catch (err) {
      applyTranslatedError(err, 'google');
      if (
        err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: string }).code === 'auth/account-exists-with-different-credential'
      ) {
        const emailFromErr =
          'customData' in err && (err as { customData?: { email?: string } }).customData?.email;
        if (emailFromErr) {
          setLoginEmail(String(emailFromErr));
        }
        setMode('email_signin');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const phoneCheck = validateEthiopianPhoneInput(phoneInput, lang);
    if (!phoneCheck.valid) {
      setErrorMsg(phoneCheck.error || 'Enter a valid phone number.');
      setErrorCode('auth/invalid-phone-number');
      setSuggestedFallback('email');
      return;
    }
    setBusy(true);
    try {
      const res = await sendPhoneOtp(phoneCheck.normalized, recaptchaContainerId, lang);
      setConfirmation(res);
      setInfoMsg(
        lang === 'om'
          ? 'Koodiin mirkaneessaa dijiitii 6 gara bilbila keetti ergameera.'
          : lang === 'am'
          ? 'ባለ 6 አሃዝ የማረጋገጫ ኮድ ወደ ስልክዎ ተልኳል።'
          : 'A 6-digit verification code was sent to your phone via SMS.'
      );
    } catch (err) {
      applyTranslatedError(err, 'phone');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    clearAlerts();
    setBusy(true);
    try {
      await confirmPhoneOtp(confirmation, otpInput, lang);
      onSuccess?.();
    } catch (err) {
      applyTranslatedError(err, 'phone');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-left">
      <div className="text-center space-y-1">
        <div className="w-11 h-11 bg-[#ecf7ed] rounded-2xl flex items-center justify-center mx-auto text-[#006B3F]">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h2 className="text-lg sm:text-xl font-bold text-[#143521] font-display">
          {title ||
            (lang === 'om'
              ? 'Akkaawuntii Seeni ykn Uumadhu'
              : lang === 'am'
              ? 'ይግቡ ወይም መለያ ይፍጠሩ'
              : 'Sign In or Create Account')}
        </h2>
        <p className="text-xs text-[#5d6a60] leading-relaxed max-w-md mx-auto">
          {subtitle ||
            (lang === 'om'
              ? 'Imeelii + Jecha Darbii, Google, ykn Bilbila (SMS OTP) fayyadamii seeni. Namni hundi bilisaan akkaawuntii dhuunfaa banachuu danda’a.'
              : lang === 'am'
              ? 'በኢሜይል + የይለፍ ቃል፣ በGoogle ወይም በስልክ (SMS OTP) ይግቡ። ማንኛውም ሰው በነፃ የራሱን የግል መለያ መፍጠር ይችላል።'
              : 'Sign in with Email + Password, Google, or Phone OTP. Anyone can create a free personal account.')}
        </p>
      </div>

      {/* Invisible Firebase Phone Auth reCAPTCHA Mount */}
      <div id={recaptchaContainerId} />

      {/* Pending Account Linking Banner */}
      {pendingLink && (
        <div className="p-3.5 rounded-xl bg-[#fdf8ec] border border-[#D4AF37] text-xs text-[#143521] space-y-1.5">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span className="flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#8A6D1B]" />
              <span>
                {lang === 'om'
                  ? 'Akkaawuntii Walitti Hidhi'
                  : lang === 'am'
                  ? 'መለያዎን ያገናኙ'
                  : 'Link Sign-In Methods'}
              </span>
            </span>
            <button
              type="button"
              onClick={clearPendingLink}
              className="text-[11px] underline text-[#5d6a60]"
            >
              {lang === 'om' ? 'Haqi' : lang === 'am' ? 'ሰርዝ' : 'Dismiss'}
            </button>
          </div>
          <p className="text-[#4B5750]">
            {lang === 'om'
              ? `Akkaawuntiin imeelii ${pendingLink.email} duraan jira. Jecha darbii keetiin seeni; Google’n gara akkaawuntii walfakkaatuutti walitti hidhama.`
              : lang === 'am'
              ? `${pendingLink.email} ቀድሞውኑ መለያ አለው። ከታች በይለፍ ቃልዎ ይግቡና Google ወደ አንድ መለያ ይገናኛል።`
              : `${pendingLink.email} already has an account. Sign in with your password below to automatically link Google to the same account.`}
          </p>
        </div>
      )}

      {/* 4 Sign-In / Sign-Up Tabs (Mobile-first 360px friendly, >= 44px height) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#EFECE1] p-1 rounded-2xl border border-[#DFD9CA]">
        <button
          type="button"
          onClick={() => {
            clearAlerts();
            setForgotMode(false);
            setMode('email_signin');
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'email_signin'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white/70'
          }`}
        >
          <Mail className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.signInBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            clearAlerts();
            setMode('email_signup');
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'email_signup'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white/70'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'om' ? 'Uumadhu' : lang === 'am' ? 'መለያ ፍጠር' : 'Sign Up'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            clearAlerts();
            setMode('google');
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'google'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white/70'
          }`}
        >
          <LogIn className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Google</span>
        </button>

        <button
          type="button"
          onClick={() => {
            clearAlerts();
            setMode('phone');
          }}
          className={`min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
            mode === 'phone'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white/70'
          }`}
        >
          <Phone className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'om' ? 'Bilbila' : lang === 'am' ? 'ስልክ OTP' : 'Phone OTP'}
          </span>
        </button>
      </div>

      {infoMsg && (
        <div className="p-3 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] text-xs text-[#1e582e] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] space-y-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
            {errorCode && (
              <span className="px-2 py-0.5 rounded bg-white border border-[#fecaca] font-mono-numbers text-[11px] font-bold">
                Error code: {errorCode}
              </span>
            )}
            <div className="flex flex-wrap gap-1.5">
              {suggestedFallback === 'google' && mode !== 'google' && (
                <button
                  type="button"
                  onClick={() => handleGoogleLogin()}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] text-[#143521] font-bold text-[11px]"
                >
                  {lang === 'om' ? 'Google yaali' : lang === 'am' ? 'በGoogle ይሞክሩ' : 'Try Google'}
                </button>
              )}
              {suggestedFallback === 'phone' && mode !== 'phone' && (
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setMode('phone');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] text-[#143521] font-bold text-[11px]"
                >
                  {lang === 'om' ? 'Bilbila (OTP) yaali' : lang === 'am' ? 'ስልክ OTP ይሞክሩ' : 'Try Phone OTP'}
                </button>
              )}
              {suggestedFallback === 'email' && mode !== 'email_signin' && (
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setForgotMode(false);
                    setMode('email_signin');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] text-[#143521] font-bold text-[11px]"
                >
                  {lang === 'om' ? 'Imeelii yaali' : lang === 'am' ? 'በኢሜይል ይሞክሩ' : 'Try Email Sign-In'}
                </button>
              )}
              {suggestedFallback === 'reset' && (
                <button
                  type="button"
                  onClick={() => {
                    clearAlerts();
                    setForgotMode(true);
                    setMode('email_signin');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] text-[#143521] font-bold text-[11px]"
                >
                  {lang === 'om' ? 'Jecha Darbii Haaromsi' : lang === 'am' ? 'የይለፍ ቃል ቀይር' : 'Reset Password'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: EMAIL + PASSWORD SIGN IN / FORGOT PASSWORD */}
      {mode === 'email_signin' && !forgotMode && (
        <form onSubmit={handleEmailSignIn} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1">
              {t.emailLabel} *
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-[#143521]">
                {lang === 'om' ? 'Jecha Darbii (Password) *' : lang === 'am' ? 'የይለፍ ቃል *' : 'Password *'}
              </label>
              <button
                type="button"
                onClick={() => {
                  clearAlerts();
                  setForgotMode(true);
                }}
                className="text-[11px] font-bold text-[#006B3F] hover:underline"
              >
                {lang === 'om'
                  ? 'Jecha darbii dagadhe?'
                  : lang === 'am'
                  ? 'የይለፍ ቃል ረሱ?'
                  : 'Forgot password?'}
              </button>
            </div>
            <div className="relative">
              <input
                type={showLoginPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 pr-11 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => setShowLoginPw((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#5d6a60]"
              >
                {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 px-4 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <LogIn className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {busy
                ? '...'
                : lang === 'om'
                ? 'Imeeliin Seeni'
                : lang === 'am'
                ? 'በኢሜይል ይግቡ'
                : 'Sign In with Email'}
            </span>
          </button>
        </form>
      )}

      {mode === 'email_signin' && forgotMode && (
        <form onSubmit={handlePasswordReset} className="space-y-3 p-4 rounded-2xl bg-[#FAF8F2] border border-[#ded7ca]">
          <div className="text-xs font-bold text-[#143521]">
            {lang === 'om'
              ? 'Imeelii kee galchi — linkii jecha darbii haaromsuu ergina'
              : lang === 'am'
              ? 'ኢሜይልዎን ያስገቡ — የይለፍ ቃል ማስተካከያ ሊንክ እንልካለን'
              : 'Reset Password via Email'}
          </div>
          <input
            type="email"
            required
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 min-h-[44px] py-2.5 px-3 bg-[#006B3F] text-white rounded-xl text-xs font-bold"
            >
              {busy
                ? '...'
                : lang === 'om'
                ? 'Linkii Ergi'
                : lang === 'am'
                ? 'ሊንክ ላክ'
                : 'Send Reset Link'}
            </button>
            <button
              type="button"
              onClick={() => {
                clearAlerts();
                setForgotMode(false);
              }}
              className="min-h-[44px] px-3 py-2.5 bg-white border border-[#d6cec0] text-[#143521] rounded-xl text-xs font-bold"
            >
              {lang === 'om' ? 'Deebi’i' : lang === 'am' ? 'ተመለስ' : 'Back'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: CREATE ACCOUNT (FREE B2C DEFAULT + ROLE REQUEST + LEGAL CHECKBOX) */}
      {mode === 'email_signup' && (
        <form onSubmit={handleEmailSignUp} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {t.customerName} *
              </label>
              <input
                type="text"
                required
                value={signupName}
                onChange={(e) => setSignupName(e.target.value)}
                placeholder="Abebe / Chaltu"
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {t.emailLabel} *
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={signupEmail}
                onChange={(e) => setSignupEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {t.customerPhone}{' '}
                <span className="font-normal text-[#637267]">
                  ({lang === 'om' ? 'Filannoo' : lang === 'am' ? 'አማራጭ' : 'Optional'})
                </span>
              </label>
              <input
                type="tel"
                value={signupPhone}
                onChange={(e) => setSignupPhone(e.target.value)}
                placeholder="09..."
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Magaalaa' : lang === 'am' ? 'ከተማ' : 'Town / City'}
              </label>
              <input
                type="text"
                value={signupTown}
                onChange={(e) => setSignupTown(e.target.value)}
                placeholder="Addis Ababa / Booke"
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1">
              {lang === 'om'
                ? 'Jecha Darbii (Yoo xiqqaate qubee 6) *'
                : lang === 'am'
                ? 'የይለፍ ቃል (ቢያንስ 6 ፊደላት) *'
                : 'Password (min 6 characters) *'}
            </label>
            <div className="relative">
              <input
                type={showSignupPw ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2 pr-11 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => setShowSignupPw((v) => !v)}
                aria-label="Toggle password visibility"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#5d6a60]"
              >
                {showSignupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1">
              {lang === 'om'
                ? 'Gahee Gabaa (B2C bilisaan bana — kan biraa hayyama Admin eega)'
                : lang === 'am'
                ? 'የሚፈልጉት ሚና (B2C ነፃ ነው — ሌሎች የአስተዳዳሪ ፈቃድ ይጠብቃሉ)'
                : 'Account Role (Free B2C starts active · other roles stay PENDING until Super Admin approves)'}
            </label>
            <select
              value={signupRole}
              onChange={(e) => setSignupRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
              className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
            >
              <option value="b2c_customer">
                {t.roleB2C} — {lang === 'om' ? 'Bilisaa / Battalumatti' : lang === 'am' ? 'ነፃ / ወዲያውኑ' : 'Free · Instant Active'}
              </option>
              <option value="b2b_customer">
                {t.roleB2B} — ({lang === 'om' ? 'Hayyama Admin Eega' : lang === 'am' ? 'PENDING ማረጋገጫ' : 'PENDING Approval'})
              </option>
              <option value="supplier">
                {t.roleSupplier} — ({lang === 'om' ? 'Hayyama Admin Eega' : lang === 'am' ? 'PENDING ማረጋገጫ' : 'PENDING Approval'})
              </option>
              <option value="agent">
                {t.roleAgent} — ({lang === 'om' ? 'Hayyama Admin Eega' : lang === 'am' ? 'PENDING ማረጋገጫ' : 'PENDING Approval'})
              </option>
              <option value="peer_seller">
                {t.rolePeerSeller} — ({lang === 'om' ? 'Hayyama Admin Eega' : lang === 'am' ? 'PENDING ማረጋገጫ' : 'PENDING Approval'})
              </option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-[#EEF6F0] border border-[#C4E4C8] text-xs space-y-1.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedLegal}
                onChange={(e) => setAcceptedLegal(e.target.checked)}
                required
                className="mt-0.5 w-4 h-4 rounded text-[#006B3F] shrink-0"
              />
              <span className="text-[#1C211E] leading-relaxed">
                {lang === 'om'
                  ? 'Seera fi Haalduree (DRAFT) fi Imaammata Mateenyaa (DRAFT) Jimaa Hararge dubbisee fudhadheera. *'
                  : lang === 'am'
                  ? 'የJimaa Hararge የአገልግሎት ውልን (DRAFT) እና የግላዊነት ፖሊሲን (DRAFT) አንብቤ ተቀብያለሁ። *'
                  : 'I accept the Terms & Conditions (DRAFT) and Privacy Policy (DRAFT). *'}
              </span>
            </label>
            {onOpenLegal && (
              <div className="flex flex-wrap gap-3 pl-6 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="text-[#006B3F] underline"
                >
                  {lang === 'om' ? 'Seera dubbisi' : lang === 'am' ? 'ውል አንብብ' : 'Read Terms'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="text-[#006B3F] underline"
                >
                  {lang === 'om' ? 'Mateenya dubbisi' : lang === 'am' ? 'ግላዊነት አንብብ' : 'Read Privacy Policy'}
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || !acceptedLegal}
            className="w-full py-3 px-4 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {busy
                ? '...'
                : lang === 'om'
                ? 'Akkaawuntii Bilisaan Uumi'
                : lang === 'am'
                ? 'ነፃ መለያ ፍጠር'
                : 'Create Free Account'}
            </span>
          </button>
        </form>
      )}

      {/* TAB 3: GOOGLE SIGN-IN */}
      {mode === 'google' && (
        <div className="p-4 rounded-2xl bg-[#FAF8F2] border border-[#ded7ca] space-y-3 text-center">
          <p className="text-xs text-[#4B5750] leading-relaxed">
            {lang === 'om'
              ? 'Akkaawuntii Google keetiin saffisaan seeni. Yoo imeeliin walfakkaatu duraan jiraate sirni walitti hidha.'
              : lang === 'am'
              ? 'በGoogle መለያዎ በፍጥነት ይግቡ። ኢሜይሉ ቀድሞ ካለ ስርዓቱ ወደ አንድ መለያ ያጣምረዋል።'
              : 'Continue quickly with Google. If your email already exists with password login, we link them to the same account.'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleLogin}
            className="w-full py-3 px-4 text-xs font-bold rounded-xl min-h-[44px] flex items-center justify-center gap-2 bg-white hover:bg-[#f4f1ea] text-[#143521] border border-[#006B3F] transition-colors disabled:opacity-50"
          >
            <LogIn className="w-4 h-4 text-[#006B3F]" />
            <span>{busy ? '...' : t.googleFallbackBtn}</span>
          </button>
        </div>
      )}

      {/* TAB 4: PHONE OTP (OPTION, NEVER THE ONLY OPTION) */}
      {mode === 'phone' && (
        <div className="space-y-3">
          {!confirmation ? (
            <form onSubmit={handleSendOtp} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {t.customerPhone} (09... / +2519...)
                </label>
                <input
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="0912345678 or +251912345678"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[44px]"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !phoneInput.trim()}
                className="w-full py-3 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Phone className="w-4 h-4 text-[#89e09d]" />
                <span>{busy ? '...' : t.sendOtpBtn}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmOtp} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {lang === 'om'
                    ? 'Koodii SMS Dijiitii 6 *'
                    : lang === 'am'
                    ? 'ባለ 6 አሃዝ የኤስኤምኤስ ኮድ *'
                    : '6-Digit SMS Code *'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-center text-base tracking-[0.3em] font-mono-numbers font-bold bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy || otpInput.length !== 6}
                  className="flex-1 py-3 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4 text-[#89e09d]" />
                  <span>{busy ? '...' : t.verifyOtpBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    resetRecaptcha();
                    setConfirmation(null);
                    setOtpInput('');
                    setInfoMsg('');
                  }}
                  className="px-3 py-3 text-xs font-semibold text-[#143521] bg-[#f4f1ea] hover:bg-[#eae4d6] rounded-xl min-h-[44px] flex items-center gap-1"
                  title="Change phone number"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Need Help? WhatsApp Assisted Account Support for users without email/SMS */}
      <div className="pt-3 border-t border-[#e5dfd2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span className="text-[#5d6a60]">
          {lang === 'om'
            ? 'Imeelii ykn ergaa SMS hin qabduu?'
            : lang === 'am'
            ? 'ኢሜይል ወይም SMS የለዎትም?'
            : 'No email or SMS access?'}
        </span>
        <a
          href={helpWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEF6F0] hover:bg-[#ddf0e2] text-[#006B3F] font-bold border border-[#C4E4C8] min-h-[44px]"
        >
          <MessageCircle className="w-4 h-4" />
          <span>
            {lang === 'om'
              ? 'Gargaarsa barbaaddaa? (WhatsApp)'
              : lang === 'am'
              ? 'እርዳታ ይፈልጋሉ? (WhatsApp)'
              : 'Need help? WhatsApp Support'}
          </span>
        </a>
      </div>
    </div>
  );
};

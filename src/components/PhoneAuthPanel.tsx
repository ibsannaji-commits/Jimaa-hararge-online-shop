import React, { useId, useState } from 'react';
import { ConfirmationResult } from 'firebase/auth';
import { LanguageCode } from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import { validateEthiopianPhoneInput } from '../utils/rateLimiter';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogIn,
  Phone,
  RefreshCw,
} from 'lucide-react';

interface PhoneAuthPanelProps {
  lang: LanguageCode;
  title?: string;
  subtitle?: string;
  onSuccess?: () => void;
}

export const PhoneAuthPanel: React.FC<PhoneAuthPanelProps> = ({
  lang,
  title,
  subtitle,
  onSuccess,
}) => {
  const t = translations[lang];
  const { sendPhoneOtp, confirmPhoneOtp, signInWithGoogle, resetRecaptcha } = useAuth();

  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const recaptchaContainerId = `recaptcha-box-${rawUid}`;

  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [smsFailed, setSmsFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSmsFailed(false);
    const phoneCheck = validateEthiopianPhoneInput(phoneInput, lang);
    if (!phoneCheck.valid) {
      setErrorMsg(phoneCheck.error || 'Enter a valid phone number.');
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
      setSmsFailed(true);
      const rawMsg = err instanceof Error ? err.message : 'SMS delivery failed.';
      setErrorMsg(
        lang === 'om'
          ? `Ergaan SMS hin milkoofne (${rawMsg}). Maaloo Google Account fayyadami.`
          : lang === 'am'
          ? `የኤስኤምኤስ መልዕክት አልተላከም (${rawMsg})። እባክዎ በGoogle ይቀጥሉ።`
          : `SMS verification could not complete (${rawMsg}). Use Google Fallback below.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await confirmPhoneOtp(confirmation, otpInput, lang);
      onSuccess?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleFallback = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signInWithGoogle(lang);
      onSuccess?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-left">
      <div className="text-center space-y-1">
        <div className="w-11 h-11 bg-[#ecf7ed] rounded-2xl flex items-center justify-center mx-auto text-[#1e582e]">
          <Phone className="w-5 h-5" />
        </div>
        <h2 className="text-lg sm:text-xl font-bold text-[#143521] font-display">
          {title || t.phoneAuthTitle}
        </h2>
        <p className="text-xs text-[#5d6a60] leading-relaxed max-w-sm mx-auto">
          {subtitle || t.phoneAuthSubtitle}
        </p>
      </div>

      {/* Invisible Firebase Phone Auth reCAPTCHA Mount */}
      <div id={recaptchaContainerId} />

      {infoMsg && (
        <div className="p-3 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] text-xs text-[#1e582e] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!confirmation ? (
        <form onSubmit={handleSendOtp} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1">
              {t.customerPhone} (Ethiopia: 09... / +2519...)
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

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#e5dfd2]" />
        <span className="shrink mx-3 text-[11px] uppercase font-bold text-[#7c897f]">
          {lang === 'om' ? 'YKN' : lang === 'am' ? 'ወይም' : 'OR'}
        </span>
        <div className="flex-grow border-t border-[#e5dfd2]" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleGoogleFallback}
        className={`w-full py-3 px-4 text-xs font-bold rounded-xl min-h-[44px] flex items-center justify-center gap-2 border transition-colors disabled:opacity-50 ${
          smsFailed
            ? 'bg-[#c2953e] hover:bg-[#aa8132] text-[#143521] border-[#9a6f1e]'
            : 'bg-white hover:bg-[#f4f1ea] text-[#143521] border-[#d6cec0]'
        }`}
      >
        <LogIn className="w-4 h-4 text-[#256338]" />
        <span>{t.googleFallbackBtn}</span>
      </button>
    </div>
  );
};

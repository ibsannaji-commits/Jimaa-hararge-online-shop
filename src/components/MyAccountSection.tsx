import React, { useEffect, useId, useState } from 'react';
import { ConfirmationResult } from 'firebase/auth';
import {
  LanguageCode,
  MarketplaceOrder,
  P2PChat,
  P2POrder,
  RegistrationFeeSettings,
  UserRole,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG, DEFAULT_REGISTRATION_SETTINGS } from '../data/initialData';
import {
  fetchOrdersForRole,
  fetchRegistrationSettings,
  submitRoleUpgradeRequest,
  updateMyAccountProfile,
  validateProofImageFile,
} from '../services/marketplaceService';
import { fetchP2POrdersForBuyer, getP2PStatusLabel } from '../services/p2pService';
import { subscribeMyP2PChats } from '../services/coinChatService';
import { P2PChatModal } from './P2PChatModal';
import { translateFirebaseAuthError, validateEthiopianPhoneInput } from '../utils/rateLimiter';
import { getOrderStatusBadgeClass, getOrderStatusLabel } from '../utils/orderHelpers';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquare,
  Package,
  Phone,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
  UserCheck,
  UserCog,
} from 'lucide-react';

interface MyAccountSectionProps {
  lang: LanguageCode;
  onChangeLang?: (nextLang: LanguageCode) => void;
  onOpenWallet?: (tab?: 'wallet' | 'buy' | 'terms') => void;
}

type AccountSubTab = 'profile' | 'security' | 'orders' | 'wallet_chat' | 'upgrade';

export const MyAccountSection: React.FC<MyAccountSectionProps> = ({
  lang,
  onChangeLang,
  onOpenWallet,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    profile,
    coinBalance,
    coinWallet,
    effectiveRole,
    linkedProviderIds,
    isSuperAdmin,
    isApproved,
    isVerifiedAccount,
    isSuspended,
    isAccountActive,
    resendVerificationEmail,
    reloadAuthUser,
    changeCurrentUserPassword,
    setPasswordForCurrentUser,
    linkGoogleToCurrentUser,
    sendPhoneLinkOtp,
    confirmPhoneLinkOtp,
    refreshProfile,
    signOut,
  } = useAuth();

  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const linkRecaptchaId = `link-recaptcha-${rawUid}`;

  const [subTab, setSubTab] = useState<AccountSubTab>('profile');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string; code?: string } | null>(null);

  // Profile Edit State
  const [displayName, setDisplayName] = useState(profile?.account.displayName || '');
  const [phone, setPhone] = useState(profile?.pii?.phone || firebaseUser?.phoneNumber || '');
  const [town, setTown] = useState(profile?.pii?.town || profile?.pii?.regionOrSubcity || '');
  const [businessName, setBusinessName] = useState(profile?.pii?.businessName || '');
  const [address, setAddress] = useState(profile?.pii?.address || '');
  const [payoutAccount, setPayoutAccount] = useState(profile?.pii?.payoutAccount || '');
  const [preferredLang, setPreferredLang] = useState<LanguageCode>(
    profile?.account.preferredLang || lang
  );

  // Password & Linking State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [linkEmail, setLinkEmail] = useState(firebaseUser?.email || profile?.pii?.email || '');
  const [linkPhoneInput, setLinkPhoneInput] = useState('');
  const [linkOtpInput, setLinkOtpInput] = useState('');
  const [linkConfirmation, setLinkConfirmation] = useState<ConfirmationResult | null>(null);

  // My Orders & Messages State
  const [myOrders, setMyOrders] = useState<MarketplaceOrder[]>([]);
  const [myP2POrders, setMyP2POrders] = useState<P2POrder[]>([]);
  const [myChats, setMyChats] = useState<P2PChat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  // Role Upgrade Request State (for free B2C accounts)
  const [regSettings, setRegSettings] = useState<RegistrationFeeSettings>(DEFAULT_REGISTRATION_SETTINGS);
  const [upgradeRole, setUpgradeRole] =
    useState<Exclude<UserRole, 'super_admin' | 'b2c_customer'>>('supplier');
  const [upgradeTown, setUpgradeTown] = useState(profile?.pii?.town || 'Booke');
  const [upgradeBusinessName, setUpgradeBusinessName] = useState(profile?.pii?.businessName || '');
  const [upgradeLicense, setUpgradeLicense] = useState(profile?.pii?.licenseNumber || '');
  const [upgradePayout, setUpgradePayout] = useState(profile?.pii?.payoutAccount || '');
  const [upgradeTxId, setUpgradeTxId] = useState('');
  const [upgradePaidETB, setUpgradePaidETB] = useState('200');
  const [upgradeScreenshot, setUpgradeScreenshot] = useState<File | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.account.displayName || '');
      setPhone(profile.pii?.phone || firebaseUser?.phoneNumber || '');
      setTown(profile.pii?.town || profile.pii?.regionOrSubcity || '');
      setBusinessName(profile.pii?.businessName || '');
      setAddress(profile.pii?.address || '');
      setPayoutAccount(profile.pii?.payoutAccount || '');
      if (profile.account.preferredLang) {
        setPreferredLang(profile.account.preferredLang);
      }
    }
  }, [profile, firebaseUser?.phoneNumber]);

  useEffect(() => {
    fetchRegistrationSettings().then((s) => {
      setRegSettings(s);
      const fee = s.fees[upgradeRole] ?? 200;
      setUpgradePaidETB(String(fee > 0 ? fee : 200));
    });
  }, []);

  useEffect(() => {
    const fee = regSettings.fees[upgradeRole] ?? (upgradeRole === 'agent' ? 0 : 200);
    if (fee > 0) setUpgradePaidETB(String(fee));
  }, [upgradeRole, regSettings]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeMyP2PChats(firebaseUser.uid, (chats) => {
      setMyChats(chats);
    });
    return () => unsub();
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (!firebaseUser || (subTab !== 'orders' && subTab !== 'profile')) return;
    let mounted = true;
    Promise.all([
      fetchOrdersForRole('b2c_customer', firebaseUser.uid).catch(() => []),
      fetchP2POrdersForBuyer(firebaseUser.uid).catch(() => []),
    ]).then(([ord, p2p]) => {
      if (!mounted) return;
      setMyOrders(ord);
      setMyP2POrders(p2p);
    });
    return () => {
      mounted = false;
    };
  }, [firebaseUser?.uid, subTab]);

  if (!firebaseUser || !profile) return null;

  const hasPasswordProvider = linkedProviderIds.includes('password');
  const hasGoogleProvider = linkedProviderIds.includes('google.com');
  const hasPhoneProvider = linkedProviderIds.includes('phone') || Boolean(firebaseUser.phoneNumber);
  const needsEmailVerification = Boolean(firebaseUser.email && !firebaseUser.emailVerified);

  const accountBadgeStatus = isSuspended
    ? 'SUSPENDED'
    : profile.account.approvalStatus === 'rejected' &&
      profile.account.requestedRole &&
      profile.account.requestedRole !== profile.account.role
    ? 'REJECTED'
    : !isAccountActive ||
      !isApproved ||
      (profile.account.requestedRole && profile.account.requestedRole !== profile.account.role)
    ? 'PENDING'
    : 'ACTIVE';

  const whatsAppHelpUrl = (() => {
    const msg =
      lang === 'om'
        ? `Akkam! Ani ${profile.account.displayName} (UID: ${firebaseUser.uid.slice(0, 8)}). Gargaarsa akkaawuntii kootii barbaada.`
        : lang === 'am'
        ? `ሰላም! እኔ ${profile.account.displayName} (UID: ${firebaseUser.uid.slice(0, 8)}) ነኝ። ስለ መለያዬ እርዳታ እፈልጋለሁ።`
        : `Hello! I am ${profile.account.displayName} (UID: ${firebaseUser.uid.slice(0, 8)}). I need help with my account.`;
    return `https://wa.me/${BUSINESS_CONFIG.whatsappWaMe}?text=${encodeURIComponent(msg)}`;
  })();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (phone.trim()) {
      const check = validateEthiopianPhoneInput(phone, lang);
      if (!check.valid) {
        setNotice({ type: 'error', text: check.error || 'Enter a valid phone number.' });
        return;
      }
    }
    setBusy(true);
    try {
      await updateMyAccountProfile({
        uid: firebaseUser.uid,
        displayName,
        phone: phone.trim() || undefined,
        previousPhone: profile.pii?.phone || '',
        town,
        preferredLang,
        businessName,
        address,
        payoutAccount,
      });
      onChangeLang?.(preferredLang);
      await refreshProfile();
      setNotice({
        type: 'success',
        text:
          preferredLang === 'om'
            ? 'Odeeffannoon akkaawuntii kee milkaa’inaan haaromfameera!'
            : preferredLang === 'am'
            ? 'የመለያ መረጃዎ በተሳካ ሁኔታ ተዘምኗል!'
            : 'Your profile has been updated!',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'email');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await resendVerificationEmail(lang);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? `Ergaan mirkaneessaa gara ${firebaseUser.email} ergameera.`
            : lang === 'am'
            ? `የማረጋገጫ ኢሜይል ወደ ${firebaseUser.email} ተልኳል።`
            : `Verification email sent to ${firebaseUser.email}.`,
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'email');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckEmailVerified = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const verified = await reloadAuthUser();
      setNotice({
        type: verified ? 'success' : 'error',
        text: verified
          ? lang === 'om'
            ? 'Imeeliin kee mirkanaa’eera!'
            : lang === 'am'
            ? 'ኢሜይልዎ ተረጋግጧል!'
            : 'Your email is now verified!'
          : lang === 'om'
          ? 'Imeeliin ammayyuu hin mirkanoofne. Linkii inbox kee keessa jiru cuqaasi.'
          : lang === 'am'
          ? 'ኢሜይሉ ገና አልተረጋገጠም። ኢሜይልዎ ውስጥ ያለውን ሊንክ ይጫኑ።'
          : 'Email not verified yet. Open the link sent to your inbox, then tap Refresh.',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'email');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleChangeOrSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPassword !== confirmNewPassword) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Jechi darbii haaraan wal hin simne.'
            : lang === 'am'
            ? 'አዲሱ የይለፍ ቃል አይመሳሰልም።'
            : 'New password and confirmation do not match.',
      });
      return;
    }
    setBusy(true);
    try {
      if (hasPasswordProvider) {
        await changeCurrentUserPassword(currentPassword, newPassword, lang);
      } else {
        await setPasswordForCurrentUser(linkEmail, newPassword, lang);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Jechi darbii kee milkaa’inaan jijjiirameera!'
            : lang === 'am'
            ? 'የይለፍ ቃልዎ በተሳካ ሁኔታ ተቀይሯል!'
            : hasPasswordProvider
            ? 'Password updated successfully!'
            : 'Email & password sign-in linked to your account!',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'email');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGoogle = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await linkGoogleToCurrentUser(lang);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Google Sign-In akkaawuntii keetti hidhameera!'
            : lang === 'am'
            ? 'Google መግቢያ ከመለያዎ ጋር ተገናኝቷል!'
            : 'Google account linked to this account!',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'google');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const check = validateEthiopianPhoneInput(linkPhoneInput, lang);
    if (!check.valid) {
      setNotice({ type: 'error', text: check.error || 'Enter a valid phone number.' });
      return;
    }
    setBusy(true);
    try {
      const conf = await sendPhoneLinkOtp(check.normalized, linkRecaptchaId, lang);
      setLinkConfirmation(conf);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Koodiin SMS dijiitii 6 ergameera.'
            : lang === 'am'
            ? 'ባለ 6 አሃዝ የSMS ኮድ ተልኳል።'
            : '6-digit SMS code sent to link your phone number.',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'phone');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPhoneLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkConfirmation) return;
    setNotice(null);
    setBusy(true);
    try {
      await confirmPhoneLinkOtp(linkConfirmation, linkOtpInput, linkPhoneInput, lang);
      setLinkConfirmation(null);
      setLinkOtpInput('');
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Lakkoofsi bilbilaa akkaawuntii keetti hidhameera!'
            : lang === 'am'
            ? 'ስልክ ቁጥርዎ ከመለያዎ ጋር ተገናኝቷል!'
            : 'Phone OTP linked to your account!',
      });
    } catch (err) {
      const tr = translateFirebaseAuthError(err, lang, 'phone');
      setNotice({ type: 'error', text: tr.message, code: tr.code });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRoleUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const fee = Number(regSettings.fees[upgradeRole] ?? (upgradeRole === 'agent' ? 0 : 200));
    if (fee > 0) {
      if (!upgradeTxId.trim()) {
        setNotice({ type: 'error', text: 'Telebirr Transaction ID is required.' });
        return;
      }
      if (!upgradeScreenshot) {
        setNotice({ type: 'error', text: 'Please select your Telebirr screenshot proof.' });
        return;
      }
    }
    setBusy(true);
    try {
      await submitRoleUpgradeRequest({
        uid: firebaseUser.uid,
        applicantName: profile.account.displayName,
        requestedRole: upgradeRole,
        businessName: upgradeBusinessName,
        licenseNumber: upgradeLicense,
        town: upgradeTown,
        payoutAccount: upgradePayout,
        transactionId: fee > 0 ? upgradeTxId.trim() : undefined,
        paymentDateTime: new Date().toISOString(),
        amountPaidETB: fee > 0 ? Number(upgradePaidETB) : undefined,
        screenshotFile: fee > 0 ? upgradeScreenshot : undefined,
      });
      setUpgradeTxId('');
      setUpgradeScreenshot(null);
      await refreshProfile();
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? `Gaaffiin gahee ${upgradeRole} ergameera — hayyama Super Admin eega.`
            : lang === 'am'
            ? `የ${upgradeRole} ጥያቄ ተልኳል — የአስተዳዳሪ ማረጋገጫ ይጠብቃል።`
            : `Role request (${upgradeRole}) submitted! Status is PENDING until Super Admin approves.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit role request.',
      });
    } finally {
      setBusy(false);
    }
  };

  const unreadMessagesCount = myChats.reduce((acc, chat) => {
    const isBuyer = chat.buyerId === firebaseUser.uid;
    return acc + (isBuyer ? chat.unreadByBuyer || 0 : chat.unreadBySeller || 0);
  }, 0);

  return (
    <div className="bg-white rounded-3xl border border-[#DFD9CA] p-4 sm:p-6 shadow-xs space-y-5">
      <div id={linkRecaptchaId} />

      {/* Top My Account Summary Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#EFECE1]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="text-[#006B3F] uppercase tracking-wide flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" />
              <span>
                {lang === 'om' ? 'Akkaawuntii Koo' : lang === 'am' ? 'የእኔ መለያ' : 'My Account'}
              </span>
            </span>
            <span
              className={`px-2 py-0.5 rounded font-mono-numbers text-[11px] ${
                accountBadgeStatus === 'ACTIVE'
                  ? 'bg-[#ecf7ed] text-[#1e582e]'
                  : accountBadgeStatus === 'SUSPENDED'
                  ? 'bg-[#fee2e2] text-[#991b1b]'
                  : 'bg-[#fef8e6] text-[#9a6f1e]'
              }`}
            >
              {accountBadgeStatus}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] ${
                isVerifiedAccount
                  ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                  : 'bg-[#FAF8F2] text-[#5d6a60] border border-[#DFD9CA]'
              }`}
            >
              {isVerifiedAccount ? `✓ ${t.verifiedBadgeLabel}` : t.unverifiedBadgeLabel}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#143521] font-display">
            {profile.account.displayName}
          </h2>
          <p className="text-xs text-[#5d6a60]">
            {profile.pii?.email || firebaseUser.email || '—'} ·{' '}
            <span className="font-mono-numbers">
              {profile.pii?.phone || firebaseUser.phoneNumber || 'No phone linked'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={whatsAppHelpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EEF6F0] hover:bg-[#dcf0e1] border border-[#C4E4C8] text-[#006B3F] text-xs font-bold flex items-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{lang === 'om' ? 'Gargaarsa' : lang === 'am' ? 'እርዳታ' : 'Need help?'}</span>
          </a>

          <button
            type="button"
            onClick={() => signOut()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fecaca] text-[#991b1b] text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.signOutBtn}</span>
          </button>
        </div>
      </div>

      {/* Email Verification Reminder Banner */}
      {needsEmailVerification && (
        <div className="p-4 rounded-2xl bg-[#fef8e6] border border-[#ebd08a] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-[#7c5812]">
            <Mail className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#143521]">
                {lang === 'om'
                  ? 'Imeelii kee mirkaneessi'
                  : lang === 'am'
                  ? 'ኢሜይልዎን ያረጋግጡ'
                  : 'Verify your email address'}
              </div>
              <p className="mt-0.5 text-[#5d6a60]">
                {lang === 'om'
                  ? `Linkiin mirkaneessaa gara ${firebaseUser.email} ergameera. Erga cuqaastee "Haaromsi" tuqi.`
                  : lang === 'am'
                  ? `ወደ ${firebaseUser.email} የተላከውን ሊንክ ይጫኑ እና "አድስ" የሚለውን ይንኩ።`
                  : `Confirm the verification link sent to ${firebaseUser.email}, then tap Refresh.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckEmailVerified}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#006B3F] text-white font-bold flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{lang === 'om' ? 'Haaromsi' : lang === 'am' ? 'አድስ' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleResendVerification}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#d6cec0] text-[#143521] font-bold"
            >
              {lang === 'om' ? 'Irra deebi’i ergi' : lang === 'am' ? 'እንደገና ላክ' : 'Resend email'}
            </button>
          </div>
        </div>
      )}

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap gap-1.5 bg-[#FAF8F2] p-1.5 rounded-2xl border border-[#DFD9CA]">
        {[
          {
            id: 'profile' as const,
            icon: UserCog,
            label: lang === 'om' ? 'Piroofaayilii' : lang === 'am' ? 'መገለጫ' : 'Profile',
          },
          {
            id: 'security' as const,
            icon: KeyRound,
            label:
              lang === 'om'
                ? 'Jecha Darbii & Hidhata'
                : lang === 'am'
                ? 'የይለፍ ቃል እና ማገናኛ'
                : 'Password & Linked',
          },
          {
            id: 'orders' as const,
            icon: Package,
            label:
              lang === 'om'
                ? `Ajajoota (${myOrders.length + myP2POrders.length})`
                : lang === 'am'
                ? `ትዕዛዞቼ (${myOrders.length + myP2POrders.length})`
                : `My Orders (${myOrders.length + myP2POrders.length})`,
          },
          {
            id: 'wallet_chat' as const,
            icon: Coins,
            label:
              lang === 'om'
                ? `Saantima (${coinBalance}) & Ergaa (${unreadMessagesCount})`
                : lang === 'am'
                ? `ሳንቲም (${coinBalance}) እና መልዕክት (${unreadMessagesCount})`
                : `Wallet (${coinBalance}) & Chat`,
          },
          ...(effectiveRole === 'b2c_customer' && !isSuperAdmin
            ? [
                {
                  id: 'upgrade' as const,
                  icon: ShieldCheck,
                  label:
                    lang === 'om'
                      ? 'Gahee Fooyyessi'
                      : lang === 'am'
                      ? 'ሚና ይጠይቁ'
                      : 'Request Role',
                },
              ]
            : []),
        ].map((tabItem) => {
          const IconComp = tabItem.icon;
          const active = subTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => {
                setNotice(null);
                setSubTab(tabItem.id);
              }}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                active
                  ? 'bg-[#006B3F] text-white shadow-xs'
                  : 'text-[#1C211E] hover:bg-white'
              }`}
            >
              <IconComp className="w-3.5 h-3.5 shrink-0" />
              <span>{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs space-y-1 border ${
            notice.type === 'success'
              ? 'bg-[#ecf7ed] text-[#1e582e] border-[#c4e4c8]'
              : 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca]'
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
          {notice.code && (
            <div className="pl-6 font-mono-numbers text-[11px]">
              Error code: <strong>{notice.code}</strong>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 1: EDIT OWN PROFILE */}
      {subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {t.customerName} *
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {t.customerPhone}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09..."
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Magaalaa / Bakka' : lang === 'am' ? 'ከተማ / አካባቢ' : 'Town / Location'}
              </label>
              <input
                type="text"
                value={town}
                onChange={(e) => setTown(e.target.value)}
                placeholder="Addis Ababa / Booke"
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Afaan Filatame'
                  : lang === 'am'
                  ? 'የተመረጠ ቋንቋ'
                  : 'Preferred Language'}
              </label>
              <select
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value as LanguageCode)}
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              >
                <option value="om">Afaan Oromoo</option>
                <option value="am">አማርኛ (Amharic)</option>
                <option value="en">English</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Maqaa Daldalaa / Suuqii (Filannoo)'
                  : lang === 'am'
                  ? 'የንግድ / ሱቅ ስም (አማራጭ)'
                  : 'Business / Shop Name (Optional)'}
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Akkaawuntii Kaffaltii (Telebirr / CBE)'
                  : lang === 'am'
                  ? 'የክፍያ ሂሳብ (ቴሌብር / ባንክ)'
                  : 'Payout Account (Optional)'}
              </label>
              <input
                type="text"
                value={payoutAccount}
                onChange={(e) => setPayoutAccount(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Teessoo / Mallattoo Geejjibaa'
                  : lang === 'am'
                  ? 'አድራሻ / የማድረሻ ቦታ'
                  : 'Delivery Address / Landmark'}
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005230] text-white text-xs font-bold flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {busy
                ? '...'
                : lang === 'om'
                ? 'Piroofaayilii Olkaa’i'
                : lang === 'am'
                ? 'መገለጫ አስቀምጥ'
                : 'Save Profile Changes'}
            </span>
          </button>
        </form>
      )}

      {/* SUBTAB 2: PASSWORD & LINKED SIGN-IN METHODS */}
      {subTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          {/* Change / Set Password Form */}
          <form
            onSubmit={handleChangeOrSetPassword}
            className="p-4 rounded-2xl bg-[#FAF8F2] border border-[#ded7ca] space-y-3"
          >
            <h3 className="font-bold text-sm text-[#143521] flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[#006B3F]" />
              <span>
                {hasPasswordProvider
                  ? lang === 'om'
                    ? 'Jecha Darbii Jijjiiri'
                    : lang === 'am'
                    ? 'የይለፍ ቃል ቀይር'
                    : 'Change Password'
                  : lang === 'om'
                  ? 'Imeelii + Jecha Darbii Hidhi'
                  : lang === 'am'
                  ? 'ኢሜይል + የይለፍ ቃል ያገናኙ'
                  : 'Set Email & Password for This Account'}
              </span>
            </h3>

            {hasPasswordProvider ? (
              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  {lang === 'om'
                    ? 'Jecha Darbii Ammaa *'
                    : lang === 'am'
                    ? 'አሁን ያለው የይለፍ ቃል *'
                    : 'Current Password *'}
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
                />
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  {t.emailLabel} *
                </label>
                <input
                  type="email"
                  required
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Jecha Darbii Haaraa (yoo xiqqaate 6) *'
                  : lang === 'am'
                  ? 'አዲስ የይለፍ ቃል (ቢያንስ 6) *'
                  : 'New Password (min 6 chars) *'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Jecha Darbii Haaraa Mirkaneessi *'
                  : lang === 'am'
                  ? 'አዲሱን የይለፍ ቃል ያረጋግጡ *'
                  : 'Confirm New Password *'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] py-2.5 bg-[#006B3F] text-white rounded-xl font-bold disabled:opacity-50"
            >
              {busy
                ? '...'
                : hasPasswordProvider
                ? lang === 'om'
                  ? 'Jecha Darbii Jijjiiri'
                  : lang === 'am'
                  ? 'የይለፍ ቃል ቀይር'
                  : 'Update Password'
                : lang === 'om'
                ? 'Jecha Darbii Kaa’i'
                : lang === 'am'
                ? 'የይለፍ ቃል አገናኝ'
                : 'Save & Link Password'}
            </button>
          </form>

          {/* Linked Sign-In Methods Card (One Account Per Person) */}
          <div className="p-4 rounded-2xl bg-[#FAF8F2] border border-[#ded7ca] space-y-3">
            <h3 className="font-bold text-sm text-[#143521] flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#006B3F]" />
              <span>
                {lang === 'om'
                  ? 'Karaalee Seensaa Akkaawuntii Kanaa'
                  : lang === 'am'
                  ? 'ከዚህ መለያ ጋር የተገናኙ መግቢያዎች'
                  : 'Linked Sign-In Methods (Single Account)'}
              </span>
            </h3>
            <p className="text-[#5d6a60] leading-relaxed">
              {lang === 'om'
                ? 'Karaa biraa akkaawuntii kanatti yoo hiite, bilbila, Google ykn imeeliin seenuun hundi gara akkaawuntii tokkichaatti seena.'
                : lang === 'am'
                ? 'ሁሉንም የመግቢያ ዘዴዎች ከአንድ መለያ ጋር በማገናኘት ተደጋጋሚ መለያ እንዳይፈጠር ይከላከላሉ።'
                : 'Attach Google, Email+Password, and Phone OTP to this same account so you never get duplicate accounts.'}
            </p>

            <div className="space-y-2">
              <div className="p-2.5 rounded-xl bg-white border border-[#e5dfd2] flex items-center justify-between gap-2">
                <span className="font-bold text-[#143521] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#006B3F]" />
                  <span>Email + Password</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                    hasPasswordProvider
                      ? 'bg-[#ecf7ed] text-[#1e582e]'
                      : 'bg-[#f4f1ea] text-[#637267]'
                  }`}
                >
                  {hasPasswordProvider ? 'Linked' : 'Use left form'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-[#e5dfd2] flex items-center justify-between gap-2">
                <span className="font-bold text-[#143521] flex items-center gap-1.5">
                  <LogIn className="w-3.5 h-3.5 text-[#006B3F]" />
                  <span>Google Sign-In</span>
                </span>
                {hasGoogleProvider ? (
                  <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold text-[11px]">
                    Linked
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLinkGoogle}
                    className="px-3 py-1.5 rounded-lg bg-[#006B3F] text-white font-bold text-[11px] min-h-[36px]"
                  >
                    {lang === 'om' ? 'Google Hidhi' : lang === 'am' ? 'Google አገናኝ' : 'Link Google'}
                  </button>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-[#e5dfd2] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#143521] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#006B3F]" />
                    <span>Phone OTP ({firebaseUser.phoneNumber || 'Unlinked'})</span>
                  </span>
                  {hasPhoneProvider && (
                    <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold text-[11px]">
                      Linked
                    </span>
                  )}
                </div>

                {!hasPhoneProvider && (
                  <form
                    onSubmit={linkConfirmation ? handleConfirmPhoneLink : handleSendPhoneLink}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    {!linkConfirmation ? (
                      <>
                        <input
                          type="tel"
                          required
                          value={linkPhoneInput}
                          onChange={(e) => setLinkPhoneInput(e.target.value)}
                          placeholder="0912345678"
                          className="flex-1 px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers min-h-[40px]"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-3 py-2 rounded-lg bg-[#143521] text-white font-bold min-h-[40px]"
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
                          value={linkOtpInput}
                          onChange={(e) =>
                            setLinkOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="123456"
                          className="flex-1 px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-center font-mono-numbers font-bold min-h-[40px]"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-3 py-2 rounded-lg bg-[#006B3F] text-white font-bold min-h-[40px]"
                        >
                          {t.verifyOtpBtn}
                        </button>
                      </>
                    )}
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: MY ORDERS (REGULAR + P2P) */}
      {subTab === 'orders' && (
        <div className="space-y-4 text-xs">
          {myOrders.length === 0 && myP2POrders.length === 0 ? (
            <p className="text-[#5d6a60] py-4 text-center">
              {lang === 'om'
                ? 'Ammatti ajajni galmaa’e hin jiru.'
                : lang === 'am'
                ? 'እስካሁን የተመዘገበ ትዕዛዝ የለም።'
                : 'You have not placed any orders yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-3.5 rounded-xl bg-[#FAF8F2] border border-[#DFD9CA] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-numbers font-bold text-[#006B3F]">
                      {ord.orderCode}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] ${getOrderStatusBadgeClass(
                        ord.status
                      )}`}
                    >
                      {getOrderStatusLabel(ord.status, lang)}
                    </span>
                  </div>
                  <div className="font-bold text-[#143521]">
                    {ord.productName} · {ord.quantity} {ord.salesUnit}
                  </div>
                  <div className="text-[#5d6a60]">
                    {ord.subcity} ·{' '}
                    {ord.subtotal !== null ? `${ord.subtotal.toLocaleString('en-ET')} ETB` : 'Gatii gaafadhu'}
                  </div>
                </div>
              ))}

              {myP2POrders.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-xl bg-[#EEF6F0] border border-[#C4E4C8] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-numbers font-bold text-[#006B3F]">
                      P2P · {p.orderCode}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white text-[#143521] font-bold text-[10px]">
                      {getP2PStatusLabel(p.status, lang)}
                    </span>
                  </div>
                  <div className="font-bold text-[#143521]">
                    {p.productTitle} · {p.quantity} {p.unit}
                  </div>
                  <div className="text-[#5d6a60] font-mono-numbers">
                    {p.totalAmount.toLocaleString('en-ET')} ETB
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: MY WALLET & MY MESSAGES */}
      {subTab === 'wallet_chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-5 p-4 rounded-2xl bg-[#FFFDF5] border border-[#D4AF37] space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#143521] flex items-center gap-1.5 text-sm">
                <Coins className="w-4 h-4 text-[#8A6D1B]" />
                <span>{t.walletTitle}</span>
              </span>
              <span className="text-xl font-bold font-mono-numbers text-[#006B3F]">
                {coinBalance} {t.coinsLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-[#5d6a60]">
              <div className="p-2 rounded-xl bg-white border border-[#EFECE1]">
                Purchased:{' '}
                <strong className="font-mono-numbers text-[#143521]">
                  {coinWallet?.totalPurchased ?? 0}
                </strong>
              </div>
              <div className="p-2 rounded-xl bg-white border border-[#EFECE1]">
                Spent:{' '}
                <strong className="font-mono-numbers text-[#143521]">
                  {coinWallet?.totalSpent ?? 0}
                </strong>
              </div>
            </div>
            {onOpenWallet && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onOpenWallet('wallet')}
                  className="flex-1 min-h-[44px] py-2 bg-[#006B3F] text-white rounded-xl font-bold"
                >
                  {lang === 'om' ? 'Wallet Bani' : lang === 'am' ? 'ቦርሳ ክፈት' : 'Open Ledger'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWallet('buy')}
                  className="flex-1 min-h-[44px] py-2 bg-[#D4AF37] text-[#143521] rounded-xl font-bold"
                >
                  {t.buyCoinsBtn}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 p-4 rounded-2xl bg-[#FAF8F2] border border-[#DFD9CA] space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-[#143521] flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[#006B3F]" />
                <span>
                  {lang === 'om'
                    ? `Ergaawwan Koo (${myChats.length})`
                    : lang === 'am'
                    ? `መልዕክቶቼ (${myChats.length})`
                    : `My Chat Messages (${myChats.length})`}
                </span>
              </span>
            </div>

            {myChats.length === 0 ? (
              <p className="text-[#5d6a60] py-3">
                {lang === 'om'
                  ? 'Haasaan P2P ammaaf hin jiru.'
                  : lang === 'am'
                  ? 'እስካሁን የP2P ውይይት የለም።'
                  : 'No chat threads yet.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {myChats.map((chat) => {
                  const isBuyer = chat.buyerId === firebaseUser.uid;
                  const unread = isBuyer ? chat.unreadByBuyer : chat.unreadBySeller;
                  const peerName = isBuyer ? chat.sellerName : chat.buyerName;
                  return (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => setActiveChatId(chat.id)}
                      className="w-full text-left p-3 rounded-xl bg-white hover:bg-[#EEF6F0] border border-[#DFD9CA] flex items-center justify-between gap-2 min-h-[44px]"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#143521] truncate">
                          {peerName} · {chat.listingTitle}
                        </div>
                        <div className="text-[11px] text-[#5d6a60] truncate">
                          {chat.lastMessageText || 'Open conversation'}
                        </div>
                      </div>
                      {unread > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#006B3F] text-white font-mono-numbers font-bold text-[10px] shrink-0">
                          {unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 5: UPGRADE ROLE FROM FREE B2C CUSTOMER */}
      {subTab === 'upgrade' && effectiveRole === 'b2c_customer' && !isSuperAdmin && (
        <form onSubmit={handleSubmitRoleUpgrade} className="space-y-4 text-xs p-4 rounded-2xl bg-[#FAF8F2] border border-[#DFD9CA]">
          <div>
            <h3 className="font-bold text-sm text-[#143521]">
              {lang === 'om'
                ? 'Gahee Dabalataa Gaafadhu (SUPPLIER / AGENT / B2B / PEER_SELLER)'
                : lang === 'am'
                ? 'ተጨማሪ የገበያ ሚና ይጠይቁ (SUPPLIER / AGENT / B2B / PEER_SELLER)'
                : 'Request an Upgraded Marketplace Role'}
            </h3>
            <p className="text-[#5d6a60] mt-0.5">
              {profile.account.requestedRole && profile.account.requestedRole !== 'b2c_customer'
                ? `Current requested role: ${profile.account.requestedRole.toUpperCase()} (${profile.account.approvalStatus.toUpperCase()})`
                : 'Your role stays B2C_CUSTOMER until Super Admin reviews and approves your request.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Requested Role *</label>
              <select
                value={upgradeRole}
                onChange={(e) =>
                  setUpgradeRole(e.target.value as Exclude<UserRole, 'super_admin' | 'b2c_customer'>)
                }
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              >
                <option value="supplier">{t.roleSupplier} ({regSettings.fees.supplier ?? 200} ETB)</option>
                <option value="b2b_customer">{t.roleB2B} ({regSettings.fees.b2b_customer ?? 200} ETB)</option>
                <option value="agent">{t.roleAgent} ({regSettings.fees.agent ?? 0} ETB)</option>
                <option value="peer_seller">{t.rolePeerSeller} ({regSettings.fees.peer_seller ?? 200} ETB)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">Town *</label>
              <input
                type="text"
                required
                value={upgradeTown}
                onChange={(e) => setUpgradeTown(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">Business Name</label>
              <input
                type="text"
                value={upgradeBusinessName}
                onChange={(e) => setUpgradeBusinessName(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">License / TIN (Private · Optional)</label>
              <input
                type="text"
                value={upgradeLicense}
                onChange={(e) => setUpgradeLicense(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#143521] mb-1">Payout Account (Telebirr / CBE)</label>
              <input
                type="text"
                value={upgradePayout}
                onChange={(e) => setUpgradePayout(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl min-h-[44px]"
              />
            </div>
          </div>

          {(regSettings.fees[upgradeRole] ?? (upgradeRole === 'agent' ? 0 : 200)) > 0 && (
            <div className="p-3.5 rounded-xl bg-[#fdf8ec] border border-[#e5c987] space-y-3">
              <div className="font-bold text-[#143521]">
                Telebirr / EBIRR: <span className="font-mono-numbers">{regSettings.telebirrNumber}</span> ·{' '}
                {regSettings.fees[upgradeRole]} ETB
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={upgradeTxId}
                  onChange={(e) => setUpgradeTxId(e.target.value)}
                  placeholder="Transaction ID *"
                  className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers uppercase min-h-[44px]"
                />
                <input
                  type="number"
                  required
                  value={upgradePaidETB}
                  onChange={(e) => setUpgradePaidETB(e.target.value)}
                  placeholder="Amount ETB *"
                  className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[44px]"
                />
              </div>
              <label className="flex items-center justify-between gap-2 p-2.5 bg-white border border-dashed border-[#c2953e] rounded-xl cursor-pointer min-h-[44px]">
                <span className="truncate font-semibold text-[#143521]">
                  {upgradeScreenshot
                    ? upgradeScreenshot.name
                    : 'Upload Telebirr payment screenshot (PNG/JPG <= 5MB) *'}
                </span>
                <Upload className="w-4 h-4 text-[#9a6f1e] shrink-0" />
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (!f) return setUpgradeScreenshot(null);
                    try {
                      validateProofImageFile(f);
                      setUpgradeScreenshot(f);
                    } catch (err) {
                      setNotice({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Invalid file',
                      });
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#006B3F] text-white font-bold disabled:opacity-50"
          >
            {busy
              ? '...'
              : lang === 'om'
              ? 'Gaaffii Role Ergi'
              : lang === 'am'
              ? 'ሚና ጥያቄ ላክ'
              : 'Submit Role Request'}
          </button>
        </form>
      )}

      {activeChatId && (
        <P2PChatModal
          lang={lang}
          initialChatId={activeChatId}
          onClose={() => setActiveChatId(null)}
          onOpenBuyCoins={() => {
            setActiveChatId(null);
            onOpenWallet?.('buy');
          }}
        />
      )}
    </div>
  );
};

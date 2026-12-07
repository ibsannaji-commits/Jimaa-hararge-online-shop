import React, { useEffect, useState } from 'react';
import {
  CoinLedgerEntry,
  CoinPaymentMethod,
  CoinPurchaseRequest,
  CoinSettings,
  LanguageCode,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_COIN_SETTINGS } from '../data/initialData';
import { translations } from '../utils/translations';
import { validateProofImageFile } from '../services/marketplaceService';
import {
  acceptCoinTermsOnWallet,
  fetchCoinSettings,
  fetchMyCoinLedger,
  fetchMyCoinPurchases,
  resubmitCoinPurchaseRequest,
  submitCoinPurchaseRequest,
} from '../services/coinChatService';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  FileText,
  History,
  Lock,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Upload,
  Wallet,
  X,
} from 'lucide-react';

export type WalletModalTab = 'wallet' | 'buy' | 'terms';

interface CoinWalletModalProps {
  lang: LanguageCode;
  initialTab?: WalletModalTab;
  onClose: () => void;
  onOpenPortal: () => void;
}

export const CoinWalletModal: React.FC<CoinWalletModalProps> = ({
  lang,
  initialTab = 'wallet',
  onClose,
  onOpenPortal,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    profile,
    coinWallet,
    coinBalance,
    isAccountActive,
    isSuspended,
    refreshWallet,
    signInWithGoogle,
  } = useAuth();

  const [tab, setTab] = useState<WalletModalTab>(initialTab);
  const [settings, setSettings] = useState<CoinSettings>(DEFAULT_COIN_SETTINGS);
  const [ledger, setLedger] = useState<CoinLedgerEntry[]>([]);
  const [purchases, setPurchases] = useState<CoinPurchaseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Terms acceptance checkbox
  const [termsChecked, setTermsChecked] = useState(false);

  // Buy Coins form state
  const [coinAmount, setCoinAmount] = useState('10');
  const [paymentMethod, setPaymentMethod] = useState<CoinPaymentMethod>('TELEBIRR');
  const [txId, setTxId] = useState('');
  const [amountPaidETB, setAmountPaidETB] = useState('100');
  const [paymentDateTime, setPaymentDateTime] = useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [copiedNum, setCopiedNum] = useState(false);

  // Resubmit rejected request state
  const [resubmitTarget, setResubmitTarget] = useState<CoinPurchaseRequest | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const cfg = await fetchCoinSettings();
      setSettings(cfg);
      const coinsNum = Math.max(1, Math.floor(Number(coinAmount) || 10));
      setAmountPaidETB(String(coinsNum * cfg.coinPriceETB));

      if (firebaseUser) {
        const [led, pur] = await Promise.all([
          fetchMyCoinLedger(firebaseUser.uid),
          fetchMyCoinPurchases(firebaseUser.uid),
        ]);
        setLedger(led);
        setPurchases(pur);
      } else {
        setLedger([]);
        setPurchases([]);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load coin wallet.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [firebaseUser?.uid]);

  const handleCoinAmountChange = (val: string) => {
    setCoinAmount(val);
    const n = Math.floor(Number(val) || 0);
    if (n > 0) {
      setAmountPaidETB(String(Number((n * settings.coinPriceETB).toFixed(2))));
    }
  };

  const handleCopyNumber = () => {
    const clean = settings.receivingNumber.replace(/\s+/g, '');
    navigator.clipboard.writeText(clean);
    setCopiedNum(true);
    setTimeout(() => setCopiedNum(false), 2000);
  };

  const handleSelectProof = (file: File | null) => {
    if (!file) {
      setProofFile(null);
      setProofPreviewUrl('');
      return;
    }
    try {
      validateProofImageFile(file);
      setProofFile(file);
      setProofPreviewUrl(URL.createObjectURL(file));
      setNotice(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid proof image file.',
      });
    }
  };

  const handleAcceptTerms = async () => {
    if (!firebaseUser) return;
    if (!termsChecked) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo jalqaba saanduqa walii galtee mallatteessi.'
            : lang === 'am'
            ? 'እባክዎ መጀመሪያ የመስማሚያ ሳጥኑን ምልክት ያድርጉ።'
            : 'Please check the acceptance box first.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await acceptCoinTermsOnWallet(firebaseUser.uid, 'v1-draft');
      await refreshWallet();
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Seerri Kooyinii (Draft) mirkanaa’eera! Amma kooyinii bituu dandeessa.'
            : lang === 'am'
            ? 'የኮይን ደንብ (ረቂቅ) ጸድቋል! አሁን ኮይን መግዛት ይችላሉ።'
            : 'Coin & Paid Chat Terms (Draft) accepted! You can now purchase coins.',
      });
      setTab('buy');
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to accept terms.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBuyCoinsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    if (!resubmitTarget && !proofFile) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo suuraa ragaa kaffaltii Telebirr ykn EBIRR olkaa’i.'
            : lang === 'am'
            ? 'እባክዎ የTelebirr ወይም EBIRR የክፍያ ደረሰኝ ስክሪንሾት ይስቀሉ።'
            : 'Please upload your Telebirr or EBIRR payment screenshot proof.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      if (resubmitTarget) {
        await resubmitCoinPurchaseRequest({
          existingPurchase: resubmitTarget,
          coinAmount: Number(coinAmount),
          amountPaidETB: Number(amountPaidETB),
          paymentMethod,
          transactionId: txId,
          paymentDateTime,
          screenshotFile: proofFile,
          coinSettings: settings,
        });
        setResubmitTarget(null);
        setNotice({
          type: 'success',
          text:
            lang === 'om'
              ? 'Gaaffiin kooyinii kee haaromsamee Admin bira gaheera!'
              : lang === 'am'
              ? 'የኮይን ግዢ ጥያቄዎ በድጋሚ ለአስተዳዳሪ ተልኳል!'
              : 'Coin purchase resubmitted and pending Super Admin approval.',
        });
      } else if (proofFile) {
        await submitCoinPurchaseRequest({
          uid: firebaseUser.uid,
          userName: profile.account.displayName,
          coinAmount: Number(coinAmount),
          amountPaidETB: Number(amountPaidETB),
          paymentMethod,
          transactionId: txId,
          paymentDateTime,
          screenshotFile: proofFile,
          coinSettings: settings,
        });
        setNotice({
          type: 'success',
          text:
            lang === 'om'
              ? 'Gaaffiin bituu kooyinii galmaa’eera! Erga Admin mirkaneessee kooyiniin boorsaa kee keessa seena.'
              : lang === 'am'
              ? 'የኮይን ግዢ ጥያቄዎ ተመዝግቧል! አስተዳዳሪው ሲያጸድቀው ኮይኖቹ ወደ ቦርሳዎ ይገባሉ።'
              : 'Coin purchase request submitted (PENDING)! Coins credit automatically once Super Admin approves.',
        });
      }

      setTxId('');
      setProofFile(null);
      setProofPreviewUrl('');
      await Promise.all([loadData(), refreshWallet()]);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Coin purchase submission failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const termsAccepted = Boolean(coinWallet?.coinTermsAcceptedAt);
  const expectedETB = Math.max(0, Math.floor(Number(coinAmount) || 0) * settings.coinPriceETB);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-[#fcfbf9] rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-[#ded7ca]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="bg-[#143521] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5 text-[#f0d494]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-display truncate">
                {t.walletTitle}
              </h2>
              <p className="text-[11px] text-[#cfe0d3] truncate">
                1 {t.coinsLabel} = {settings.coinPriceETB} ETB · 1 {t.coinsLabel} / {settings.charsPerCoin} chars
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {firebaseUser && (
              <div className="px-2.5 py-1 rounded-xl bg-white/10 border border-white/15 text-xs font-mono-numbers font-bold text-[#f0d494]">
                {coinBalance} {t.coinsLabel}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white min-w-[36px] min-h-[36px] flex items-center justify-center"
              aria-label="Close wallet"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-white border-b border-[#eee8db] flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('wallet')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap min-h-[40px] ${
              tab === 'wallet'
                ? 'bg-[#143521] text-white'
                : 'bg-[#f4f1ea] text-[#4a574d] hover:text-[#143521]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>
              {lang === 'om' ? 'Boorsaa & Tarree' : lang === 'am' ? 'ቦርሳ እና ታሪክ' : 'Balance & Ledger'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab('buy')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap min-h-[40px] ${
              tab === 'buy'
                ? 'bg-[#143521] text-white'
                : 'bg-[#f4f1ea] text-[#4a574d] hover:text-[#143521]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-[#c2953e]" />
            <span>{t.buyCoinsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap min-h-[40px] ${
              tab === 'terms'
                ? 'bg-[#143521] text-white'
                : 'bg-[#f4f1ea] text-[#4a574d] hover:text-[#143521]'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>
              {lang === 'om' ? 'Seera (Draft)' : lang === 'am' ? 'ደንብ (ረቂቅ)' : 'Coin Terms (Draft)'}
            </span>
          </button>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="ml-auto p-2 rounded-xl bg-[#f4f1ea] text-[#143521] min-w-[36px] min-h-[36px] flex items-center justify-center shrink-0"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 text-xs">
          {notice && (
            <div
              className={`p-3.5 rounded-xl flex items-center gap-2 ${
                notice.type === 'success'
                  ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                  : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {/* TAB 3: DRAFT COIN & CHAT TERMS (Accessible even before login so users can read rules) */}
          {tab === 'terms' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#fdf8ec] border border-[#e5c987] text-[#8a6116] font-bold flex items-start gap-2">
                <FileText className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div>{t.coinTermsTitle}</div>
                  <p className="text-[11px] font-normal mt-0.5">
                    {lang === 'om'
                      ? 'WIXINEE (DRAFT) — Abbaan qabeenyaa akka ilaaluuf qophaa’e. Kooyinii bituun dura dubbistee mirkaneessuu qabda.'
                      : lang === 'am'
                      ? 'ረቂቅ (DRAFT) — ለባለቤት ግምገማ የተዘጋጀ። ኮይን ከመግዛትዎ በፊት አንብበው መስማማት አለብዎት።'
                      : 'DRAFT FOR OWNER REVIEW — You must review and accept these terms before submitting your first coin purchase.'}
                  </p>
                </div>
              </div>

              {/* Dynamic Rule Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 bg-white rounded-xl border border-[#ded7ca]">
                  <span className="text-[10px] uppercase font-bold text-[#6e7d72] block">
                    {lang === 'om' ? 'Gatii Kooyinii' : lang === 'am' ? 'የኮይን ዋጋ' : 'Coin Price'}
                  </span>
                  <strong className="text-sm font-mono-numbers text-[#143521]">
                    1 {t.coinsLabel} = {settings.coinPriceETB} ETB
                  </strong>
                </div>
                <div className="p-3 bg-white rounded-xl border border-[#ded7ca]">
                  <span className="text-[10px] uppercase font-bold text-[#6e7d72] block">
                    {lang === 'om' ? 'Baasii Ergaa' : lang === 'am' ? 'የመልዕክት ዋጋ' : 'Message Cost'}
                  </span>
                  <strong className="text-sm font-mono-numbers text-[#143521]">
                    1 / {settings.charsPerCoin} chars
                  </strong>
                </div>
                <div className="p-3 bg-white rounded-xl border border-[#ded7ca]">
                  <span className="text-[10px] uppercase font-bold text-[#6e7d72] block">
                    {lang === 'om' ? 'Karaa Kaffaltii' : lang === 'am' ? 'የክፍያ መንገድ' : 'Payment Methods'}
                  </span>
                  <strong className="text-sm text-[#143521]">Telebirr &amp; EBIRR Only</strong>
                </div>
              </div>

              <div className="p-4 bg-white rounded-2xl border border-[#ded7ca] space-y-3 leading-relaxed text-[#3f4d42]">
                <div>
                  <h3 className="font-bold text-[#143521]">1. Afaan Oromoo (Wixinee / Draft)</h3>
                  <ul className="list-disc pl-5 space-y-1 mt-1">
                    <li>
                      Gatiin kooyinii tokkoon {settings.coinPriceETB} ETB dha (Admin jijjiiruu danda’a).
                      Ergaan hanga qubee {settings.charsPerCoin} (Unicode) kooyinii 1 kaffalchiisa; sana olitti
                      qubee {settings.charsPerCoin}tti kooyinii 1 dabalata (ol siqee lakkaa’ama). Ergaawwan sirnaa bilisa.
                    </li>
                    <li>
                      Kaffaltiin kooyinii <strong>Telebirr</strong> fi <strong>EBIRR</strong> qofaan gara lakkoofsaa{' '}
                      <strong>{settings.receivingNumber}</strong>tti raawwatama. Hanga Admin ragaa kaffaltii
                      mirkaneessutti statusiin PENDING ta’a. ID kaffaltii irra deebi’anii fayyadamuun dhorkaadha.
                    </li>
                    <li>
                      Kooyiniin erga mirkanaa’ee gara boorsaa kee seenee booda gara birriitti hin deebi’u (non-refundable),
                      dogoggora sirnaatiin yoo ta’e malee Admin qofatu deebisa.
                    </li>
                    <li>
                      Haasaa P2P keessatti hanga ajajni Escrow platform irratti mirkanaa’utti lakkoofsa bilbilaa,
                      WhatsApp, Telegram ykn imeelii barreessuun dhorkameera.
                    </li>
                  </ul>
                </div>

                <div className="border-t border-[#eee8db] pt-3">
                  <h3 className="font-bold text-[#143521]">2. አማርኛ (ረቂቅ / Draft)</h3>
                  <ul className="list-disc pl-5 space-y-1 mt-1">
                    <li>
                      1 ኮይን = {settings.coinPriceETB} ብር (በአስተዳዳሪ ሊስተካከል ይችላል)። እስከ {settings.charsPerCoin} ዩኒኮድ
                      ፊደላት ያለው መልዕክት 1 ኮይን ያስከፍላል፤ ከዚያ በላይ ለእያንዳንዱ {settings.charsPerCoin} ፊደላት 1 ኮይን
                      ተጨምሮ ይቆጠራል። የስርዓት መልዕክቶች ነፃ ናቸው።
                    </li>
                    <li>
                      ኮይን መግዛት የሚቻለው በ<strong>Telebirr</strong> እና <strong>EBIRR</strong> ብቻ ወደ{' '}
                      <strong>{settings.receivingNumber}</strong> በመላክ ነው። አስተዳዳሪ እስኪያጸድቅ ድረስ PENDING ይሆናል።
                      አንድን የክፍያ መለያ ቁጥር (TxID) በድጋሚ መጠቀም አይቻልም።
                    </li>
                    <li>
                      የጸደቀ ኮይን ወደ ገንዘብ አይመለስም (non-refundable)፤ የስርዓት ስህተት ሲኖር ግን በአስተዳዳሪ ብቻ ማስተካከያ
                      ወይም ተመላሽ ይደረጋል።
                    </li>
                    <li>
                      ትዕዛዝ በኤስክሮ እስኪረጋገጥ ድረስ በውይይት ውስጥ ስልክ ቁጥር፣ WhatsApp፣ Telegram ወይም ኢሜይል መላክ
                      የተከለከለ ነው።
                    </li>
                  </ul>
                </div>

                <div className="border-t border-[#eee8db] pt-3">
                  <h3 className="font-bold text-[#143521]">3. English (Draft Policy)</h3>
                  <ul className="list-disc pl-5 space-y-1 mt-1">
                    <li>
                      Each coin currently costs {settings.coinPriceETB} ETB (configurable by Admin). A chat
                      message up to {settings.charsPerCoin} Unicode characters costs 1 coin; longer messages
                      cost 1 coin per {settings.charsPerCoin} characters rounded up. System notices are free.
                    </li>
                    <li>
                      Coins may be purchased via <strong>Telebirr</strong> or <strong>EBIRR</strong> only using
                      receiving number <strong>{settings.receivingNumber}</strong>. Purchases stay PENDING until
                      Super Admin verifies the uploaded screenshot and unique transaction ID.
                    </li>
                    <li>
                      Approved coin balances are non-refundable into cash once credited; refunds/adjustments for
                      disputes or technical errors are handled strictly by Super Admin in the append-only ledger.
                    </li>
                    <li>
                      Phone numbers, WhatsApp/Telegram links, and emails are blocked in P2P chat until an escrow
                      order is confirmed on the platform. Abuse or off-platform circumvention may result in suspension.
                    </li>
                  </ul>
                </div>
              </div>

              {firebaseUser && (
                <div className="p-4 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
                  {termsAccepted ? (
                    <div className="flex items-center gap-2 text-[#1e582e] font-bold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Accepted on {new Date(coinWallet!.coinTermsAcceptedAt!).toLocaleString()} ({coinWallet?.coinTermsVersion || 'v1-draft'})
                      </span>
                    </div>
                  ) : (
                    <>
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={termsChecked}
                          onChange={(e) => setTermsChecked(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[#143521]"
                        />
                        <span className="font-semibold text-[#143521]">
                          {lang === 'om'
                            ? 'Seera Kooyinii, gatii ergaa, kaffaltii Telebirr/EBIRR fi dhorkaa bilbilaa (Draft) dubbisee fudhadheera.'
                            : lang === 'am'
                            ? 'የኮይን ዋጋ፣ የመልዕክት ክፍያ፣ የTelebirr/EBIRR ግዢ እና የውይይት ደንቡን (ረቂቅ) አንብቤ ተስማምቻለሁ።'
                            : 'I have read and accept the Coin & Paid P2P Chat Terms & Refund Policy (Draft).'}
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={busy || !termsChecked}
                        onClick={handleAcceptTerms}
                        className="w-full py-3 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[44px] disabled:opacity-50"
                      >
                        {busy ? 'Saving...' : 'Accept Terms & Continue to Buy Coins'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Authentication / Account Activation Gate for Wallet & Buy Tabs */}
          {tab !== 'terms' && !firebaseUser && (
            <div className="p-6 bg-white rounded-2xl border border-[#ded7ca] text-center space-y-3">
              <Lock className="w-8 h-8 text-[#c2953e] mx-auto" />
              <h3 className="text-base font-bold text-[#143521]">Sign in to open your Coins Wallet</h3>
              <p className="text-[#637267]">
                Your coin balance, ledger, and paid P2P chat purchases are tied securely to your verified account.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-5 py-2.5 bg-[#143521] text-white font-bold rounded-xl min-h-[44px]"
              >
                Sign in with Google
              </button>
            </div>
          )}

          {tab !== 'terms' && firebaseUser && (!profile || !isAccountActive || isSuspended) && (
            <div className="p-5 bg-[#fdf8ec] border border-[#e5c987] rounded-2xl space-y-3">
              <div className="flex items-center gap-2 font-bold text-[#9a6f1e]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {isSuspended
                    ? 'Your account is currently suspended.'
                    : 'Complete & activate your marketplace account first'}
                </span>
              </div>
              <p className="text-[#5d6a60]">
                {isSuspended
                  ? profile?.account.suspendedReason || 'Contact Super Admin for review.'
                  : 'Complete registration in Account / Portal so you can buy coins and chat with Peer Sellers.'}
              </p>
              {!isSuspended && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPortal();
                  }}
                  className="px-4 py-2 bg-[#143521] text-white font-bold rounded-xl min-h-[42px]"
                >
                  Open Account / Portal
                </button>
              )}
            </div>
          )}

          {/* TAB 1: WALLET BALANCE & APPEND-ONLY LEDGER */}
          {tab === 'wallet' && firebaseUser && profile && isAccountActive && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3.5 bg-white rounded-2xl border border-[#ded7ca]">
                  <span className="text-[11px] text-[#6e7d72] block">Current Balance</span>
                  <strong className="text-xl font-bold font-mono-numbers text-[#143521]">
                    {coinBalance}
                  </strong>
                  <span className="text-[10px] text-[#6e7d72] block">
                    ≈ {(coinBalance * settings.coinPriceETB).toLocaleString('en-ET')} ETB
                  </span>
                </div>
                <div className="p-3.5 bg-white rounded-2xl border border-[#ded7ca]">
                  <span className="text-[11px] text-[#6e7d72] block">Purchased</span>
                  <strong className="text-lg font-bold font-mono-numbers text-[#1e582e]">
                    +{coinWallet?.totalPurchased ?? 0}
                  </strong>
                </div>
                <div className="p-3.5 bg-white rounded-2xl border border-[#ded7ca]">
                  <span className="text-[11px] text-[#6e7d72] block">Spent in Chat</span>
                  <strong className="text-lg font-bold font-mono-numbers text-[#9a6f1e]">
                    -{coinWallet?.totalSpent ?? 0}
                  </strong>
                </div>
                <div className="p-3.5 bg-white rounded-2xl border border-[#ded7ca]">
                  <span className="text-[11px] text-[#6e7d72] block">Refunded</span>
                  <strong className="text-lg font-bold font-mono-numbers text-[#143521]">
                    +{coinWallet?.totalRefunded ?? 0}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-[#ecf7ed] border border-[#c4e4c8]">
                <span className="text-[#1e582e] font-semibold">
                  Need more coins for P2P chat? (1 coin = {settings.coinPriceETB} ETB)
                </span>
                <button
                  type="button"
                  onClick={() => setTab('buy')}
                  className="px-4 py-2 bg-[#143521] text-white font-bold rounded-xl min-h-[40px]"
                >
                  {t.buyCoinsBtn}
                </button>
              </div>

              {/* Append-Only Ledger History */}
              <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
                <div className="p-3.5 border-b border-[#eee8db] flex items-center justify-between">
                  <h3 className="font-bold text-[#143521] flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#c2953e]" />
                    <span>Append-Only Coin Ledger ({ledger.length})</span>
                  </h3>
                  <span className="text-[10px] text-[#6e7d72]">Immutable audit trail</span>
                </div>

                {ledger.length === 0 ? (
                  <p className="p-5 text-center text-[#6e7d72]">
                    No coin wallet transactions yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#eee8db] max-h-64 overflow-y-auto">
                    {ledger.map((item) => (
                      <div key={item.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                item.entryType === 'BUY' || item.entryType === 'REFUND'
                                  ? 'bg-[#ecf7ed] text-[#1e582e]'
                                  : item.entryType === 'SPEND'
                                  ? 'bg-[#fdf8ec] text-[#9a6f1e]'
                                  : 'bg-[#f4f1ea] text-[#143521]'
                              }`}
                            >
                              {item.entryType}
                            </span>
                            <span className="text-[10px] font-mono-numbers text-[#6e7d72]">
                              {new Date(item.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-[#143521] font-medium mt-1 break-words">
                            {item.reason}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono-numbers font-bold text-sm ${
                              item.coinDelta >= 0 ? 'text-[#1e582e]' : 'text-[#991b1b]'
                            }`}
                          >
                            {item.coinDelta >= 0 ? `+${item.coinDelta}` : item.coinDelta}
                          </div>
                          <div className="text-[10px] font-mono-numbers text-[#6e7d72]">
                            Bal: {item.balanceAfter}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BUY COINS (TELEBIRR & EBIRR ONLY) */}
          {tab === 'buy' && firebaseUser && profile && isAccountActive && !isSuspended && (
            <div className="space-y-4">
              {!termsAccepted ? (
                <div className="p-4 bg-[#fdf8ec] border border-[#e5c987] rounded-2xl space-y-3">
                  <div className="font-bold text-[#9a6f1e]">
                    {lang === 'om'
                      ? 'Seera Kooyinii (Draft) dura mirkaneessi'
                      : lang === 'am'
                      ? 'መጀመሪያ የኮይን ደንብ (ረቂቅ) ይስማሙ'
                      : 'Accept Coin & Chat Terms (Draft) first'}
                  </div>
                  <p className="text-[#5d6a60]">
                    1 {t.coinsLabel} = {settings.coinPriceETB} ETB · 1 {t.coinsLabel} per {settings.charsPerCoin} chars · Telebirr &amp; EBIRR only.
                  </p>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsChecked}
                      onChange={(e) => setTermsChecked(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#143521]"
                    />
                    <span className="font-semibold text-[#143521]">
                      {lang === 'om'
                        ? 'Seera Kooyinii fi Haasaa P2P (Draft) nan fudhadha.'
                        : lang === 'am'
                        ? 'የኮይን እና የP2P ውይይት ደንቡን (ረቂቅ) እስማማለሁ።'
                        : 'I accept the Coin & Paid Chat Terms (Draft).'}
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || !termsChecked}
                      onClick={handleAcceptTerms}
                      className="px-4 py-2 bg-[#143521] text-white font-bold rounded-xl min-h-[42px] disabled:opacity-50"
                    >
                      Accept &amp; Unlock Purchase Form
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('terms')}
                      className="px-4 py-2 bg-white border border-[#d6cec0] text-[#143521] font-bold rounded-xl min-h-[42px]"
                    >
                      Read Full Draft Policy
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleBuyCoinsSubmit}
                  className="p-4 bg-white rounded-2xl border border-[#ded7ca] space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#143521]">
                      {resubmitTarget
                        ? `Resubmit Coin Purchase (Tx: ${resubmitTarget.transactionId})`
                        : lang === 'om'
                        ? 'Kooyinii Telebirr ykn EBIRR’n Biti'
                        : lang === 'am'
                        ? 'በTelebirr ወይም EBIRR ኮይን ይግዙ'
                        : 'Buy Coins via Telebirr or EBIRR Only'}
                    </h3>
                    {resubmitTarget && (
                      <button
                        type="button"
                        onClick={() => setResubmitTarget(null)}
                        className="text-[11px] font-bold text-[#991b1b] underline"
                      >
                        Cancel Resubmit
                      </button>
                    )}
                  </div>

                  {/* Receiving Number Box */}
                  <div className="p-3 rounded-xl bg-[#fdf8ec] border border-[#e5c987] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#9a6f1e] block">
                        Telebirr &amp; EBIRR Receiving Number
                      </span>
                      <div className="text-sm font-bold font-mono-numbers text-[#143521]">
                        {settings.receivingNumber} · {settings.receivingAccountName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyNumber}
                      className="px-3 py-1.5 bg-[#143521] text-white rounded-lg font-bold flex items-center gap-1 min-h-[36px]"
                    >
                      {copiedNum ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedNum ? t.copiedText : 'Copy number'}</span>
                    </button>
                  </div>

                  {/* Coin Packages + Custom Input */}
                  <div>
                    <label className="block font-semibold text-[#143521] mb-1.5">
                      Choose Coin Amount ({settings.coinPriceETB} ETB / coin) *
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {[5, 10, 25, 50, 100].map((pack) => (
                        <button
                          key={pack}
                          type="button"
                          onClick={() => handleCoinAmountChange(String(pack))}
                          className={`px-3 py-1.5 rounded-xl font-bold font-mono-numbers border min-h-[38px] ${
                            Number(coinAmount) === pack
                              ? 'bg-[#143521] text-white border-[#143521]'
                              : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                          }`}
                        >
                          {pack} Coins ({pack * settings.coinPriceETB} ETB)
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#637267] mb-1">
                          Coins Quantity *
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={coinAmount}
                          onChange={(e) => handleCoinAmountChange(e.target.value)}
                          className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers font-bold"
                        />
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] flex flex-col justify-center">
                        <span className="text-[10px] font-bold uppercase text-[#1e582e]">
                          Total To Pay
                        </span>
                        <span className="text-base font-bold font-mono-numbers text-[#143521]">
                          {expectedETB.toLocaleString('en-ET')} ETB
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Payment Method: Strictly TELEBIRR or EBIRR */}
                  <div>
                    <label className="block font-semibold text-[#143521] mb-1.5">
                      Allowed Payment Method (Telebirr &amp; EBIRR Only) *
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(['TELEBIRR', 'EBIRR'] as CoinPaymentMethod[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethod(m)}
                          className={`py-2.5 px-3 rounded-xl font-bold border min-h-[42px] ${
                            paymentMethod === m
                              ? 'bg-[#143521] text-white border-[#143521]'
                              : 'bg-[#faf9f6] text-[#4a574d] border-[#d6cec0]'
                          }`}
                        >
                          {m === 'TELEBIRR' ? 'Telebirr' : 'EBIRR'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold text-[#143521] mb-1">
                        Transaction ID *
                      </label>
                      <input
                        type="text"
                        required
                        value={txId}
                        onChange={(e) => setTxId(e.target.value)}
                        placeholder="e.g. TX998877"
                        className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#143521] mb-1">
                        Amount Paid (ETB) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        required
                        value={amountPaidETB}
                        onChange={(e) => setAmountPaidETB(e.target.value)}
                        className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#143521] mb-1">
                        Payment Date/Time *
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={paymentDateTime}
                        onChange={(e) => setPaymentDateTime(e.target.value)}
                        className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center justify-between gap-2 p-3 bg-[#faf9f6] border border-dashed border-[#c2953e] rounded-xl cursor-pointer">
                      <span className="flex items-center gap-2 font-semibold text-[#143521] truncate">
                        <Upload className="w-4 h-4 text-[#9a6f1e] shrink-0" />
                        <span className="truncate">
                          {proofFile
                            ? `${proofFile.name} (${(proofFile.size / 1024).toFixed(0)} KB)`
                            : resubmitTarget
                            ? 'Optional: Upload New Screenshot (<= 5 MB)'
                            : 'Upload Telebirr/EBIRR Screenshot (Image <= 5 MB) *'}
                        </span>
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => handleSelectProof(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    {proofPreviewUrl && (
                      <img
                        src={proofPreviewUrl}
                        alt="Coin purchase proof"
                        className="mt-2 max-h-32 rounded-xl border border-[#d6cec0] object-contain"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[44px] disabled:opacity-50"
                  >
                    {busy
                      ? 'Submitting...'
                      : resubmitTarget
                      ? 'Resubmit Coin Purchase Proof'
                      : 'Submit Coin Purchase (Pending Admin Approval)'}
                  </button>
                </form>
              )}

              {/* My Coin Purchase History */}
              <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
                <div className="p-3.5 border-b border-[#eee8db] font-bold text-[#143521]">
                  My Coin Purchase Requests ({purchases.length})
                </div>
                {purchases.length === 0 ? (
                  <p className="p-4 text-[#6e7d72]">No coin purchase requests submitted yet.</p>
                ) : (
                  <div className="divide-y divide-[#eee8db]">
                    {purchases.map((p) => (
                      <div key={p.id} className="p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#143521] font-mono-numbers">
                              +{p.coinAmount} {t.coinsLabel} ({p.amountPaidETB} ETB)
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#f4f1ea] text-[10px] font-bold">
                              {p.paymentMethod}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              p.status === 'APPROVED'
                                ? 'bg-[#ecf7ed] text-[#1e582e]'
                                : p.status === 'REJECTED'
                                ? 'bg-[#fef2f2] text-[#991b1b]'
                                : 'bg-[#fdf8ec] text-[#9a6f1e]'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5d6a60] font-mono-numbers">
                          TxID: {p.transactionId} · {p.paymentDateTime}
                        </div>
                        {p.status === 'REJECTED' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b]">
                            <span>Reason: {p.rejectionReason || 'Verification failed'}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setResubmitTarget(p);
                                setCoinAmount(String(p.coinAmount));
                                setAmountPaidETB(String(p.amountPaidETB));
                                setPaymentMethod(p.paymentMethod);
                                setTxId(p.transactionId);
                              }}
                              className="px-3 py-1 bg-[#143521] text-white rounded-lg font-bold"
                            >
                              Resubmit
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { Mail, MapPin, Copy, Check, Lock, MessageSquare, ShieldCheck } from 'lucide-react';

interface ContactPageProps {
  lang: LanguageCode;
  onOpenDirectory?: () => void;
  onOpenPortal?: () => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({
  lang,
  onOpenDirectory,
  onOpenPortal,
}) => {
  const t = translations[lang];

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [sentSuccess, setSentSuccess] = useState(false);

  const serviceArea =
    lang === 'om'
      ? BUSINESS_CONFIG.serviceAreaOm
      : lang === 'am'
      ? BUSINESS_CONFIG.serviceAreaAm
      : BUSINESS_CONFIG.serviceAreaEn;

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePlatformInquiry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMessage.trim()) return;
    setSentSuccess(true);
    setFormMessage('');
  };

  return (
    <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#c2953e] uppercase tracking-wider mb-2">
          <span>{BUSINESS_CONFIG.shopName}</span>
          <span aria-hidden="true">·</span>
          <span>{serviceArea}</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#143521] font-display mb-3">
          {t.contactTitle}
        </h1>
        <p className="text-sm sm:text-base text-[#59665c]">{t.contactSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] shadow-xs">
            <span className="text-xs font-semibold text-[#6e7d72] uppercase tracking-wider block mb-1">
              {t.businessOwnerLabel}
            </span>
            <div className="text-xl font-bold text-[#143521] font-display">
              {BUSINESS_CONFIG.ownerName}
            </div>
            <p className="text-xs text-[#526054] mt-1">
              {lang === 'om'
                ? 'Abbaa daldalaa Jimaa Hararge & Qindeessaa B2B/B2C'
                : lang === 'am'
                ? 'ባለቤት እና የB2B/B2C ገበያ አስተባባሪ'
                : 'Founder & Zero-Inventory Marketplace Director, Addis Ababa'}
            </p>
          </div>

          {/* Protected Contact Rule: Coins Chat Before Confirmation */}
          <div className="p-5 bg-[#fdf8ec] rounded-2xl border border-[#e5c987] shadow-xs space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-white text-[#9a6f1e] flex items-center justify-center shrink-0 border border-[#ebdcba]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-xs space-y-1">
                <h2 className="text-sm font-bold text-[#143521]">
                  {lang === 'om'
                    ? 'Qunnamtii Nageenyaa (Coins Chat)'
                    : lang === 'am'
                    ? 'ደህንነቱ የተጠበቀ ግንኙነት (Coins Chat)'
                    : 'Protected On-Platform Communication'}
                </h2>
                <p className="text-[#6d5422] leading-relaxed">{t.contactViaCoinsNotice}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl flex items-center gap-1.5 min-h-[40px]"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#f0d494]" />
                  <span>{t.chatSellerBtn} ({t.navDirectory})</span>
                </button>
              )}
              {onOpenPortal && (
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="px-3.5 py-2 text-xs font-bold text-[#143521] bg-white hover:bg-[#faf8f2] border border-[#d6cec0] rounded-xl flex items-center gap-1.5 min-h-[40px]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1e582e]" />
                  <span>{t.navPortal}</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] shadow-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#fdf2e9] text-[#b06000] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="truncate max-w-[200px] sm:max-w-xs">
                <span className="text-xs font-medium text-[#728276] block">{t.emailLabel}</span>
                <a
                  href={`mailto:${BUSINESS_CONFIG.email}`}
                  className="text-sm font-bold text-[#143521] hover:underline truncate block"
                >
                  {BUSINESS_CONFIG.email}
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={() => copyToClipboard(BUSINESS_CONFIG.email, 'email')}
              className="px-3 py-1.5 text-xs font-semibold text-[#143521] bg-[#f4f1ea] hover:bg-[#eae4d7] rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
            >
              {copiedKey === 'email' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1e582e]" />
                  <span>{t.copiedText}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.copyText}</span>
                </>
              )}
            </button>
          </div>

          <div className="p-5 bg-[#f6f3ec] rounded-2xl border border-[#ded7ca] flex items-center gap-3.5 text-xs text-[#526054]">
            <MapPin className="w-5 h-5 text-[#c2953e] shrink-0" />
            <div>
              <span className="font-bold text-[#143521] block">
                {t.serviceLocationLabel}: {serviceArea}
              </span>
              <span>
                {lang === 'om'
                  ? 'Kutaalee magaalaa Finfinnee hunda keessatti geejjibni ni qindeeffama.'
                  : lang === 'am'
                  ? 'በአዲስ አበባ ሁሉም ክፍለ ከተሞች ፈጣን አቅርቦት ይቀናጃል።'
                  : 'Direct dispatch across all sub-cities in Addis Ababa, Ethiopia.'}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#ded7ca] p-6 sm:p-8 shadow-sm">
          <h2 className="text-xl font-bold text-[#143521] font-display mb-1">
            {lang === 'om'
              ? 'Gaaffii Gabaa Ergi'
              : lang === 'am'
              ? 'የገበያ ጥያቄ ይላኩ'
              : 'On-Platform Support & Chat'}
          </h2>
          <p className="text-xs text-[#627165] mb-6">
            {t.contactViaCoinsNotice}
          </p>

          {sentSuccess && (
            <div className="p-3 bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8] rounded-xl text-xs flex items-center gap-2 mb-4">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'om'
                  ? 'Galatoomi! Chaatii Coins ykn Portal keessatti gurguraa waliin haasa’i.'
                  : lang === 'am'
                  ? 'እናመሰግናለን! በኮይን ውይይት ወይም ፖርታል በኩል ይገናኙ።'
                  : 'Message noted! For real-time seller replies, use Coins Chat in the Directory or sign in to Portal.'}
              </span>
            </div>
          )}

          <form onSubmit={handlePlatformInquiry} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {t.customerName}
              </label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Maqaa / Name..."
                className="w-full px-3.5 py-2.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-1">
                {lang === 'om'
                  ? 'Ergaa ykn Gaaffii Kee *'
                  : lang === 'am'
                  ? 'መልእክትዎ ወይም ጥያቄዎ *'
                  : 'Your Message / Inquiry *'}
              </label>
              <textarea
                required
                rows={4}
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                placeholder={
                  lang === 'om'
                    ? 'Gosa jimaa barbaaddu, baay\'ina, fi bakka geejjibaa asitti barreessi...'
                    : lang === 'am'
                    ? 'የሚፈልጉትን ዝርያ፣ ብዛት እና አድራሻዎን እዚህ ይጻፉ...'
                    : 'Describe the variety, B2B/B2C quantity, and your location in Addis Ababa...'
                }
                className="w-full px-3.5 py-2.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="flex-1 py-3 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px] flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-[#89e09d]" />
                <span>{t.chatSellerBtn} / Inquiry</span>
              </button>
              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="py-3 px-4 text-xs font-bold text-[#143521] bg-[#fdf8ec] border border-[#e5c987] hover:bg-[#f7eccd] rounded-xl min-h-[44px]"
                >
                  {t.dailyPriceBoardTitle}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </section>
  );
};

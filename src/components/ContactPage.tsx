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
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8A6D1B] uppercase tracking-wider mb-2">
          <span>{BUSINESS_CONFIG.shopName}</span>
          <span aria-hidden="true">·</span>
          <span>{serviceArea}</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1C211E] font-display mb-3">
          {t.contactTitle}
        </h1>
        <p className="text-sm sm:text-base text-[#4B5750]">{t.contactSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-4">
          <div className="p-5 bg-white rounded-2xl border border-[#DFD9CA] shadow-xs">
            <span className="text-xs font-semibold text-[#4B5750] uppercase tracking-wider block mb-1">
              {t.businessOwnerLabel}
            </span>
            <div className="text-xl font-bold text-[#006B3F] font-display">
              {BUSINESS_CONFIG.ownerName}
            </div>
            <p className="text-xs text-[#4B5750] mt-1">
              {lang === 'om'
                ? 'Abbaa daldalaa Jimaa Hararge & Qindeessaa B2B/B2C'
                : lang === 'am'
                ? 'ባለቤት እና የB2B/B2C ገበያ አስተባባሪ'
                : 'Founder & Zero-Inventory Marketplace Director, Addis Ababa'}
            </p>
          </div>

          {/* Protected Contact Rule: Coins Chat Before Confirmation */}
          <div className="p-5 bg-[#FCF7E8] rounded-2xl border border-[#D4AF37] shadow-xs space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-white text-[#8A6D1B] flex items-center justify-center shrink-0 border border-[#DFD9CA]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-xs space-y-1">
                <h2 className="text-sm font-bold text-[#1C211E]">
                  {lang === 'om'
                    ? 'Qunnamtii Nageenyaa (Coins Chat)'
                    : lang === 'am'
                    ? 'ደህንነቱ የተጠበቀ ግንኙነት (Coins Chat)'
                    : 'Protected On-Platform Communication'}
                </h2>
                <p className="text-[#5E4A16] leading-relaxed">{t.contactViaCoinsNotice}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl flex items-center gap-1.5 min-h-[40px]"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{t.chatSellerBtn} ({t.navDirectory})</span>
                </button>
              )}
              {onOpenPortal && (
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="px-3.5 py-2 text-xs font-bold text-[#006B3F] bg-white hover:bg-[#FAF8F2] border border-[#DFD9CA] rounded-xl flex items-center gap-1.5 min-h-[40px]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2E8B57]" />
                  <span>{t.navPortal}</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#DFD9CA] shadow-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FCF7E8] text-[#8A6D1B] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="truncate max-w-[200px] sm:max-w-xs">
                <span className="text-xs font-medium text-[#4B5750] block">{t.emailLabel}</span>
                <a
                  href={`mailto:${BUSINESS_CONFIG.email}`}
                  className="text-sm font-bold text-[#006B3F] hover:underline truncate block"
                >
                  {BUSINESS_CONFIG.email}
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={() => copyToClipboard(BUSINESS_CONFIG.email, 'email')}
              className="px-3 py-1.5 text-xs font-semibold text-[#006B3F] bg-[#F3EFE4] hover:bg-[#EAE4D4] rounded-lg transition-colors flex items-center gap-1.5 shrink-0 min-h-[36px]"
            >
              {copiedKey === 'email' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#2E8B57]" />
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

          <div className="p-5 bg-[#F3EFE4] rounded-2xl border border-[#DFD9CA] flex items-center gap-3.5 text-xs text-[#4B5750]">
            <MapPin className="w-5 h-5 text-[#8A6D1B] shrink-0" />
            <div>
              <span className="font-bold text-[#1C211E] block">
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

        <div className="lg:col-span-6 bg-white rounded-3xl border border-[#DFD9CA] p-6 sm:p-8 shadow-sm">
          <h2 className="text-xl font-bold text-[#1C211E] font-display mb-1">
            {lang === 'om'
              ? 'Gaaffii Gabaa Ergi'
              : lang === 'am'
              ? 'የገበያ ጥያቄ ይላኩ'
              : 'On-Platform Support & Chat'}
          </h2>
          <p className="text-xs text-[#4B5750] mb-6">
            {t.contactViaCoinsNotice}
          </p>

          {sentSuccess && (
            <div className="p-3 bg-[#EDF6F0] text-[#006B3F] border border-[#BBDAC6] rounded-xl text-xs flex items-center gap-2 mb-4">
              <Check className="w-4 h-4 shrink-0 text-[#2E8B57]" />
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
              <label className="block text-xs font-semibold text-[#1C211E] mb-1">
                {t.customerName}
              </label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Maqaa / Name..."
                className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F2] border border-[#D4CCB8] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006B3F]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C211E] mb-1">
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
                className="w-full px-3.5 py-2.5 text-xs bg-[#FAF8F2] border border-[#D4CCB8] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#006B3F]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="flex-1 py-3 px-4 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px] flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.chatSellerBtn} / Inquiry</span>
              </button>
              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="py-3 px-4 text-xs font-bold text-[#1C211E] bg-[#FCF7E8] border border-[#D4AF37] hover:bg-[#F7ECCD] rounded-xl min-h-[44px]"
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

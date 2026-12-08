import React, { useState } from 'react';
import { LanguageCode } from '../types';
import { BUSINESS_CONFIG } from '../data/initialData';
import { FileText, Lock, ShieldCheck, X } from 'lucide-react';

export type LegalDocTab = 'terms' | 'privacy';

interface LegalPagesModalProps {
  lang: LanguageCode;
  initialTab?: LegalDocTab;
  onClose: () => void;
}

interface LegalSection {
  title: string;
  body: string;
}

const TERMS_CONTENT: Record<LanguageCode, { heading: string; draftBanner: string; sections: LegalSection[] }> = {
  om: {
    heading: 'Seera fi Haalduree Tajaajilaa — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT: Seerri kun abbaa waltajjiitiin (Ibsa Naaji) mirkanaa’ee fooyya’uu danda’a.',
    sections: [
      {
        title: '1. Kaffaltii Galmee fi Mirkaneessa Akkaawuntii',
        body: 'Dhiyeessitoonni (Supplier), Maamiltoonni B2B/B2C, Bakka Bu’oonni (Agent), fi Gurgurtoonni P2P kaffaltii galmee Telebirr (0944 615 768) yoo kaffalchiisu kaffaluu qabu. Ragaa fi Transaction IDn irra deebiin fayyadamuu hin danda’u; hanga SUPER_ADMIN mirkaneessutti akkaawuntiin PENDING_PAYMENT_REVIEW irra tura.',
      },
      {
        title: '2. Ajaja B2C, B2B fi Basmati (Jimaa Goggogaa)',
        body: 'Waltajjiin kun kuusa malee (zero-inventory) oomishaalee Harargee fi Basmati (kg qofa) walqunnamsiisa. Gatiin yoo dhiyeessaan galchee SUPER_ADMIN mirkaneesse malee hin mul’atu ("Gatii gaafadhu" jedhama). Ajajni haqame (cancelled) ykn hin kaffalamne (unpaid) koomishinii hin maddisiisu.',
      },
      {
        title: '3. Kaffaltii Telebirr, EBIRR fi Baankii',
        body: 'Kaffaltiin hundi lakkoofsa eenyummaa gurgurtaa (TxID) fi suuraa ragaa qulqulluun mirkanaa’a. TxID tokko yeroo lama fayyadamuun seeraan dhoorkamaadha.',
      },
      {
        title: '4. Haquu Ajajaa fi Deebii Maallaqaa',
        body: 'Ajajni osoo hin geeffamin dura haqamuu ni danda’a. Kaffaltiin P2P Escrow ergaa duraan hin mirkanoofne yoo ta’e Admin’n qoratamee murtaa’a.',
      },
      {
        title: '5. Coins Wallet fi Chaatii Kaffaltii',
        body: 'Gatiin ka’umsaa (Admin’n jijjiiramuu danda’u): 1 Coin = 10 ETB. Ergaan arfii Unicode hanga 160 Coin 1 kaffalchiisa. Ergaan chaatii fi hir’inni wallet opireeshinii tokkoon (atomic) raawwatama. Lakkoofsa bilbilaa ykn WhatsApp erguu duraan ajajni hin mirkanoofnetti hin hayyamamu.',
      },
      {
        title: '6. Gabaa P2P fi Escrow',
        body: 'Gatiin P2P Admin’n mirkanaa’uu qaba. Maallaqni hanga gurguraan geessuu fi bitaan mirkaneessutti Platform irratti qabama; booda koomishinii Admin’n murtaa’e hir’ifamee gurguraaf kaffalama. Bitaan madaallii kennuu fi gabaasuu danda’a.',
      },
      {
        title: '7. Mirkaneessa (Mirkanaa’e) fi Suuraa ID',
        body: 'Dhiyeessitoonni gosa jimaa dhiyeessan galmeessuuf sadarkaa VERIFIED (Mirkanaa’e) argachuu qabu. Suuraan ID fi TIN uummataaf gonkumaa hin mul’atu.',
      },
      {
        title: '8. Miidiyaa Basmati fi Karoora (FREE / PREMIUM / Filatamaa / Beeksisa)',
        body: 'Miidiyaan Basmati (suuraa/viidiyoo) hayyama Admin booda mul’ata. Tajaajilli FREE guutuutti bilisaa fi jiraataa dha. Karoorri PREMIUM yoo yeroon xumurame daataa tokko osoo hin balleessin ofumaan gara FREE’tti deebi’a. Beeksisa (Sponsor Banners) SUPER_ADMIN qofatu galcha. Oduun fayyaa ykn ergaa biyya alaa (export) hin hayyamamu.',
      },
    ],
  },
  am: {
    heading: 'የአገልግሎት ውል እና ደንቦች — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT (ረቂቅ)፡ ይህ ውል በባለቤቱ (Ibsa Naaji) ተገምግሞ ሊሻሻል ይችላል።',
    sections: [
      {
        title: '1. የምዝገባ ክፍያ እና የመለያ ማረጋገጫ',
        body: 'አቅራቢዎች፣ የB2B/B2C ደንበኞች፣ ወኪሎች እና የP2P ሻጮች በአስተዳዳሪ የተወሰነውን የምዝገባ ክፍያ በቴሌብር (0944 615 768) ይከፍላሉ። የግብይት መለያ (TxID) ዳግም መጠቀም የተከለከለ ነው፤ SUPER_ADMIN እስኪያጸድቀው መለያው በPENDING_PAYMENT_REVIEW ሁኔታ ይቆያል።',
      },
      {
        title: '2. የB2C፣ B2B እና ባስማቲ (ደረቅ ጫት) ትዕዛዞች',
        body: 'የሐረርጌ ትኩስ ጫት (በፍሬ እና በኪሎ) እና ባስማቲ (በኪሎ ብቻ) ይሸጣሉ። ዋጋ በአቅራቢ ቀርቦ በSUPER_ADMIN ካልጸደቀ በስተቀር "Gatii gaafadhu" (ዋጋ ይጠይቁ) ተብሎ ይታያል። የተሰረዙ ወይም ያልተከፈለባቸው ትዕዛዞች ኮሚሽን አያመነጩም።',
      },
      {
        title: '3. የቴሌብር፣ EBIRR እና የባንክ ክፍያዎች',
        body: 'ክፍያዎች በሙሉ በትክክለኛ TxID እና ስክሪንሾት ይረጋገጣሉ። ተመሳሳይ የTxID ቁጥር በተደጋጋሚ ማስገባት በሲስተም ተዘግቷል።',
      },
      {
        title: '4. ትዕዛዝ መሰረዝ እና ተመላሽ',
        body: 'ትዕዛዝ ከመላኩ በፊት ሊሰረዝ ይችላል። በP2P Escrow ውስጥ ክርክር ሲኖር ዋና አስተዳዳሪው በመረጃ መሰረት ይወስናል።',
      },
      {
        title: '5. የCoins ዋሌት እና የሚከፈልበት P2P ውይይት',
        body: 'መነሻ ደንብ (በአስተዳዳሪ ሊቀየር የሚችል)፡ 1 ኮይን = 10 ብር። እስከ 160 Unicode ፊደል ያለው መልዕክት 1 ኮይን ያስከፍላል። ኮይን መቀነስ እና መልዕክት መላክ በአንድ የማይነጣጠል (atomic) ሂደት ይፈጸማሉ። ትዕዛዝ ከመረጋገጡ በፊት ስልክ ቁጥር ወይም የውጭ መገናኛ መላክ የተከለከለ ነው።',
      },
      {
        title: '6. የP2P ገበያ እና Escrow',
        body: 'የP2P ዋጋ በአስተዳዳሪ ሳይጸድቅ አይታይም። የገዢ ክፍያ በመድረኩ ተይዞ ሻጩ ካደረሰ እና ገዢው ካረጋገጠ በኋላ የP2P ኮሚሽን ተቀንሶ ለሻጩ ይከፈላል።',
      },
      {
        title: '7. ማረጋገጫ (VERIFIED) እና የመታወቂያ ፎቶ',
        body: 'አቅራቢዎች ምርት ለማቅረብ VERIFIED ("Mirkanaa’e") መሆን አለባቸው። መታወቂያ ፎቶ እና TIN ለሕዝብ በፍጹም አይታዩም።',
      },
      {
        title: '8. የሚዲያ ማዕከል፣ ዕቅዶች (FREE / PREMIUM) እና ማስታወቂያ (Beeksisa)',
        body: 'የባስማቲ ፎቶ/ቪዲዮ በአስተዳዳሪ ሲጸድቅ ብቻ ይታያል። FREE ዕቅድ ሁሉንም ዋና አገልግሎቶች በነፃ ያቆያል። PREMIUM ዕቅድ ሲያልቅ ውሂብ ሳይጠፋ በራሱ ወደ FREE ይመለሳል። የስፖንሰር ባነሮችን የሚያስገባው SUPER_ADMIN ብቻ ነው። የጤና ወይም የውጭ ሀገር ንግድ (export) ማስታወቂያ አይፈቀድም።',
      },
    ],
  },
  en: {
    heading: 'Terms & Conditions — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT FOR OWNER REVIEW: Subject to confirmation and updates by platform owner Ibsa Naaji.',
    sections: [
      {
        title: '1. Registration Fees & Account Verification',
        body: 'Suppliers, B2B/B2C Customers, Agents, and Peer Sellers pay the Admin-configured Telebirr registration fee (0944 615 768) when applicable. Reused Transaction IDs are automatically blocked. Accounts start in PENDING_PAYMENT_REVIEW until verified by SUPER_ADMIN.',
      },
      {
        title: '2. B2C, B2B & Basmati (Dried Khat) Orders',
        body: 'Jimaa Hararge operates a zero-inventory dispatch marketplace covering 7 fresh Hararghe varieties (firii / Tacoree kg) and 5 Basmati dried khat grades (kg only). Unapproved prices never appear; items show "Gatii gaafadhu" until a VERIFIED supplier submits and SUPER_ADMIN approves pricing. Commissions accrue strictly on completed & paid orders.',
      },
      {
        title: '3. Telebirr, EBIRR & Bank Payments',
        body: 'All platform fee, coin, subscription, featured slot, and P2P escrow payments require valid receipt Transaction IDs and screenshot proofs. Reused TxIDs across any flow are rejected at both client and database levels.',
      },
      {
        title: '4. Cancellations & Refunds',
        body: 'Cancelled or unpaid marketplace orders generate zero supplier or agent commissions. P2P Escrow disputes are adjudicated by SUPER_ADMIN before releasing payout.',
      },
      {
        title: '5. Coins Wallet & Paid P2P Chat',
        body: 'Starter rate (Admin-editable): 1 Coin = 10 ETB. Messages up to 160 Unicode characters cost 1 Coin (rounded up per 160 characters). Coin deduction, ledger append, and message write execute atomically. Pre-confirmation contact sharing is restricted until an order is confirmed.',
      },
      {
        title: '6. P2P Marketplace & Escrow',
        body: 'P2P seller prices require Admin approval prior to listing display. Buyer funds are held in platform escrow and released minus the Admin-set P2P commission only after seller delivery, buyer confirmation, and Admin payout approval. Buyers can rate sellers; Admin may suspend violators.',
      },
      {
        title: '7. Identity Verification & Seller Profiles',
        body: 'Suppliers must hold VERIFIED ("Mirkanaa\'e") status before publishing offers or live events. Optional ID photos and TIN/license details stay strictly hidden from all public profiles.',
      },
      {
        title: '8. Basmati Media, Plans (FREE / PREMIUM), Featured & Banners',
        body: 'Basmati media galleries require Admin moderation before public visibility. FREE tier preserves all core marketplace tools permanently. Expired PREMIUM plans downgrade automatically to FREE without deleting any records. Sponsor Banners ("Beeksisa") are managed solely by SUPER_ADMIN. Health claims and export claims are strictly prohibited.',
      },
    ],
  },
};

const PRIVACY_CONTENT: Record<LanguageCode, { heading: string; draftBanner: string; sections: LegalSection[] }> = {
  om: {
    heading: 'Imaammata Mateenyaa (Privacy Policy) — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT: Seerri mateenyaa kun abbaa waltajjiitiin fooyya’uu danda’a.',
    sections: [
      {
        title: '1. Daataa Walitti Qabnu',
        body: 'Maqaa, lakkoofsa bilbilaa mirkanaa’e, magaalaa/aanaa, gosa daldalaa, fi yoo barbaachise hayyama daldalaa ykn suuraa ID ni kuufna.',
      },
      {
        title: '2. Suuraa ID, Ragaa Kaffaltii fi Bilbila Maamiltootaa',
        body: 'Suuraan ID (/identity_docs), ragaa kaffaltii Telebirr/EBIRR (screenshots), lakkoofsi bilbilaa maamilaa, fi galmeen PII (/users/{uid}/private/pii) uummataaf, dhiyeessitootaaf, ykn daldaltoota biroof hin mul’atan. Bilbila maamilaa dhiyeessaan ajajni mirkanaa’e malee hin argu.',
      },
      {
        title: '3. Iccitii Wallet Coins, Ledger fi Chaatii P2P',
        body: 'Balance Coins fi Ledger kan ofii keetii qofa. Ergaan chaatii P2P nama lamaan qofa gidduutti dhokataadha; SUPER_ADMIN yoo chaatiin kun gabaafame (isReported == true) qofa dubbisuu danda’a — dubbisni Admin hundis galmee hin haqamne (chat_admin_read_logs) irratti barreeffama.',
      },
      {
        title: '4. Nageenya Daataa fi Mirga Kee',
        body: 'Daataan Firebase Authentication, Firestore Security Rules, fi Storage Rules cimaadhaan eegama. Deemsi kuusaa maxxansa suuraa slow 3G irratti saffisa qabaachuuf client-side irratti ni xiqqaata.',
      },
    ],
  },
  am: {
    heading: 'የግላዊነት ፖሊሲ (Privacy Policy) — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT (ረቂቅ)፡ በመድረኩ ባለቤት ተገምግሞ ሊሻሻል የሚችል።',
    sections: [
      {
        title: '1. የምንሰበስበው መረጃ',
        body: 'ሙሉ ስም፣ የተረጋገጠ ስልክ ቁጥር፣ ከተማ/አድራሻ፣ የንግድ አይነት እና በምርጫ የሚላክ የንግድ ፈቃድ/TIN እና መታወቂያ ፎቶ እንይዛለን።',
      },
      {
        title: '2. የመታወቂያ ፎቶዎች፣ የክፍያ ደረሰኞች እና የደንበኛ ስልክ ሚስጥራዊነት',
        body: 'የመታወቂያ ፎቶዎች (/identity_docs)፣ የቴሌብር/EBIRR ስክሪንሾቶች፣ የደንበኛ ስልክ ቁጥር እና የPII መረጃዎች ለሕዝብ ወይም ለሌሎች ተጠቃሚዎች አይታዩም። የተረጋገጠ ትዕዛዝ ከመኖሩ በፊት ስልክ ቁጥር አይገለጽም።',
      },
      {
        title: '3. የCoins ዋሌት እና የP2P ውይይት ግላዊነት',
        body: 'የኮይን ሂሳብ እና ሌጀር ለባለቤቱ እና ለSUPER_ADMIN ብቻ ይታያሉ። የP2P ውይይቶች ለሁለቱ ተወያዮች ብቻ የተገደቡ ናቸው፤ SUPER_ADMIN ውይይትን ማንበብ የሚችለው ሪፖርት ሲደረግ (isReported == true) ብቻ ሲሆን ይህም በማይሰረዝ መዝገብ (chat_admin_read_logs) ይመዘገባል።',
      },
      {
        title: '4. የውሂብ ደህንነት እና መብቶችዎ',
        body: 'መረጃዎች በFirebase Security Rules እና Storage Rules ተጠብቀዋል። ምስሎች በ3G ኔትዎርክ ፈጣን እንዲሆኑ ተጨምቀው ይቀመጣሉ።',
      },
    ],
  },
  en: {
    heading: 'Privacy Policy — Jimaa Hararge (DRAFT)',
    draftBanner: 'DRAFT FOR OWNER REVIEW: Subject to review and formal publication by platform owner Ibsa Naaji.',
    sections: [
      {
        title: '1. Information We Collect',
        body: 'Verified phone number or email sign-in identity, display name, town/sub-city, business type, optional business license/TIN text, optional ID photo, and order/payment submissions.',
      },
      {
        title: '2. Strict Privacy of ID Photos, Receipts & Customer Phone Numbers',
        body: 'Optional ID photos (/identity_docs), all Telebirr/EBIRR payment screenshots, and raw customer phone numbers are stored in access-controlled private Firebase paths. No public Seller Profile or catalog page ever displays phone numbers, email addresses, ID numbers, or ID photos.',
      },
      {
        title: '3. Wallet Ledger & P2P Chat Privacy',
        body: 'Coin balances and append-only ledgers are private to the owning user and SUPER_ADMIN. P2P chats are strictly private to the two participants. SUPER_ADMIN can inspect a conversation ONLY if flagged as reported (isReported == true), and every Admin view writes an immutable entry to chat_admin_read_logs.',
      },
      {
        title: '4. Data Protection & Slow-Connection Optimization',
        body: 'All writes and reads are gated by Firebase Auth, Firestore Rules, and Storage Rules. Client-side image compression minimizes data usage on 3G connections while safeguarding account integrity.',
      },
    ],
  },
};

export const LegalPagesModal: React.FC<LegalPagesModalProps> = ({
  lang,
  initialTab = 'terms',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalDocTab>(initialTab);
  const content = activeTab === 'terms' ? TERMS_CONTENT[lang] : PRIVACY_CONTENT[lang];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FAF8F2] w-full max-w-2xl max-h-[90vh] rounded-3xl border border-[#DFD9CA] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 bg-white border-b border-[#E8E2D4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EEF6F0] text-[#006B3F] flex items-center justify-center shrink-0">
              {activeTab === 'terms' ? (
                <FileText className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#006B3F] font-display truncate">
                {content.heading}
              </h2>
              <p className="text-[11px] text-[#4B5750] truncate">
                {BUSINESS_CONFIG.shopName} · {BUSINESS_CONFIG.ownerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-[#F1ECE1] hover:bg-[#E5DEC9] text-[#1C211E] min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pt-3 flex items-center gap-2 bg-white border-b border-[#E8E2D4]">
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors min-h-[44px] ${
              activeTab === 'terms'
                ? 'border-[#006B3F] text-[#006B3F]'
                : 'border-transparent text-[#4B5750] hover:text-[#006B3F]'
            }`}
          >
            {lang === 'om'
              ? 'Seera fi Haalduree (DRAFT)'
              : lang === 'am'
              ? 'የአገልግሎት ውል (DRAFT)'
              : 'Terms & Conditions (DRAFT)'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors min-h-[44px] ${
              activeTab === 'privacy'
                ? 'border-[#006B3F] text-[#006B3F]'
                : 'border-transparent text-[#4B5750] hover:text-[#006B3F]'
            }`}
          >
            {lang === 'om'
              ? 'Imaammata Mateenyaa (DRAFT)'
              : lang === 'am'
              ? 'የግላዊነት ፖሊሲ (DRAFT)'
              : 'Privacy Policy (DRAFT)'}
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs leading-relaxed text-[#2C3630]">
          <div className="p-3 rounded-xl bg-[#FDF8EC] border border-[#E5C987] text-[#8A6D1B] font-semibold flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{content.draftBanner}</span>
          </div>

          {content.sections.map((sec) => (
            <div key={sec.title} className="p-4 bg-white rounded-2xl border border-[#DFD9CA] space-y-1.5">
              <h3 className="text-xs sm:text-sm font-bold text-[#006B3F] font-display">
                {sec.title}
              </h3>
              <p className="text-[#3A463F]">{sec.body}</p>
            </div>
          ))}
        </div>

        <div className="p-4 bg-white border-t border-[#E8E2D4] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-[#006B3F] hover:bg-[#005230] text-white text-xs font-bold rounded-xl min-h-[44px]"
          >
            {lang === 'om' ? 'Cufi' : lang === 'am' ? 'ዝጋ' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

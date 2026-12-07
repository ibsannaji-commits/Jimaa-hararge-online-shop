import React, { useEffect, useMemo, useState } from 'react';
import {
  BasmatiMediaItem,
  BasmatiMediaScope,
  LanguageCode,
  OrderType,
  Product,
} from '../types';
import { translations } from '../utils/translations';
import { BASMATI_GRADES_CATALOG, BUSINESS_CONFIG } from '../data/initialData';
import { useAuth } from '../contexts/AuthContext';
import {
  addBasmatiExternalVideoLink,
  deleteBasmatiMedia,
  fetchPublicApprovedBasmatiMedia,
  fetchSupplierOwnBasmatiMedia,
  updateBasmatiMediaMeta,
  uploadBasmatiMediaFile,
} from '../services/basmatiMediaService';
import { supplierUpdateSuppliedProducts } from '../services/marketplaceService';
import { openWhatsAppBusinessOrder } from '../utils/orderHelpers';
import { startOrGetSellerCoinChat } from '../services/coinChatService';
import { getLocalizedMediaCaption, MediaLightboxModal } from './MediaLightboxModal';
import { SellerProfileModal } from './SellerProfileModal';
import { P2PChatModal } from './P2PChatModal';
import { SponsorBannerStrip } from './SponsorBannerStrip';
import { FeaturedListingsStrip } from './FeaturedListingsStrip';
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Play,
  Plus,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';

interface BasmatiPageProps {
  products: Product[];
  lang: LanguageCode;
  onSelectProductForOrder: (
    product: Product,
    orderType: OrderType,
    channel?: 'WEBSITE' | 'WHATSAPP',
    initialQty?: number
  ) => void;
  onOpenPortal: () => void;
  onOpenDirectory?: () => void;
  onOpenBuyCoins?: () => void;
}

export const BasmatiPage: React.FC<BasmatiPageProps> = ({
  products,
  lang,
  onSelectProductForOrder,
  onOpenPortal,
  onOpenDirectory,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    profile,
    effectiveRole,
    isApproved,
    isVerifiedAccount,
    isAccountActive,
    isSuperAdmin,
    refreshProfile,
  } = useAuth();

  // Strictly select only the 5 Basmati dried khat grades (KG only)
  const basmatiGrades = useMemo(() => {
    const fromCatalog = products.filter(
      (p) => p.category === 'basmati' || p.id.startsWith('bas-')
    );
    const base = fromCatalog.length > 0 ? fromCatalog : BASMATI_GRADES_CATALOG;
    return [...base].sort((a, b) => a.code.localeCompare(b.code));
  }, [products]);

  const [pricingTier, setPricingTier] = useState<'b2c' | 'b2b'>('b2c');
  const [gradeKgInputs, setGradeKgInputs] = useState<Record<string, number>>({});
  const [sellerModalTarget, setSellerModalTarget] = useState<{ uid: string; name: string } | null>(
    null
  );
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatModalOpen, setChatModalOpen] = useState(false);

  // Media Gallery State
  const [publicMedia, setPublicMedia] = useState<BasmatiMediaItem[]>([]);
  const [supplierOwnMedia, setSupplierOwnMedia] = useState<BasmatiMediaItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [mediaError, setMediaError] = useState('');
  const [galleryFilter, setGalleryFilter] = useState<string>('all'); // 'all' | 'page' | gradeId
  const [lightboxOpenIndex, setLightboxOpenIndex] = useState<number | null>(null);

  // Uploader State (Super Admin or VERIFIED Approved Supplier)
  const isApprovedSupplierUser =
    effectiveRole === 'supplier' &&
    isApproved &&
    isVerifiedAccount &&
    !profile?.account.isSuspended;
  const canUploadMedia = isSuperAdmin || isApprovedSupplierUser;

  const handleOpenGradeChat = async (params: {
    referenceId: string;
    title: string;
    approvedPrice: number | null;
    sellerId: string;
    sellerName: string;
  }) => {
    if (!firebaseUser || !profile || !isAccountActive) {
      onOpenPortal();
      return;
    }
    try {
      const chat = await startOrGetSellerCoinChat({
        referenceId: params.referenceId,
        title: params.title,
        unit: 'kg',
        approvedPrice: params.approvedPrice,
        sellerId: params.sellerId,
        sellerName: params.sellerName,
        buyerUid: firebaseUser.uid,
        buyerName: profile.account.displayName,
      });
      setSellerModalTarget(null);
      setActiveChatId(chat.id);
      setChatModalOpen(true);
    } catch {
      // Non-blocking
    }
  };

  const [showUploader, setShowUploader] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [uploadScope, setUploadScope] = useState<BasmatiMediaScope>('grade');
  const [uploadGradeId, setUploadGradeId] = useState<string>('bas-001');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [videoLinkUrl, setVideoLinkUrl] = useState('');
  const [captionEn, setCaptionEn] = useState('');
  const [captionOm, setCaptionOm] = useState('');
  const [captionAm, setCaptionAm] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Own Upload Inline Edit State
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editCaptionEn, setEditCaptionEn] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('100');

  const canViewWholesalePrices =
    isSuperAdmin ||
    (isApproved &&
      (effectiveRole === 'b2b_customer' ||
        effectiveRole === 'agent' ||
        effectiveRole === 'supplier'));

  const suppliedBasmatiNames = useMemo(() => {
    const list = profile?.pii?.productsSupplied || [];
    return new Set(list);
  }, [profile?.pii?.productsSupplied]);

  const supplierEligibleGrades = useMemo(() => {
    if (isSuperAdmin) return basmatiGrades;
    return basmatiGrades.filter(
      (g) =>
        suppliedBasmatiNames.has(g.name) ||
        (firebaseUser?.uid && g.approvedSupplierId === firebaseUser.uid)
    );
  }, [isSuperAdmin, basmatiGrades, suppliedBasmatiNames, firebaseUser?.uid]);

  useEffect(() => {
    if (!isSuperAdmin && supplierEligibleGrades.length > 0) {
      if (!supplierEligibleGrades.some((g) => g.id === uploadGradeId)) {
        setUploadGradeId(supplierEligibleGrades[0].id);
      }
    }
  }, [isSuperAdmin, supplierEligibleGrades, uploadGradeId]);

  const loadMedia = async () => {
    setMediaLoading(true);
    setMediaError('');
    try {
      const pub = await fetchPublicApprovedBasmatiMedia();
      setPublicMedia(pub);

      if (firebaseUser?.uid && isApprovedSupplierUser) {
        const own = await fetchSupplierOwnBasmatiMedia(firebaseUser.uid);
        setSupplierOwnMedia(own);
      } else {
        setSupplierOwnMedia([]);
      }
    } catch (err) {
      setMediaError(
        err instanceof Error
          ? err.message
          : lang === 'om'
          ? 'Galarii fe’uu hin dandeenye.'
          : lang === 'am'
          ? 'ጋለሪውን መጫን አልተቻለም።'
          : 'Failed to load Basmati media gallery.'
      );
    } finally {
      setMediaLoading(false);
    }
  };

  useEffect(() => {
    loadMedia();
  }, [firebaseUser?.uid, isApprovedSupplierUser]);

  const getMinKgForGrade = (grade: Product): number => {
    if (pricingTier === 'b2b') return Math.max(1, grade.wholesaleMinQty || 5);
    return Math.max(1, grade.minOrderKg || 1);
  };

  const getSelectedKg = (grade: Product): number => {
    const minK = getMinKgForGrade(grade);
    const val = gradeKgInputs[grade.id];
    if (!val || val < minK) return minK;
    return val;
  };

  const getGradePrice = (grade: Product): number | null => {
    if (pricingTier === 'b2b') {
      return canViewWholesalePrices ? grade.approvedWholesalePrice : null;
    }
    return grade.approvedRetailPrice;
  };

  const handleQuickWhatsAppGrade = (grade: Product) => {
    const kg = getSelectedKg(grade);
    const gradeTitle = grade.gradeLabel || grade.name;
    const price = getGradePrice(grade);
    const priceNote =
      price !== null
        ? `${price.toLocaleString('en-ET')} ETB/kg`
        : 'Gatii gaafadhu';

    const msg =
      lang === 'om'
        ? `Akkam Jimaa Hararge,\n\nAjaja Basmati (Jimaa Goggogaa):\n• Sadarkaa (Grade): ${gradeTitle}\n• Baay'ina: ${kg} KG\n• Gatii: ${priceNote}\n\nMaaloo naaf mirkaneessaa.`
        : lang === 'am'
        ? `ሰላም Jimaa Hararge፣\n\nየባስማቲ (ደረቅ ጫት) ትዕዛዝ:\n• ደረጃ (Grade): ${gradeTitle}\n• መጠን: ${kg} KG\n• ዋጋ: ${priceNote}\n\nእባክዎ ትዕዛዙን ያረጋግጡልኝ።`
        : `Hello Jimaa Hararge,\n\nBasmati (Dried Khat) Order Inquiry:\n• Grade: ${gradeTitle}\n• Quantity: ${kg} KG\n• Price: ${priceNote}\n\nPlease confirm availability and delivery.`;

    openWhatsAppBusinessOrder(msg);
  };

  const filteredGallery = useMemo(() => {
    return publicMedia.filter((item) => {
      if (galleryFilter === 'all') return true;
      if (galleryFilter === 'page') return item.scope === 'page';
      return item.scope === 'grade' && item.gradeId === galleryFilter;
    });
  }, [publicMedia, galleryFilter]);

  const handleToggleSuppliedBasmatiGrade = async (gradeName: string) => {
    if (!firebaseUser?.uid) return;
    setUploadBusy(true);
    setUploadNotice(null);
    try {
      const current = profile?.pii?.productsSupplied || [];
      const next = current.includes(gradeName)
        ? current.filter((n) => n !== gradeName)
        : [...current, gradeName];
      await supplierUpdateSuppliedProducts(firebaseUser.uid, next);
      await refreshProfile();
      setUploadNotice({
        type: 'success',
        text: `Updated your supplied products list.`,
      });
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update supplied products.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canUploadMedia) return;

    const effectiveScope: BasmatiMediaScope = isSuperAdmin ? uploadScope : 'grade';
    const targetGrade =
      effectiveScope === 'grade'
        ? basmatiGrades.find((g) => g.id === uploadGradeId)
        : undefined;

    if (effectiveScope === 'grade' && !targetGrade) {
      setUploadNotice({ type: 'error', text: 'Please select a valid Basmati grade.' });
      return;
    }

    setUploadBusy(true);
    setUploadNotice(null);

    try {
      const uploaderRole = isSuperAdmin ? 'super_admin' : 'supplier';
      const uploaderName =
        profile?.account.displayName || firebaseUser.displayName || 'Supplier';

      if (uploadMode === 'link') {
        if (!videoLinkUrl.trim()) {
          throw new Error('Please paste a YouTube or TikTok link.');
        }
        await addBasmatiExternalVideoLink({
          url: videoLinkUrl.trim(),
          scope: effectiveScope,
          gradeId: targetGrade?.id ?? null,
          gradeName: targetGrade?.name ?? null,
          caption: captionEn,
          captionOm,
          captionAm,
          uploaderUid: firebaseUser.uid,
          uploaderName,
          uploaderRole,
        });
      } else {
        if (selectedFiles.length === 0) {
          throw new Error('Please select at least one photo (<=10MB) or MP4 clip (<=50MB, <=60s).');
        }
        for (const f of selectedFiles) {
          await uploadBasmatiMediaFile({
            file: f,
            scope: effectiveScope,
            gradeId: targetGrade?.id ?? null,
            gradeName: targetGrade?.name ?? null,
            caption: captionEn,
            captionOm,
            captionAm,
            uploaderUid: firebaseUser.uid,
            uploaderName,
            uploaderRole,
          });
        }
      }

      setSelectedFiles([]);
      setVideoLinkUrl('');
      setCaptionEn('');
      setCaptionOm('');
      setCaptionAm('');
      setUploadNotice({
        type: 'success',
        text: isSuperAdmin
          ? 'Media published to Basmati Gallery.'
          : 'Uploaded! Status is PENDING until Super Admin approves.',
      });
      await loadMedia();
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Media upload failed.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleSaveOwnEdit = async (item: BasmatiMediaItem) => {
    setUploadBusy(true);
    setUploadNotice(null);
    try {
      await updateBasmatiMediaMeta({
        mediaId: item.id,
        caption: editCaptionEn,
        sortOrder: Number(editSortOrder) || item.sortOrder,
      });
      setEditingItemId(null);
      await loadMedia();
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update media.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleDeleteOwnMedia = async (item: BasmatiMediaItem) => {
    setUploadBusy(true);
    setUploadNotice(null);
    try {
      await deleteBasmatiMedia(item);
      await loadMedia();
    } catch (err) {
      setUploadNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete media.',
      });
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="pb-20 sm:pb-12">
      {/* Basmati Header / Hero Band */}
      <section className="bg-gradient-to-b from-[#143521] to-[#1c462c] text-white border-b border-[#0d2416]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#f0d494]">
              <Package className="w-3.5 h-3.5" />
              <span>{t.basmatiBadge}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold font-display tracking-tight text-white">
              {t.basmatiTitle}
            </h1>

            <p className="text-xs sm:text-sm text-[#d4e2d7] leading-relaxed">
              {t.basmatiSubtitle}
            </p>

            {/* Quick B2C / B2B KG Tier Switcher */}
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 bg-black/25 rounded-xl border border-white/15">
                <button
                  type="button"
                  onClick={() => setPricingTier('b2c')}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors min-h-[38px] ${
                    pricingTier === 'b2c'
                      ? 'bg-white text-[#143521]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {t.navRetail} (KG)
                </button>
                <button
                  type="button"
                  onClick={() => setPricingTier('b2b')}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors min-h-[38px] ${
                    pricingTier === 'b2b'
                      ? 'bg-[#c2953e] text-[#143521]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {t.navWholesale} (KG)
                </button>
              </div>

              <a
                href="#basmati-gallery"
                className="px-3.5 py-2 text-xs font-semibold text-[#f0d494] bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl transition-colors"
              >
                {t.basmatiGalleryTitle} ({publicMedia.length})
              </a>

              {onOpenDirectory && (
                <button
                  type="button"
                  onClick={onOpenDirectory}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-colors"
                >
                  <TrendingUp className="w-3.5 h-3.5 text-[#f0d494]" />
                  <span>{t.dailyPriceBoardTitle}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Five Basmati Grades Grid */}
      <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-10">
        <SponsorBannerStrip placement="BASMATI_TOP" lang={lang} />
        <FeaturedListingsStrip
          placement="CATEGORY_TOP"
          categoryFilter="basmati"
          products={basmatiGrades}
          lang={lang}
          orderType={pricingTier}
          canViewWholesale={canViewWholesalePrices}
          onSelectProductForOrder={(prod, ordType, ch) =>
            onSelectProductForOrder(prod, ordType, ch)
          }
        />
        {pricingTier === 'b2b' && !canViewWholesalePrices && (
          <div className="mb-6 p-4 bg-[#fdf8ec] border border-[#e5c987] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div>
              <strong className="text-[#143521]">{t.navWholesale}:</strong>{' '}
              <span className="text-[#6e5a2c]">{t.b2bAccessBanner}</span>
            </div>
            <button
              type="button"
              onClick={onOpenPortal}
              className="px-3.5 py-2 bg-[#143521] text-white font-bold rounded-xl shrink-0 min-h-[40px]"
            >
              {t.navPortal}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
          {basmatiGrades.map((grade) => {
            const activePrice = getGradePrice(grade);
            const minKg = getMinKgForGrade(grade);
            const selectedKg = getSelectedKg(grade);
            const gradeMediaItems = publicMedia.filter(
              (m) => m.scope === 'grade' && m.gradeId === grade.id
            );

            return (
              <article
                key={grade.id}
                className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden flex flex-col shadow-xs hover:shadow-md transition-all"
              >
                {/* Grade Photo */}
                <div className="relative aspect-[4/3] bg-[#f1ede4] overflow-hidden">
                  <img
                    src={grade.image_url}
                    alt={`${grade.name} Basmati dried khat`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-black/70 text-white font-mono-numbers font-semibold">
                      {grade.code}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/95 text-[#143521] font-bold">
                      KG Only
                    </span>
                  </div>

                  {gradeMediaItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGalleryFilter(grade.id);
                        const idx = publicMedia.findIndex(
                          (m) => m.id === gradeMediaItems[0].id
                        );
                        if (idx >= 0) {
                          setGalleryFilter(grade.id);
                          setLightboxOpenIndex(0);
                        }
                      }}
                      className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-black/75 hover:bg-black text-white text-[11px] font-semibold flex items-center gap-1"
                    >
                      <ImageIcon className="w-3 h-3 text-[#f0d494]" />
                      <span>{gradeMediaItems.length} Media</span>
                    </button>
                  )}
                </div>

                {/* Grade Details */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div>
                      <h2 className="text-lg font-bold text-[#143521] font-display">
                        {grade.name}
                      </h2>
                      <p className="text-xs text-[#5e6b61] leading-relaxed mt-1 line-clamp-2">
                        {grade.description}
                      </p>
                    </div>

                    {/* Required Metadata Grid: Grade, Location, Availability, Min Order */}
                    <div className="grid grid-cols-2 gap-2 p-3 bg-[#faf9f6] rounded-xl border border-[#eee8db] text-[11px]">
                      <div>
                        <span className="text-[#637267] block">{t.basmatiGradeLabel}:</span>
                        <strong className="text-[#143521]">{grade.gradeLabel || grade.name}</strong>
                      </div>
                      <div>
                        <span className="text-[#637267] block">{t.basmatiLocationLabel}:</span>
                        <strong className="text-[#143521] inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#c2953e] shrink-0" />
                          <span className="truncate">{grade.origin || 'Harargee'}</span>
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#637267] block">{t.basmatiAvailabilityLabel}:</span>
                        <strong
                          className={
                            grade.is_available ? 'text-[#1e582e]' : 'text-[#991b1b]'
                          }
                        >
                          {grade.is_available ? t.inStock : t.outOfStock}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#637267] block">{t.basmatiMinOrderLabel}:</span>
                        <strong className="text-[#143521] font-mono-numbers">
                          {minKg} KG
                        </strong>
                      </div>
                    </div>

                    {/* Price Box (Zero invented price: strictly Gatii gaafadhu until Supplier+Admin approve) */}
                    <div className="p-3 bg-[#f8f6f1] rounded-xl border border-[#e8e1d3] flex items-center justify-between gap-2">
                      <span className="text-xs text-[#637267]">
                        {pricingTier === 'b2b' ? 'B2B' : 'B2C'} · KG
                      </span>

                      {pricingTier === 'b2b' && !canViewWholesalePrices ? (
                        <button
                          type="button"
                          onClick={onOpenPortal}
                          className="text-xs font-bold text-[#9a6f1e] hover:underline"
                        >
                          {lang === 'om' ? 'B2B Seeni' : lang === 'am' ? 'B2B ይግቡ' : 'Sign in for B2B'}
                        </button>
                      ) : activePrice !== null ? (
                        <div className="text-right">
                          <span className="text-lg font-bold text-[#143521] font-mono-numbers">
                            {activePrice.toLocaleString('en-ET')}
                          </span>
                          <span className="text-xs font-bold text-[#256338] ml-1">ETB/kg</span>
                        </div>
                      ) : (
                      <span className="text-xs font-bold text-[#b45309] bg-[#fef3c7] px-2.5 py-1 rounded">
                        Gatii gaafadhu
                      </span>
                    )}
                  </div>

                  {grade.approvedSupplierId && (
                    <div className="flex items-center justify-between gap-2 text-[11px] px-1">
                      <button
                        type="button"
                        onClick={() =>
                          setSellerModalTarget({
                            uid: grade.approvedSupplierId!,
                            name: grade.approvedSupplierName || t.supplierVerified,
                          })
                        }
                        className="font-bold text-[#1e582e] hover:underline truncate"
                      >
                        {grade.approvedSupplierName || t.supplierVerified} ({t.verifiedBadgeLabel}) →
                      </button>
                      {grade.approvedSupplierId !== firebaseUser?.uid && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenGradeChat({
                              referenceId: grade.id,
                              title: grade.name,
                              approvedPrice: activePrice,
                              sellerId: grade.approvedSupplierId!,
                              sellerName: grade.approvedSupplierName || 'Supplier',
                            })
                          }
                          className="font-bold text-[#9a6f1e] hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>{t.chatSellerBtn}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Order KG Picker & Buttons */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2 bg-[#faf9f6] px-3 py-2 rounded-xl border border-[#ded7ca] text-xs">
                    <label
                      htmlFor={`kg-${grade.id}`}
                      className="font-semibold text-[#143521]"
                    >
                      {t.quantity} (KG):
                    </label>
                    <input
                      id={`kg-${grade.id}`}
                      type="number"
                      min={minKg}
                      step="1"
                      value={selectedKg}
                      onChange={(e) => {
                        const raw = Math.max(minKg, Number(e.target.value) || minKg);
                        setGradeKgInputs((prev) => ({ ...prev, [grade.id]: raw }));
                      }}
                      className="w-24 px-2 py-1 text-center font-mono-numbers font-bold bg-white border border-[#cfc7b8] rounded-lg"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!grade.is_available}
                    onClick={() =>
                      onSelectProductForOrder(
                        grade,
                        pricingTier === 'b2b' ? 'b2b' : 'b2c',
                        'WEBSITE',
                        selectedKg
                      )
                    }
                    className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] disabled:opacity-50 rounded-xl transition-colors flex items-center justify-center gap-2 min-h-[44px]"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-[#f0d494]" />
                    <span>{t.basmatiOrderWebsiteKg}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!grade.is_available}
                    onClick={() => handleQuickWhatsAppGrade(grade)}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-[#1e582e] bg-[#f3faf4] hover:bg-[#e4f5e7] border border-[#b8dfc0] disabled:opacity-50 rounded-xl transition-colors flex items-center justify-center gap-1.5 min-h-[44px]"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.basmatiOrderWhatsApp}</span>
                  </button>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      </section>

      {/* Media Gallery & Approved Supplier / Admin Upload */}
      <section
        id="basmati-gallery"
        className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 border-t border-[#e8e2d5] space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#143521] font-display">
              {t.basmatiGalleryTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#5c685f] mt-1 max-w-2xl">
              {t.basmatiGallerySubtitle}
            </p>
          </div>

          {canUploadMedia && (
            <button
              type="button"
              onClick={() => setShowUploader((v) => !v)}
              className="px-4 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 min-h-[44px] self-start md:self-auto"
            >
              <Upload className="w-3.5 h-3.5 text-[#f0d494]" />
              <span>{t.basmatiUploadTitle}</span>
            </button>
          )}
        </div>

        {/* Supplier / Super Admin Upload Drawer */}
        {canUploadMedia && showUploader && (
          <div className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
              <div>
                <h3 className="text-sm font-bold text-[#143521]">{t.basmatiUploadTitle}</h3>
                <p className="text-[11px] text-[#637267]">
                  {isSuperAdmin
                    ? 'Super Admin uploads go live immediately (APPROVED). Supports multiple photos (<=10MB), MP4 clips (<=50MB, <=60s), or YouTube/TikTok embeds.'
                    : 'Supplier uploads are saved as PENDING for your own supplied grades until Super Admin approves.'}
                </p>
              </div>
            </div>

            {uploadNotice && (
              <div
                className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                  uploadNotice.type === 'success'
                    ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                    : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
                }`}
              >
                {uploadNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{uploadNotice.text}</span>
              </div>
            )}

            {/* Approved Supplier Grade Ownership Selector */}
            {!isSuperAdmin && isApprovedSupplierUser && (
              <div className="p-3.5 bg-[#faf9f6] rounded-xl border border-[#e5dfd2] space-y-2">
                <div className="text-xs font-bold text-[#143521]">
                  Your Supplied Basmati Grades (required to upload grade media):
                </div>
                <div className="flex flex-wrap gap-2">
                  {basmatiGrades.map((g) => {
                    const checked = suppliedBasmatiNames.has(g.name);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        disabled={uploadBusy}
                        onClick={() => handleToggleSuppliedBasmatiGrade(g.name)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 min-h-[38px] ${
                          checked
                            ? 'bg-[#ecf7ed] border-[#256338] text-[#143521]'
                            : 'bg-white border-[#d6cec0] text-[#5e6b61]'
                        }`}
                      >
                        <Plus className={`w-3 h-3 ${checked ? 'rotate-45 text-[#1e582e]' : ''}`} />
                        <span>{g.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!isSuperAdmin && supplierEligibleGrades.length === 0 ? (
              <p className="text-xs text-[#92400e] bg-[#fef3c7] p-3 rounded-xl">
                Select at least one Basmati grade above that you supply before uploading photos or videos.
              </p>
            ) : (
              <form onSubmit={handleUploadSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      Target
                    </label>
                    <select
                      value={isSuperAdmin ? uploadScope : 'grade'}
                      disabled={!isSuperAdmin}
                      onChange={(e) => setUploadScope(e.target.value as BasmatiMediaScope)}
                      className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                    >
                      <option value="grade">Specific Basmati Grade</option>
                      {isSuperAdmin && <option value="page">Basmati Page Gallery</option>}
                    </select>
                  </div>

                  {(isSuperAdmin ? uploadScope : 'grade') === 'grade' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#143521] mb-1">
                        {t.basmatiGradeLabel}
                      </label>
                      <select
                        value={uploadGradeId}
                        onChange={(e) => setUploadGradeId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                      >
                        {supplierEligibleGrades.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.code} — {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      Upload Type
                    </label>
                    <div className="grid grid-cols-2 gap-1 bg-[#f4f1ea] p-1 rounded-xl border border-[#d6cec0]">
                      <button
                        type="button"
                        onClick={() => setUploadMode('file')}
                        className={`py-1.5 text-xs font-bold rounded-lg ${
                          uploadMode === 'file' ? 'bg-[#143521] text-white' : 'text-[#556358]'
                        }`}
                      >
                        Photo / MP4
                      </button>
                      <button
                        type="button"
                        onClick={() => setUploadMode('link')}
                        className={`py-1.5 text-xs font-bold rounded-lg ${
                          uploadMode === 'link' ? 'bg-[#143521] text-white' : 'text-[#556358]'
                        }`}
                      >
                        YouTube / TikTok
                      </button>
                    </div>
                  </div>
                </div>

                {uploadMode === 'file' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      Select Multiple Photos (JPG, PNG, WEBP &lt;= 10 MB) or Videos (MP4 &lt;= 50 MB, &lt;= 60s)
                    </label>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,video/mp4,.jpg,.jpeg,.png,.webp,.mp4"
                      onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                      className="block w-full text-xs text-[#4b5a4e] file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#143521] file:text-white hover:file:bg-[#0c2416]"
                    />
                    {selectedFiles.length > 0 && (
                      <p className="text-[11px] text-[#1e582e] mt-1 font-medium">
                        {selectedFiles.length} file(s) selected — photos are compressed with thumbnails automatically before upload.
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1 flex items-center gap-1">
                      <Link2 className="w-3.5 h-3.5 text-[#256338]" />
                      <span>YouTube or TikTok URL (for videos over 60s or 50MB)</span>
                    </label>
                    <input
                      type="url"
                      value={videoLinkUrl}
                      onChange={(e) => setVideoLinkUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=... or https://www.tiktok.com/@user/video/..."
                      className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={captionEn}
                    onChange={(e) => setCaptionEn(e.target.value)}
                    placeholder="Caption (English)"
                    maxLength={280}
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                  <input
                    type="text"
                    value={captionOm}
                    onChange={(e) => setCaptionOm(e.target.value)}
                    placeholder="Ibsa Suuraa (Afaan Oromoo)"
                    maxLength={280}
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                  <input
                    type="text"
                    value={captionAm}
                    onChange={(e) => setCaptionAm(e.target.value)}
                    placeholder="መግለጫ (አማርኛ)"
                    maxLength={280}
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>

                <button
                  type="submit"
                  disabled={uploadBusy}
                  className="px-5 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white text-xs font-bold rounded-xl min-h-[44px] flex items-center gap-2 disabled:opacity-50"
                >
                  {uploadBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {uploadBusy
                      ? 'Uploading...'
                      : isSuperAdmin
                      ? 'Upload & Publish'
                      : 'Submit Media (Pending Admin Approval)'}
                  </span>
                </button>
              </form>
            )}

            {/* Supplier's Own Uploads Management (Edit Caption / Delete Own Only) */}
            {!isSuperAdmin && supplierOwnMedia.length > 0 && (
              <div className="pt-4 border-t border-[#eee8db] space-y-2.5">
                <h4 className="text-xs font-bold text-[#143521]">
                  Your Uploaded Media ({supplierOwnMedia.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {supplierOwnMedia.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-[#ded7ca] bg-[#faf9f6] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#143521] truncate">
                          {item.gradeName || 'Grade'} ({item.mediaType})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            item.approvalStatus === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : item.approvalStatus === 'REJECTED'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {item.approvalStatus}
                        </span>
                      </div>

                      {editingItemId === item.id ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editCaptionEn}
                            onChange={(e) => setEditCaptionEn(e.target.value)}
                            placeholder="Caption..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#d6cec0] rounded-lg"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveOwnEdit(item)}
                              className="px-3 py-1 bg-[#143521] text-white rounded-lg text-[11px] font-bold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="px-3 py-1 bg-[#e8e2d5] text-[#143521] rounded-lg text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-[#5e6b61] truncate">
                            {item.caption || item.captionOm || 'No caption'}
                          </p>
                          {item.adminNote && (
                            <p className="text-[11px] text-[#92400e] italic">
                              Admin Note: {item.adminNote}
                            </p>
                          )}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingItemId(item.id);
                                setEditCaptionEn(item.caption || '');
                                setEditSortOrder(String(item.sortOrder));
                              }}
                              className="px-2.5 py-1 bg-white border border-[#d6cec0] rounded-lg text-[11px] font-semibold text-[#143521] inline-flex items-center gap-1"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOwnMedia(item)}
                              className="px-2.5 py-1 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-[11px] font-semibold text-[#991b1b] inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setGalleryFilter('all')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap min-h-[40px] border transition-colors ${
              galleryFilter === 'all'
                ? 'bg-[#143521] text-white border-[#143521]'
                : 'bg-white text-[#4b5a4e] border-[#ded7ca] hover:bg-[#f4f1ea]'
            }`}
          >
            {t.basmatiFilterAll} ({publicMedia.length})
          </button>

          <button
            type="button"
            onClick={() => setGalleryFilter('page')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap min-h-[40px] border transition-colors ${
              galleryFilter === 'page'
                ? 'bg-[#143521] text-white border-[#143521]'
                : 'bg-white text-[#4b5a4e] border-[#ded7ca] hover:bg-[#f4f1ea]'
            }`}
          >
            {t.basmatiFilterPage} ({publicMedia.filter((m) => m.scope === 'page').length})
          </button>

          {basmatiGrades.map((g) => {
            const count = publicMedia.filter(
              (m) => m.scope === 'grade' && m.gradeId === g.id
            ).length;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setGalleryFilter(g.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap min-h-[40px] border transition-colors ${
                  galleryFilter === g.id
                    ? 'bg-[#143521] text-white border-[#143521]'
                    : 'bg-white text-[#4b5a4e] border-[#ded7ca] hover:bg-[#f4f1ea]'
                }`}
              >
                {g.name} ({count})
              </button>
            );
          })}
        </div>

        {/* Gallery States: Loading / Error / Empty / Grid */}
        {mediaLoading ? (
          <div className="py-14 bg-white rounded-2xl border border-[#ded7ca] text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#143521]" />
            <p className="text-xs text-[#637267]">{t.basmatiLoadingGallery}</p>
          </div>
        ) : mediaError ? (
          <div className="p-5 bg-[#fef2f2] border border-[#fecaca] rounded-2xl text-xs text-[#991b1b] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mediaError}</span>
            </div>
            <button
              type="button"
              onClick={loadMedia}
              className="px-3 py-1.5 bg-white border border-[#fecaca] rounded-lg font-bold"
            >
              Retry
            </button>
          </div>
        ) : filteredGallery.length === 0 ? (
          <div className="py-12 bg-white rounded-2xl border border-[#ded7ca] text-center px-4">
            <p className="text-xs sm:text-sm text-[#637267]">{t.basmatiEmptyGallery}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filteredGallery.map((item, idx) => {
              const captionText = getLocalizedMediaCaption(item, lang);
              const thumbSrc = item.thumbnailUrl || (item.mediaType === 'photo' ? item.mediaUrl : null);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxOpenIndex(idx)}
                  className="group text-left bg-white rounded-2xl border border-[#ded7ca] overflow-hidden shadow-xs hover:shadow-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#143521]"
                >
                  <div className="relative aspect-[4/3] bg-[#143521]/90 overflow-hidden">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={captionText || item.gradeName || 'Basmati gallery media'}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-white/90 p-3 text-center">
                        <Film className="w-7 h-7 mb-1 text-[#f0d494]" />
                        <span className="text-[11px] font-bold uppercase">
                          {item.videoPlatform || 'Video'}
                        </span>
                      </div>
                    )}

                    {/* Top Badge */}
                    <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-black/70 text-white font-semibold truncate">
                        {item.scope === 'grade' && item.gradeName
                          ? item.gradeName
                          : 'Basmati'}
                      </span>

                      {item.mediaType !== 'photo' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#c2953e] text-[#143521] font-bold flex items-center gap-0.5 shrink-0">
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>
                            {item.durationSeconds
                              ? `${Math.round(item.durationSeconds)}s`
                              : item.videoPlatform === 'tiktok'
                              ? 'TikTok'
                              : 'Video'}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-3 space-y-0.5">
                    <p className="text-xs font-semibold text-[#143521] line-clamp-1">
                      {captionText || item.gradeName || 'Basmati Dried Khat'}
                    </p>
                    <p className="text-[10px] text-[#637267] truncate">
                      {item.uploaderName}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {lightboxOpenIndex !== null && (
        <MediaLightboxModal
          items={filteredGallery}
          currentIndex={lightboxOpenIndex}
          lang={lang}
          onChangeIndex={setLightboxOpenIndex}
          onClose={() => setLightboxOpenIndex(null)}
        />
      )}

      {sellerModalTarget && (
        <SellerProfileModal
          lang={lang}
          sellerId={sellerModalTarget.uid}
          sellerNameFallback={sellerModalTarget.name}
          onClose={() => setSellerModalTarget(null)}
          onStartCoinChat={(seller) =>
            handleOpenGradeChat({
              referenceId: `seller-${seller.uid}`,
              title: seller.displayName,
              approvedPrice: null,
              sellerId: seller.uid,
              sellerName: seller.displayName,
            })
          }
        />
      )}

      {chatModalOpen && (
        <P2PChatModal
          lang={lang}
          initialChatId={activeChatId}
          onClose={() => {
            setChatModalOpen(false);
            setActiveChatId(null);
          }}
          onOpenBuyCoins={() => {
            setChatModalOpen(false);
            onOpenBuyCoins?.();
          }}
        />
      )}
    </div>
  );
};

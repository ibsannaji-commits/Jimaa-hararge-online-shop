import React, { useState, useEffect } from 'react';
import {
  BusinessType,
  CommissionRecord,
  DeliveryRecord,
  LanguageCode,
  MarketplaceOrder,
  MarketplaceOrderItem,
  OrderChannel,
  PaymentRecord,
  PreferredTime,
  Product,
  RegistrationFeeSettings,
  RegistrationPaymentProof,
  SupplierOffer,
  UserRole,
} from '../types';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG, DEFAULT_REGISTRATION_SETTINGS } from '../data/initialData';
import { useAuth } from '../contexts/AuthContext';
import { PeerSellerPortalSection } from './PeerSellerPortalSection';
import { PhoneAuthPanel } from './PhoneAuthPanel';
import { MyAccountSection } from './MyAccountSection';
import { SupplierLiveEventsSection } from './SupplierLiveEventsSection';
import { SupplierMonetizationSection } from './SupplierMonetizationSection';
import { OrderTrackingCard } from './OrderTrackingCard';
import {
  createMarketplaceOrder,
  fetchCommissionsForRole,
  fetchDeliveriesForRole,
  fetchMyRegistrationProofs,
  fetchOrdersForRole,
  fetchPaymentsForRole,
  fetchRegistrationSettings,
  fetchSupplierOffersForRole,
  loadPrivatePaymentScreenshotUrl,
  loadPrivateProofScreenshotUrl,
  registerMarketplaceAccount,
  resubmitRegistrationProof,
  submitSupplierOffer,
  validateProofImageFile,
} from '../services/marketplaceService';
import {
  buildWhatsAppOrderMessage,
  computeAgentTotalsForDate,
  getLocalDateStr,
  getOrderItems,
  getOrderStatusBadgeClass,
  getOrderStatusLabel,
  getPreferredTimeLabel,
  normalizeOrderChannel,
  openWhatsAppBusinessOrder,
} from '../utils/orderHelpers';
import {
  computeDaysOverdue,
  computeOrderDueDate,
  getDeliveryStatusBadgeClass,
  getDeliveryStatusLabelPhase4,
  getOrderInboundPaidAmount,
  getOrderTotalWithDelivery,
  getPaymentMethodLabel,
  isCommissionPaidOut,
  normalizeCommissionStatusLabel,
} from '../utils/financeHelpers';
import { validateEthiopianPhoneInput } from '../utils/rateLimiter';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Eye,
  Lock,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
  UserPlus,
  Wallet,
  Building2,
  ShieldCheck,
  Upload,
  Receipt,
  X,
} from 'lucide-react';

interface MarketplacePortalProps {
  lang: LanguageCode;
  products: Product[];
  onGoToAdmin: () => void;
  onOpenWallet?: (tab?: 'wallet' | 'buy' | 'terms') => void;
  onOpenPlans?: () => void;
  onOpenLegal?: (docTab: 'terms' | 'privacy') => void;
  onChangeLang?: (nextLang: LanguageCode) => void;
}

export const MarketplacePortal: React.FC<MarketplacePortalProps> = ({
  lang,
  products,
  onGoToAdmin,
  onOpenWallet,
  onOpenPlans,
  onOpenLegal,
  onChangeLang,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    profile,
    loading,
    effectiveRole,
    isSuperAdmin,
    isApproved,
    isAccountActive,
    isPaymentPending,
    isPaymentRejected,
    isVerifiedAccount,
    verificationStatus,
    isSuspended,
    signOut,
    refreshProfile,
  } = useAuth();

  // Registration Form State
  const [requestedRole, setRequestedRole] = useState<Exclude<UserRole, 'super_admin'>>('b2c_customer');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('retail_shop');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [idPhotoFile, setIdPhotoFile] = useState<File | null>(null);
  const [regionOrSubcity, setRegionOrSubcity] = useState(BUSINESS_CONFIG.subcities[0]);
  const [town, setTown] = useState('Booke');
  const [productsSupplied, setProductsSupplied] = useState<string[]>([
    'Shafaa Booke',
    'Shafaa Madhichoo',
  ]);
  const [address, setAddress] = useState('');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [referredByCode, setReferredByCode] = useState('');
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');

  // Telebirr Registration Fee & Proof State
  const [regSettings, setRegSettings] = useState<RegistrationFeeSettings>(
    DEFAULT_REGISTRATION_SETTINGS
  );
  const [copiedTelebirr, setCopiedTelebirr] = useState(false);
  const [txId, setTxId] = useState('');
  const [paymentDateTime, setPaymentDateTime] = useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [amountPaidETB, setAmountPaidETB] = useState('200');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState('');
  const [myProofs, setMyProofs] = useState<RegistrationPaymentProof[]>([]);
  const [privateProofImageUrl, setPrivateProofImageUrl] = useState('');

  // Role Workspace Data
  const [offers, setOffers] = useState<SupplierOffer[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [zoomPaymentUrl, setZoomPaymentUrl] = useState<string | null>(null);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [portalView, setPortalView] = useState<'account' | 'workspace'>('account');

  // Supplier Offer Form
  const [offerProductId, setOfferProductId] = useState(products[0]?.id || 'jh-001');
  const [submittedWholesalePrice, setSubmittedWholesalePrice] = useState('');
  const [submittedRetailPrice, setSubmittedRetailPrice] = useState('');
  const [availableCapacity, setAvailableCapacity] = useState('100');
  const [minWholesaleQty, setMinWholesaleQty] = useState('10');
  const [offerNotes, setOfferNotes] = useState('');

  // Agent Assisted Order Form & Daily Totals Date
  const [assistedType, setAssistedType] = useState<'b2b' | 'b2c'>('b2b');
  const [assistedProductId, setAssistedProductId] = useState(products[0]?.id || 'jh-001');
  const [assistedCustomerName, setAssistedCustomerName] = useState('');
  const [assistedCustomerPhone, setAssistedCustomerPhone] = useState('');
  const [assistedSubcity, setAssistedSubcity] = useState(BUSINESS_CONFIG.subcities[0]);
  const [assistedAddress, setAssistedAddress] = useState('');
  const [assistedPreferredTime, setAssistedPreferredTime] = useState<PreferredTime>('morning');
  const [assistedQty, setAssistedQty] = useState('10');
  const [copiedCode, setCopiedCode] = useState(false);
  const [agentTotalsDate, setAgentTotalsDate] = useState<string>(getLocalDateStr());

  // B2B Multi-Product Order Builder (inside B2B Customer Portal)
  const [b2bPickProductId, setB2bPickProductId] = useState(products[0]?.id || 'jh-001');
  const [b2bPickQty, setB2bPickQty] = useState('10');
  const [b2bDraftItems, setB2bDraftItems] = useState<{ productId: string; quantity: number }[]>([]);
  const [b2bSubcity, setB2bSubcity] = useState(BUSINESS_CONFIG.subcities[0]);
  const [b2bAddress, setB2bAddress] = useState('');
  const [b2bPreferredTime, setB2bPreferredTime] = useState<PreferredTime>('morning');
  const [b2bNotes, setB2bNotes] = useState('');

  useEffect(() => {
    if (firebaseUser) {
      if (!displayName && firebaseUser.displayName) {
        setDisplayName(firebaseUser.displayName);
      }
      if (!phone && firebaseUser.phoneNumber) {
        setPhone(firebaseUser.phoneNumber);
      }
    }
  }, [firebaseUser]);

  useEffect(() => {
    fetchRegistrationSettings().then((s) => {
      setRegSettings(s);
      const initialFee = s.fees[requestedRole] ?? 200;
      setAmountPaidETB(String(initialFee > 0 ? initialFee : 200));
    });
  }, []);

  useEffect(() => {
    const fee = regSettings.fees[requestedRole] ?? (requestedRole === 'agent' ? 0 : 200);
    if (fee > 0) {
      setAmountPaidETB(String(fee));
    }
  }, [requestedRole, regSettings]);

  const loadRoleWorkspace = async () => {
    if (!firebaseUser || !profile || !isAccountActive) return;
    const role = effectiveRole === 'guest' ? profile.account.role : effectiveRole;
    setWorkspaceBusy(true);
    try {
      const [ord, del, pay] = await Promise.all([
        fetchOrdersForRole(role, firebaseUser.uid),
        fetchDeliveriesForRole(role, firebaseUser.uid),
        fetchPaymentsForRole(role, firebaseUser.uid),
      ]);
      setOrders(ord);
      setDeliveries(del);
      setPayments(pay);

      if (role === 'supplier' || role === 'super_admin') {
        const off = await fetchSupplierOffersForRole(role, firebaseUser.uid);
        setOffers(off);
      }
      if (role === 'agent' || role === 'supplier' || role === 'super_admin') {
        const comm = await fetchCommissionsForRole(role, firebaseUser.uid);
        setCommissions(comm);
      }
    } catch (err) {
      console.error('Portal load error:', err);
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const loadMyProofs = async () => {
    if (!firebaseUser || !profile) return;
    try {
      const list = await fetchMyRegistrationProofs(firebaseUser.uid);
      setMyProofs(list);
      if (list[0]) {
        const url = await loadPrivateProofScreenshotUrl(
          list[0].screenshotPath,
          list[0].screenshotUrl
        );
        setPrivateProofImageUrl(url);
      }
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    if (firebaseUser && profile) {
      loadMyProofs();
      if (isAccountActive) {
        loadRoleWorkspace();
      } else {
        setOffers([]);
        setOrders([]);
        setCommissions([]);
        setDeliveries([]);
        setPayments([]);
      }
    }
  }, [
    firebaseUser?.uid,
    profile?.account.role,
    profile?.account.approvalStatus,
    profile?.account.accountStatus,
    isAccountActive,
  ]);

  const handleSelectProofFile = (file: File | null) => {
    setRegError('');
    if (!file) {
      setScreenshotFile(null);
      setScreenshotPreviewUrl('');
      return;
    }
    try {
      validateProofImageFile(file);
      setScreenshotFile(file);
      setScreenshotPreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setScreenshotFile(null);
      setScreenshotPreviewUrl('');
      setRegError(err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleSelectIdPhoto = (file: File | null) => {
    setRegError('');
    if (!file) {
      setIdPhotoFile(null);
      return;
    }
    try {
      validateProofImageFile(file);
      setIdPhotoFile(file);
    } catch (err) {
      setIdPhotoFile(null);
      setRegError(err instanceof Error ? err.message : 'Invalid ID image file (max 5 MB).');
    }
  };

  const copyTelebirrNumber = () => {
    const clean = regSettings.telebirrNumber.replace(/\s+/g, '');
    navigator.clipboard.writeText(clean);
    setCopiedTelebirr(true);
    setTimeout(() => setCopiedTelebirr(false), 2000);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!displayName.trim() || !phone.trim()) {
      setRegError(
        lang === 'om'
          ? 'Maqaan guutuu fi lakkoofsi bilbilaa dirqama.'
          : lang === 'am'
          ? 'ሙሉ ስም እና ስልክ ቁጥር ግዴታ ነው።'
          : 'Full name and phone number are required.'
      );
      return;
    }

    const phoneCheck = validateEthiopianPhoneInput(phone, lang);
    if (!phoneCheck.valid) {
      setRegError(phoneCheck.error || 'Enter a valid Ethiopian phone number.');
      return;
    }

    if (!legalAccepted) {
      setRegError(
        lang === 'om'
          ? 'Galmaa’uuf dura Seera fi Haalduree fi Imaammata Mateenyaa (DRAFT) mirkaneessuu qabda.'
          : lang === 'am'
          ? 'ለመመዝገብ የአገልግሎት ውልን እና የግላዊነት ፖሊሲን (DRAFT) መቀበል አለብዎት።'
          : 'You must accept the Terms & Conditions (DRAFT) and Privacy Policy (DRAFT) before registering.'
      );
      return;
    }

    if (requestedRole === 'supplier' && productsSupplied.length === 0) {
      setRegError(
        lang === 'om'
          ? 'Maaloo yoo xiqqaate gosa jimaa 1 filadhu.'
          : lang === 'am'
          ? 'እባክዎ ቢያንስ 1 የሚያቀርቡትን ዝርያ ይምረጡ።'
          : 'Please select at least one product supplied.'
      );
      return;
    }

    const expectedFee = Number(
      regSettings.fees[requestedRole] ?? (requestedRole === 'agent' ? 0 : 200)
    );
    if (expectedFee > 0) {
      if (!txId.trim()) {
        setRegError(
          lang === 'om'
            ? 'Lakkoofsa eenyummaa kaffaltii Telebirr (Transaction ID) galchi.'
            : lang === 'am'
            ? 'የቴሌብር የግብይት መለያ (Transaction ID) ያስገቡ።'
            : 'Telebirr Transaction ID is required.'
        );
        return;
      }
      if (!paymentDateTime.trim()) {
        setRegError('Payment date and time are required.');
        return;
      }
      const amt = Number(amountPaidETB);
      if (!Number.isFinite(amt) || amt < expectedFee) {
        setRegError(`Amount paid must be at least ${expectedFee} ETB.`);
        return;
      }
      if (!screenshotFile) {
        setRegError(
          lang === 'om'
            ? 'Maaloo suuraa ragaa kaffaltii Telebirr olkaa’i (image max 5 MB).'
            : lang === 'am'
            ? 'እባክዎ የቴሌብር ክፍያ ስክሪንሾት ይስቀሉ (ምስል ብቻ፣ ከፍተኛ 5 MB)።'
            : 'Please upload your Telebirr screenshot proof (image only, max 5 MB).'
        );
        return;
      }
    }

    setRegBusy(true);
    setRegError('');
    try {
      const nowConsentIso = new Date().toISOString();
      await registerMarketplaceAccount({
        uid: firebaseUser.uid,
        displayName: displayName.trim(),
        requestedRole,
        email: firebaseUser.email || '',
        phone: phoneCheck.normalized,
        preferredLang: lang,
        businessName,
        businessType,
        licenseNumber,
        idPhotoFile: idPhotoFile || undefined,
        regionOrSubcity: requestedRole === 'supplier' ? town.trim() || 'Booke' : regionOrSubcity,
        town: requestedRole === 'supplier' ? town.trim() || 'Booke' : undefined,
        productsSupplied: requestedRole === 'supplier' ? productsSupplied : undefined,
        address,
        payoutAccount,
        referredByCode,
        legalTermsAcceptedAt: nowConsentIso,
        privacyAcceptedAt: nowConsentIso,
        transactionId: expectedFee > 0 ? txId.trim() : undefined,
        paymentDateTime: expectedFee > 0 ? paymentDateTime : undefined,
        amountPaidETB: expectedFee > 0 ? Number(amountPaidETB) : undefined,
        screenshotFile: expectedFee > 0 ? screenshotFile : undefined,
      });
      setTxId('');
      setScreenshotFile(null);
      setIdPhotoFile(null);
      setScreenshotPreviewUrl('');
      await refreshProfile();
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setRegBusy(false);
    }
  };

  const handleResubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const role =
      profile.account.role === 'super_admin' ? 'b2c_customer' : profile.account.role;
    const expectedFee = Number(regSettings.fees[role] ?? (role === 'agent' ? 0 : 200));

    if (!txId.trim()) {
      setRegError('Telebirr Transaction ID is required.');
      return;
    }
    const amt = Number(amountPaidETB);
    if (!Number.isFinite(amt) || (expectedFee > 0 && amt < expectedFee)) {
      setRegError(`Amount paid must be at least ${expectedFee} ETB.`);
      return;
    }
    if (!screenshotFile) {
      setRegError('Please upload a new Telebirr screenshot proof (image only, max 5 MB).');
      return;
    }

    setRegBusy(true);
    setRegError('');
    try {
      await resubmitRegistrationProof({
        uid: firebaseUser.uid,
        applicantName: profile.account.displayName,
        role,
        transactionId: txId.trim(),
        paymentDateTime,
        amountPaidETB: amt,
        screenshotFile,
      });
      setTxId('');
      setScreenshotFile(null);
      setScreenshotPreviewUrl('');
      await refreshProfile();
      await loadMyProofs();
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Resubmission failed.');
    } finally {
      setRegBusy(false);
    }
  };

  const handleSubmitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!isVerifiedAccount || isSuspended) {
      setWorkspaceNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Gatii galchuuf dura akkaawuntiin kee Admin’n "Mirkanaa’e" (VERIFIED) ta’uu qaba.'
            : lang === 'am'
            ? 'ዋጋ ከማስገባትዎ በፊት መለያዎ በአስተዳዳሪ VERIFIED (Mirkanaa’e) መሆን አለበት።'
            : 'Your supplier account must be VERIFIED ("Mirkanaa\'e") by Super Admin before submitting prices.',
      });
      return;
    }
    const targetProduct = products.find((p) => p.id === offerProductId);
    if (!targetProduct) return;

    const wPrice = Number(submittedWholesalePrice);
    const rPrice = Number(submittedRetailPrice);
    const cap = Number(availableCapacity);
    const minQty = Number(minWholesaleQty);

    if (!(wPrice > 0) || !(rPrice > 0)) {
      setWorkspaceNotice({
        type: 'error',
        text: 'Both Wholesale and Retail prices must be greater than 0 ETB.',
      });
      return;
    }

    setWorkspaceBusy(true);
    setWorkspaceNotice(null);
    try {
      await submitSupplierOffer({
        supplierId: firebaseUser.uid,
        supplierName: profile.pii?.businessName || profile.account.displayName,
        product: targetProduct,
        submittedWholesalePrice: wPrice,
        submittedRetailPrice: rPrice,
        availableCapacity: cap >= 0 ? cap : 0,
        minWholesaleQty: minQty >= 1 ? minQty : 1,
        notes: offerNotes,
      });
      setSubmittedWholesalePrice('');
      setSubmittedRetailPrice('');
      setOfferNotes('');
      setWorkspaceNotice({
        type: 'success',
        text: 'Price submitted! Awaiting Super Admin approval before appearing on the marketplace.',
      });
      await loadRoleWorkspace();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit supplier price offer.',
      });
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const submitAgentAssistedOrder = async (channel: OrderChannel) => {
    if (!firebaseUser || !profile) return;
    if (!assistedCustomerName.trim() || !assistedCustomerPhone.trim()) {
      setWorkspaceNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo maqaa fi bilbila maamilaa galchi.'
            : lang === 'am'
            ? 'እባክዎ የደንበኛውን ስም እና ስልክ ያስገቡ።'
            : 'Please enter the customer name and phone number.',
      });
      return;
    }

    const prod = products.find((p) => p.id === assistedProductId);
    if (!prod) return;

    const qty = Math.max(1, Number(assistedQty) || 1);
    const unitPrice =
      assistedType === 'b2b' ? prod.approvedWholesalePrice : prod.approvedRetailPrice;

    setWorkspaceBusy(true);
    setWorkspaceNotice(null);
    try {
      const created = await createMarketplaceOrder({
        orderType: assistedType,
        channel,
        customerId: firebaseUser.uid,
        customerName: assistedCustomerName.trim(),
        customerPhone: assistedCustomerPhone.trim(),
        subcity: assistedSubcity,
        specificAddress: assistedAddress.trim(),
        preferredTime: assistedPreferredTime,
        notes: `Agent-assisted order by ${profile.account.displayName}`,
        product: prod,
        quantity: qty,
        unitPrice,
        agentId: firebaseUser.uid,
        referralCode: profile.account.referralCode || null,
        createdByUid: firebaseUser.uid,
        createdByName: profile.account.displayName,
      });

      if (channel === 'WHATSAPP') {
        const msg = buildWhatsAppOrderMessage({
          orderCode: created.orderCode,
          orderType: assistedType,
          items: getOrderItems(created),
          subcity: assistedSubcity,
          specificAddress: assistedAddress.trim(),
          preferredTime: assistedPreferredTime,
          customerName: assistedCustomerName.trim(),
          customerPhone: assistedCustomerPhone.trim(),
          referralCode: profile.account.referralCode || null,
          lang,
        });
        openWhatsAppBusinessOrder(msg);
      }

      setAssistedCustomerName('');
      setAssistedCustomerPhone('');
      setAssistedAddress('');
      setWorkspaceNotice({
        type: 'success',
        text:
          created.status === 'PRICE_REQUEST'
            ? `Order ${created.orderCode} saved as Gatii gaafadhu (PRICE_REQUEST).`
            : `Assisted order ${created.orderCode} submitted with your referral code.`,
      });
      await loadRoleWorkspace();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit assisted order.',
      });
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleAgentAssistedOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitAgentAssistedOrder('WEBSITE');
  };

  const handleAddB2BDraftItem = () => {
    const prod = products.find((p) => p.id === b2bPickProductId);
    if (!prod) return;
    const qty = Math.max(1, Number(b2bPickQty) || 1);
    setB2bDraftItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + qty };
        return updated;
      }
      return [...prev, { productId: prod.id, quantity: qty }];
    });
  };

  const submitB2BMasterOrder = async (channel: OrderChannel) => {
    if (!firebaseUser || !profile) return;
    if (b2bDraftItems.length === 0) {
      setWorkspaceNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo yoo xiqqaate gosa jimaa 1 itti dabali.'
            : lang === 'am'
            ? 'እባክዎ ቢያንስ 1 ዝርያ ወደ ትዕዛዙ ያክሉ።'
            : 'Please add at least one product to your B2B order.',
      });
      return;
    }

    const builtItems: MarketplaceOrderItem[] = b2bDraftItems
      .map((line) => {
        const prod = products.find((p) => p.id === line.productId);
        if (!prod) return null;
        const unitPrice = prod.approvedWholesalePrice ?? null;
        return {
          productId: prod.id,
          productCode: prod.code,
          productName: prod.name,
          salesUnit: prod.salesUnit,
          quantity: line.quantity,
          unitPrice,
          subtotal: unitPrice !== null ? unitPrice * line.quantity : null,
        } as MarketplaceOrderItem;
      })
      .filter((x): x is MarketplaceOrderItem => x !== null);

    if (builtItems.length === 0) return;

    setWorkspaceBusy(true);
    setWorkspaceNotice(null);
    try {
      const custPhone = profile.pii?.phone || '';
      const custName = profile.pii?.businessName || profile.account.displayName;
      const created = await createMarketplaceOrder({
        orderType: 'b2b',
        channel,
        customerId: firebaseUser.uid,
        customerName: custName,
        customerPhone: custPhone,
        subcity: b2bSubcity,
        specificAddress: b2bAddress.trim(),
        preferredTime: b2bPreferredTime,
        notes: b2bNotes.trim(),
        items: builtItems,
        agentId: profile.account.agentId ?? null,
        referralCode: profile.account.referredByCode || null,
        createdByUid: firebaseUser.uid,
        createdByName: profile.account.displayName,
      });

      if (channel === 'WHATSAPP') {
        const msg = buildWhatsAppOrderMessage({
          orderCode: created.orderCode,
          orderType: 'b2b',
          items: builtItems,
          subcity: b2bSubcity,
          specificAddress: b2bAddress.trim(),
          preferredTime: b2bPreferredTime,
          customerName: custName,
          customerPhone: custPhone,
          referralCode: profile.account.referredByCode || null,
          notes: b2bNotes.trim(),
          lang,
        });
        openWhatsAppBusinessOrder(msg);
      }

      setB2bDraftItems([]);
      setB2bNotes('');
      setWorkspaceNotice({
        type: 'success',
        text:
          created.status === 'PRICE_REQUEST'
            ? `B2B Order ${created.orderCode} saved as Gatii gaafadhu (PRICE_REQUEST).`
            : `B2B Order ${created.orderCode} saved!`,
      });
      await loadRoleWorkspace();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to place B2B order.',
      });
    } finally {
      setWorkspaceBusy(false);
    }
  };

  const handleRepeatB2BOrder = async (ord: MarketplaceOrder) => {
    if (!firebaseUser || !profile) return;
    const sourceItems = getOrderItems(ord);
    const rebuiltItems: MarketplaceOrderItem[] = sourceItems.map((it) => {
      const liveProd = products.find((p) => p.id === it.productId || p.name === it.productName);
      const unitPrice = liveProd?.approvedWholesalePrice ?? null;
      return {
        productId: liveProd?.id || it.productId,
        productCode: liveProd?.code || it.productCode,
        productName: liveProd?.name || it.productName,
        salesUnit: liveProd?.salesUnit || it.salesUnit,
        quantity: it.quantity,
        unitPrice,
        subtotal: unitPrice !== null ? unitPrice * it.quantity : null,
      };
    });

    setWorkspaceBusy(true);
    setWorkspaceNotice(null);
    try {
      const created = await createMarketplaceOrder({
        orderType: 'b2b',
        channel: 'WEBSITE',
        customerId: firebaseUser.uid,
        customerName: ord.customerName || profile.pii?.businessName || profile.account.displayName,
        customerPhone: profile.pii?.phone || ord.customerPhone || '',
        subcity: ord.subcity,
        specificAddress: ord.specificAddress || '',
        preferredTime: ord.preferredTime || 'morning',
        notes: `Repeat of ${ord.orderCode}`,
        items: rebuiltItems,
        agentId: ord.agentId ?? profile.account.agentId ?? null,
        referralCode: ord.referralCode ?? profile.account.referredByCode ?? null,
        createdByUid: firebaseUser.uid,
        createdByName: profile.account.displayName,
      });

      setWorkspaceNotice({
        type: 'success',
        text:
          lang === 'om'
            ? `Ajajni ${created.orderCode} irra deebi’amee ergameera!`
            : lang === 'am'
            ? `ትዕዛዝ ${created.orderCode} በአንድ ንክኪ ተደግሟል!`
            : `Order ${created.orderCode} repeated in one tap!`,
      });
      await loadRoleWorkspace();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to repeat order.',
      });
    } finally {
      setWorkspaceBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center">
        <div className="w-8 h-8 border-3 border-[#143521] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
        <p className="text-xs text-[#637267]">Loading Marketplace Portal...</p>
      </div>
    );
  }

  // 1. Not Signed In -> Phone SMS OTP + Google Fallback Sign-In Gate
  if (!firebaseUser) {
    return (
      <section className="py-10 sm:py-14 px-4 max-w-xl mx-auto">
        <div className="bg-white rounded-3xl border border-[#ded7ca] p-6 sm:p-8 shadow-sm">
          <div className="text-center mb-4">
            <div className="w-12 h-12 bg-[#ecf7ed] rounded-2xl flex items-center justify-center mx-auto mb-3 text-[#1e582e]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-[#143521] font-display mb-1">
              {t.navPortal}
            </h1>
            <p className="text-xs sm:text-sm text-[#5d6a60] leading-relaxed">
              {lang === 'om'
                ? 'Akka Dhiyeessaa (Supplier), Bakka Bu’aa (Agent), Gurguraa P2P, Maamila B2B ykn B2C ta’uuf lakkoofsa bilbilaa ykn Googletiin seeni.'
                : lang === 'am'
                ? 'አቅራቢ፣ ወኪል፣ P2P ሻጭ፣ የጅምላ (B2B) ወይም የችርቻሮ ደንበኛ (B2C) ለመሆን በስልክ ቁጥር ወይም በGoogle ይግቡ።'
                : 'Sign in with your verified phone number (or Google fallback) to register and manage your marketplace account.'}
            </p>
          </div>
          <PhoneAuthPanel lang={lang} onOpenLegal={onOpenLegal} />
        </div>
      </section>
    );
  }

  // 2. Signed in, no profile yet -> Multi-Role Registration Form
  if (!profile) {
    return (
      <section className="py-10 px-4 max-w-2xl mx-auto">
        <div className="bg-white rounded-3xl border border-[#ded7ca] p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-[#eee8db] mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#ecf7ed] text-[#1e582e] flex items-center justify-center">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#143521] font-display">
                  Complete Marketplace Registration
                </h1>
                <p className="text-xs text-[#637267]">
                  {firebaseUser.phoneNumber || firebaseUser.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOut()}
              className="text-xs font-semibold text-[#8b3b3b] hover:underline"
            >
              {t.signOutBtn}
            </button>
          </div>

          {regError && (
            <div className="p-3 bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] rounded-xl text-xs flex items-center gap-2 mb-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{regError}</span>
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#143521] mb-2">
                {lang === 'om'
                  ? 'Gahee Gabaa Filadhu *'
                  : lang === 'am'
                  ? 'የገበያ ሚና ይምረጡ *'
                  : 'Select Your Marketplace Role *'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'b2c_customer', label: t.roleB2C },
                    { id: 'b2b_customer', label: t.roleB2B },
                    { id: 'supplier', label: t.roleSupplier },
                    { id: 'agent', label: t.roleAgent },
                    { id: 'peer_seller', label: t.rolePeerSeller },
                  ] as const
                ).map((r) => {
                  const fee = regSettings.fees[r.id] ?? (r.id === 'agent' ? 0 : 200);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRequestedRole(r.id)}
                      className={`p-3 rounded-xl border text-xs font-bold text-left transition-all ${
                        requestedRole === r.id
                          ? 'bg-[#143521] text-white border-[#143521]'
                          : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0] hover:bg-[#f4f1ea]'
                      }`}
                    >
                      <div className="truncate">{r.label}</div>
                      <div
                        className={`text-[10px] font-mono-numbers mt-1 ${
                          requestedRole === r.id ? 'text-[#c2953e]' : 'text-[#5e6e62]'
                        }`}
                      >
                        {fee > 0
                          ? `${fee} ETB`
                          : lang === 'om'
                          ? '0 ETB (Bilisaa)'
                          : lang === 'am'
                          ? '0 ETB (ነፃ)'
                          : '0 ETB (Free)'}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#6e7d72] mt-1.5">
                {(() => {
                  const selectedRoleFee =
                    regSettings.fees[requestedRole] ?? (requestedRole === 'agent' ? 0 : 200);
                  return selectedRoleFee > 0
                    ? lang === 'om'
                      ? `Kaffaltiin galmee ${selectedRoleFee} ETB Telebirr’n ergamuu fi Admin’n mirkanaa’uu qaba.`
                      : lang === 'am'
                      ? `የምዝገባ ክፍያ ${selectedRoleFee} ብር በቴሌብር ተከፍሎ በአስተዳዳሪ መጽደቅ አለበት።`
                      : `Requires ${selectedRoleFee} ETB Telebirr registration fee proof (account starts as PENDING_PAYMENT_REVIEW).`
                    : lang === 'om'
                    ? 'Gaheen kun ammaaf kaffaltii galmee hin qabu (0 ETB); mirkaneessa Admin qofa eega.'
                    : lang === 'am'
                    ? 'ይህ ሚና ለጊዜው የምዝገባ ክፍያ የለውም (0 ብር)፤ የአስተዳዳሪ ማረጋገጫ ብቻ ይጠብቃል።'
                    : 'Selected role fee is currently 0 ETB. Account still requires Super Admin verification.';
                })()}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {t.customerName} *
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {t.customerPhone} *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09..."
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {lang === 'om' ? 'Gosa Daldalaa *' : lang === 'am' ? 'የስራ አይነት *' : 'Business Type *'}
                </label>
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  <option value="farmer_grower">Farmer / Khat Grower</option>
                  <option value="wholesaler">Wholesale Buyer / Distributor</option>
                  <option value="retail_shop">Retail Shop / Kiosk</option>
                  <option value="broker_agent">Field Agent / Broker</option>
                  <option value="cooperative">Cooperative / Association</option>
                  <option value="individual_buyer">Individual Buyer (B2C)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {lang === 'om'
                    ? 'Hayyama Daldalaa / TIN (Filannoo · Dhokataa)'
                    : lang === 'am'
                    ? 'የንግድ ፈቃድ / TIN ቁጥር (አማራጭ · ሚስጥራዊ)'
                    : 'Business License / TIN (Optional · Private)'}
                </label>
                <input
                  type="text"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="Optional · Never shown publicly"
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>
            </div>

            {requestedRole === 'b2b_customer' && (
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  Business / Farm / Shop Name
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Hararghe Direct Shop"
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>
            )}

            {requestedRole === 'supplier' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Magaalaa (Town — Default: Booke) *'
                        : lang === 'am'
                        ? 'ከተማ (ነባሪ፡ ቦኬ / Booke) *'
                        : 'Town (Default: Booke) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={town}
                      onChange={(e) => setTown(e.target.value)}
                      placeholder="Booke"
                      className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Maqaa Daldalaa / Qonnaa'
                        : lang === 'am'
                        ? 'የንግድ / የእርሻ ስም'
                        : 'Farm / Supplier Business Name'}
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Booke Hararghe Suppliers"
                      className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-2">
                    {lang === 'om'
                      ? 'Gosa Jimaa Dhiyeessitu *'
                      : lang === 'am'
                      ? 'የሚያቀርቧቸው የጫት ዝርያዎች *'
                      : 'Products Supplied *'}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {products.map((p) => {
                      const checked = productsSupplied.includes(p.name);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-[#ecf7ed] border-[#256338] text-[#143521] font-bold'
                              : 'bg-[#faf9f6] border-[#d6cec0] text-[#4c5a4f]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setProductsSupplied((prev) =>
                                checked ? prev.filter((item) => item !== p.name) : [...prev, p.name]
                              );
                            }}
                            className="w-3.5 h-3.5 text-[#143521] rounded"
                          />
                          <span className="truncate">
                            {p.name} ({p.salesUnit})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    Region / Addis Ababa Sub-City
                  </label>
                  <input
                    type="text"
                    value={regionOrSubcity}
                    onChange={(e) => setRegionOrSubcity(e.target.value)}
                    placeholder="e.g. Bole / Chiro Hararghe"
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    Address / Landmark
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
              </div>
            )}

            {(requestedRole === 'supplier' || requestedRole === 'agent' || requestedRole === 'peer_seller') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {requestedRole === 'peer_seller' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Maqaa Dukaana / Gurgurtaa P2P'
                        : lang === 'am'
                        ? 'የP2P መደብር / ሻጭ ስም'
                        : 'Seller / Shop Display Name'}
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Chiro Direct Seller"
                      className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                    />
                  </div>
                )}
                <div className={requestedRole === 'peer_seller' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {lang === 'om'
                      ? 'Akkaawuntii Kaffaltii (Telebirr / CBE)'
                      : lang === 'am'
                      ? 'የክፍያ መለያ (ቴሌብር / ንግድ ባንክ)'
                      : 'Payout Account (Telebirr / CBE Account)'}
                  </label>
                  <input
                    type="text"
                    value={payoutAccount}
                    onChange={(e) => setPayoutAccount(e.target.value)}
                    placeholder="e.g. CBE 1000... or Telebirr 09..."
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
              </div>
            )}

            {requestedRole === 'b2b_customer' && (
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {t.referralCodeLabel}{' '}
                  <span className="font-normal text-[#637267]">
                    ({lang === 'om' ? 'Bakka bu’aa waliin walqunnamsiisa' : lang === 'am' ? 'ከወኪል ጋር ያገናኛል' : 'Links you to an Agent'})
                  </span>
                </label>
                <input
                  type="text"
                  value={referredByCode}
                  onChange={(e) => setReferredByCode(e.target.value)}
                  placeholder="AGT-XXXX"
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
            )}

            {/* TELEBIRR REGISTRATION FEE PROOF SECTION (Shown when role fee > 0) */}
            {(regSettings.fees[requestedRole] ?? (requestedRole === 'agent' ? 0 : 200)) > 0 && (
              <div className="p-4 sm:p-5 rounded-2xl bg-[#fdf8ec] border border-[#e5c987] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#ebdcba]">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-[#9a6f1e]" />
                    <h3 className="text-xs sm:text-sm font-bold text-[#143521]">
                      {lang === 'om'
                        ? `Kaffaltii Galmee Telebirr (${regSettings.fees[requestedRole]} ETB)`
                        : lang === 'am'
                        ? `የቴሌብር የምዝገባ ክፍያ (${regSettings.fees[requestedRole]} ብር)`
                        : `Telebirr Registration Fee (${regSettings.fees[requestedRole]} ETB)`}
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono-numbers font-bold text-[#9a6f1e] bg-white px-2.5 py-1 rounded-lg border border-[#e5c987] self-start sm:self-auto">
                    {regSettings.fees[requestedRole]} ETB
                  </span>
                </div>

                {/* Pay-to Telebirr Number + Account Name + Copy Button */}
                <div className="p-3 bg-white rounded-xl border border-[#dfd2b3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <div className="text-[10px] font-bold uppercase text-[#7a6434]">
                      {lang === 'om'
                        ? 'Lakkoofsa Telebirr Kaffalamu:'
                        : lang === 'am'
                        ? 'የሚከፈልበት የቴሌብር ቁጥር:'
                        : 'Send Payment via Telebirr To:'}
                    </div>
                    <div className="text-base font-bold font-mono-numbers text-[#143521]">
                      {regSettings.telebirrNumber}
                    </div>
                    <div className="text-[#4a574d]">
                      {lang === 'om' ? 'Maqaa:' : lang === 'am' ? 'የሂሳብ ስም:' : 'Account Name:'}{' '}
                      <strong className="text-[#143521]">{regSettings.telebirrAccountName}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={copyTelebirrNumber}
                    className="px-3.5 py-2 bg-[#143521] hover:bg-[#0c2416] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 min-h-[40px] shrink-0"
                  >
                    {copiedTelebirr ? <Check className="w-3.5 h-3.5 text-[#89e09d]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>
                      {copiedTelebirr
                        ? t.copiedText
                        : lang === 'om'
                        ? 'Lakkoofsa Koppii Godhi'
                        : lang === 'am'
                        ? 'ቁጥር ቅዳ'
                        : 'Copy number'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Lakkoofsa Eenyummaa Telebirr (TxID) *'
                        : lang === 'am'
                        ? 'የቴሌብር ግብይት መለያ (TxID) *'
                        : 'Telebirr Transaction ID *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={txId}
                      onChange={(e) => setTxId(e.target.value)}
                      placeholder="e.g. BGH48921XY"
                      className="w-full px-3 py-2 text-xs bg-white border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Hanga Kaffalame (ETB) *'
                        : lang === 'am'
                        ? 'የተከፈለ መጠን (ETB) *'
                        : 'Amount Paid (ETB) *'}
                    </label>
                    <input
                      type="number"
                      min={regSettings.fees[requestedRole] || 1}
                      required
                      value={amountPaidETB}
                      onChange={(e) => setAmountPaidETB(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#143521] mb-1">
                      {lang === 'om'
                        ? 'Guyyaa fi Sa’aatii Kaffaltii *'
                        : lang === 'am'
                        ? 'የክፍያ ቀን እና ሰዓት *'
                        : 'Payment Date & Time *'}
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={paymentDateTime}
                      onChange={(e) => setPaymentDateTime(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1.5">
                    {lang === 'om'
                      ? 'Suuraa Ragaa Kaffaltii (Screenshot, Image max 5 MB) *'
                      : lang === 'am'
                      ? 'የክፍያ ደረሰኝ ስክሪንሾት (ምስል ብቻ፣ ከፍተኛ 5 MB) *'
                      : 'Telebirr Screenshot Upload (Image only, max 5 MB) *'}
                  </label>
                  <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white border border-dashed border-[#c2953e] rounded-xl cursor-pointer hover:bg-[#faf8f2]">
                    <div className="flex items-center gap-2 text-xs text-[#143521] min-w-0">
                      <Upload className="w-4 h-4 text-[#9a6f1e] shrink-0" />
                      <span className="truncate font-semibold">
                        {screenshotFile
                          ? `${screenshotFile.name} (${(screenshotFile.size / 1024).toFixed(0)} KB)`
                          : lang === 'om'
                          ? 'Suuraa Telebirr filachuuf tuqi...'
                          : lang === 'am'
                          ? 'የቴሌብር ስክሪንሾት ለመምረጥ ይንኩ...'
                          : 'Tap to select Telebirr screenshot...'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => handleSelectProofFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <span className="text-[11px] font-bold text-[#9a6f1e] shrink-0">PNG/JPG ≤ 5MB</span>
                  </label>
                  {screenshotPreviewUrl && (
                    <img
                      src={screenshotPreviewUrl}
                      alt="Telebirr receipt preview"
                      className="mt-2.5 max-h-40 rounded-xl border border-[#dfd2b3] object-contain bg-white"
                    />
                  )}
                </div>
              </div>
            )}

            {/* OPTIONAL PRIVATE ID PHOTO FOR VERIFICATION */}
            <div className="p-3.5 rounded-2xl bg-[#faf9f6] border border-[#ded7ca] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#143521] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#1e582e]" />
                  <span>
                    {lang === 'om'
                      ? 'Suuraa Eenyummaa / ID (Filannoo · Dhokataa)'
                      : lang === 'am'
                      ? 'የመታወቂያ ፎቶ (አማራጭ · ሚስጥራዊ)'
                      : 'Optional ID Photo (Private Storage · Admin Verification Only)'}
                  </span>
                </span>
                <span className="text-[10px] text-[#637267]">PNG/JPG ≤ 5MB</span>
              </div>
              <p className="text-[11px] text-[#5d6a60]">
                {lang === 'om'
                  ? 'Super Admin qofatu arga. Suuraan ID fi lakkoofsi TIN gonkumaa namootaaf hin mul’atu.'
                  : lang === 'am'
                  ? 'ለዋና አስተዳዳሪ (SUPER_ADMIN) ብቻ ይታያል። በፍጹም ለሕዝብ አይታይም።'
                  : 'Stored in private encrypted storage visible ONLY to Super Admin. Never displayed publicly.'}
              </p>
              <label className="flex items-center justify-between gap-2 p-2.5 bg-white border border-dashed border-[#c7c0b0] rounded-xl cursor-pointer hover:bg-[#f4f1ea]">
                <span className="truncate font-semibold text-[#143521]">
                  {idPhotoFile
                    ? `${idPhotoFile.name} (${(idPhotoFile.size / 1024).toFixed(0)} KB)`
                    : lang === 'om'
                    ? 'Suuraa ID filachuuf tuqi (Filannoo)...'
                    : lang === 'am'
                    ? 'የመታወቂያ ፎቶ ለመምረጥ ይንኩ (አማራጭ)...'
                    : 'Tap to attach optional ID photo...'}
                </span>
                <Upload className="w-4 h-4 text-[#256338] shrink-0" />
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleSelectIdPhoto(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            {/* MANDATORY LEGAL TERMS & PRIVACY POLICY (DRAFT) ACCEPTANCE CHECKBOX */}
            <div className="p-3.5 rounded-2xl bg-[#EEF6F0] border border-[#C4E4C8] text-xs space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={legalAccepted}
                  onChange={(e) => setLegalAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-[#006B3F] shrink-0"
                  required
                />
                <span className="text-[#1C211E] leading-relaxed">
                  {lang === 'om'
                    ? 'Seera fi Haalduree (DRAFT) fi Imaammata Mateenyaa (DRAFT) Jimaa Hararge dubbisee fudhadheera. *'
                    : lang === 'am'
                    ? 'የJimaa Hararge የአገልግሎት ውልን (DRAFT) እና የግላዊነት ፖሊሲን (DRAFT) አንብቤ ተቀብያለሁ። *'
                    : 'I have read and accept the Jimaa Hararge Terms & Conditions (DRAFT) and Privacy Policy (DRAFT). *'}
                </span>
              </label>
              {onOpenLegal && (
                <div className="flex flex-wrap gap-3 pl-6 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terms')}
                    className="text-[#006B3F] underline hover:text-[#004D2D]"
                  >
                    {lang === 'om'
                      ? 'Seera fi Haalduree dubbisi (DRAFT)'
                      : lang === 'am'
                      ? 'የአገልግሎት ውል አንብብ (DRAFT)'
                      : 'Read Terms & Conditions (DRAFT)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacy')}
                    className="text-[#006B3F] underline hover:text-[#004D2D]"
                  >
                    {lang === 'om'
                      ? 'Imaammata Mateenyaa dubbisi (DRAFT)'
                      : lang === 'am'
                      ? 'የግላዊነት ፖሊሲ አንብብ (DRAFT)'
                      : 'Read Privacy Policy (DRAFT)'}
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={regBusy || !legalAccepted}
              className="w-full py-3 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px] disabled:opacity-50"
            >
              {regBusy
                ? '...'
                : lang === 'om'
                ? 'Galmee Xumuri'
                : lang === 'am'
                ? 'ምዝገባውን አጠናቅቅ'
                : 'Create Marketplace Account'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // 3. Profile Loaded -> Role Dashboard
  const roleLabel =
    effectiveRole === 'super_admin'
      ? t.roleSuperAdmin
      : effectiveRole === 'supplier'
      ? t.roleSupplier
      : effectiveRole === 'agent'
      ? t.roleAgent
      : effectiveRole === 'peer_seller'
      ? t.rolePeerSeller
      : effectiveRole === 'b2b_customer'
      ? t.roleB2B
      : t.roleB2C;

  const selectedOfferProduct = products.find((p) => p.id === offerProductId);

  return (
    <section className="py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Top Account Strip */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#c2953e] uppercase tracking-wider mb-1">
            <span>{roleLabel}</span>
            <span>·</span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] ${
                isApproved
                  ? 'bg-[#ecf7ed] text-[#1e582e]'
                  : 'bg-[#fef3c7] text-[#92400e]'
              }`}
            >
              {isSuperAdmin ? 'approved' : profile.account.approvalStatus}
            </span>
            {!isSuperAdmin && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isVerifiedAccount
                    ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                    : verificationStatus === 'SUSPENDED' || isSuspended
                    ? 'bg-[#fee2e2] text-[#991b1b]'
                    : 'bg-[#fef8e6] text-[#9a6f1e]'
                }`}
              >
                {isVerifiedAccount
                  ? `✓ ${t.verifiedBadgeLabel}`
                  : verificationStatus === 'SUSPENDED' || isSuspended
                  ? t.suspendedBadgeLabel
                  : t.unverifiedBadgeLabel}
              </span>
            )}
            {!isSuperAdmin && profile.account.accountStatus && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono-numbers ${
                  profile.account.accountStatus === 'ACTIVE'
                    ? 'bg-[#ecf7ed] text-[#1e582e]'
                    : profile.account.accountStatus === 'PAYMENT_REJECTED'
                    ? 'bg-[#fee2e2] text-[#991b1b]'
                    : 'bg-[#fef8e6] text-[#9a6f1e]'
                }`}
              >
                {profile.account.accountStatus}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#143521] font-display">
            {profile.account.displayName}
          </h1>
          <p className="text-xs text-[#637267]">
            {profile.pii?.businessName ? `${profile.pii.businessName} · ` : ''}
            {profile.pii?.phone || firebaseUser.phoneNumber || firebaseUser.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="px-4 py-2 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl"
            >
              Open Super Admin Control Room
            </button>
          )}
          <button
            type="button"
            onClick={() => signOut()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#8b3b3b] hover:bg-[#fae8e8] rounded-xl border border-[#f0c4c4] min-h-[44px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.signOutBtn}</span>
          </button>
        </div>
      </div>

      {/* Primary Switcher: My Account vs Marketplace Role Workspace */}
      <div className="flex flex-wrap gap-2 bg-[#EFECE1] p-1.5 rounded-2xl border border-[#DFD9CA]">
        <button
          type="button"
          onClick={() => setPortalView('account')}
          className={`flex-1 min-w-[140px] min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            portalView === 'account'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white'
          }`}
        >
          {lang === 'om'
            ? 'Akkaawuntii Koo & Odeeffannoo'
            : lang === 'am'
            ? 'የእኔ መለያ እና መገለጫ'
            : 'My Account & Security'}
        </button>
        <button
          type="button"
          onClick={() => setPortalView('workspace')}
          className={`flex-1 min-w-[140px] min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            portalView === 'workspace'
              ? 'bg-[#006B3F] text-white shadow-xs'
              : 'text-[#1C211E] hover:bg-white'
          }`}
        >
          {lang === 'om'
            ? `Iddoo Hojii (${roleLabel})`
            : lang === 'am'
            ? `የስራ ቦታ (${roleLabel})`
            : `Marketplace Workspace (${roleLabel})`}
        </button>
      </div>

      {portalView === 'account' && (
        <MyAccountSection
          lang={lang}
          onChangeLang={onChangeLang}
          onOpenWallet={onOpenWallet}
        />
      )}

      {portalView === 'workspace' && (
      <>
      {/* PAYMENT PENDING REVIEW LOCKOUT */}
      {isPaymentPending && (
        <div className="bg-white rounded-2xl border border-[#ebd08a] p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3 text-xs text-[#7c5812]">
            <Clock className="w-5 h-5 shrink-0 mt-0.5 text-[#c2953e]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#143521]">
                {lang === 'om'
                  ? 'Kaffaltiin Galmee Mirkaneessa Eegaa Jira (PENDING_PAYMENT_REVIEW)'
                  : lang === 'am'
                  ? 'የምዝገባ ክፍያዎ በአስተዳዳሪ እየተገመገመ ነው (PENDING_PAYMENT_REVIEW)'
                  : 'Registration Payment Pending Admin Review'}
              </h2>
              <p className="mt-1 leading-relaxed text-[#5d6a60]">
                {lang === 'om'
                  ? 'Seenuu dandeessa, garuu hanga Admin ragaan kaffaltii Telebirr mirkaneessutti ajaja gochuu, gatii galchuu ykn tajaajiloota dhuunfaa argachuu hin dandeessu.'
                  : lang === 'am'
                  ? 'መግባት ይችላሉ፣ ነገር ግን አስተዳዳሪ የቴሌብር ክፍያዎን እስኪያጸድቅ ድረስ ማዘዝ፣ ዋጋ ማስገባት ወይም የግል ባህሪያትን ማየት አይችሉም።'
                  : 'You are logged in, but cannot place orders, submit prices, or view private features until Super Admin verifies your Telebirr receipt.'}
              </p>
            </div>
          </div>

          {myProofs[0] && (
            <div className="p-4 rounded-xl bg-[#faf9f6] border border-[#e6dfd1] grid grid-cols-1 sm:grid-cols-12 gap-4 items-center text-xs">
              <div className="sm:col-span-8 space-y-1">
                <div>
                  TxID: <strong className="font-mono-numbers text-[#143521]">{myProofs[0].transactionId}</strong>
                </div>
                <div>
                  Amount Paid:{' '}
                  <strong className="font-mono-numbers text-[#143521]">
                    {myProofs[0].amountPaidETB} ETB
                  </strong>{' '}
                  (to {myProofs[0].telebirrNumber})
                </div>
                <div>Payment Time: {myProofs[0].paymentDateTime}</div>
              </div>
              {privateProofImageUrl && (
                <div className="sm:col-span-4 flex sm:justify-end">
                  <img
                    src={privateProofImageUrl}
                    alt="Submitted Telebirr receipt"
                    className="max-h-28 rounded-lg border border-[#d6cec0] object-contain bg-white"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PAYMENT REJECTED -> RESUBMISSION FLOW */}
      {isPaymentRejected && (
        <div className="bg-white rounded-2xl border border-[#fecaca] p-5 sm:p-6 space-y-5">
          <div className="p-4 bg-[#fef2f2] border border-[#fecaca] rounded-xl flex items-start gap-3 text-xs text-[#991b1b]">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold">
                {lang === 'om'
                  ? 'Ragaan Kaffaltii Telebirr Kufameera (PAYMENT_REJECTED)'
                  : lang === 'am'
                  ? 'የቴሌብር ክፍያ ማስረጃዎ ውድቅ ተደርጓል (PAYMENT_REJECTED)'
                  : 'Registration Payment Rejected'}
              </h2>
              <p className="mt-1">
                <strong>{lang === 'om' ? 'Sababa:' : lang === 'am' ? 'ምክንያት:' : 'Reason:'}</strong>{' '}
                {profile.account.paymentRejectionReason || myProofs[0]?.rejectionReason || 'Verification failed.'}
              </p>
            </div>
          </div>

          {regError && (
            <div className="p-3 bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{regError}</span>
            </div>
          )}

          <form onSubmit={handleResubmitProof} className="space-y-4">
            <h3 className="text-sm font-bold text-[#143521]">
              {lang === 'om'
                ? 'Ragaa Kaffaltii Telebirr Irra Deebi’ii Ergi'
                : lang === 'am'
                ? 'የቴሌብር ክፍያ ማስረጃ እንደገና ያስገቡ'
                : 'Resubmit Telebirr Payment Proof'}
            </h3>

            <div className="p-3 bg-[#fdf8ec] rounded-xl border border-[#e5c987] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <div>
                  Telebirr: <strong className="font-mono-numbers">{regSettings.telebirrNumber}</strong> ·{' '}
                  <strong>{regSettings.telebirrAccountName}</strong>
                </div>
                <div className="text-[#6e7d72]">
                  Fee:{' '}
                  <strong>
                    {regSettings.fees[
                      profile.account.role === 'super_admin' ? 'b2c_customer' : profile.account.role
                    ] ?? 200}{' '}
                    ETB
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={copyTelebirrNumber}
                className="px-3 py-1.5 bg-[#143521] text-white rounded-lg font-bold flex items-center gap-1.5 self-start sm:self-center"
              >
                {copiedTelebirr ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedTelebirr ? t.copiedText : 'Copy number'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  Telebirr Transaction ID *
                </label>
                <input
                  type="text"
                  required
                  value={txId}
                  onChange={(e) => setTxId(e.target.value)}
                  placeholder="e.g. BGH48921XY"
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  Amount Paid (ETB) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={amountPaidETB}
                  onChange={(e) => setAmountPaidETB(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  Payment Date & Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={paymentDateTime}
                  onChange={(e) => setPaymentDateTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center justify-between gap-2 p-3 bg-[#faf9f6] border border-dashed border-[#c2953e] rounded-xl cursor-pointer text-xs">
                <span className="flex items-center gap-2 font-semibold text-[#143521] truncate">
                  <Upload className="w-4 h-4 text-[#9a6f1e] shrink-0" />
                  <span className="truncate">
                    {screenshotFile
                      ? `${screenshotFile.name} (${(screenshotFile.size / 1024).toFixed(0)} KB)`
                      : 'Select new Telebirr screenshot (Image max 5 MB) *'}
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleSelectProofFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              {screenshotPreviewUrl && (
                <img
                  src={screenshotPreviewUrl}
                  alt="New screenshot preview"
                  className="mt-2 max-h-36 rounded-xl border border-[#d6cec0] object-contain"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={regBusy}
              className="px-5 py-2.5 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[42px] disabled:opacity-50"
            >
              {regBusy
                ? '...'
                : lang === 'om'
                ? 'Ragaa Haaraa Ergi'
                : lang === 'am'
                ? 'አዲስ ማስረጃ ላክ'
                : 'Resubmit Payment Proof'}
            </button>
          </form>
        </div>
      )}

      {/* Pending Role Approval Banner (Shown only AFTER payment accountStatus is ACTIVE) */}
      {isAccountActive && !isApproved && (
        <div className="p-4 bg-[#fef8e6] border border-[#ebd08a] rounded-2xl flex items-start gap-3 text-xs text-[#7c5812]">
          <Clock className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{t.pendingApprovalMsg}</p>
            <p className="mt-1">
              {profile.account.accountStatus === 'ACTIVE' &&
                'Your registration payment is ACTIVE. '}
              Once Super Admin ({BUSINESS_CONFIG.ownerName}) approves your requested{' '}
              <strong>{profile.account.requestedRole || roleLabel}</strong> role, those role actions will unlock automatically. Meanwhile your personal B2C account remains active.
            </p>
          </div>
        </div>
      )}

      {workspaceNotice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 ${
            workspaceNotice.type === 'success'
              ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
              : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
          }`}
        >
          {workspaceNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{workspaceNotice.text}</span>
        </div>
      )}

      {/* SUPPLIER PORTAL */}
      {effectiveRole === 'supplier' && isApproved && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Submit Price & Daily Capacity Form */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6">
            <h2 className="text-lg font-bold text-[#143521] font-display mb-1">
              {lang === 'om'
                ? 'Gatii Guyyaa & Dandeettii Dhiyeessii Galchi'
                : lang === 'am'
                ? 'የዕለቱን ዋጋ እና የቀን አቅርቦት ብዛት ያስገቡ'
                : 'Submit Daily Supplier Price & Capacity'}
            </h2>
            <p className="text-xs text-[#637267] mb-4">
              {lang === 'om'
                ? 'Gatiin hundi akka PENDING_APPROVALtti olkaa’ama; Admin erga mirkaneessee booda qofa maxxanfama.'
                : lang === 'am'
                ? 'እያንዳንዱ ማስረከቢያ እንደ PENDING_APPROVAL ይቀመጣል፤ በአስተዳዳሪ ከጸደቀ በኋላ ብቻ ይታያል።'
                : 'Saved as PENDING_APPROVAL. Only Admin-approved prices are published to B2C and B2B pages.'}
            </p>

            {!isVerifiedAccount ? (
              <div className="p-4 rounded-xl bg-[#fef8e6] border border-[#ebd08a] text-xs text-[#7c5812] space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-[#143521]">
                  <Lock className="w-4 h-4 text-[#9a6f1e]" />
                  <span>
                    {lang === 'om'
                      ? 'Mirkaneessa "Mirkanaa\'e" (VERIFIED) Eegamaa Jira'
                      : lang === 'am'
                      ? 'የ"Mirkanaa\'e" (VERIFIED) ማረጋገጫ ያስፈልጋል'
                      : 'Verification Required ("Mirkanaa\'e")'}
                  </span>
                </div>
                <p className="leading-relaxed">
                  {lang === 'om'
                    ? 'Oomisha ykn gatii galchuu dura Super Admin eenyummaa kee mirkaneessee "VERIFIED" gochuu qaba.'
                    : lang === 'am'
                    ? 'ዋጋ ከማስገባትዎ በፊት ዋና አስተዳዳሪ መለያዎን VERIFIED (Mirkanaa\'e) ማድረግ አለበት።'
                    : 'Your supplier profile must be marked VERIFIED ("Mirkanaa\'e") by Super Admin before submitting prices.'}
                </p>
              </div>
            ) : (
            <form onSubmit={handleSubmitOffer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {lang === 'om'
                    ? 'Gosa Jimaa fi Unit'
                    : lang === 'am'
                    ? 'የጫት ዝርያ እና መለኪያ'
                    : 'Product & Unit'}
                </label>
                <select
                  value={offerProductId}
                  onChange={(e) => setOfferProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name} ({p.salesUnit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {lang === 'om'
                      ? `Gatii B2B (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`
                      : lang === 'am'
                      ? `የB2B ጅምላ ዋጋ (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`
                      : `B2B Price (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={submittedWholesalePrice}
                    onChange={(e) => setSubmittedWholesalePrice(e.target.value)}
                    placeholder="ETB"
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {lang === 'om'
                      ? `Gatii B2C (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`
                      : lang === 'am'
                      ? `የB2C ችርቻሮ ዋጋ (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`
                      : `B2C Price (ETB/${selectedOfferProduct?.salesUnit || 'unit'}) *`}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={submittedRetailPrice}
                    onChange={(e) => setSubmittedRetailPrice(e.target.value)}
                    placeholder="ETB"
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {lang === 'om'
                      ? `Baay'ina Guyyaatti Qophaa'u (${selectedOfferProduct?.salesUnit}/day) *`
                      : lang === 'am'
                      ? `በቀን የሚቀርብ ብዛት (${selectedOfferProduct?.salesUnit}/ቀን) *`
                      : `Qty Available Per Day (${selectedOfferProduct?.salesUnit}) *`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={availableCapacity}
                    onChange={(e) => setAvailableCapacity(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {lang === 'om' ? 'Ajaja Xiqqaa B2B' : lang === 'am' ? 'ዝቅተኛ የB2B ትዕዛዝ' : 'Min B2B Qty'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={minWholesaleQty}
                    onChange={(e) => setMinWholesaleQty(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {lang === 'om' ? 'Yaada / Ibsa' : lang === 'am' ? 'ማስታወሻ' : 'Notes'}
                </label>
                <input
                  type="text"
                  value={offerNotes}
                  onChange={(e) => setOfferNotes(e.target.value)}
                  placeholder={
                    lang === 'om'
                      ? 'Qulqullina, yeroo ergaa...'
                      : lang === 'am'
                      ? 'ጥራት፣ የመላኪያ ሰዓት...'
                      : 'Harvest quality, dispatch timing...'
                  }
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={workspaceBusy}
                className="w-full py-2.5 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px] disabled:opacity-50"
              >
                {lang === 'om'
                  ? 'Gatii Admin’tti Ergi'
                  : lang === 'am'
                  ? 'ዋጋውን ለአስተዳዳሪ ላክ'
                  : 'Submit Price for Admin Approval'}
              </button>
            </form>
            )}
          </div>

          {/* Own Price Submissions & Decision History (Strictly Isolated) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6">
            <h2 className="text-lg font-bold text-[#143521] font-display mb-4">
              {lang === 'om'
                ? `Seenaa Gatii Dhiyaatee (${offers.length})`
                : lang === 'am'
                ? `የዋጋ ማስረከቢያ እና የውሳኔ ታሪክ (${offers.length})`
                : `Your Price Submissions & Decision History (${offers.length})`}
            </h2>
            {offers.length === 0 ? (
              <p className="text-xs text-[#6e7d72]">
                {lang === 'om'
                  ? 'Ammatti gatiin galmaa’e hin jiru.'
                  : lang === 'am'
                  ? 'እስካሁን የገባ ዋጋ የለም።'
                  : 'No price submissions yet.'}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {offers.map((o) => (
                  <div
                    key={o.id}
                    className="p-3.5 rounded-xl border border-[#eee8db] bg-[#faf9f6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#143521]">
                        {o.productName} ({o.salesUnit}) ·{' '}
                        <span className="font-normal text-[#637267]">
                          {new Date(o.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="text-[#5d6a60] font-mono-numbers">
                        Submitted B2B: {o.submittedWholesalePrice.toLocaleString('en-ET')} ETB · B2C:{' '}
                        {o.submittedRetailPrice.toLocaleString('en-ET')} ETB · Daily Qty: {o.availableCapacity}
                      </div>
                      {o.status === 'approved' && (o.approvedWholesalePrice || o.approvedRetailPrice) && (
                        <div className="text-[#1e582e] font-semibold font-mono-numbers">
                          Approved B2B: {(o.approvedWholesalePrice ?? o.submittedWholesalePrice).toLocaleString('en-ET')} ETB · B2C:{' '}
                          {(o.approvedRetailPrice ?? o.submittedRetailPrice).toLocaleString('en-ET')} ETB
                        </div>
                      )}
                      {o.adminNote && (
                        <div className="text-[#4b5a4e] italic">Admin Note: “{o.adminNote}”</div>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] self-start sm:self-center shrink-0 ${
                        o.status === 'approved'
                          ? 'bg-[#ecf7ed] text-[#1e582e]'
                          : o.status === 'rejected'
                          ? 'bg-[#fee2e2] text-[#991b1b]'
                          : 'bg-[#fef3c7] text-[#92400e]'
                      }`}
                    >
                      {o.status === 'pending' ? 'PENDING_APPROVAL' : o.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUPPLIER LIVE EVENTS (PHASE 10) */}
      {effectiveRole === 'supplier' && isApproved && firebaseUser && profile && (
        <SupplierLiveEventsSection
          lang={lang}
          supplierId={firebaseUser.uid}
          supplierName={profile.account.displayName}
          supplierTown={profile.pii?.town || 'Booke'}
          verificationStatus={profile.account.verificationStatus || 'UNVERIFIED'}
          isSuspended={Boolean(profile.account.isSuspended)}
          products={products}
        />
      )}

      {/* PHASE 11: PLANS, ANALYTICS & FEATURED LISTINGS (SUPPLIER & B2B) */}
      {(effectiveRole === 'supplier' || effectiveRole === 'b2b_customer') &&
        isApproved &&
        firebaseUser &&
        profile && (
          <SupplierMonetizationSection
            lang={lang}
            userId={firebaseUser.uid}
            userName={profile.account.displayName}
            userRole={effectiveRole === 'b2b_customer' ? 'b2b_customer' : 'supplier'}
            verificationStatus={profile.account.verificationStatus || 'UNVERIFIED'}
            isSuspended={Boolean(profile.account.isSuspended)}
            products={products}
            orders={orders}
            onOpenPlans={onOpenPlans}
          />
        )}

      {/* B2B CUSTOMER WORKSPACE: LINKED AGENT & MULTI-PRODUCT ORDER BUILDER */}
      {effectiveRole === 'b2b_customer' && isApproved && (
        <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#eee8db]">
            <div>
              <h2 className="text-lg font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? 'Ajaja Jumlaa (B2B) Gosa Hedduu'
                  : lang === 'am'
                  ? 'የብዙ ዝርያ የጅምላ (B2B) ትዕዛዝ'
                  : 'B2B Multi-Product Wholesale Order'}
              </h2>
              <p className="text-xs text-[#637267]">
                {lang === 'om'
                  ? 'Gosa jimaa hedduu ajaja tokkoon dabali ykn ajaja duraa tuqaa tokkoon irra deebi’i.'
                  : lang === 'am'
                  ? 'በአንድ ትዕዛዝ ውስጥ ብዙ ዝርያዎችን ይጨምሩ ወይም ያለፈውን ትዕዛዝ በአንድ ንክኪ ይድገሙ።'
                  : 'Add multiple varieties in one order, or repeat any past order below in one tap.'}
              </p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-[#faf9f6] border border-[#e2dacb] text-xs">
              <span className="text-[#6e7d72] block text-[10px] uppercase font-bold">
                {lang === 'om' ? 'Bakka Bu’aa Kee (Agent)' : lang === 'am' ? 'የተገናኘ ወኪል (Agent)' : 'Linked Agent'}
              </span>
              <span className="font-mono-numbers font-bold text-[#143521]">
                {profile.account.referredByCode
                  ? profile.account.referredByCode
                  : profile.account.agentId
                  ? `Agent (${profile.account.agentId.slice(0, 6)})`
                  : lang === 'om'
                  ? 'Hin hidhamne'
                  : lang === 'am'
                  ? 'አልተገናኘም'
                  : 'Direct (No Agent)'}
              </span>
            </div>
          </div>

          {/* Product Adder Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Gosa Jimaa' : lang === 'am' ? 'የጫት ዝርያ' : 'Product'}
              </label>
              <select
                value={b2bPickProductId}
                onChange={(e) => setB2bPickProductId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              >
                {products.filter((p) => p.is_available).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.salesUnit}) —{' '}
                    {p.approvedWholesalePrice !== null
                      ? `${p.approvedWholesalePrice.toLocaleString('en-ET')} ETB`
                      : 'Gatii gaafadhu'}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                {t.quantity}
              </label>
              <input
                type="number"
                min="1"
                value={b2bPickQty}
                onChange={(e) => setB2bPickQty(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="button"
                onClick={handleAddB2BDraftItem}
                className="w-full py-2 px-3 text-xs font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#e8e1d3] border border-[#d6cec0] rounded-xl flex items-center justify-center gap-1.5 min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'om' ? 'Itti Dabali' : lang === 'am' ? 'ጨምር' : 'Add Item'}</span>
              </button>
            </div>
          </div>

          {/* Draft Lines */}
          {b2bDraftItems.length > 0 && (
            <div className="bg-[#faf9f6] rounded-xl border border-[#e6dfd1] p-3.5 space-y-2">
              {b2bDraftItems.map((line) => {
                const prod = products.find((p) => p.id === line.productId);
                if (!prod) return null;
                const up = prod.approvedWholesalePrice ?? null;
                return (
                  <div
                    key={line.productId}
                    className="flex items-center justify-between gap-2 text-xs bg-white p-2.5 rounded-lg border border-[#eee8db]"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#143521]">{prod.name}</span> ·{' '}
                      <span className="font-mono-numbers">
                        {line.quantity} {prod.salesUnit}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-numbers font-bold text-[#143521]">
                        {up !== null ? `${(up * line.quantity).toLocaleString('en-ET')} ETB` : 'Gatii gaafadhu'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setB2bDraftItems((prev) => prev.filter((i) => i.productId !== line.productId))
                        }
                        className="p-1 text-[#991b1b] hover:bg-[#fee2e2] rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Delivery & Preferred Time */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                {t.deliverySubcity}
              </label>
              <select
                value={b2bSubcity}
                onChange={(e) => setB2bSubcity(e.target.value)}
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              >
                {BUSINESS_CONFIG.subcities.map((sc) => (
                  <option key={sc} value={sc}>
                    {sc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Yeroo Geejjibaa' : lang === 'am' ? 'የመላኪያ ሰዓት' : 'Preferred Time'}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['morning', 'evening'] as PreferredTime[]).map((tm) => (
                  <button
                    key={tm}
                    type="button"
                    onClick={() => setB2bPreferredTime(tm)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${
                      b2bPreferredTime === tm
                        ? 'bg-[#143521] text-white border-[#143521]'
                        : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                    }`}
                  >
                    {getPreferredTimeLabel(tm, lang)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                {t.specificAddress}
              </label>
              <input
                type="text"
                value={b2bAddress}
                onChange={(e) => setB2bAddress(e.target.value)}
                placeholder="Shop / Warehouse landmark"
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input
              type="text"
              value={b2bNotes}
              onChange={(e) => setB2bNotes(e.target.value)}
              placeholder={t.notes}
              className="sm:col-span-6 px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <button
              type="button"
              disabled={workspaceBusy}
              onClick={() => submitB2BMasterOrder('WEBSITE')}
              className="sm:col-span-3 py-2.5 px-3 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[42px] disabled:opacity-50"
            >
              {lang === 'om' ? 'Ajaja B2B Ergi' : lang === 'am' ? 'የB2B ትዕዛዝ ላክ' : 'Submit B2B Order'}
            </button>
            <button
              type="button"
              disabled={workspaceBusy}
              onClick={() => submitB2BMasterOrder('WHATSAPP')}
              className="sm:col-span-3 py-2.5 px-3 text-xs font-bold text-[#143521] bg-[#e9f5ec] hover:bg-[#d6edd9] border border-[#b7dfc0] rounded-xl min-h-[42px] flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#1e582e]" />
              <span>{lang === 'om' ? 'WhatsApp’n Ajaji' : lang === 'am' ? 'በዋትስአፕ ይዘዙ' : 'Order via WhatsApp'}</span>
            </button>
          </div>
        </div>
      )}

      {/* AGENT PORTAL */}
      {effectiveRole === 'agent' && isApproved && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
              <div className="p-4 bg-[#f4f1ea] rounded-xl border border-[#dfd7c7] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-[#6e7d72] uppercase block">
                    Your Referral Code
                  </span>
                  <span className="text-lg font-bold font-mono-numbers text-[#143521]">
                    {profile.account.referralCode || 'AGT-PENDING'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (profile.account.referralCode) {
                      navigator.clipboard.writeText(profile.account.referralCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }
                  }}
                  className="px-3 py-1.5 bg-white border border-[#d6cec0] rounded-lg text-xs font-bold text-[#143521] flex items-center gap-1"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-[#1e582e]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? t.copiedText : t.copyText}</span>
                </button>
              </div>

              <h2 className="text-lg font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? 'Ajaja Maamilaa Galchi'
                  : lang === 'am'
                  ? 'የደንበኛ ትዕዛዝ ያስገቡ'
                  : 'Submit Assisted Customer Order'}
              </h2>

              <form onSubmit={handleAgentAssistedOrder} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAssistedType('b2b')}
                    className={`py-2 text-xs font-bold rounded-xl border ${
                      assistedType === 'b2b'
                        ? 'bg-[#143521] text-white border-[#143521]'
                        : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                    }`}
                  >
                    B2B Wholesale
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssistedType('b2c')}
                    className={`py-2 text-xs font-bold rounded-xl border ${
                      assistedType === 'b2c'
                        ? 'bg-[#143521] text-white border-[#143521]'
                        : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                    }`}
                  >
                    B2C Retail
                  </button>
                </div>

                <select
                  value={assistedProductId}
                  onChange={(e) => setAssistedProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  {products.filter((p) => p.is_available).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.salesUnit})
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={assistedCustomerName}
                    onChange={(e) => setAssistedCustomerName(e.target.value)}
                    placeholder="Buyer Name *"
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                  <input
                    type="tel"
                    required
                    value={assistedCustomerPhone}
                    onChange={(e) => setAssistedCustomerPhone(e.target.value)}
                    placeholder="Buyer Phone *"
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={assistedSubcity}
                    onChange={(e) => setAssistedSubcity(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    {BUSINESS_CONFIG.subcities.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={assistedQty}
                    onChange={(e) => setAssistedQty(e.target.value)}
                    placeholder="Qty"
                    className="px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['morning', 'evening'] as PreferredTime[]).map((tm) => (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => setAssistedPreferredTime(tm)}
                      className={`py-2 text-xs font-bold rounded-xl border ${
                        assistedPreferredTime === tm
                          ? 'bg-[#143521] text-white border-[#143521]'
                          : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                      }`}
                    >
                      {getPreferredTimeLabel(tm, lang)}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={assistedAddress}
                  onChange={(e) => setAssistedAddress(e.target.value)}
                  placeholder="Landmark / Shop Location"
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="submit"
                    disabled={workspaceBusy}
                    className="py-2.5 px-3 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[42px]"
                  >
                    {lang === 'om' ? 'Ajaja Galchi' : lang === 'am' ? 'ትዕዛዝ አስገባ' : 'Save Order'}
                  </button>
                  <button
                    type="button"
                    disabled={workspaceBusy}
                    onClick={() => submitAgentAssistedOrder('WHATSAPP')}
                    className="py-2.5 px-3 text-xs font-bold text-[#143521] bg-[#e9f5ec] hover:bg-[#d6edd9] border border-[#b7dfc0] rounded-xl min-h-[42px] flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#1e582e]" />
                    <span>{lang === 'om' ? 'WhatsApp’n Ajaji' : lang === 'am' ? 'በዋትስአፕ' : 'Order via WhatsApp'}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6">
              <h2 className="text-lg font-bold text-[#143521] font-display mb-4 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-[#c2953e]" />
                <span>
                  {lang === 'om'
                    ? `Komishinii Eejentii Keessan (${commissions.length})`
                    : lang === 'am'
                    ? `የእርስዎ የወኪል ኮሚሽኖች (${commissions.length})`
                    : `Your Agent Referral Commissions (${commissions.length})`}
                </span>
              </h2>
              {commissions.length === 0 ? (
                <p className="text-xs text-[#6e7d72]">
                  {lang === 'om'
                    ? 'Hanga yoonaatti komishiniin hin galmoofne (Ajajni Xumurame + Kaffalame yoo ta’u ni uumama).'
                    : lang === 'am'
                    ? 'እስካሁን የተመዘገበ ኮሚሽን የለም።'
                    : 'No commissions earned yet (created automatically when a referred order is Xumurame and fully paid).'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {commissions.map((c) => {
                    const paidOut = isCommissionPaidOut(c.status);
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-xl border border-[#eee8db] bg-[#faf9f6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-[#143521] font-mono-numbers">
                            {c.orderCode}
                            {c.orderDate ? ` · ${c.orderDate}` : ''}
                          </div>
                          <div className="text-[#5d6a60]">
                            {c.rateNotSet ? (
                              <span className="inline-flex items-center gap-1 text-[#92400e] font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                Rate not set by Admin (0)
                              </span>
                            ) : c.rateType === 'fixed_per_unit' ? (
                              <span>{c.rateValue} ETB/unit</span>
                            ) : (
                              <span>
                                {c.rateValue ?? c.ratePercent}% on {c.grossAmount.toLocaleString('en-ET')} ETB
                              </span>
                            )}
                          </div>
                          {paidOut && c.payoutDate && (
                            <div className="text-[11px] text-[#1e582e] mt-0.5">
                              Paid: {c.payoutDate} {c.payoutNote ? `· ${c.payoutNote}` : ''}
                            </div>
                          )}
                        </div>
                        <div className="text-left sm:text-right">
                          <div className="font-bold text-[#143521] font-mono-numbers">
                            {c.commissionAmount.toLocaleString('en-ET')} ETB
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                              paidOut
                                ? 'bg-[#ecf7ed] text-[#1e582e]'
                                : 'bg-[#fef8e6] text-[#9a6f1e]'
                            }`}
                          >
                            {normalizeCommissionStatusLabel(c.status, lang)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* AGENT OWN CUSTOMERS DAILY TOTALS TABLE */}
          {(() => {
            const agentRows = computeAgentTotalsForDate(orders, agentTotalsDate, {
              [firebaseUser.uid]: profile.account.displayName,
            });
            return (
              <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#143521] font-display">
                      {lang === 'om'
                        ? 'Ida’ama Guyyaa Maamiltoota Keetii'
                        : lang === 'am'
                        ? 'የደንበኞችዎ የዕለት ድምር'
                        : "My Customers' Daily Product Totals"}
                    </h2>
                    <p className="text-xs text-[#637267]">
                      {lang === 'om'
                        ? 'Ajajoonni Haqame (cancelled) hin lakkaa’aman.'
                        : lang === 'am'
                        ? 'የተሰረዙ ትዕዛዞች (cancelled) አይቆጠሩም።'
                        : 'Sums each product across your customers for the selected date (cancelled orders excluded).'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="date"
                      value={agentTotalsDate}
                      onChange={(e) => setAgentTotalsDate(e.target.value)}
                      className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                    />
                    {agentTotalsDate && (
                      <button
                        type="button"
                        onClick={() => setAgentTotalsDate('')}
                        className="px-2.5 py-2 font-semibold text-[#143521] bg-[#f4f1ea] rounded-xl"
                      >
                        {lang === 'om' ? 'Hunda' : lang === 'am' ? 'ሁሉም' : 'All Dates'}
                      </button>
                    )}
                  </div>
                </div>

                {agentRows.length === 0 ? (
                  <p className="text-xs text-[#6e7d72]">
                    {lang === 'om'
                      ? 'Guyyaa kanaaf ajajni maamiltoota keetii hin argamne.'
                      : lang === 'am'
                      ? 'ለዚህ ቀን የደንበኞችዎ ትዕዛዝ አልተገኘም።'
                      : 'No active customer orders found for the selected date.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db]">
                        <tr>
                          <th className="py-2.5 px-3">{lang === 'om' ? 'Gosa' : lang === 'am' ? 'ዝርያ' : 'Product'}</th>
                          <th className="py-2.5 px-3">{lang === 'om' ? 'Ida’ama' : lang === 'am' ? 'ድምር' : 'Total Qty'}</th>
                          <th className="py-2.5 px-3">{lang === 'om' ? 'Maamiltoota' : lang === 'am' ? 'ደንበኞች' : 'Customers Breakdown'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eee8db]">
                        {agentRows.map((row) => (
                          <tr key={row.key}>
                            <td className="py-2.5 px-3 font-bold text-[#143521]">
                              {row.productName}{' '}
                              <span className="text-[10px] uppercase text-[#6e7d72]">({row.salesUnit})</span>
                            </td>
                            <td className="py-2.5 px-3 font-mono-numbers font-bold text-[#1e582e] whitespace-nowrap">
                              {row.formulaText}
                            </td>
                            <td className="py-2.5 px-3 text-[#4d5b50]">
                              <div className="flex flex-wrap gap-1.5">
                                {row.customers.map((c, idx) => (
                                  <span
                                    key={`${c.orderCode}-${idx}`}
                                    className="px-2 py-0.5 rounded bg-[#faf9f6] border border-[#e5dfd2] text-[11px]"
                                  >
                                    {c.customerName} ({c.quantity} {c.salesUnit} · {c.orderCode})
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* PEER SELLER (P2P) PORTAL WORKSPACE */}
      {effectiveRole === 'peer_seller' && isAccountActive && (
        <PeerSellerPortalSection
          lang={lang}
          sellerUid={firebaseUser.uid}
          sellerName={profile.pii?.businessName || profile.account.displayName}
          isApproved={isApproved}
          isVerifiedAccount={isVerifiedAccount}
          isSuspended={isSuspended}
          suspendedReason={profile.account.suspendedReason}
          onOpenBuyCoins={() => onOpenWallet?.('buy')}
        />
      )}

      {/* ROLE-ISOLATED ORDERS, DELIVERIES & PAYMENTS (Blocked while PENDING_PAYMENT_REVIEW or PAYMENT_REJECTED) */}
      {isAccountActive && effectiveRole !== 'peer_seller' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DFD9CA] p-5 sm:p-6">
          <h2 className="text-lg font-bold text-[#006B3F] font-display mb-4 flex items-center gap-2">
            <Package className="w-5 h-5 text-[#2E8B57]" />
            <span>
              {effectiveRole === 'supplier'
                ? lang === 'om'
                  ? `Ajaja Dhiyeessaa Siif Qoodame (${orders.length})`
                  : lang === 'am'
                  ? `ለእርስዎ የተመደቡ ትዕዛዞች (${orders.length})`
                  : `Assigned Supplier Fulfillments (${orders.length})`
                : lang === 'om'
                ? `Ajajoota Kee (${orders.length})`
                : lang === 'am'
                ? `የእርስዎ ትዕዛዞች (${orders.length})`
                : `Your Orders (${orders.length})`}
            </span>
          </h2>

          {orders.length === 0 ? (
            <p className="text-xs text-[#4B5750]">No orders recorded under your account yet.</p>
          ) : effectiveRole === 'supplier' ? (
            /* SUPPLIER STRICT PRIVACY VIEW: Product, Quantity, Delivery Area, Preferred Time ONLY — NO customer phone & NO status changes */
            <div className="space-y-3">
              {orders.map((ord) => {
                const items = getOrderItems(ord);
                return (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl border border-[#EAE4D4] bg-[#FAF8F2] space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-numbers font-bold text-[#006B3F]">{ord.orderCode}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[11px] ${getOrderStatusBadgeClass(
                          ord.status
                        )}`}
                      >
                        {getOrderStatusLabel(ord.status, lang)}
                      </span>
                    </div>

                    <OrderTrackingCard order={ord} lang={lang} compact />

                    <div className="space-y-1">
                      {items.map((it, idx) => (
                        <div key={`${ord.id}-it-${idx}`} className="font-semibold text-[#143521]">
                          • {it.productName} —{' '}
                          <span className="font-mono-numbers">
                            {it.quantity} {it.salesUnit}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="text-[#5d6a60] flex flex-wrap gap-x-3 gap-y-1 pt-1 border-t border-[#eee8db]">
                      <span>
                        <strong>{lang === 'om' ? 'Bakka:' : lang === 'am' ? 'ቦታ:' : 'Area:'}</strong> {ord.subcity}
                        {ord.specificAddress ? ` (${ord.specificAddress})` : ''}
                      </span>
                      <span>
                        <strong>{lang === 'om' ? 'Yeroo:' : lang === 'am' ? 'ሰዓት:' : 'Time:'}</strong>{' '}
                        {getPreferredTimeLabel(ord.preferredTime, lang)}
                      </span>
                      {ord.customerPhone ? (
                        <span className="text-[#1e582e] font-bold font-mono-numbers">
                          {ord.customerPhone}
                        </span>
                      ) : (
                        <span className="text-[#9a6f1e] inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>
                            {lang === 'om'
                              ? 'Bilbilli erga mirkanaa’ee banama'
                              : lang === 'am'
                              ? 'ስልክ ቁጥር ሲጸድቅ ይከፈታል'
                              : 'Contact locked until confirmed'}
                          </span>
                        </span>
                      )}
                      <span className="font-mono-numbers">{ord.orderDate || ord.createdAt.slice(0, 10)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const items = getOrderItems(ord);
                const channelNorm = normalizeOrderChannel(ord.channel);
                return (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl border border-[#EAE4D4] bg-[#FAF8F2] space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-numbers font-bold text-[#006B3F]">{ord.orderCode}</span>
                        <span className="uppercase font-bold text-[10px] px-1.5 py-0.5 bg-[#EAE4D4] rounded">
                          {ord.orderType}
                        </span>
                        <span className="uppercase font-bold text-[10px] px-1.5 py-0.5 bg-white border border-[#D4CCB8] rounded text-[#4B5750]">
                          {channelNorm}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[11px] ${getOrderStatusBadgeClass(
                            ord.status
                          )}`}
                        >
                          {getOrderStatusLabel(ord.status, lang)}
                        </span>
                      </div>

                      {effectiveRole === 'b2b_customer' && isApproved && ord.orderType === 'b2b' && (
                        <button
                          type="button"
                          disabled={workspaceBusy}
                          onClick={() => handleRepeatB2BOrder(ord)}
                          className="px-2.5 py-1.5 bg-[#006B3F] hover:bg-[#005230] text-white rounded-lg font-bold flex items-center gap-1 text-[11px] disabled:opacity-50 min-h-[36px]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{lang === 'om' ? 'Irra Deebi’i' : lang === 'am' ? 'ድገም' : 'Repeat Order'}</span>
                        </button>
                      )}
                    </div>

                    <OrderTrackingCard order={ord} lang={lang} compact />

                    <div className="space-y-1">
                      {items.map((it, idx) => (
                        <div key={`${ord.id}-cit-${idx}`} className="font-semibold text-[#143521]">
                          • {it.productName} —{' '}
                          <span className="font-mono-numbers">
                            {it.quantity} {it.salesUnit}
                          </span>
                          {it.subtotal !== null ? (
                            <span className="text-[#5d6a60] font-normal ml-1.5">
                              ({it.subtotal.toLocaleString('en-ET')} ETB)
                            </span>
                          ) : (
                            <span className="text-[#b45309] ml-1.5">· Gatii gaafadhu</span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="text-[#637267] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{ord.subcity}</span>
                      <span>· {getPreferredTimeLabel(ord.preferredTime, lang)}</span>
                      <span className="font-mono-numbers">· {ord.orderDate || ord.createdAt.slice(0, 10)}</span>
                      <span className="font-bold text-[#143521] font-mono-numbers">
                        · {ord.subtotal !== null ? `${ord.subtotal.toLocaleString('en-ET')} ETB` : 'Gatii gaafadhu'}
                      </span>
                      {ord.deliveryFee !== null && ord.deliveryFee > 0 && (
                        <span className="font-mono-numbers text-[#556358]">
                          (+{ord.deliveryFee.toLocaleString('en-ET')} ETB delivery)
                        </span>
                      )}
                    </div>

                    {/* Customer Balance / Partial Payment / Credit ("Pay after sales day") & Overdue indicator */}
                    {ord.status !== 'cancelled' && getOrderTotalWithDelivery(ord) > 0 && (() => {
                      const totalBilled = getOrderTotalWithDelivery(ord);
                      const paidAmt = Math.max(
                        getOrderInboundPaidAmount(ord.id, payments),
                        Number(ord.paidAmount ?? 0)
                      );
                      const balanceDue = Math.max(0, Number((totalBilled - paidAmt).toFixed(2)));
                      const dueDate = computeOrderDueDate(ord);
                      const overdueDays = computeDaysOverdue(ord, balanceDue);
                      return (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-white border border-[#e5dfd2] font-mono-numbers">
                            Paid: <strong>{paidAmt.toLocaleString('en-ET')} ETB</strong>
                          </span>
                          {balanceDue > 0 ? (
                            <span
                              className={`px-2 py-0.5 rounded font-bold font-mono-numbers ${
                                overdueDays > 0
                                  ? 'bg-[#fee2e2] text-[#991b1b]'
                                  : 'bg-[#fef8e6] text-[#9a6f1e]'
                              }`}
                            >
                              Balance Due: {balanceDue.toLocaleString('en-ET')} ETB
                              {ord.isCredit ? ` · Credit Due ${dueDate}` : ''}
                              {overdueDays > 0 ? ` (${overdueDays}d overdue)` : ''}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold">
                              Fully Paid
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {ord.statusHistory && ord.statusHistory.length > 0 && (
                      <div className="pt-2 border-t border-[#eee8db] space-y-1">
                        <span className="text-[10px] font-bold uppercase text-[#6e7d72] block">
                          {lang === 'om' ? 'Seenaa Haala Ajajaa' : lang === 'am' ? 'የትዕዛዝ ሁኔታ ታሪክ' : 'Status History'}
                        </span>
                        {ord.statusHistory.map((h, i) => (
                          <div key={i} className="text-[11px] text-[#556358] flex flex-wrap gap-1.5">
                            <span className="font-bold text-[#143521]">{getOrderStatusLabel(h.status, lang)}</span>
                            <span>· {new Date(h.changedAt).toLocaleString()}</span>
                            <span>· {h.changedByName}</span>
                            {h.note && <span className="italic text-[#6e7d72]">({h.note})</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6">
            <h2 className="text-lg font-bold text-[#143521] font-display mb-3 flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? `Geejjiba (${deliveries.length})`
                  : lang === 'am'
                  ? `ማድረስ (${deliveries.length})`
                  : `Deliveries (${deliveries.length})`}
              </span>
            </h2>
            {deliveries.length === 0 ? (
              <p className="text-xs text-[#6e7d72]">No scheduled deliveries yet.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {deliveries.map((d) => (
                  <div key={d.id} className="p-3 rounded-xl bg-[#faf9f6] border border-[#eee8db] space-y-1">
                    <div className="flex flex-wrap justify-between items-center gap-1.5 font-bold text-[#143521]">
                      <span className="font-mono-numbers">{d.orderCode}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${getDeliveryStatusBadgeClass(
                          d.status
                        )}`}
                      >
                        {getDeliveryStatusLabelPhase4(d.status, lang)}
                      </span>
                    </div>
                    <div className="text-[#5d6a60]">
                      {d.subcity} · {getPreferredTimeLabel(d.timeSlot, lang)}
                      {d.courierName ? ` · Driver: ${d.courierName} (${d.courierPhone})` : ''}
                    </div>
                    <div className="font-mono-numbers font-semibold text-[#143521]">
                      Fee: {Number(d.deliveryFee || 0).toLocaleString('en-ET')} ETB
                      {d.batchId ? ` · Batch ${d.batchId}` : ''}
                    </div>
                    {d.problemNote && (
                      <div className="p-2 rounded bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[11px]">
                        <strong>Rakkoo:</strong> {d.problemNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {effectiveRole !== 'agent' && (
            <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6">
              <h2 className="text-lg font-bold text-[#143521] font-display mb-3 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#256338]" />
                <span>
                  {effectiveRole === 'supplier'
                    ? lang === 'om'
                      ? `Kaffaltii Dhiyeessaa (${payments.length})`
                      : lang === 'am'
                      ? `የአቅራቢ ክፍያዎች (${payments.length})`
                      : `Your Supplier Payouts (${payments.length})`
                    : lang === 'om'
                    ? `Galmee Kaffaltii Keetii (${payments.length})`
                    : lang === 'am'
                    ? `የክፍያ መዝገብዎ (${payments.length})`
                    : `Your Payment Records (${payments.length})`}
                </span>
              </h2>
              {payments.length === 0 ? (
                <p className="text-xs text-[#6e7d72]">No verified payment records yet.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-[#faf9f6] border border-[#eee8db] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-[#143521] font-mono-numbers">
                          {p.orderCode}
                          {p.paymentDate ? ` · ${p.paymentDate}` : ''}
                        </div>
                        <div className="text-[#5d6a60]">
                          {getPaymentMethodLabel(p.method, lang)}
                          {p.referenceCode ? ` · Ref: ${p.referenceCode}` : ''}
                        </div>
                        {p.notes && <div className="text-[11px] text-[#6e7d72]">{p.notes}</div>}
                      </div>
                      <div className="text-left sm:text-right flex sm:flex-col items-center sm:items-end gap-2 sm:gap-1">
                        <div className="font-bold font-mono-numbers text-[#143521]">
                          {p.amount.toLocaleString('en-ET')} ETB
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] uppercase font-bold text-[#256338]">
                            {p.status}
                          </span>
                          {(p.screenshotPath || p.screenshotUrl) && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const url = p.screenshotPath
                                    ? await loadPrivatePaymentScreenshotUrl(
                                        p.screenshotPath,
                                        p.screenshotUrl
                                      )
                                    : (p.screenshotUrl as string);
                                  setZoomPaymentUrl(url);
                                } catch {
                                  setWorkspaceNotice({
                                    type: 'error',
                                    text: 'Unable to load private payment receipt.',
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#d6cec0] text-[10px] font-bold text-[#143521]"
                            >
                              <Eye className="w-3 h-3" />
                              Receipt
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      )}
      </>
      )}

      {zoomPaymentUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomPaymentUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomPaymentUrl(null)}
              className="absolute top-3 right-3 p-2 bg-[#143521] text-white rounded-full"
              aria-label="Close receipt preview"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomPaymentUrl}
              alt="Payment receipt"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </section>
  );
};

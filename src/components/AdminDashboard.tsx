import React, { useState, useEffect } from 'react';
import {
  AdminAuditLog,
  ApprovedPriceHistoryEntry,
  BannerRevenueRecord,
  BasmatiMediaItem,
  ChatAdminReadLog,
  CoinLedgerEntry,
  CoinPurchaseRequest,
  CoinSettings,
  CoinWallet,
  CommissionRateChangeEntry,
  CommissionRecord,
  DailyPriceBoardEntry,
  DeliveryRecord,
  DirectoryUserRecord,
  ExpenseRecord,
  FeaturedListingRequest,
  FeaturedListingSlot,
  LanguageCode,
  LiveEvent,
  LiveEventClick,
  LiveEventReminder,
  LiveEventReport,
  MarketplaceOrder,
  MarketplaceOrderItem,
  MonetizationSettings,
  OrderInquiry,
  OrderStatus,
  ChecklistItem,
  P2PChat,
  P2PChatReport,
  P2PCommissionHistoryEntry,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  P2PSellerRating,
  P2PSellerReport,
  P2PSettings,
  PaymentRecord,
  PreferredTime,
  Product,
  ProductCommissionSetting,
  RegistrationFeeSettings,
  RegistrationPaymentProof,
  SponsorBanner,
  SubscriptionRecord,
  SupplierOffer,
  UserRole,
  VerificationStatus,
} from '../types';
import { translations } from '../utils/translations';
import {
  BUSINESS_CONFIG,
  DEFAULT_COIN_SETTINGS,
  DEFAULT_MONETIZATION_SETTINGS,
  DEFAULT_P2P_SETTINGS,
  DEFAULT_REGISTRATION_SETTINGS,
  SUPABASE_SQL_SCRIPT,
} from '../data/initialData';
import {
  resetProductsToInitial,
  getStoredInquiries,
  updateOrderStatus,
  getChecklistItems,
  toggleChecklistItem,
} from '../services/productService';
import {
  adminApproveOfferAndPublishPrice,
  adminAssignAgentToCustomer,
  adminClearPublishedPrice,
  adminFetchAllProducts,
  adminFetchAllRegistrationProofs,
  adminProvisionUserAccount,
  adminRejectOffer,
  adminResetOrUnlockUserAccess,
  adminReviewRegistrationProof,
  adminSaveRegistrationSettings,
  adminToggleProductActive,
  adminUpdateOrderAndGenerateLedgers,
  adminUpdateOrderPhase3,
  adminUpdateUserApproval,
  createMarketplaceOrder,
  fetchCommissionRateHistory,
  fetchCommissionsForRole,
  fetchDeliveriesForRole,
  fetchExpensesForAdmin,
  fetchOrdersForRole,
  fetchPaymentsForRole,
  fetchProductCommissionSettings,
  fetchRegistrationSettings,
  fetchSupplierOffersForRole,
  listAllUsersForAdmin,
  loadPrivateProofScreenshotUrl,
  syncLocalCatalogToFirestore,
} from '../services/marketplaceService';
import {
  computeAgentTotalsForDate,
  getLocalDateStr,
  getOrderItems,
  getOrderStatusBadgeClass,
  getOrderStatusLabel,
  getPreferredTimeLabel,
  normalizeOrderChannel,
} from '../utils/orderHelpers';
import { useAuth } from '../contexts/AuthContext';
import { AdminProductForm } from './AdminProductForm';
import {
  AdminCommissionsPanel,
  AdminDeliveriesPanel,
  AdminExpensesPanel,
  AdminFinancialReportsPanel,
  AdminPaymentsPanel,
} from './AdminPhase4Panels';
import { AdminP2PPanel } from './AdminP2PPanel';
import { AdminCoinsChatPanel } from './AdminCoinsChatPanel';
import { AdminBasmatiPanel } from './AdminBasmatiPanel';
import { AdminTrustPricePanel } from './AdminTrustPricePanel';
import { AdminLiveEventsPanel } from './AdminLiveEventsPanel';
import { AdminMonetizationPanel } from './AdminMonetizationPanel';
import { AdminHardeningPanel } from './AdminHardeningPanel';
import { PhoneAuthPanel } from './PhoneAuthPanel';
import { fetchAdminAuditLogs, logAdminAuditAction } from '../services/auditExportService';
import { adminFetchAllBasmatiMedia } from '../services/basmatiMediaService';
import {
  adminFetchAllLiveEventClicks,
  adminFetchAllLiveEventReminders,
  adminFetchAllLiveEventReports,
  adminFetchAllLiveEvents,
} from '../services/liveEventsService';
import {
  adminLoadPrivateIdentityDocUrl,
  adminSetUserVerificationStatus,
  fetchApprovedPriceHistory30Days,
  fetchDailyPriceBoard,
} from '../services/trustDirectoryService';
import {
  adminFetchAllP2PEscrows,
  adminFetchAllP2PListings,
  adminFetchAllP2POrders,
  adminFetchAllP2PReports,
  fetchP2PCommissionHistory,
  fetchP2PSettings,
  fetchPublicP2PRatings,
} from '../services/p2pService';
import {
  adminFetchAllChatReports,
  adminFetchAllCoinLedger,
  adminFetchAllCoinPurchases,
  adminFetchAllCoinWallets,
  adminFetchChatReadAuditLogs,
  adminFetchReportedP2PChats,
  fetchCoinSettings,
} from '../services/coinChatService';
import {
  adminFetchAllFeaturedData,
  adminFetchAllSponsorBannersAndRevenues,
  adminFetchAllSubscriptions,
  fetchMonetizationSettings,
} from '../services/monetizationService';
import {
  Shield,
  Plus,
  Edit2,
  CheckCircle2,
  Clock,
  RotateCcw,
  MessageCircle,
  Copy,
  Check,
  Package,
  Database,
  Lock,
  LogOut,
  Users,
  DollarSign,
  Truck,
  CreditCard,
  BarChart3,
  RefreshCw,
  LogIn,
  AlertCircle,
  Search,
  Calendar,
  Trash2,
  Receipt,
  Eye,
  ShoppingBag,
  Coins,
  Crown,
  Leaf,
  ShieldCheck,
  TrendingUp,
  Radio,
  X,
  UserPlus,
  KeyRound,
} from 'lucide-react';

interface AdminDashboardProps {
  products: Product[];
  onProductsUpdated: () => void;
  lang: LanguageCode;
}

type AdminTabId =
  | 'overview'
  | 'reg_payments'
  | 'approvals'
  | 'trust_prices'
  | 'catalog'
  | 'basmati'
  | 'live_events'
  | 'monetization'
  | 'users'
  | 'orders'
  | 'p2p'
  | 'coins_chat'
  | 'agent_totals'
  | 'b2b_orders'
  | 'b2c_orders'
  | 'commissions'
  | 'deliveries'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'hardening'
  | 'legacy';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  products,
  onProductsUpdated,
  lang,
}) => {
  const t = translations[lang];
  const { firebaseUser, isSuperAdmin, signInWithGoogle, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Marketplace Firestore Data
  const [adminProducts, setAdminProducts] = useState<Product[]>(products);
  const [users, setUsers] = useState<DirectoryUserRecord[]>([]);
  const [offers, setOffers] = useState<SupplierOffer[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [productCommissionSettings, setProductCommissionSettings] = useState<
    ProductCommissionSetting[]
  >([]);
  const [commissionRateHistory, setCommissionRateHistory] = useState<CommissionRateChangeEntry[]>(
    []
  );
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);

  // Phase 6 P2P Marketplace & Escrow Data
  const [p2pSettings, setP2pSettings] = useState<P2PSettings>(DEFAULT_P2P_SETTINGS);
  const [p2pCommHistory, setP2pCommHistory] = useState<P2PCommissionHistoryEntry[]>([]);
  const [p2pListings, setP2pListings] = useState<P2PListing[]>([]);
  const [p2pOrders, setP2pOrders] = useState<P2POrder[]>([]);
  const [p2pEscrows, setP2pEscrows] = useState<P2PEscrowRecord[]>([]);
  const [p2pReports, setP2pReports] = useState<P2PSellerReport[]>([]);
  const [p2pRatings, setP2pRatings] = useState<P2PSellerRating[]>([]);

  // Phase 7 Coins Wallet & Paid P2P Chat Data
  const [coinSettings, setCoinSettings] = useState<CoinSettings>(DEFAULT_COIN_SETTINGS);
  const [coinPurchases, setCoinPurchases] = useState<CoinPurchaseRequest[]>([]);
  const [coinWallets, setCoinWallets] = useState<CoinWallet[]>([]);
  const [coinLedger, setCoinLedger] = useState<CoinLedgerEntry[]>([]);
  const [reportedChats, setReportedChats] = useState<P2PChat[]>([]);
  const [chatReports, setChatReports] = useState<P2PChatReport[]>([]);
  const [chatReadLogs, setChatReadLogs] = useState<ChatAdminReadLog[]>([]);

  // Phase 8 Basmati Dried Khat Media Gallery
  const [basmatiMedia, setBasmatiMedia] = useState<BasmatiMediaItem[]>([]);

  // Phase 9 Daily Price Board ("Gatii guyyaa"), 30d Approved History & Identity Verification
  const [dailyBoard, setDailyBoard] = useState<DailyPriceBoardEntry[]>([]);
  const [priceHistory30d, setPriceHistory30d] = useState<ApprovedPriceHistoryEntry[]>([]);
  const [verificationNotes, setVerificationNotes] = useState<Record<string, string>>({});
  const [privateIdUrls, setPrivateIdUrls] = useState<Record<string, string>>({});

  // Phase 10 Live Events
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [liveReminders, setLiveReminders] = useState<LiveEventReminder[]>([]);
  const [liveClicks, setLiveClicks] = useState<LiveEventClick[]>([]);
  const [liveReports, setLiveReports] = useState<LiveEventReport[]>([]);

  // Phase 11 Subscriptions, Featured Listings & Sponsor Banners
  const [monetizationSettings, setMonetizationSettings] = useState<MonetizationSettings>(
    DEFAULT_MONETIZATION_SETTINGS
  );
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [featuredRequests, setFeaturedRequests] = useState<FeaturedListingRequest[]>([]);
  const [featuredSlots, setFeaturedSlots] = useState<FeaturedListingSlot[]>([]);
  const [sponsorBanners, setSponsorBanners] = useState<SponsorBanner[]>([]);
  const [bannerRevenues, setBannerRevenues] = useState<BannerRevenueRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  // Registration Fee Settings & Telebirr Proofs
  const [regSettings, setRegSettings] = useState<RegistrationFeeSettings>(
    DEFAULT_REGISTRATION_SETTINGS
  );
  const [regProofs, setRegProofs] = useState<RegistrationPaymentProof[]>([]);
  const [proofReasons, setProofReasons] = useState<Record<string, string>>({});
  const [proofImages, setProofImages] = useState<Record<string, string>>({});
  const [zoomProofUrl, setZoomProofUrl] = useState<string | null>(null);

  // User Role Filter & Admin Assisted Account Provisioning
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [showAdminAltSignIn, setShowAdminAltSignIn] = useState(false);
  const [showCreateUserForm, setShowCreateUserForm] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserTown, setNewUserTown] = useState('Booke');
  const [newUserRole, setNewUserRole] = useState<Exclude<UserRole, 'super_admin'>>('b2c_customer');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserBusinessName, setNewUserBusinessName] = useState('');
  const [newUserLang, setNewUserLang] = useState<LanguageCode>(lang);
  const [newUserVerifyNow, setNewUserVerifyNow] = useState(true);
  const [createdUserCreds, setCreatedUserCreds] = useState<{
    displayName: string;
    loginEmail: string;
    temporaryPassword: string;
    role: string;
  } | null>(null);

  // Offer approval custom edits (offerId -> prices + admin decision note)
  const [offerEdits, setOfferEdits] = useState<
    Record<string, { wholesale: string; retail: string; adminNote: string }>
  >({});

  // Order routing edits (legacy ledger panel)
  const [orderEdits, setOrderEdits] = useState<
    Record<string, { status: MarketplaceOrder['status']; unitPrice: string; deliveryFee: string; supplierId: string }>
  >({});

  // Phase 3 Admin Orders Screen Filters & Status/Supplier Edits
  const [filterOrderDate, setFilterOrderDate] = useState('');
  const [filterOrderStatus, setFilterOrderStatus] = useState<'all' | OrderStatus>('all');
  const [filterOrderChannel, setFilterOrderChannel] = useState<
    'all' | 'WEBSITE' | 'WHATSAPP' | 'WHATSAPP_MANUAL'
  >('all');
  const [filterOrderProduct, setFilterOrderProduct] = useState('all');
  const [filterOrderSearch, setFilterOrderSearch] = useState('');
  const [phase3OrderEdits, setPhase3OrderEdits] = useState<
    Record<string, { status: OrderStatus; supplierId: string; statusNote: string }>
  >({});

  // Phase 3 Manual WhatsApp Order Entry (WHATSAPP_MANUAL)
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualOrderType, setManualOrderType] = useState<'b2b' | 'b2c'>('b2c');
  const [manualCustomerName, setManualCustomerName] = useState('');
  const [manualCustomerPhone, setManualCustomerPhone] = useState('');
  const [manualSubcity, setManualSubcity] = useState(BUSINESS_CONFIG.subcities[0]);
  const [manualAddress, setManualAddress] = useState('');
  const [manualPreferredTime, setManualPreferredTime] = useState<PreferredTime>('morning');
  const [manualPickProductId, setManualPickProductId] = useState(products[0]?.id || 'jh-001');
  const [manualPickQty, setManualPickQty] = useState('1');
  const [manualItems, setManualItems] = useState<{ productId: string; quantity: number }[]>([]);
  const [manualAgentId, setManualAgentId] = useState('');
  const [manualSupplierId, setManualSupplierId] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  // Phase 3 Agent Totals Tab Date
  const [agentTotalDate, setAgentTotalDate] = useState<string>(getLocalDateStr());

  // Product Form Modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);

  // Legacy Inquiries & Checklist & SQL
  const [inquiries, setInquiries] = useState<OrderInquiry[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    if (adminProducts.length === 0 && products.length > 0) {
      setAdminProducts(products);
    }
  }, [products]);

  const loadAdminWorkspace = async () => {
    if (!firebaseUser || !isSuperAdmin) return;
    setBusy(true);
    try {
      const [
        allProds,
        uList,
        offList,
        ordList,
        commList,
        delList,
        payList,
        settingsDoc,
        proofsList,
        commSettingsList,
        commHistList,
        expensesList,
        p2pSet,
        p2pHist,
        p2pList,
        p2pOrd,
        p2pEsc,
        p2pRep,
        p2pRat,
        cSet,
        cPur,
        cWal,
        cLed,
        repChats,
        cReports,
        cReadLogs,
        basMediaList,
        boardList,
        hist30dList,
        evList,
        evRemList,
        evClickList,
        evRepList,
        monSet,
        subList,
        featData,
        bannerData,
        audLogs,
      ] = await Promise.all([
        adminFetchAllProducts(),
        listAllUsersForAdmin(),
        fetchSupplierOffersForRole('super_admin', firebaseUser.uid),
        fetchOrdersForRole('super_admin', firebaseUser.uid),
        fetchCommissionsForRole('super_admin', firebaseUser.uid),
        fetchDeliveriesForRole('super_admin', firebaseUser.uid),
        fetchPaymentsForRole('super_admin', firebaseUser.uid),
        fetchRegistrationSettings(),
        adminFetchAllRegistrationProofs(),
        fetchProductCommissionSettings(),
        fetchCommissionRateHistory(),
        fetchExpensesForAdmin(),
        fetchP2PSettings(),
        fetchP2PCommissionHistory(),
        adminFetchAllP2PListings(),
        adminFetchAllP2POrders(),
        adminFetchAllP2PEscrows(),
        adminFetchAllP2PReports(),
        fetchPublicP2PRatings(),
        fetchCoinSettings(),
        adminFetchAllCoinPurchases(),
        adminFetchAllCoinWallets(),
        adminFetchAllCoinLedger(),
        adminFetchReportedP2PChats(),
        adminFetchAllChatReports(),
        adminFetchChatReadAuditLogs(),
        adminFetchAllBasmatiMedia(),
        fetchDailyPriceBoard(),
        fetchApprovedPriceHistory30Days(),
        adminFetchAllLiveEvents(),
        adminFetchAllLiveEventReminders(),
        adminFetchAllLiveEventClicks(),
        adminFetchAllLiveEventReports(),
        fetchMonetizationSettings(),
        adminFetchAllSubscriptions(),
        adminFetchAllFeaturedData(),
        adminFetchAllSponsorBannersAndRevenues(),
        fetchAdminAuditLogs(),
      ]);

      // Non-destructive check: ensure Basmati 5 grades are synced to Firestore /products so suppliers can submit KG prices
      let resolvedProducts = allProds;
      if (!allProds.some((p) => p.id.startsWith('bas-'))) {
        try {
          await syncLocalCatalogToFirestore();
          resolvedProducts = await adminFetchAllProducts();
        } catch {
          // Safe fallback to local seed display
        }
      }

      setAdminProducts(resolvedProducts);
      setUsers(uList);
      setOffers(offList);
      setOrders(ordList);
      setCommissions(commList);
      setDeliveries(delList);
      setPayments(payList);
      setRegSettings(settingsDoc);
      setRegProofs(proofsList);
      setProductCommissionSettings(commSettingsList);
      setCommissionRateHistory(commHistList);
      setExpenses(expensesList);
      setP2pSettings(p2pSet);
      setP2pCommHistory(p2pHist);
      setP2pListings(p2pList);
      setP2pOrders(p2pOrd);
      setP2pEscrows(p2pEsc);
      setP2pReports(p2pRep);
      setP2pRatings(p2pRat);
      setCoinSettings(cSet);
      setCoinPurchases(cPur);
      setCoinWallets(cWal);
      setCoinLedger(cLed);
      setReportedChats(repChats);
      setChatReports(cReports);
      setChatReadLogs(cReadLogs);
      setBasmatiMedia(basMediaList);
      setDailyBoard(boardList);
      setPriceHistory30d(hist30dList);
      setLiveEvents(evList);
      setLiveReminders(evRemList);
      setLiveClicks(evClickList);
      setLiveReports(evRepList);
      setMonetizationSettings(monSet);
      setSubscriptions(subList);
      setFeaturedRequests(featData.requests);
      setFeaturedSlots(featData.slots);
      setSponsorBanners(bannerData.banners);
      setBannerRevenues(bannerData.revenues);
      setAuditLogs(audLogs);

      // Resolve secure Storage blob/URLs for Admin screenshot previews
      const imageEntries: Record<string, string> = {};
      await Promise.all(
        proofsList.slice(0, 25).map(async (p) => {
          try {
            imageEntries[p.id] = await loadPrivateProofScreenshotUrl(
              p.screenshotPath,
              p.screenshotUrl
            );
          } catch {
            if (p.screenshotUrl) imageEntries[p.id] = p.screenshotUrl;
          }
        })
      );
      setProofImages(imageEntries);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load admin workspace.',
      });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      setInquiries(getStoredInquiries());
      setChecklist(getChecklistItems());
      loadAdminWorkspace();
    }
  }, [isSuperAdmin, firebaseUser?.uid]);

  // Strict RBAC Gate: Only verified Super Admin email (ibsannaji@gmail.com) can access Admin Control Room
  if (!firebaseUser || !isSuperAdmin) {
    return (
      <div className="py-16 px-4 max-w-md mx-auto">
        <div className="bg-white rounded-3xl border border-[#ded7ca] p-8 shadow-sm text-center">
          <div className="w-12 h-12 bg-[#ecf7ed] rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#1e582e]">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-[#143521] font-display mb-1">
            {t.adminTitle}
          </h2>
          <p className="text-xs text-[#6e7d72] mb-5 leading-relaxed">
            Super Admin access is protected by Firebase RBAC.
            {firebaseUser && !isSuperAdmin ? ` Signed in as ${firebaseUser.email} (Unauthorized for Admin).` : ''}
          </p>

          {firebaseUser && !isSuperAdmin ? (
            <button
              type="button"
              onClick={() => signOut()}
              className="w-full py-3 text-xs font-bold text-[#8b3b3b] bg-[#fae8e8] hover:bg-[#f5d5d5] rounded-xl min-h-[44px]"
            >
              Sign out & Switch to Super Admin Account
            </button>
          ) : (
            <div className="space-y-3 text-left">
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="w-full py-3.5 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
              >
                <LogIn className="w-4 h-4 text-[#89e09d]" />
                <span>Sign in with Super Admin Google Account</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdminAltSignIn((v) => !v)}
                className="w-full py-2 text-xs font-bold text-[#006B3F] hover:underline text-center"
              >
                {showAdminAltSignIn ? 'Hide Email / Password Sign-In' : 'Or sign in with Email / Password'}
              </button>
              {showAdminAltSignIn && (
                <PhoneAuthPanel
                  lang={lang}
                  title={t.adminTitle}
                  subtitle="Sign in with your Super Admin account."
                />
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleSyncCatalog = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const added = await syncLocalCatalogToFirestore();
      onProductsUpdated();
      setNotice({
        type: 'success',
        text:
          added > 0
            ? `Synced ${added} products non-destructively into Firestore.`
            : 'All local catalog products are already synced in Firestore.',
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Sync failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveOffer = async (offer: SupplierOffer) => {
    if (!firebaseUser) return;
    const edits = offerEdits[offer.id];
    const wPrice = edits?.wholesale ? Number(edits.wholesale) : offer.submittedWholesalePrice;
    const rPrice = edits?.retail ? Number(edits.retail) : offer.submittedRetailPrice;
    const adminNote = edits?.adminNote?.trim() || '';

    if (!(wPrice > 0) || !(rPrice > 0)) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Gatiin mirkanaa’u 0 ol ta’uu qaba.'
            : lang === 'am'
            ? 'የሚጸድቀው ዋጋ ከ0 በላይ መሆን አለበት።'
            : 'Approved B2B and B2C prices must be greater than 0 ETB.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      await adminApproveOfferAndPublishPrice({
        offer,
        approvedWholesalePrice: wPrice,
        approvedRetailPrice: rPrice,
        adminNote,
        adminUid: firebaseUser.uid,
      });
      await logAdminAuditAction({
        category: 'PRICE_APPROVAL',
        action: 'APPROVE_PRICE_OFFER',
        targetCollection: 'supplier_offers',
        targetId: offer.id,
        targetLabel: `${offer.productName} (${offer.supplierName})`,
        summary: `Approved B2B ${wPrice} ETB & B2C ${rPrice} ETB`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
        adminName: firebaseUser.displayName || BUSINESS_CONFIG.ownerName,
      });
      onProductsUpdated();
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: `Approved & published prices for ${offer.productName} (${offer.supplierName}).`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Approval failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOffer = async (offerId: string) => {
    if (!firebaseUser) return;
    const adminNote = offerEdits[offerId]?.adminNote?.trim() || '';
    setBusy(true);
    setNotice(null);
    try {
      await adminRejectOffer(offerId, firebaseUser.uid, adminNote);
      await logAdminAuditAction({
        category: 'PRICE_APPROVAL',
        action: 'REJECT_PRICE_OFFER',
        targetCollection: 'supplier_offers',
        targetId: offerId,
        targetLabel: offerId,
        summary: `Rejected supplier price submission${adminNote ? `: ${adminNote}` : ''}`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      await loadAdminWorkspace();
      setNotice({ type: 'success', text: 'Supplier price submission rejected.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Rejection failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProductActive = async (product: Product) => {
    const nextActive = !product.is_available;
    setBusy(true);
    setNotice(null);
    try {
      await adminToggleProductActive(product, nextActive);
      if (firebaseUser) {
        await logAdminAuditAction({
          category: 'SETTINGS',
          action: nextActive ? 'ACTIVATE_PRODUCT' : 'DEACTIVATE_PRODUCT',
          targetCollection: 'products',
          targetId: product.id,
          targetLabel: product.name,
          summary: `${product.name} marked ${nextActive ? 'ACTIVE' : 'INACTIVE'}`,
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email || '',
        });
      }
      await loadAdminWorkspace();
      onProductsUpdated();
      setNotice({
        type: 'success',
        text: `${product.name} ${nextActive ? 'activated' : 'deactivated'} in catalog.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update product status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearPrice = async (productId: string) => {
    setBusy(true);
    try {
      await adminClearPublishedPrice(productId);
      if (firebaseUser) {
        await logAdminAuditAction({
          category: 'PRICE_APPROVAL',
          action: 'CLEAR_PUBLISHED_PRICE',
          targetCollection: 'products',
          targetId: productId,
          targetLabel: productId,
          summary: 'Cleared published price back to Gatii gaafadhu',
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email || '',
        });
      }
      await loadAdminWorkspace();
      onProductsUpdated();
      setNotice({ type: 'success', text: 'Cleared published price back to “Gatii gaafadhu”.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to clear price.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUserStatus = async (uid: string, status: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await adminUpdateUserApproval(uid, status);
      if (firebaseUser) {
        await logAdminAuditAction({
          category: 'USER_APPROVAL',
          action: status === 'approved' ? 'APPROVE_USER_ROLE' : 'REJECT_USER_ROLE',
          targetCollection: 'users',
          targetId: uid,
          targetLabel: users.find((x) => x.account.uid === uid)?.account.displayName || uid,
          summary: `User approval status updated to ${status}`,
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email || '',
        });
      }
      await loadAdminWorkspace();
      setNotice({ type: 'success', text: `User account ${status}.` });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleVerificationStatus = async (
    uid: string,
    verificationStatus: VerificationStatus
  ) => {
    const targetUser = users.find((x) => x.account.uid === uid);
    if (!firebaseUser || !targetUser) return;
    setBusy(true);
    setNotice(null);
    try {
      await adminSetUserVerificationStatus({
        uid,
        displayName: targetUser.account.displayName,
        role: targetUser.account.role,
        town: targetUser.pii?.town || targetUser.pii?.regionOrSubcity,
        businessType: targetUser.pii?.businessType ?? targetUser.account.businessType,
        productsSupplied: targetUser.pii?.productsSupplied,
        verificationStatus,
        reason: verificationNotes[uid]?.trim() || '',
      });
      await logAdminAuditAction({
        category: 'VERIFICATION',
        action: 'SET_VERIFICATION_STATUS',
        targetCollection: 'users',
        targetId: uid,
        targetLabel: targetUser.account.displayName,
        summary: `Set KYC verification status to ${verificationStatus}`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: `User verification status updated to ${verificationStatus}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update verification status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleViewPrivateIdPhoto = async (uid: string, path: string) => {
    try {
      const existing = privateIdUrls[uid];
      if (existing) {
        setZoomProofUrl(existing);
        return;
      }
      const url = await adminLoadPrivateIdentityDocUrl(path);
      if (url) {
        setPrivateIdUrls((prev) => ({ ...prev, [uid]: url }));
        setZoomProofUrl(url);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load private ID photo.',
      });
    }
  };

  const handleProvisionUserAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminProvisionUserAccount({
        displayName: newUserName,
        email: newUserEmail.trim() || undefined,
        password: newUserPassword,
        phone: newUserPhone.trim() || undefined,
        town: newUserTown,
        role: newUserRole,
        businessName: newUserBusinessName.trim() || undefined,
        preferredLang: newUserLang,
        verifyImmediately: newUserVerifyNow,
      });
      await logAdminAuditAction({
        category: 'USER_APPROVAL',
        action: 'PROVISION_USER_ACCOUNT',
        targetCollection: 'users',
        targetId: res.uid,
        targetLabel: newUserName.trim(),
        summary: `Assisted account created (${newUserRole}) · login ${res.loginEmail}`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      setCreatedUserCreds({
        displayName: newUserName.trim(),
        loginEmail: res.loginEmail,
        temporaryPassword: res.temporaryPassword,
        role: newUserRole,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPhone('');
      setNewUserPassword('');
      setNewUserBusinessName('');
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: `Account created for ${res.loginEmail}. Share the temporary credentials securely.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create user account.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResetOrUnlockUser = async (
    u: DirectoryUserRecord,
    mode: 'reset_password' | 'unlock_activate'
  ) => {
    if (!firebaseUser) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await adminResetOrUnlockUserAccess({
        uid: u.account.uid,
        email: u.pii?.email,
        sendPasswordReset: mode === 'reset_password',
        unlockAccount: mode === 'unlock_activate',
      });
      await logAdminAuditAction({
        category: 'USER_APPROVAL',
        action: mode === 'reset_password' ? 'ADMIN_SEND_PASSWORD_RESET' : 'ADMIN_UNLOCK_ACTIVATE_USER',
        targetCollection: 'users',
        targetId: u.account.uid,
        targetLabel: u.account.displayName,
        summary:
          mode === 'reset_password'
            ? `Admin triggered password reset email for ${u.pii?.email || u.account.uid}`
            : 'Admin unlocked, unsuspended, and activated account',
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text:
          mode === 'reset_password'
            ? res.resetEmailSent
              ? `Password reset email sent to ${u.pii?.email}.`
              : 'No external email on this account; use My Account / WhatsApp help or create an email login.'
            : `${u.account.displayName} account unlocked & activated.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update user access.',
      });
    } finally {
      setBusy(false);
    }
  };

  const approvedSuppliers = users.filter(
    (u) => u.account.role === 'supplier' && u.account.approvalStatus === 'approved'
  );
  const approvedAgents = users.filter(
    (u) => u.account.role === 'agent' && u.account.approvalStatus === 'approved'
  );

  const handleSaveOrderAndLedgers = async (order: MarketplaceOrder, generateLedgers: boolean) => {
    const edit = orderEdits[order.id];
    const nextStatus = edit?.status ?? order.status;
    const nextUnitPrice =
      edit?.unitPrice !== undefined
        ? edit.unitPrice.trim() !== ''
          ? Number(edit.unitPrice)
          : null
        : order.unitPrice;
    const nextDeliveryFee =
      edit?.deliveryFee !== undefined
        ? edit.deliveryFee.trim() !== ''
          ? Number(edit.deliveryFee)
          : null
        : order.deliveryFee;

    const chosenSupplierId =
      edit?.supplierId !== undefined ? edit.supplierId || null : (order.assignedSupplierId ?? null);
    const chosenSupplier = approvedSuppliers.find((s) => s.account.uid === chosenSupplierId);
    const chosenSupplierName = chosenSupplier
      ? chosenSupplier.pii?.businessName || chosenSupplier.account.displayName
      : order.assignedSupplierName ?? null;

    // Resolve agentId from referralCode if not yet linked
    let resolvedAgentId = order.agentId ?? null;
    if (!resolvedAgentId && order.referralCode) {
      const matchedAgent = approvedAgents.find(
        (a) => a.account.referralCode?.toUpperCase() === order.referralCode?.toUpperCase()
      );
      if (matchedAgent) resolvedAgentId = matchedAgent.account.uid;
    }

    setBusy(true);
    setNotice(null);
    try {
      await adminUpdateOrderAndGenerateLedgers({
        order,
        status: nextStatus,
        unitPrice: nextUnitPrice,
        deliveryFee: nextDeliveryFee,
        assignedSupplierId: chosenSupplierId,
        assignedSupplierName: chosenSupplierName,
        agentId: resolvedAgentId,
        generateLedgers,
      });
      if (firebaseUser) {
        await logAdminAuditAction({
          category: 'ORDER_STATUS',
          action: generateLedgers ? 'UPDATE_ORDER_AND_LEDGERS' : 'UPDATE_ORDER',
          targetCollection: 'orders',
          targetId: order.id,
          targetLabel: order.orderCode,
          summary: `Order ${order.orderCode} -> status ${nextStatus}${generateLedgers ? ' (+ ledgers)' : ''}`,
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email || '',
        });
      }
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: generateLedgers
          ? `Order ${order.orderCode} updated + Commission & Delivery ledgers generated.`
          : `Order ${order.orderCode} updated.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Order update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePhase3OrderSave = async (order: MarketplaceOrder) => {
    if (!firebaseUser) return;
    const edit = phase3OrderEdits[order.id] ?? {
      status: order.status,
      supplierId: order.assignedSupplierId || '',
      statusNote: '',
    };

    const chosenSupplier = approvedSuppliers.find((s) => s.account.uid === edit.supplierId);
    const chosenSupplierName = chosenSupplier
      ? chosenSupplier.pii?.businessName || chosenSupplier.account.displayName
      : null;

    setBusy(true);
    setNotice(null);
    try {
      await adminUpdateOrderPhase3({
        order,
        status: edit.status,
        assignedSupplierId: edit.supplierId || null,
        assignedSupplierName: chosenSupplierName,
        adminUid: firebaseUser.uid,
        adminName: firebaseUser.displayName || 'Super Admin',
        statusNote: edit.statusNote,
      });
      await logAdminAuditAction({
        category: 'ORDER_STATUS',
        action: 'UPDATE_ORDER_STATUS',
        targetCollection: 'orders',
        targetId: order.id,
        targetLabel: order.orderCode,
        summary: `Status ${order.status} -> ${edit.status}${chosenSupplierName ? ` · Supplier: ${chosenSupplierName}` : ''}`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      setPhase3OrderEdits((p) => ({
        ...p,
        [order.id]: { ...edit, statusNote: '' },
      }));
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: `Order ${order.orderCode} updated (${getOrderStatusLabel(edit.status, lang)}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update order status/supplier.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddManualItem = () => {
    const prod = catalogList.find((p) => p.id === manualPickProductId);
    if (!prod) return;
    const qty = Math.max(1, Number(manualPickQty) || 1);
    setManualItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, { productId: prod.id, quantity: qty }];
    });
  };

  const handleCreateManualWhatsAppOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!manualCustomerName.trim() || !manualCustomerPhone.trim()) {
      setNotice({
        type: 'error',
        text: 'Customer name and phone number are required for manual WhatsApp orders.',
      });
      return;
    }

    const draftLines =
      manualItems.length > 0
        ? manualItems
        : [{ productId: manualPickProductId, quantity: Math.max(1, Number(manualPickQty) || 1) }];

    const itemsPayload: MarketplaceOrderItem[] = draftLines
      .map((line) => {
        const prod = catalogList.find((p) => p.id === line.productId);
        if (!prod) return null;
        const unitPrice =
          manualOrderType === 'b2b' ? prod.approvedWholesalePrice : prod.approvedRetailPrice;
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

    if (itemsPayload.length === 0) return;

    const chosenAgent = approvedAgents.find((a) => a.account.uid === manualAgentId);
    const chosenSupplier = approvedSuppliers.find((s) => s.account.uid === manualSupplierId);

    setBusy(true);
    setNotice(null);
    try {
      const created = await createMarketplaceOrder({
        orderType: manualOrderType,
        channel: 'WHATSAPP_MANUAL',
        customerId: firebaseUser.uid,
        customerName: manualCustomerName.trim(),
        customerPhone: manualCustomerPhone.trim(),
        subcity: manualSubcity,
        specificAddress: manualAddress.trim(),
        preferredTime: manualPreferredTime,
        notes: manualNotes.trim() || 'Entered manually by Super Admin from WhatsApp Business chat',
        items: itemsPayload,
        agentId: chosenAgent ? chosenAgent.account.uid : null,
        referralCode: chosenAgent?.account.referralCode || null,
        assignedSupplierId: chosenSupplier ? chosenSupplier.account.uid : null,
        assignedSupplierName: chosenSupplier
          ? chosenSupplier.pii?.businessName || chosenSupplier.account.displayName
          : null,
        createdByUid: firebaseUser.uid,
        createdByName: firebaseUser.displayName || 'Super Admin',
      });

      setManualCustomerName('');
      setManualCustomerPhone('');
      setManualAddress('');
      setManualNotes('');
      setManualItems([]);
      setShowManualForm(false);
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: `Manual WhatsApp order ${created.orderCode} saved (${created.status}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create manual WhatsApp order.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAssignAgentToCustomer = async (customerUid: string, nextAgentId: string) => {
    const matchedAgent = approvedAgents.find((a) => a.account.uid === nextAgentId);
    setBusy(true);
    setNotice(null);
    try {
      await adminAssignAgentToCustomer(
        customerUid,
        nextAgentId || null,
        matchedAgent?.account.referralCode || ''
      );
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: matchedAgent
          ? `Linked customer to Agent ${matchedAgent.account.displayName} (${matchedAgent.account.referralCode}).`
          : 'Removed agent link from customer.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to link agent.',
      });
    } finally {
      setBusy(false);
    }
  };

  const sendWhatsAppMarketplaceOrder = (order: MarketplaceOrder) => {
    const feeText =
      order.deliveryFee !== null
        ? `${order.deliveryFee.toLocaleString('en-ET')} ETB`
        : 'Confirming';
    const totalText =
      order.subtotal !== null ? `${order.subtotal.toLocaleString('en-ET')} ETB` : 'Gatii gaafadhu';

    const itemsSummary = getOrderItems(order)
      .map((i) => `• ${i.productName}: ${i.quantity} ${i.salesUnit}`)
      .join('\n');

    const msg = `Hello ${order.customerName} (Jimaa Hararge ${BUSINESS_CONFIG.phone}),\n\nOrder ${order.orderCode} (${order.orderType.toUpperCase()}):\n${itemsSummary}\n• Subtotal: ${totalText}\n• Delivery (${order.subcity}): ${feeText}\n• Status: ${getOrderStatusLabel(order.status, lang)}\n\nThank you!`;
    const phoneClean = (order.customerPhone || '').replace(/[^0-9]/g, '');
    if (!phoneClean) return;
    const fullPhone = phoneClean.startsWith('0') ? `251${phoneClean.slice(1)}` : phoneClean;
    window.open(`https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleSaveRegistrationSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setBusy(true);
    setNotice(null);
    try {
      await adminSaveRegistrationSettings(regSettings, firebaseUser.uid);
      await logAdminAuditAction({
        category: 'SETTINGS',
        action: 'UPDATE_REGISTRATION_FEES',
        targetCollection: 'settings',
        targetId: 'registration',
        targetLabel: 'Registration Fee Settings',
        summary: `Updated registration fees (Telebirr: ${regSettings.telebirrNumber})`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text: 'Registration fees & Telebirr account name saved.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save registration settings.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRegistrationProof = async (
    proof: RegistrationPaymentProof,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    if (!firebaseUser) return;
    const reason = proofReasons[proof.id]?.trim() || '';
    if (decision === 'REJECTED' && !reason) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo sababa kufisuu galchi.'
            : lang === 'am'
            ? 'እባክዎ ውድቅ የተደረገበትን ምክንያት ያስገቡ።'
            : 'Please enter a rejection reason before rejecting.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      await adminReviewRegistrationProof({
        proof,
        decision,
        reason,
        adminUid: firebaseUser.uid,
        adminName: firebaseUser.displayName || 'Super Admin',
      });
      await logAdminAuditAction({
        category: 'USER_APPROVAL',
        action: decision === 'APPROVED' ? 'APPROVE_REG_PROOF' : 'REJECT_REG_PROOF',
        targetCollection: 'registration_proofs',
        targetId: proof.id,
        targetLabel: proof.applicantName,
        summary: `${decision} ${proof.role} registration fee (${proof.amountPaidETB} ETB, Tx: ${proof.transactionId})`,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email || '',
      });
      await loadAdminWorkspace();
      setNotice({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `${proof.applicantName} approved — accountStatus is now ACTIVE.`
            : `${proof.applicantName} payment proof rejected (${reason}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to review payment proof.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Financial Overview Summary Calculations
  const confirmedOrders = orders.filter((o) => o.status !== 'cancelled');
  const b2bGMV = confirmedOrders
    .filter((o) => o.orderType === 'b2b')
    .reduce((acc, o) => acc + (o.subtotal || 0), 0);
  const b2cGMV = confirmedOrders
    .filter((o) => o.orderType === 'b2c')
    .reduce((acc, o) => acc + (o.subtotal || 0), 0);
  const supplierCommTotal = commissions
    .filter((c) => c.commissionType === 'supplier_commission')
    .reduce((acc, c) => acc + c.commissionAmount, 0);
  const b2bCommTotal = commissions
    .filter((c) => c.commissionType === 'b2b_transaction')
    .reduce((acc, c) => acc + c.commissionAmount, 0);
  const agentCommTotal = commissions
    .filter((c) => c.commissionType === 'agent_referral')
    .reduce((acc, c) => acc + c.commissionAmount, 0);
  const deliveryFeeTotal = deliveries.reduce((acc, d) => acc + Number(d.deliveryFee || 0), 0);
  const approvedRegIncomeTotal = regProofs
    .filter((p) => p.status === 'APPROVED')
    .reduce((acc, p) => acc + Number(p.amountPaidETB || 0), 0);
  const expensesTotal = expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);
  const netPlatformRevenue =
    supplierCommTotal +
    b2bCommTotal +
    deliveryFeeTotal +
    approvedRegIncomeTotal -
    agentCommTotal -
    expensesTotal;

  const isOfferPending = (o: SupplierOffer) =>
    o.status === 'PENDING_APPROVAL' || o.status === 'pending';

  const pendingOffers = offers.filter(isOfferPending);
  const historyOffers = offers.filter((o) => !isOfferPending(o));
  const pendingOffersCount = pendingOffers.length;
  const pendingProofs = regProofs.filter((p) => p.status === 'PENDING_PAYMENT_REVIEW');
  const pendingProofsCount = pendingProofs.length;
  const pendingUsersCount = users.filter((u) => u.account.approvalStatus === 'pending').length;
  const catalogList = adminProducts.length > 0 ? adminProducts : products;
  const b2bOrders = orders.filter((o) => o.orderType === 'b2b');
  const b2cOrders = orders.filter((o) => o.orderType === 'b2c');
  const completedChecklistCount = checklist.filter((c) => c.completed).length;

  const pendingP2PActionsCount =
    p2pListings.filter((l) => l.approvalStatus === 'PENDING_APPROVAL').length +
    p2pEscrows.filter(
      (e) => e.escrowStatus === 'BUYER_PAID' || e.escrowStatus === 'BUYER_CONFIRMED'
    ).length +
    p2pReports.filter((r) => r.status === 'OPEN').length;

  const pendingCoinsChatCount =
    coinPurchases.filter((p) => p.status === 'PENDING').length +
    chatReports.filter((r) => r.status === 'OPEN').length;

  const pendingBasmatiMediaCount = basmatiMedia.filter(
    (m) => m.approvalStatus === 'PENDING'
  ).length;

  const pendingLiveModerationCount =
    liveEvents.filter((e) => e.approvalStatus === 'PENDING').length +
    liveReports.filter((r) => r.status === 'OPEN').length;

  const pendingMonetizationCount =
    subscriptions.filter((s) => s.status === 'PENDING').length +
    featuredRequests.filter((f) => f.status === 'PENDING').length;

  const tabs: { id: AdminTabId; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Dashboard', icon: <Shield className="w-3.5 h-3.5 text-[#c2953e]" /> },
    {
      id: 'reg_payments',
      label: `${lang === 'om' ? 'Kaffaltii Galmee' : lang === 'am' ? 'የምዝገባ ክፍያ' : 'Reg. Fees & Proofs'} (${pendingProofsCount})`,
      icon: <Receipt className="w-3.5 h-3.5 text-[#9a6f1e]" />,
    },
    { id: 'approvals', label: `Price Queue (${pendingOffersCount})`, icon: <Clock className="w-3.5 h-3.5 text-[#b45309]" /> },
    {
      id: 'trust_prices',
      label: t.dailyPriceBoardTitle,
      icon: <TrendingUp className="w-3.5 h-3.5 text-[#1e582e]" />,
    },
    {
      id: 'basmati',
      label: `Basmati (${pendingBasmatiMediaCount})`,
      icon: <Leaf className="w-3.5 h-3.5 text-[#1e582e]" />,
    },
    {
      id: 'live_events',
      label: `Live Events (${pendingLiveModerationCount})`,
      icon: <Radio className="w-3.5 h-3.5 text-[#991b1b]" />,
    },
    {
      id: 'monetization',
      label: `Plans & Ads (${pendingMonetizationCount})`,
      icon: <Crown className="w-3.5 h-3.5 text-[#c2953e]" />,
    },
    {
      id: 'p2p',
      label: `${lang === 'om' ? 'Gabaa P2P' : lang === 'am' ? 'P2P ገበያ' : 'P2P & Escrow'} (${pendingP2PActionsCount})`,
      icon: <ShoppingBag className="w-3.5 h-3.5 text-[#c2953e]" />,
    },
    {
      id: 'coins_chat',
      label: `${lang === 'om' ? 'Coins & Chaatii' : lang === 'am' ? 'ኮይን እና ውይይት' : 'Coins & Chat'} (${pendingCoinsChatCount})`,
      icon: <Coins className="w-3.5 h-3.5 text-[#c2953e]" />,
    },
    { id: 'catalog', label: `Catalog (${catalogList.length})`, icon: <Package className="w-3.5 h-3.5 text-[#256338]" /> },
    { id: 'users', label: `Users & Roles (${users.length})`, icon: <Users className="w-3.5 h-3.5 text-[#143521]" /> },
    {
      id: 'orders',
      label: `${lang === 'om' ? 'Ajajoota Hunda' : lang === 'am' ? 'ሁሉም ትዕዛዞች' : 'Orders'} (${orders.length})`,
      icon: <Package className="w-3.5 h-3.5 text-[#1e582e]" />,
    },
    {
      id: 'agent_totals',
      label: lang === 'om' ? 'Ida’ama Agent' : lang === 'am' ? 'የወኪል ድምር' : 'Agent Totals',
      icon: <Calendar className="w-3.5 h-3.5 text-[#c2953e]" />,
    },
    { id: 'b2b_orders', label: `B2B Orders (${b2bOrders.length})`, icon: <Package className="w-3.5 h-3.5 text-[#9a6f1e]" /> },
    { id: 'b2c_orders', label: `B2C Orders (${b2cOrders.length})`, icon: <Package className="w-3.5 h-3.5 text-[#1e582e]" /> },
    { id: 'commissions', label: `Commissions (${commissions.length})`, icon: <DollarSign className="w-3.5 h-3.5 text-[#256338]" /> },
    { id: 'deliveries', label: `Deliveries (${deliveries.length})`, icon: <Truck className="w-3.5 h-3.5 text-[#c2953e]" /> },
    { id: 'payments', label: `Payments (${payments.length})`, icon: <CreditCard className="w-3.5 h-3.5 text-[#143521]" /> },
    { id: 'expenses', label: `${lang === 'om' ? 'Baasii' : lang === 'am' ? 'ወጪዎች' : 'Expenses'} (${expenses.length})`, icon: <Receipt className="w-3.5 h-3.5 text-[#991b1b]" /> },
    { id: 'reports', label: 'Financial Reports', icon: <BarChart3 className="w-3.5 h-3.5 text-[#256338]" /> },
    { id: 'hardening', label: `Audit, Reconcile & Export (${auditLogs.length})`, icon: <ShieldCheck className="w-3.5 h-3.5 text-[#006B3F]" /> },
    { id: 'legacy', label: `Legacy & Checklist (${completedChecklistCount}/8)`, icon: <Database className="w-3.5 h-3.5 text-[#5b695e]" /> },
  ];

  // Filtered Orders for Admin Orders Tab
  const filteredPhase3Orders = orders.filter((ord) => {
    const ordDate = ord.orderDate || ord.createdAt.slice(0, 10);
    if (filterOrderDate && ordDate !== filterOrderDate) return false;
    if (filterOrderStatus !== 'all' && ord.status !== filterOrderStatus) return false;
    if (filterOrderChannel !== 'all' && normalizeOrderChannel(ord.channel) !== filterOrderChannel) {
      return false;
    }
    if (filterOrderProduct !== 'all') {
      const items = getOrderItems(ord);
      const matchesProd = items.some(
        (i) => i.productId === filterOrderProduct || i.productName === filterOrderProduct
      );
      if (!matchesProd) return false;
    }
    if (filterOrderSearch.trim()) {
      const q = filterOrderSearch.trim().toLowerCase();
      const hay = `${ord.customerName} ${ord.customerPhone || ''} ${ord.orderCode} ${ord.subcity}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Agent Name Map for Agent Totals
  const agentNameMap: Record<string, string> = {};
  users
    .filter((u) => u.account.role === 'agent')
    .forEach((u) => {
      agentNameMap[u.account.uid] = u.account.referralCode
        ? `${u.account.displayName} (${u.account.referralCode})`
        : u.account.displayName;
    });

  const adminAgentTotalRows = computeAgentTotalsForDate(orders, agentTotalDate, agentNameMap);

  const renderOrdersPanel = (list: MarketplaceOrder[], title: string) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-[#143521] font-display">{title}</h2>
      </div>
      {list.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
          No marketplace orders in this category yet.
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((order) => {
            const edit = orderEdits[order.id] ?? {
              status: order.status,
              unitPrice: order.unitPrice !== null ? String(order.unitPrice) : '',
              deliveryFee: order.deliveryFee !== null ? String(order.deliveryFee) : '',
              supplierId: order.assignedSupplierId || '',
            };

            return (
              <div
                key={order.id}
                className="p-5 bg-white rounded-2xl border border-[#ded7ca] grid grid-cols-1 lg:grid-cols-12 gap-5"
              >
                <div className="lg:col-span-6 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                      {order.orderCode}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#f1ede4] font-bold uppercase text-[10px]">
                      {order.channel}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold capitalize">
                      {order.status}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] font-bold capitalize">
                      Pay: {order.paymentStatus}
                    </span>
                  </div>

                  <div className="text-[#143521] font-semibold">
                    {order.productName} ({order.quantity} {order.salesUnit}) ·{' '}
                    <span className="font-mono-numbers">
                      {order.subtotal !== null ? `${order.subtotal.toLocaleString('en-ET')} ETB` : 'Needs Quote'}
                    </span>
                  </div>

                  <div className="text-[#4d5b50]">
                    <strong>Buyer:</strong> {order.customerName} · {order.customerPhone}
                  </div>
                  <div className="text-[#4d5b50]">
                    <strong>Location:</strong> {order.subcity} {order.specificAddress ? `(${order.specificAddress})` : ''}
                  </div>
                  {order.referralCode && (
                    <div className="text-[#9a6f1e] font-semibold font-mono-numbers">
                      Agent Referral: {order.referralCode}
                    </div>
                  )}
                  {order.notes && <p className="italic text-[#637267]">“{order.notes}”</p>}
                </div>

                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t lg:border-t-0 lg:border-l border-[#eee8db] pt-4 lg:pt-0 lg:pl-5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                      Assign Approved Supplier
                    </label>
                    <select
                      value={edit.supplierId}
                      onChange={(e) =>
                        setOrderEdits((p) => ({ ...p, [order.id]: { ...edit, supplierId: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                    >
                      <option value="">-- Unassigned --</option>
                      {approvedSuppliers.map((s) => (
                        <option key={s.account.uid} value={s.account.uid}>
                          {s.pii?.businessName || s.account.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                      Status
                    </label>
                    <select
                      value={edit.status}
                      onChange={(e) =>
                        setOrderEdits((p) => ({
                          ...p,
                          [order.id]: { ...edit, status: e.target.value as MarketplaceOrder['status'] },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                    >
                      <option value="pending">Pending</option>
                      <option value="quoted">Quoted</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="in_fulfillment">In Fulfillment</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                      Unit Price (ETB/{order.salesUnit})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={edit.unitPrice}
                      onChange={(e) =>
                        setOrderEdits((p) => ({ ...p, [order.id]: { ...edit, unitPrice: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                      Delivery Fee (ETB)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={edit.deliveryFee}
                      onChange={(e) =>
                        setOrderEdits((p) => ({ ...p, [order.id]: { ...edit, deliveryFee: e.target.value } }))
                      }
                      className="w-full px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                    />
                  </div>

                  <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveOrderAndLedgers(order, true)}
                      className="flex-1 py-2 px-3 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl"
                    >
                      Save & Generate Ledgers
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWhatsAppMarketplaceOrder(order)}
                      className="py-2 px-3 font-bold text-[#1e582e] bg-[#ecf7ed] border border-[#c4e4c8] rounded-xl flex items-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Top Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#e5dfd2] mb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#c2953e] uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" />
            <span>Zero-Inventory Super Admin Control Room</span>
            <span>·</span>
            <span className="text-[#6e7d72]">{firebaseUser.email}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#143521] font-display">{t.adminTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleSyncCatalog}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#eae3d4] rounded-xl border border-[#d6cec0]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Sync Catalog to Firestore</span>
          </button>

          <button
            type="button"
            onClick={() => signOut()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#8b3b3b] hover:bg-[#fae8e8] rounded-xl border border-[#f0c4c4]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.signOutBtn}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 mb-6 ${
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

      {/* Horizontal Scrollable Admin Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 bg-[#f4f1ea] rounded-2xl border border-[#ded7ca] mb-8">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-[#143521] shadow-xs'
                : 'text-[#6e7d72] hover:text-[#143521]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca]">
              <span className="text-xs text-[#6e7d72] block mb-1">Pending Price Approvals</span>
              <span className="text-2xl font-bold font-mono-numbers text-[#143521] tabular-nums">
                {pendingOffersCount}
              </span>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca]">
              <span className="text-xs text-[#6e7d72] block mb-1">Pending User Verifications</span>
              <span className="text-2xl font-bold font-mono-numbers text-[#143521] tabular-nums">
                {pendingUsersCount}
              </span>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca]">
              <span className="text-xs text-[#6e7d72] block mb-1">B2B + B2C GMV</span>
              <span className="text-2xl font-bold font-mono-numbers text-[#143521] tabular-nums">
                {(b2bGMV + b2cGMV).toLocaleString('en-ET')} ETB
              </span>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca]">
              <span className="text-xs text-[#6e7d72] block mb-1">Net Platform Revenue</span>
              <span className="text-2xl font-bold font-mono-numbers text-[#1e582e] tabular-nums">
                {netPlatformRevenue.toLocaleString('en-ET')} ETB
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#143521]">Pending Telebirr Fee Proofs</h3>
                <button onClick={() => setActiveTab('reg_payments')} className="text-xs font-bold text-[#9a6f1e] hover:underline">
                  Review ({pendingProofsCount})
                </button>
              </div>
              {pendingProofs.length === 0 ? (
                <p className="text-xs text-[#6e7d72]">No pending registration fee proofs.</p>
              ) : (
                pendingProofs.slice(0, 4).map((p) => (
                  <div key={p.id} className="p-3 rounded-xl bg-[#fdf8ec] border border-[#e5c987] text-xs flex justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="text-[#143521]">{p.applicantName}</strong> · {p.role}
                    </div>
                    <span className="font-mono-numbers font-bold shrink-0 text-[#9a6f1e]">
                      {p.amountPaidETB} ETB
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#143521]">Pending Supplier Price Offers</h3>
                <button onClick={() => setActiveTab('approvals')} className="text-xs font-bold text-[#256338] hover:underline">
                  Review All
                </button>
              </div>
              {pendingOffers.length === 0 ? (
                <p className="text-xs text-[#6e7d72]">No pending supplier offers.</p>
              ) : (
                pendingOffers
                  .slice(0, 4)
                  .map((o) => (
                    <div key={o.id} className="p-3 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs flex justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-[#143521]">{o.productName}</strong> · {o.supplierName}
                      </div>
                      <span className="font-mono-numbers font-bold shrink-0">
                        {o.submittedWholesalePrice} / {o.submittedRetailPrice} ETB
                      </span>
                    </div>
                  ))
              )}
            </div>

            <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#143521]">Pending Account Registrations</h3>
                <button onClick={() => setActiveTab('users')} className="text-xs font-bold text-[#256338] hover:underline">
                  Manage Users
                </button>
              </div>
              {users.filter((u) => u.account.approvalStatus === 'pending').length === 0 ? (
                <p className="text-xs text-[#6e7d72]">All registered accounts are verified.</p>
              ) : (
                users
                  .filter((u) => u.account.approvalStatus === 'pending')
                  .slice(0, 4)
                  .map((u) => (
                    <div key={u.account.uid} className="p-3 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs flex justify-between">
                      <div>
                        <strong className="text-[#143521]">{u.account.displayName}</strong> · {u.account.role}
                      </div>
                      <span className="text-[#92400e] font-bold">
                        {u.account.accountStatus || 'PENDING'}
                      </span>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* REGISTRATION FEES & TELEBIRR PAYMENT PROOF REVIEW */}
      {activeTab === 'reg_payments' && (
        <div className="space-y-6">
          {/* 1. Fee Rule & Telebirr Account Name Settings */}
          <form
            onSubmit={handleSaveRegistrationSettings}
            className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4 text-xs"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
              <div>
                <h2 className="text-lg font-bold text-[#143521] font-display">
                  {lang === 'om'
                    ? 'Qindaa’ina Kaffaltii Galmee fi Telebirr'
                    : lang === 'am'
                    ? 'የምዝገባ ክፍያ እና የቴሌብር ቅንብር'
                    : 'Registration Fees & Telebirr Settings'}
                </h2>
                <p className="text-[#637267]">
                  Set role registration fees (default 200 ETB; Agent 0 ETB) and the Telebirr recipient account name.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[40px] self-start sm:self-auto disabled:opacity-50"
              >
                {lang === 'om' ? 'Olkaa’i' : lang === 'am' ? 'አስቀምጥ' : 'Save Settings'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="lg:col-span-2">
                <label className="block font-semibold text-[#143521] mb-1">
                  Telebirr Account Name *
                </label>
                <input
                  type="text"
                  required
                  value={regSettings.telebirrAccountName}
                  onChange={(e) =>
                    setRegSettings((s) => ({ ...s, telebirrAccountName: e.target.value }))
                  }
                  placeholder="Account holder full name"
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  Telebirr Number *
                </label>
                <input
                  type="text"
                  required
                  value={regSettings.telebirrNumber}
                  onChange={(e) =>
                    setRegSettings((s) => ({ ...s, telebirrNumber: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  Supplier Fee (ETB)
                </label>
                <input
                  type="number"
                  min="0"
                  value={regSettings.fees.supplier}
                  onChange={(e) =>
                    setRegSettings((s) => ({
                      ...s,
                      fees: { ...s.fees, supplier: Math.max(0, Number(e.target.value) || 0) },
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  B2B / B2C Fee (ETB)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min="0"
                    title="B2B Fee"
                    value={regSettings.fees.b2b_customer}
                    onChange={(e) =>
                      setRegSettings((s) => ({
                        ...s,
                        fees: {
                          ...s.fees,
                          b2b_customer: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-2 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                  <input
                    type="number"
                    min="0"
                    title="B2C Fee"
                    value={regSettings.fees.b2c_customer}
                    onChange={(e) =>
                      setRegSettings((s) => ({
                        ...s,
                        fees: {
                          ...s.fees,
                          b2c_customer: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-2 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  Agent / Peer Seller Fee (ETB)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min="0"
                    title="Agent Fee (ETB)"
                    value={regSettings.fees.agent}
                    onChange={(e) =>
                      setRegSettings((s) => ({
                        ...s,
                        fees: { ...s.fees, agent: Math.max(0, Number(e.target.value) || 0) },
                      }))
                    }
                    className="w-full px-2 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                  <input
                    type="number"
                    min="0"
                    title="Peer Seller Fee (ETB)"
                    value={regSettings.fees.peer_seller ?? 200}
                    onChange={(e) =>
                      setRegSettings((s) => ({
                        ...s,
                        fees: {
                          ...s.fees,
                          peer_seller: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className="w-full px-2 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>
            </div>
          </form>

          {/* 2. Pending Registration Fee Proofs Queue */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#143521] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? `Galmee Kaffaltii Mirkaneessa Eeggatu (${pendingProofs.length})`
                  : lang === 'am'
                  ? `ማረጋገጫ የሚጠባበቁ የቴሌብር ደረሰኞች (${pendingProofs.length})`
                  : `Pending Payment Reviews (${pendingProofs.length})`}
              </span>
            </h3>

            {pendingProofs.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
                No pending Telebirr registration proofs.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingProofs.map((proof) => {
                  const previewSrc = proofImages[proof.id] || proof.screenshotUrl || '';
                  return (
                    <div
                      key={proof.id}
                      className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ebd08a] grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs"
                    >
                      <div className="lg:col-span-3 flex flex-col items-center justify-center bg-[#faf9f6] rounded-xl border border-[#e6dfd1] p-2">
                        {previewSrc ? (
                          <button
                            type="button"
                            onClick={() => setZoomProofUrl(previewSrc)}
                            className="group relative w-full flex flex-col items-center"
                          >
                            <img
                              src={previewSrc}
                              alt={`Receipt ${proof.transactionId}`}
                              className="max-h-40 w-full object-contain rounded-lg"
                            />
                            <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#143521] group-hover:underline">
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Full Image</span>
                            </span>
                          </button>
                        ) : (
                          <span className="text-[#6e7d72] py-8">Loading private screenshot...</span>
                        )}
                      </div>

                      <div className="lg:col-span-9 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#143521]">
                              {proof.applicantName}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#f1ede4] font-bold uppercase text-[10px] text-[#143521]">
                              {proof.role}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] font-bold text-[10px]">
                              {proof.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[#4a574d]">
                            <div>
                              TxID:{' '}
                              <strong className="font-mono-numbers text-[#143521]">
                                {proof.transactionId}
                              </strong>
                            </div>
                            <div>
                              Amount Paid:{' '}
                              <strong className="font-mono-numbers text-[#1e582e]">
                                {proof.amountPaidETB} ETB
                              </strong>{' '}
                              (Req: {proof.expectedFeeETB} ETB)
                            </div>
                            <div>
                              Payment Date:{' '}
                              <strong className="font-mono-numbers text-[#143521]">
                                {proof.paymentDateTime}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#eee8db]">
                          <input
                            type="text"
                            value={proofReasons[proof.id] || ''}
                            onChange={(e) =>
                              setProofReasons((prev) => ({
                                ...prev,
                                [proof.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              lang === 'om'
                                ? 'Sababa (Kufisuuf dirqama)...'
                                : lang === 'am'
                                ? 'ምክንያት (ውድቅ ለማድረግ ግዴታ)...'
                                : 'Reason / note (required if rejecting)...'
                            }
                            className="flex-1 px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewRegistrationProof(proof, 'APPROVED')}
                            className="px-4 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[38px]"
                          >
                            {lang === 'om' ? 'Mirkaneessi (ACTIVE)' : lang === 'am' ? 'አጽድቅ (ACTIVE)' : 'Approve (ACTIVE)'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewRegistrationProof(proof, 'REJECTED')}
                            className="px-4 py-2 font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] rounded-xl min-h-[38px]"
                          >
                            {lang === 'om' ? 'Kufisi' : lang === 'am' ? 'ውድቅ አድርግ' : 'Reject'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Registration Payment Decision History */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#143521]">
              {lang === 'om'
                ? `Seenaa Murtii Kaffaltii Galmee (${regProofs.length})`
                : lang === 'am'
                ? `የምዝገባ ክፍያ ውሳኔዎች ታሪክ (${regProofs.length})`
                : `Registration Payment Decision History (${regProofs.length})`}
            </h3>

            {regProofs.length === 0 ? (
              <div className="p-6 bg-white rounded-2xl border border-[#ded7ca] text-xs text-[#6e7d72]">
                No registration proofs recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {regProofs.map((proof) => (
                  <div
                    key={`hist-prf-${proof.id}`}
                    className="p-4 bg-white rounded-2xl border border-[#ded7ca] text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-[#143521]">{proof.applicantName}</strong>
                        <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-[#f4f1ea]">
                          {proof.role}
                        </span>
                        <span className="font-mono-numbers text-[#5d6a60]">
                          TxID: {proof.transactionId} · {proof.amountPaidETB} ETB
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          proof.status === 'APPROVED'
                            ? 'bg-[#ecf7ed] text-[#1e582e]'
                            : proof.status === 'REJECTED'
                            ? 'bg-[#fee2e2] text-[#991b1b]'
                            : 'bg-[#fef3c7] text-[#92400e]'
                        }`}
                      >
                        {proof.status}
                      </span>
                    </div>

                    {proof.decisionHistory && proof.decisionHistory.length > 0 && (
                      <div className="pt-2 border-t border-[#eee8db] space-y-1 text-[11px] text-[#526054]">
                        {proof.decisionHistory.map((h, i) => (
                          <div key={i} className="flex flex-wrap gap-1.5">
                            <span className="font-bold text-[#143521]">{h.status}</span>
                            <span>· {new Date(h.decidedAt).toLocaleString()}</span>
                            <span>· {h.decidedByName}</span>
                            {h.reason && <span className="italic text-[#7b2f2f]">(“{h.reason}”)</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUPPLIER PRICE APPROVAL QUEUE + DECISION HISTORY */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display">
              {lang === 'om'
                ? 'Tarree Gatii Dhiyeessitootaa fi Mirkaneessa Admin'
                : lang === 'am'
                ? 'የአቅራቢዎች ዋጋ ማስረከቢያ እና የአስተዳዳሪ ማጽደቂያ'
                : 'Supplier Price Submissions & Publication Approval'}
            </h2>
            <p className="text-xs text-[#6e7d72]">
              {lang === 'om'
                ? 'Gatii dhiyaate ilaali, barbaachisaa yoo ta’e sirreessi, yaada itti dabaliitii mirkaneessi ykn haqi. Gatiin hin mirkanoofne hin maxxanfamu.'
                : lang === 'am'
                ? 'የቀረበውን ዋጋ ይገምግሙ፣ የመጨረሻውን ዋጋ ያስተካክሉ፣ ማስታወሻ ይጨምሩ እና ያጽድቁ ወይም ውድቅ ያድርጉ።'
                : 'Review pending submissions, edit final B2B/B2C prices if needed, add an admin decision note, and Approve or Reject.'}
            </p>
          </div>

          {/* 1. PENDING APPROVAL QUEUE */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#143521] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#b45309]" />
              <span>
                {lang === 'om'
                  ? `Gatii Mirkaneessa Eeggatu (${pendingOffers.length})`
                  : lang === 'am'
                  ? `ማጽደቅ የሚጠባበቁ ዋጋዎች (${pendingOffers.length})`
                  : `Pending Approval Queue (${pendingOffers.length})`}
              </span>
            </h3>

            {pendingOffers.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
                {lang === 'om'
                  ? 'Ammatti gatiin mirkaneessa eeggatu hin jiru.'
                  : lang === 'am'
                  ? 'በአሁኑ ጊዜ ማጽደቅ የሚጠባበቅ ዋጋ የለም።'
                  : 'No pending supplier price submissions.'}
              </div>
            ) : (
              <div className="space-y-3">
                {pendingOffers.map((offer) => {
                  const edit = offerEdits[offer.id] ?? {
                    wholesale: String(offer.submittedWholesalePrice),
                    retail: String(offer.submittedRetailPrice),
                    adminNote: offer.adminNote || '',
                  };
                  return (
                    <div
                      key={offer.id}
                      className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ebd08a] space-y-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#143521]">{offer.productName}</span>
                            <span className="font-mono-numbers text-[#6e7d72]">
                              ({offer.productCode} · {offer.salesUnit})
                            </span>
                            <span className="px-2 py-0.5 rounded font-bold bg-[#fef3c7] text-[#92400e] text-[10px]">
                              PENDING_APPROVAL
                            </span>
                          </div>
                          <div className="text-[#4a574d]">
                            Supplier: <strong>{offer.supplierName}</strong> · Daily Qty:{' '}
                            <strong className="font-mono-numbers">
                              {offer.availableCapacity} {offer.salesUnit}/day
                            </strong>{' '}
                            · Min B2B: <strong className="font-mono-numbers">{offer.minWholesaleQty}</strong>
                          </div>
                          <div className="text-[#637267] font-mono-numbers">
                            Submitted B2B: {offer.submittedWholesalePrice.toLocaleString('en-ET')} ETB · B2C:{' '}
                            {offer.submittedRetailPrice.toLocaleString('en-ET')} ETB ·{' '}
                            {new Date(offer.createdAt).toLocaleString()}
                          </div>
                          {offer.notes && <p className="italic text-[#6e7d72]">Supplier Note: “{offer.notes}”</p>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-3 border-t border-[#eee8db]">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#6e7d72] mb-1">
                            Final B2B (ETB)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={edit.wholesale}
                            onChange={(e) =>
                              setOfferEdits((p) => ({
                                ...p,
                                [offer.id]: { ...edit, wholesale: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers font-bold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#6e7d72] mb-1">
                            Final B2C (ETB)
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={edit.retail}
                            onChange={(e) =>
                              setOfferEdits((p) => ({
                                ...p,
                                [offer.id]: { ...edit, retail: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers font-bold"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold text-[#6e7d72] mb-1">
                            {lang === 'om'
                              ? 'Yaada Admin (Admin Note)'
                              : lang === 'am'
                              ? 'የአስተዳዳሪ ማስታወሻ'
                              : 'Admin Decision Note'}
                          </label>
                          <input
                            type="text"
                            value={edit.adminNote}
                            onChange={(e) =>
                              setOfferEdits((p) => ({
                                ...p,
                                [offer.id]: { ...edit, adminNote: e.target.value },
                              }))
                            }
                            placeholder={
                              lang === 'om'
                                ? 'Sababa mirkaneessaa / sirreeffamaa...'
                                : lang === 'am'
                                ? 'የውሳኔ ምክንያት...'
                                : 'Approval / price adjustment note...'
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                          />
                        </div>
                        <div className="sm:col-span-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApproveOffer(offer)}
                            className="flex-1 px-3 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[38px]"
                          >
                            {lang === 'om' ? 'Mirkaneessi' : lang === 'am' ? 'አጽድቅ' : 'Approve & Publish'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRejectOffer(offer.id)}
                            className="px-3 py-2 font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] rounded-xl min-h-[38px]"
                          >
                            {lang === 'om' ? 'Haqi' : lang === 'am' ? 'ውድቅ አድርግ' : 'Reject'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. SUBMISSION & DECISION HISTORY */}
          <div className="space-y-3 pt-2">
            <h3 className="text-sm font-bold text-[#143521]">
              {lang === 'om'
                ? `Seenaa Murtii fi Gatii Hunda (${offers.length})`
                : lang === 'am'
                ? `የዋጋ ማስረከቢያ እና የውሳኔ ታሪክ (${offers.length})`
                : `Submission & Decision History (${historyOffers.length} decided · ${offers.length} total)`}
            </h3>

            {offers.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
                No submission history yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {offers.map((offer) => (
                  <div
                    key={`hist-${offer.id}`}
                    className="p-4 bg-white rounded-2xl border border-[#ded7ca] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#143521]">{offer.productName}</span>
                        <span className="font-mono-numbers text-[#6e7d72]">
                          ({offer.salesUnit}) · {offer.supplierName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            offer.status === 'approved'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : offer.status === 'rejected'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {offer.status === 'pending' ? 'PENDING_APPROVAL' : offer.status}
                        </span>
                      </div>

                      <div className="text-[#5d6a60] font-mono-numbers">
                        Submitted: B2B {offer.submittedWholesalePrice.toLocaleString('en-ET')} / B2C{' '}
                        {offer.submittedRetailPrice.toLocaleString('en-ET')} ETB · Qty: {offer.availableCapacity}{' '}
                        {offer.salesUnit}/day
                      </div>

                      {offer.status === 'approved' && (
                        <div className="text-[#1e582e] font-semibold font-mono-numbers">
                          Final Approved: B2B{' '}
                          {(offer.approvedWholesalePrice ?? offer.submittedWholesalePrice).toLocaleString('en-ET')} / B2C{' '}
                          {(offer.approvedRetailPrice ?? offer.submittedRetailPrice).toLocaleString('en-ET')} ETB
                        </div>
                      )}

                      {offer.adminNote && (
                        <div className="text-[#4a574d] italic">Admin Note: “{offer.adminNote}”</div>
                      )}
                    </div>

                    <div className="text-[11px] text-[#6e7d72] sm:text-right shrink-0 font-mono-numbers">
                      <div>Submitted: {new Date(offer.createdAt).toLocaleDateString()}</div>
                      {offer.reviewedAt && (
                        <div>Reviewed: {new Date(offer.reviewedAt).toLocaleDateString()}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRODUCT CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? `Kataloogii Jimaa (${catalogList.length})`
                  : lang === 'am'
                  ? `የምርት ካታሎግ (${catalogList.length})`
                  : `Product Catalog (${catalogList.length} Items)`}
              </h2>
              <p className="text-xs text-[#6e7d72]">
                Prices stay null (“Gatii gaafadhu”) until Supplier submits and Super Admin approves. Fresh (7) & Basmati Dried (5, KG) preserved independently. Admin can activate/deactivate any item.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  if (window.confirm('Reset local catalog defaults?')) {
                    resetProductsToInitial();
                    loadAdminWorkspace();
                    onProductsUpdated();
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5c685f] bg-white border border-[#d6cec0] rounded-xl"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.resetDefaults}</span>
              </button>

              <button
                onClick={() => {
                  setEditingProduct(null);
                  setIsAddingNew(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl"
              >
                <Plus className="w-4 h-4" />
                <span>{t.addNewProduct}</span>
              </button>
            </div>
          </div>

          {(isAddingNew || editingProduct) && (
            <AdminProductForm
              product={editingProduct || undefined}
              onSaved={() => {
                setIsAddingNew(false);
                setEditingProduct(null);
                loadAdminWorkspace();
                onProductsUpdated();
              }}
              onCancel={() => {
                setIsAddingNew(false);
                setEditingProduct(null);
              }}
              lang={lang}
            />
          )}

          <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db] font-semibold">
                  <tr>
                    <th className="py-3 px-4">Variety</th>
                    <th className="py-3 px-4">Unit</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Approved B2C</th>
                    <th className="py-3 px-4">Approved B2B</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {catalogList.map((p) => (
                    <tr key={p.id} className={`hover:bg-[#fcfbf9] ${!p.is_available ? 'opacity-65' : ''}`}>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="w-10 h-10 rounded-lg object-cover bg-[#f1ede4]"
                            referrerPolicy="no-referrer"
                          />
                          <div>
                            <div className="font-bold text-[#143521]">{p.name}</div>
                            <span className="font-mono-numbers text-[11px] text-[#78887c]">{p.code}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold uppercase text-[#143521]">{p.salesUnit}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                            p.is_available
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : 'bg-[#fee2e2] text-[#991b1b]'
                          }`}
                        >
                          {p.is_available ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-numbers tabular-nums">
                        {p.approvedRetailPrice !== null
                          ? `${p.approvedRetailPrice.toLocaleString('en-ET')} ETB`
                          : 'Gatii gaafadhu'}
                      </td>
                      <td className="py-3 px-4 font-mono-numbers tabular-nums">
                        {p.approvedWholesalePrice !== null
                          ? `${p.approvedWholesalePrice.toLocaleString('en-ET')} ETB (min ${p.wholesaleMinQty})`
                          : 'Gatii gaafadhu'}
                      </td>
                      <td className="py-3 px-4 text-[#5e6b61]">{p.approvedSupplierName || '—'}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleProductActive(p)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            p.is_available
                              ? 'text-[#991b1b] bg-[#fef2f2] border-[#fecaca] hover:bg-[#fee2e2]'
                              : 'text-[#1e582e] bg-[#ecf7ed] border-[#c4e4c8] hover:bg-[#d8f1dc]'
                          }`}
                        >
                          {p.is_available ? 'Deactivate' : 'Activate'}
                        </button>
                        {(p.approvedRetailPrice !== null || p.approvedWholesalePrice !== null) && (
                          <button
                            type="button"
                            onClick={() => handleClearPrice(p.id)}
                            className="text-[11px] font-semibold text-[#92400e] hover:underline"
                          >
                            Unpublish Price
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNew(false);
                            setEditingProduct(p);
                          }}
                          className="p-1.5 text-[#143521] hover:bg-[#f4efe5] rounded-lg inline-flex"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* USERS, SUPPLIERS, AGENTS & CUSTOMERS */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#143521] font-display">
              {lang === 'om'
                ? 'Dhiyeessitoota, Bakka Bu’ootaa fi Maamiltoota'
                : lang === 'am'
                ? 'አቅራቢዎች፣ ወኪሎች እና ደንበኞች አስተዳደር'
                : 'Suppliers, Agents & Customers Management'}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setShowCreateUserForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold bg-[#006B3F] text-white hover:bg-[#005532] min-h-[38px]"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Create User Account</span>
              </button>
              {(['all', 'supplier', 'agent', 'peer_seller', 'b2b_customer', 'b2c_customer'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setUserRoleFilter(r)}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    userRoleFilter === r
                      ? 'bg-[#143521] text-white border-[#143521]'
                      : 'bg-white text-[#5d6a60] border-[#d6cec0]'
                  }`}
                >
                  {r === 'all' ? 'All Roles' : r}
                </button>
              ))}
            </div>
          </div>

          {showCreateUserForm && (
            <form
              onSubmit={handleProvisionUserAccount}
              className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ebd08a] space-y-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-[#143521] flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#006B3F]" />
                    <span>Assisted User Account Creation (No Email/SMS Required)</span>
                  </h3>
                  <p className="text-[11px] text-[#5d6a60]">
                    Creates an active login while keeping you signed in as Super Admin. Provide an email or phone number (phone-only users sign in with the generated login ID & temporary password).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Full Name *"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                />
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Email (optional if phone set)"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                />
                <input
                  type="tel"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  placeholder="Phone (+2519...)"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[42px]"
                />
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Temporary Password (min 6 chars) *"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[42px]"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                >
                  <option value="b2c_customer">B2C Customer</option>
                  <option value="b2b_customer">B2B Customer</option>
                  <option value="supplier">Supplier</option>
                  <option value="agent">Agent</option>
                  <option value="peer_seller">Peer Seller (P2P)</option>
                </select>
                <input
                  type="text"
                  value={newUserTown}
                  onChange={(e) => setNewUserTown(e.target.value)}
                  placeholder="Town / Subcity"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                />
                <input
                  type="text"
                  value={newUserBusinessName}
                  onChange={(e) => setNewUserBusinessName(e.target.value)}
                  placeholder="Business Name (optional)"
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                />
                <select
                  value={newUserLang}
                  onChange={(e) => setNewUserLang(e.target.value as LanguageCode)}
                  className="px-3 py-2.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl min-h-[42px]"
                >
                  <option value="om">Afaan Oromoo (om)</option>
                  <option value="am">አማርኛ (am)</option>
                  <option value="en">English (en)</option>
                </select>
                <label className="flex items-center gap-2 px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUserVerifyNow}
                    onChange={(e) => setNewUserVerifyNow(e.target.checked)}
                    className="w-4 h-4 accent-[#006B3F]"
                  />
                  <span className="font-semibold text-[#143521]">Mark VERIFIED immediately</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005532] text-white font-bold min-h-[44px]"
                >
                  Create & Activate User
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateUserForm(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#faf9f6] border border-[#d6cec0] text-[#5d6a60] font-bold min-h-[44px]"
                >
                  Cancel
                </button>
              </div>

              {createdUserCreds && (
                <div className="p-3 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] text-[#143521] space-y-1">
                  <div className="font-bold">Account Ready — Share Securely With User</div>
                  <div>
                    User: <strong>{createdUserCreds.displayName}</strong> ({createdUserCreds.role})
                  </div>
                  <div>
                    Login Email / ID:{' '}
                    <code className="px-1.5 py-0.5 bg-white rounded border border-[#c4e4c8] font-mono-numbers">
                      {createdUserCreds.loginEmail}
                    </code>
                  </div>
                  <div>
                    Temporary Password:{' '}
                    <code className="px-1.5 py-0.5 bg-white rounded border border-[#c4e4c8] font-mono-numbers">
                      {createdUserCreds.temporaryPassword}
                    </code>
                  </div>
                </div>
              )}
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {users
              .filter((u) => userRoleFilter === 'all' || u.account.role === userRoleFilter)
              .map((u) => (
                <div
                  key={u.account.uid}
                  className="p-4 bg-white rounded-2xl border border-[#ded7ca] flex flex-col justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-sm text-[#143521]">{u.account.displayName}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {u.account.isSuspended && (
                          <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-[#991b1b] text-white">
                            SUSPENDED
                          </span>
                        )}
                        {u.account.accountStatus && (
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] font-mono-numbers ${
                              u.account.accountStatus === 'ACTIVE'
                                ? 'bg-[#ecf7ed] text-[#1e582e]'
                                : u.account.accountStatus === 'PAYMENT_REJECTED'
                                ? 'bg-[#fee2e2] text-[#991b1b]'
                                : 'bg-[#fef8e6] text-[#9a6f1e]'
                            }`}
                          >
                            {u.account.accountStatus}
                          </span>
                        )}
                        {u.account.verificationStatus && (
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              u.account.verificationStatus === 'VERIFIED'
                                ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                                : u.account.verificationStatus === 'SUSPENDED'
                                ? 'bg-[#fee2e2] text-[#991b1b]'
                                : 'bg-[#fef8e6] text-[#9a6f1e]'
                            }`}
                          >
                            {u.account.verificationStatus === 'VERIFIED'
                              ? `✓ ${t.verifiedBadgeLabel}`
                              : u.account.verificationStatus}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            u.account.approvalStatus === 'approved'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : u.account.approvalStatus === 'rejected'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {u.account.approvalStatus}
                        </span>
                      </div>
                    </div>
                    <div className="text-[#256338] font-bold uppercase text-[11px] mb-1 flex flex-wrap items-center gap-1.5">
                      <span>{u.account.role} {u.account.referralCode ? `· ${u.account.referralCode}` : ''}</span>
                      {u.account.requestedRole && u.account.requestedRole !== u.account.role && (
                        <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] text-[10px] font-bold">
                          Requested: {u.account.requestedRole}
                        </span>
                      )}
                    </div>
                    {u.pii && (
                      <div className="text-[#5d6a60] space-y-0.5">
                        <div>Phone / WhatsApp: {u.pii.phone || '—'} · Email: {u.pii.email || '—'}</div>
                        {u.pii.businessName && <div>Business: {u.pii.businessName}</div>}
                        {u.pii.businessType && <div>Type: <strong>{u.pii.businessType}</strong></div>}
                        {u.pii.licenseNumber && (
                          <div>
                            License / TIN (Private): <strong className="font-mono-numbers">{u.pii.licenseNumber}</strong>
                          </div>
                        )}
                        {(u.pii.town || u.pii.regionOrSubcity) && (
                          <div>
                            Town / Region: <strong>{u.pii.town || u.pii.regionOrSubcity}</strong>
                          </div>
                        )}
                        {u.pii.productsSupplied && u.pii.productsSupplied.length > 0 && (
                          <div>
                            Products Supplied:{' '}
                            <strong className="text-[#143521]">{u.pii.productsSupplied.join(', ')}</strong>
                          </div>
                        )}
                        {u.pii.payoutAccount && <div>Payout: {u.pii.payoutAccount}</div>}
                        {u.pii.hasIdPhoto && u.pii.idPhotoPath && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => handleViewPrivateIdPhoto(u.account.uid, u.pii!.idPhotoPath!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f4f1ea] hover:bg-[#e8e1d3] text-[#143521] font-bold border border-[#d6cec0] text-[11px]"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Private ID Photo</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {u.account.role === 'b2b_customer' && (
                      <div className="pt-2 border-t border-[#eee8db] space-y-1">
                        <label className="block text-[11px] font-bold text-[#143521]">
                          {lang === 'om'
                            ? 'Bakka Bu’aa (Agent) Hidhi'
                            : lang === 'am'
                            ? 'ወኪል (Agent) ያገናኙ'
                            : 'Linked Agent (agentId)'}
                        </label>
                        <select
                          disabled={busy}
                          value={u.account.agentId || ''}
                          onChange={(e) => handleAssignAgentToCustomer(u.account.uid, e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-xs"
                        >
                          <option value="">-- Direct (No Agent) --</option>
                          {approvedAgents.map((a) => (
                            <option key={a.account.uid} value={a.account.uid}>
                              {a.account.displayName} ({a.account.referralCode || 'Agent'})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {u.account.role !== 'super_admin' && (
                    <div className="space-y-2 pt-2 border-t border-[#eee8db]">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUserStatus(u.account.uid, 'approved')}
                          className="flex-1 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-lg"
                        >
                          {lang === 'om' ? 'Mirkaneessi' : lang === 'am' ? 'አጽድቅ' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUserStatus(u.account.uid, 'rejected')}
                          className="px-3 py-2 font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] rounded-lg"
                        >
                          {lang === 'om' ? 'Haqi' : lang === 'am' ? 'ውድቅ አድርግ' : 'Reject'}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {u.pii?.email && !u.pii.email.endsWith('.local') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleResetOrUnlockUser(u, 'reset_password')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f4f1ea] hover:bg-[#e8e1d3] text-[#143521] border border-[#d6cec0] font-bold text-[11px]"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Send Password Reset</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleResetOrUnlockUser(u, 'unlock_activate')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ecf7ed] hover:bg-[#dbf0de] text-[#1e582e] border border-[#c4e4c8] font-bold text-[11px]"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>Unlock & Activate</span>
                        </button>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[#faf9f6] border border-[#eee8db] space-y-1.5">
                        <input
                          type="text"
                          value={verificationNotes[u.account.uid] ?? u.account.verificationReason ?? ''}
                          onChange={(e) =>
                            setVerificationNotes((p) => ({ ...p, [u.account.uid]: e.target.value }))
                          }
                          placeholder="Verification note / suspend reason..."
                          className="w-full px-2 py-1 text-[11px] bg-white border border-[#d6cec0] rounded-lg"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerificationStatus(u.account.uid, 'VERIFIED')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 font-bold text-[#1e582e] bg-[#ecf7ed] hover:bg-[#dbf0de] border border-[#c4e4c8] rounded-lg text-[11px]"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>VERIFIED ({t.verifiedBadgeLabel})</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerificationStatus(u.account.uid, 'UNVERIFIED')}
                            className="py-1.5 px-2.5 font-bold text-[#9a6f1e] bg-[#fef8e6] border border-[#ebd08a] rounded-lg text-[11px]"
                          >
                            UNVERIFIED
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerificationStatus(u.account.uid, 'SUSPENDED')}
                            className="py-1.5 px-2.5 font-bold text-[#991b1b] bg-[#fee2e2] rounded-lg text-[11px]"
                          >
                            SUSPEND
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* PHASE 3 ADMIN ORDERS SCREEN (B2C + B2B + WHATSAPP_MANUAL) */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? 'Bulchiinsa Ajajootaa (B2C + B2B + WhatsApp)'
                  : lang === 'am'
                  ? 'የትዕዛዞች አስተዳደር (B2C + B2B + WhatsApp)'
                  : 'Order Management (B2C + B2B + WhatsApp)'}
              </h2>
              <p className="text-xs text-[#637267]">
                {lang === 'om'
                  ? 'Eegaa -> Mirkanaa’e -> Geejjibame -> Xumurame / Haqame. Admin qofatu haala ajajaa jijjiira fi dhiyeessaa ramada.'
                  : lang === 'am'
                  ? 'Eegaa -> Mirkanaa’e -> Geejjibame -> Xumurame / Haqame። አስተዳዳሪ ብቻ ሁኔታን ይለውጣል እንዲሁም አቅራቢ ይመድባል።'
                  : 'Filter by date, status, channel, or product. Only Super Admin updates status or assigns suppliers.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[42px] shrink-0"
            >
              <Plus className="w-4 h-4 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? 'Ajaja WhatsApp Harkaan Galchi'
                  : lang === 'am'
                  ? 'የዋትስአፕ ትዕዛዝ በእጅ ያስገቡ'
                  : 'Manual WhatsApp Order'}
              </span>
            </button>
          </div>

          {/* Collapsible Manual WhatsApp Order Form (WHATSAPP_MANUAL) */}
          {showManualForm && (
            <form
              onSubmit={handleCreateManualWhatsAppOrder}
              className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ebd08a] space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[#143521]">
                  {lang === 'om'
                    ? 'Ajaja WhatsApp Harkaan Galchuu (WHATSAPP_MANUAL)'
                    : lang === 'am'
                    ? 'በዋትስአፕ የመጣ ትዕዛዝ መመዝገቢያ (WHATSAPP_MANUAL)'
                    : 'Enter WhatsApp Chat Order (WHATSAPP_MANUAL)'}
                </h3>
                <div className="inline-flex rounded-lg border border-[#d6cec0] overflow-hidden">
                  {(['b2c', 'b2b'] as const).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setManualOrderType(tp)}
                      className={`px-3 py-1 font-bold uppercase ${
                        manualOrderType === tp ? 'bg-[#143521] text-white' : 'bg-[#faf9f6] text-[#143521]'
                      }`}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={manualCustomerName}
                  onChange={(e) => setManualCustomerName(e.target.value)}
                  placeholder={`${t.customerName} *`}
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
                <input
                  type="tel"
                  required
                  value={manualCustomerPhone}
                  onChange={(e) => setManualCustomerPhone(e.target.value)}
                  placeholder={`${t.customerPhone} *`}
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
                <select
                  value={manualSubcity}
                  onChange={(e) => setManualSubcity(e.target.value)}
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  {BUSINESS_CONFIG.subcities.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['morning', 'evening'] as PreferredTime[]).map((tm) => (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => setManualPreferredTime(tm)}
                      className={`py-2 px-2 rounded-xl border font-bold text-[11px] ${
                        manualPreferredTime === tm
                          ? 'bg-[#143521] text-white border-[#143521]'
                          : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                      }`}
                    >
                      {getPreferredTimeLabel(tm, lang)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Product adder for manual order */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                    {lang === 'om' ? 'Gosa Jimaa' : lang === 'am' ? 'የጫት ዝርያ' : 'Product'}
                  </label>
                  <select
                    value={manualPickProductId}
                    onChange={(e) => setManualPickProductId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    {catalogList.filter((p) => p.is_available).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.salesUnit}) —{' '}
                        {(manualOrderType === 'b2b' ? p.approvedWholesalePrice : p.approvedRetailPrice) !== null
                          ? `${(manualOrderType === 'b2b'
                              ? p.approvedWholesalePrice!
                              : p.approvedRetailPrice!
                            ).toLocaleString('en-ET')} ETB`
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
                    value={manualPickQty}
                    onChange={(e) => setManualPickQty(e.target.value)}
                    className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleAddManualItem}
                    className="w-full py-2 px-3 font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#e8e1d3] border border-[#d6cec0] rounded-xl flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'om' ? 'Itti Dabali' : lang === 'am' ? 'ጨምር' : 'Add Product'}</span>
                  </button>
                </div>
              </div>

              {manualItems.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {manualItems.map((it) => {
                    const p = catalogList.find((x) => x.id === it.productId);
                    if (!p) return null;
                    return (
                      <span
                        key={it.productId}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#f4f1ea] rounded-lg border border-[#d6cec0] font-semibold"
                      >
                        {p.name}: {it.quantity} {p.salesUnit}
                        <button
                          type="button"
                          onClick={() =>
                            setManualItems((prev) => prev.filter((x) => x.productId !== it.productId))
                          }
                          className="text-[#991b1b]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  placeholder="Landmark / Address"
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
                <select
                  value={manualAgentId}
                  onChange={(e) => setManualAgentId(e.target.value)}
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  <option value="">-- Optional Agent --</option>
                  {approvedAgents.map((a) => (
                    <option key={a.account.uid} value={a.account.uid}>
                      {a.account.displayName} ({a.account.referralCode})
                    </option>
                  ))}
                </select>
                <select
                  value={manualSupplierId}
                  onChange={(e) => setManualSupplierId(e.target.value)}
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  <option value="">-- Optional Supplier --</option>
                  {approvedSuppliers.map((s) => (
                    <option key={s.account.uid} value={s.account.uid}>
                      {s.pii?.businessName || s.account.displayName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Notes"
                  className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl"
                >
                  {lang === 'om' ? 'Ajaja Olkaa’i' : lang === 'am' ? 'ትዕዛዝ አስቀምጥ' : 'Save WHATSAPP_MANUAL Order'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="px-4 py-2.5 font-semibold text-[#5d6a60] bg-[#f4f1ea] rounded-xl"
                >
                  {lang === 'om' ? 'Haqi' : lang === 'am' ? 'ተው' : 'Cancel'}
                </button>
              </div>
            </form>
          )}

          {/* Filters Bar */}
          <div className="p-4 bg-white rounded-2xl border border-[#ded7ca] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#8a998e] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterOrderSearch}
                onChange={(e) => setFilterOrderSearch(e.target.value)}
                placeholder={
                  lang === 'om'
                    ? 'Maamila, bilbila ykn koodiin barbaadi...'
                    : lang === 'am'
                    ? 'በደንበኛ ስም፣ ስልክ ወይም ኮድ ይፈልጉ...'
                    : 'Search customer, phone or order code...'
                }
                className="w-full pl-8 pr-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div className="flex items-center gap-1">
              <input
                type="date"
                value={filterOrderDate}
                onChange={(e) => setFilterOrderDate(e.target.value)}
                className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
              {filterOrderDate && (
                <button
                  type="button"
                  onClick={() => setFilterOrderDate('')}
                  className="px-2 py-2 bg-[#f4f1ea] rounded-lg text-[10px] font-bold"
                >
                  ×
                </button>
              )}
            </div>

            <select
              value={filterOrderStatus}
              onChange={(e) => setFilterOrderStatus(e.target.value as 'all' | OrderStatus)}
              className="px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="all">{lang === 'om' ? 'Haala Hunda' : lang === 'am' ? 'ሁሉም ሁኔታ' : 'All Statuses'}</option>
              <option value="PRICE_REQUEST">Gatii gaafadhu (PRICE_REQUEST)</option>
              <option value="pending">{getOrderStatusLabel('pending', lang)}</option>
              <option value="confirmed">{getOrderStatusLabel('confirmed', lang)}</option>
              <option value="in_delivery">{getOrderStatusLabel('in_delivery', lang)}</option>
              <option value="completed">{getOrderStatusLabel('completed', lang)}</option>
              <option value="cancelled">{getOrderStatusLabel('cancelled', lang)}</option>
            </select>

            <select
              value={filterOrderChannel}
              onChange={(e) =>
                setFilterOrderChannel(e.target.value as 'all' | 'WEBSITE' | 'WHATSAPP' | 'WHATSAPP_MANUAL')
              }
              className="px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="all">{lang === 'om' ? 'Karaa Hunda' : lang === 'am' ? 'ሁሉም ቻናል' : 'All Channels'}</option>
              <option value="WEBSITE">WEBSITE</option>
              <option value="WHATSAPP">WHATSAPP</option>
              <option value="WHATSAPP_MANUAL">WHATSAPP_MANUAL</option>
            </select>

            <select
              value={filterOrderProduct}
              onChange={(e) => setFilterOrderProduct(e.target.value)}
              className="px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="all">{lang === 'om' ? 'Gosa Hunda' : lang === 'am' ? 'ሁሉም ዝርያ' : 'All Products'}</option>
              {catalogList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Filtered Order Cards */}
          {filteredPhase3Orders.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
              No orders matched the selected filters.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPhase3Orders.map((order) => {
                const items = getOrderItems(order);
                const channelNorm = normalizeOrderChannel(order.channel);
                const edit = phase3OrderEdits[order.id] ?? {
                  status: order.status,
                  supplierId: order.assignedSupplierId || '',
                  statusNote: '',
                };

                return (
                  <div
                    key={order.id}
                    className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4 text-xs"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Left Info */}
                      <div className="lg:col-span-6 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                            {order.orderCode}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#f1ede4] font-bold uppercase text-[10px]">
                            {order.orderType}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white border border-[#d6cec0] font-bold uppercase text-[10px] text-[#4a574d]">
                            {channelNorm}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[11px] ${getOrderStatusBadgeClass(
                              order.status
                            )}`}
                          >
                            {getOrderStatusLabel(order.status, lang)}
                          </span>
                        </div>

                        <div className="space-y-1">
                          {items.map((it, idx) => (
                            <div key={`${order.id}-adm-it-${idx}`} className="font-semibold text-[#143521]">
                              • {it.productName} —{' '}
                              <span className="font-mono-numbers">
                                {it.quantity} {it.salesUnit}
                              </span>{' '}
                              <span className="text-[#5d6a60] font-normal">
                                (
                                {it.subtotal !== null
                                  ? `${it.subtotal.toLocaleString('en-ET')} ETB`
                                  : 'Gatii gaafadhu'}
                                )
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="text-[#4d5b50]">
                          <strong>Buyer:</strong> {order.customerName}{' '}
                          {order.customerPhone ? `· ${order.customerPhone}` : ''}
                        </div>
                        <div className="text-[#4d5b50]">
                          <strong>Area & Time:</strong> {order.subcity}{' '}
                          {order.specificAddress ? `(${order.specificAddress})` : ''} ·{' '}
                          {getPreferredTimeLabel(order.preferredTime, lang)} ·{' '}
                          <span className="font-mono-numbers">{order.orderDate || order.createdAt.slice(0, 10)}</span>
                        </div>
                        {(order.agentId || order.referralCode) && (
                          <div className="text-[#9a6f1e] font-semibold">
                            Agent:{' '}
                            {(order.agentId && agentNameMap[order.agentId]) ||
                              order.referralCode ||
                              order.agentId}
                          </div>
                        )}
                        {order.notes && <p className="italic text-[#637267]">“{order.notes}”</p>}
                      </div>

                      {/* Right Admin Controls: Status Flow + Supplier Assignment */}
                      <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t lg:border-t-0 lg:border-l border-[#eee8db] pt-3 lg:pt-0 lg:pl-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                            {lang === 'om' ? 'Haala Ajajaa (Admin Only)' : lang === 'am' ? 'የትዕዛዝ ሁኔታ' : 'Order Status (Admin Only)'}
                          </label>
                          <select
                            value={edit.status}
                            onChange={(e) =>
                              setPhase3OrderEdits((p) => ({
                                ...p,
                                [order.id]: { ...edit, status: e.target.value as OrderStatus },
                              }))
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-bold"
                          >
                            <option value="PRICE_REQUEST">Gatii gaafadhu (PRICE_REQUEST)</option>
                            <option value="pending">{getOrderStatusLabel('pending', lang)}</option>
                            <option value="confirmed">{getOrderStatusLabel('confirmed', lang)}</option>
                            <option value="in_delivery">{getOrderStatusLabel('in_delivery', lang)}</option>
                            <option value="completed">{getOrderStatusLabel('completed', lang)}</option>
                            <option value="cancelled">{getOrderStatusLabel('cancelled', lang)}</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                            {lang === 'om' ? 'Dhiyeessaa Ramadi' : lang === 'am' ? 'አቅራቢ መድብ' : 'Assign Approved Supplier'}
                          </label>
                          <select
                            value={edit.supplierId}
                            onChange={(e) =>
                              setPhase3OrderEdits((p) => ({
                                ...p,
                                [order.id]: { ...edit, supplierId: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                          >
                            <option value="">-- Unassigned --</option>
                            {approvedSuppliers.map((s) => (
                              <option key={s.account.uid} value={s.account.uid}>
                                {s.pii?.businessName || s.account.displayName}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={edit.statusNote}
                            onChange={(e) =>
                              setPhase3OrderEdits((p) => ({
                                ...p,
                                [order.id]: { ...edit, statusNote: e.target.value },
                              }))
                            }
                            placeholder={
                              lang === 'om'
                                ? 'Yaada seenaa haala ajajaa...'
                                : lang === 'am'
                                ? 'የሁኔታ ለውጥ ማስታወሻ...'
                                : 'Status change note (saved to history)...'
                            }
                            className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                          />
                        </div>

                        <div className="sm:col-span-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePhase3OrderSave(order)}
                            className="flex-1 py-2 px-3 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[38px]"
                          >
                            {lang === 'om' ? 'Haala & Dhiyeessaa Olkaa’i' : lang === 'am' ? 'ሁኔታ እና አቅራቢ አስቀምጥ' : 'Update Status & Assign'}
                          </button>
                          {order.customerPhone && (
                            <button
                              type="button"
                              onClick={() => sendWhatsAppMarketplaceOrder(order)}
                              className="py-2 px-3 font-bold text-[#1e582e] bg-[#ecf7ed] border border-[#c4e4c8] rounded-xl flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Status History Log */}
                    {order.statusHistory && order.statusHistory.length > 0 && (
                      <div className="pt-3 border-t border-[#eee8db] space-y-1">
                        <span className="text-[10px] font-bold uppercase text-[#6e7d72] block">
                          {lang === 'om' ? 'Seenaa Jijjiirama Haalaa' : lang === 'am' ? 'የሁኔታ ለውጥ ታሪክ' : 'Status Change History'}
                        </span>
                        <div className="flex flex-col gap-1">
                          {order.statusHistory.map((h, i) => (
                            <div key={i} className="text-[11px] text-[#4d5b50] flex flex-wrap gap-1.5">
                              <span className="font-bold text-[#143521]">{getOrderStatusLabel(h.status, lang)}</span>
                              <span className="font-mono-numbers text-[#6e7d72]">
                                · {new Date(h.changedAt).toLocaleString()}
                              </span>
                              <span>· by {h.changedByName}</span>
                              {h.note && <span className="italic text-[#637267]">— {h.note}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PHASE 3 AGENT TOTALS TAB */}
      {activeTab === 'agent_totals' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? 'Ida’ama Guyyaa Bakka Bu’ootaa (Agent Totals)'
                  : lang === 'am'
                  ? 'የወኪሎች የዕለት ምርት ድምር (Agent Totals)'
                  : 'Agent Daily Product Totals'}
              </h2>
              <p className="text-xs text-[#637267]">
                {lang === 'om'
                  ? 'Guyyaa filadhu; gosa jimaa tokkoon tokkoon maamiltoota agentichaa irraa walitti ida’a (Haqame hin lakkaa’amu).'
                  : lang === 'am'
                  ? 'ቀን ይምረጡ፤ የእያንዳንዱ ወኪል ደንበኞች ትዕዛዝ ድምር በዝርያ ይታያል (የተሰረዙ ትዕዛዞች አይቆጠሩም)።'
                  : 'Total quantity per product summed across each agent’s customers for the selected date (cancelled orders ignored).'}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={agentTotalDate}
                onChange={(e) => setAgentTotalDate(e.target.value)}
                className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
              {agentTotalDate && (
                <button
                  type="button"
                  onClick={() => setAgentTotalDate('')}
                  className="px-3 py-2 font-bold text-[#143521] bg-[#f4f1ea] rounded-xl"
                >
                  {lang === 'om' ? 'Guyyaa Hunda' : lang === 'am' ? 'ሁሉም ቀናት' : 'All Dates'}
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden shadow-xs">
            {adminAgentTotalRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6e7d72]">
                {lang === 'om'
                  ? 'Guyyaa kanaaf ajajni agentii hin argamne.'
                  : lang === 'am'
                  ? 'ለተመረጠው ቀን የወኪል ትዕዛዝ አልተገኘም።'
                  : 'No active agent-linked orders found for this date.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db] font-semibold">
                    <tr>
                      <th className="py-3 px-4">{lang === 'om' ? 'Bakka Bu’aa (Agent)' : lang === 'am' ? 'ወኪል' : 'Agent'}</th>
                      <th className="py-3 px-4">{lang === 'om' ? 'Gosa Jimaa' : lang === 'am' ? 'ዝርያ' : 'Product'}</th>
                      <th className="py-3 px-4">{lang === 'om' ? 'Ida’ama' : lang === 'am' ? 'ድምር' : 'Summed Total'}</th>
                      <th className="py-3 px-4">{lang === 'om' ? 'Maamiltoota' : lang === 'am' ? 'ደንበኞች' : 'Customers Behind Total'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee8db]">
                    {adminAgentTotalRows.map((row) => (
                      <tr key={row.key} className="hover:bg-[#fcfbf9]">
                        <td className="py-3 px-4 font-bold text-[#143521]">{row.agentName}</td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-[#143521]">{row.productName}</span>{' '}
                          <span className="text-[10px] uppercase text-[#6e7d72]">({row.salesUnit})</span>
                        </td>
                        <td className="py-3 px-4 font-mono-numbers font-bold text-[#1e582e] whitespace-nowrap">
                          {row.formulaText}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {row.customers.map((c, idx) => (
                              <span
                                key={`${c.orderCode}-${idx}`}
                                className="px-2 py-0.5 rounded bg-[#faf9f6] border border-[#e5dfd2] text-[11px] text-[#3f4d42]"
                              >
                                {c.customerName}:{' '}
                                <strong className="font-mono-numbers">
                                  {c.quantity} {c.salesUnit}
                                </strong>{' '}
                                ({c.orderCode})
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
        </div>
      )}

      {/* B2B ORDERS */}
      {activeTab === 'b2b_orders' && renderOrdersPanel(b2bOrders, 'B2B Wholesale Order Management')}

      {/* B2C ORDERS */}
      {activeTab === 'b2c_orders' && renderOrdersPanel(b2cOrders, 'B2C Retail Order Management')}

      {/* COMMISSIONS */}
      {activeTab === 'commissions' && firebaseUser && (
        <AdminCommissionsPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || 'Super Admin'}
          products={catalogList}
          settings={productCommissionSettings}
          history={commissionRateHistory}
          commissions={commissions}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
        />
      )}

      {/* DELIVERIES */}
      {activeTab === 'deliveries' && firebaseUser && (
        <AdminDeliveriesPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || 'Super Admin'}
          orders={orders}
          deliveries={deliveries}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
        />
      )}

      {/* PAYMENT RECORDS */}
      {activeTab === 'payments' && firebaseUser && (
        <AdminPaymentsPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || 'Super Admin'}
          orders={orders}
          payments={payments}
          commissions={commissions}
          users={users}
          regProofs={regProofs}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
          onZoomImage={setZoomProofUrl}
        />
      )}

      {/* EXPENSES */}
      {activeTab === 'expenses' && firebaseUser && (
        <AdminExpensesPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || 'Super Admin'}
          expenses={expenses}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
        />
      )}

      {/* FINANCIAL REPORTS */}
      {activeTab === 'reports' && (
        <AdminFinancialReportsPanel
          lang={lang}
          orders={orders}
          commissions={commissions}
          deliveries={deliveries}
          payments={payments}
          expenses={expenses}
          registrationProofs={regProofs}
          users={users}
          coinSettings={coinSettings}
          coinPurchases={coinPurchases}
          coinLedger={coinLedger}
          coinWallets={coinWallets}
          subscriptions={subscriptions}
          featuredRequests={featuredRequests}
          bannerRevenues={bannerRevenues}
        />
      )}

      {/* PHASE 6: P2P MARKETPLACE & ESCROW */}
      {activeTab === 'p2p' && firebaseUser && (
        <AdminP2PPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || 'Super Admin'}
          p2pSettings={p2pSettings}
          commissionHistory={p2pCommHistory}
          listings={p2pListings}
          orders={p2pOrders}
          escrows={p2pEscrows}
          reports={p2pReports}
          ratings={p2pRatings}
          users={users}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
          onZoomImage={setZoomProofUrl}
        />
      )}

      {/* PHASE 7: COINS WALLET, PAID CHAT MODERATION & SECURITY CHECKLIST */}
      {activeTab === 'coins_chat' && firebaseUser && (
        <AdminCoinsChatPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminEmail={firebaseUser.email || ''}
          adminName={firebaseUser.displayName || 'Super Admin'}
          coinSettings={coinSettings}
          coinPurchases={coinPurchases}
          coinWallets={coinWallets}
          coinLedger={coinLedger}
          reportedChats={reportedChats}
          chatReports={chatReports}
          chatReadLogs={chatReadLogs}
          users={users}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
          onZoomImage={setZoomProofUrl}
        />
      )}

      {/* PHASE 8: BASMATI DRIED KHAT & MEDIA GALLERY */}
      {activeTab === 'basmati' && firebaseUser && (
        <AdminBasmatiPanel
          products={catalogList}
          mediaItems={basmatiMedia}
          adminUid={firebaseUser.uid}
          adminName={BUSINESS_CONFIG.ownerName}
          lang={lang}
          onRefreshAll={async () => {
            await loadAdminWorkspace();
            onProductsUpdated();
          }}
        />
      )}

      {/* PHASE 9: DAILY PRICE BOARD ("Gatii guyyaa") & TRUST CHECKLIST */}
      {activeTab === 'trust_prices' && firebaseUser && (
        <AdminTrustPricePanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={BUSINESS_CONFIG.ownerName}
          products={catalogList}
          dailyBoard={dailyBoard}
          priceHistory={priceHistory30d}
          onRefresh={loadAdminWorkspace}
        />
      )}

      {/* PHASE 10: LIVE EVENTS, ANALYTICS & MODERATION */}
      {activeTab === 'live_events' && firebaseUser && (
        <AdminLiveEventsPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || BUSINESS_CONFIG.ownerName}
          products={catalogList}
          liveEvents={liveEvents}
          reminders={liveReminders}
          clicks={liveClicks}
          reports={liveReports}
          orders={orders}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
        />
      )}

      {/* PHASE 11: SUBSCRIPTIONS, FEATURED LISTINGS & SPONSOR BANNERS */}
      {activeTab === 'monetization' && firebaseUser && (
        <AdminMonetizationPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminName={firebaseUser.displayName || BUSINESS_CONFIG.ownerName}
          settings={monetizationSettings}
          subscriptions={subscriptions}
          featuredRequests={featuredRequests}
          featuredSlots={featuredSlots}
          sponsorBanners={sponsorBanners}
          bannerRevenues={bannerRevenues}
          onRefresh={loadAdminWorkspace}
          onNotice={setNotice}
          onZoomImage={setZoomProofUrl}
        />
      )}

      {/* FINAL PHASE: AUDIT LOGS, FINANCIAL/COIN RECONCILE & EXPORT ALL DATA */}
      {activeTab === 'hardening' && firebaseUser && (
        <AdminHardeningPanel
          lang={lang}
          adminUid={firebaseUser.uid}
          adminEmail={firebaseUser.email || ''}
          adminName={firebaseUser.displayName || BUSINESS_CONFIG.ownerName}
          products={catalogList}
          users={users}
          offers={offers}
          orders={orders}
          commissions={commissions}
          deliveries={deliveries}
          payments={payments}
          expenses={expenses}
          registrationProofs={regProofs}
          p2pListings={p2pListings}
          p2pOrders={p2pOrders}
          p2pEscrows={p2pEscrows}
          coinWallets={coinWallets}
          coinLedger={coinLedger}
          coinPurchases={coinPurchases}
          basmatiMedia={basmatiMedia}
          dailyPriceBoard={dailyBoard}
          liveEvents={liveEvents}
          subscriptions={subscriptions}
          featuredRequests={featuredRequests}
          featuredSlots={featuredSlots}
          sponsorBanners={sponsorBanners}
          bannerRevenues={bannerRevenues}
          auditLogs={auditLogs}
          onRefresh={loadAdminWorkspace}
        />
      )}

      {/* LEGACY INQUIRIES, CHECKLIST & SQL REFERENCE */}
      {activeTab === 'legacy' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[#143521] font-display">
              Guest Website & WhatsApp Inquiries (Local Backup — {inquiries.length})
            </h2>
            {inquiries.length === 0 ? (
              <p className="text-xs text-[#6e7d72]">No local inquiries logged.</p>
            ) : (
              inquiries.map((inq) => (
                <div key={inq.id} className="p-4 bg-white rounded-2xl border border-[#ded7ca] text-xs flex flex-col sm:flex-row justify-between gap-3">
                  <div>
                    <div className="font-bold text-[#143521]">
                      {inq.id} · {inq.customerName} ({inq.customerPhone})
                    </div>
                    <div className="text-[#5d6a60]">
                      {inq.subcity} · {inq.items.map((i) => `${i.productName} (${i.quantity} ${i.unit})`).join(', ')}
                    </div>
                  </div>
                  <select
                    value={inq.status}
                    onChange={(e) => setInquiries(updateOrderStatus(inq.id, e.target.value as OrderInquiry['status']))}
                    className="px-2.5 py-1 bg-[#faf9f6] border border-[#d6cec0] rounded-lg self-start"
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              ))
            )}
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[#143521] font-display">
              Launch Verification Checklist ({completedChecklistCount}/8)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {checklist.map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => setChecklist(toggleChecklistItem(item.id))}
                  className={`p-4 rounded-2xl border cursor-pointer flex items-start gap-3 text-xs ${
                    item.completed ? 'bg-[#f7fbf8] border-[#c4e4c8]' : 'bg-white border-[#ded7ca]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                      item.completed ? 'bg-[#1e582e] text-white' : 'border border-[#cfc5b5] text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="font-bold text-[#143521]">
                      {idx + 1}. {lang === 'om' ? item.labelOm : item.labelEn}
                    </div>
                    <p className="text-[#637267] mt-0.5">
                      {lang === 'om' ? item.descriptionOm : item.descriptionEn}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#143521]">
              Phase 2 Firestore Security Rules Verification Checklist
            </h3>
            <ul className="space-y-2 text-[#4a574d]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Supplier Profile & Submissions Isolation:</strong> Suppliers can read/write only their own{' '}
                  <code>/users/{'{uid}'}</code>, <code>/users/{'{uid}'}/private/pii</code>, and{' '}
                  <code>/supplier_offers</code> where <code>supplierId == request.auth.uid</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Approved Suppliers Only:</strong> <code>isApprovedSupplier()</code> blocks <code>PENDING</code>{' '}
                  or <code>REJECTED</code> suppliers from creating <code>supplier_offers</code>; new submissions must start as{' '}
                  <code>PENDING_APPROVAL</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Customer Read-Only Catalog:</strong> Public/Customers can read only active{' '}
                  <code>/products</code> (<code>isActive == true</code>) containing admin-approved prices; unapproved offers in{' '}
                  <code>/supplier_offers</code> are denied.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Super Admin Only Approvals:</strong> Only verified <code>SUPER_ADMIN</code> (<code>isAdmin()</code>) can update{' '}
                  <code>approvalStatus</code>, approve/reject price offers, add <code>adminNote</code>, or write <code>/products</code>.
                </span>
              </li>
            </ul>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#143521]">
              Phase 3 Order Security Rules Verification Checklist
            </h3>
            <ul className="space-y-2 text-[#4a574d]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Customer Order Isolation:</strong> A customer can read/list only orders where{' '}
                  <code>customerId == request.auth.uid</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Supplier Phone Privacy:</strong> A supplier reads only assigned orders (<code>assignedSupplierId == request.auth.uid</code>) showing product, qty, delivery area &amp; preferred time — <code>customerPhone</code> is stored in <code>/orders/{'{orderId}'}/private/contact</code> where Supplier access is strictly denied.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Agent Scope:</strong> An agent reads only orders where <code>agentId == request.auth.uid</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Admin-Only Status &amp; Supplier Assignment:</strong> <code>allow update</code> on{' '}
                  <code>/orders/{'{orderId}'}</code> is strictly restricted to <code>isAdmin()</code>.
                </span>
              </li>
            </ul>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#143521]">
              Registration Fee &amp; Telebirr Proof Security Checklist
            </h3>
            <ul className="space-y-2 text-[#4a574d]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Private Storage Screenshots:</strong> Telebirr proof images (max 5 MB, images only) are stored in{' '}
                  <code>registration_proofs/{'{userId}'}/{'{fileName}'}</code> where <code>storage.rules</code> restricts read strictly to owner or <code>SUPER_ADMIN</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Unique Transaction ID Lock:</strong> <code>/used_tx_ids/{'{txId}'}</code> prevents any account from reusing another account&apos;s Telebirr transaction ID.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>PENDING_PAYMENT_REVIEW Gate:</strong> Users whose role fee &gt; 0 start as <code>PENDING_PAYMENT_REVIEW</code> and are blocked in both UI and Firestore Rules (<code>isActiveAccount()</code>) from ordering or accessing private features.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Admin-Only Proof Decisions:</strong> Only <code>SUPER_ADMIN</code> can approve/reject proofs or change role registration fees in <code>/settings/registration</code>, with full <code>decisionHistory</code> logging.
                </span>
              </li>
            </ul>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#143521]">
              Phase 4 Finance, Commissions, Deliveries &amp; Expenses Security Checklist
            </h3>
            <ul className="space-y-2 text-[#4a574d]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Commission Settings &amp; Rate History Admin-Only:</strong> Only <code>SUPER_ADMIN</code> (<code>isAdmin()</code>) can read or write <code>/commission_settings</code> and <code>/commission_rate_history</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Commission Record Isolation:</strong> Only <code>SUPER_ADMIN</code> or the owning Agent (<code>recipientId == request.auth.uid &amp;&amp; recipientRole == &apos;agent&apos;</code>) can read <code>/commissions</code>; only <code>SUPER_ADMIN</code> can create or mark <code>PAID_OUT</code>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Payment &amp; Unique Reference Lock:</strong> Customers read only their own inbound payments; Suppliers read only their own payouts; <code>/used_payment_refs</code> and <code>/expenses</code> are strictly Admin-only.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
                <span>
                  <strong>Private Payment Screenshots:</strong> Order &amp; payout receipts uploaded to <code>payment_proofs/{'{ownerUid}'}/{'{fileName}'}</code> in Firebase Storage are readable ONLY by the owner or <code>SUPER_ADMIN</code>.
                </span>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#143521]">Reference SQL Schema</h3>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(SUPABASE_SQL_SCRIPT);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2000);
                }}
                className="px-3 py-1.5 text-xs font-bold text-white bg-[#143521] rounded-lg flex items-center gap-1"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
              </button>
            </div>
            <pre className="bg-[#1e2320] text-[#e6f4ea] p-4 rounded-2xl overflow-x-auto text-xs font-mono">
              {SUPABASE_SQL_SCRIPT}
            </pre>
          </div>
        </div>
      )}

      {/* Fullscreen Screenshot Lightbox Modal */}
      {zoomProofUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomProofUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomProofUrl(null)}
              className="absolute top-3 right-3 p-2 bg-[#143521] text-white rounded-full"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomProofUrl}
              alt="Full Telebirr receipt"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

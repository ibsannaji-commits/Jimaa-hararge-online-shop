export type LanguageCode = 'om' | 'am' | 'en';

// Preserves legacy 'bundle' while enforcing 'firii' (6 products) and 'kg' (Tacoree)
export type SalesUnit = 'firii' | 'kg';
export type UnitType = 'firii' | 'kg' | 'bundle';

export type UserRole =
  | 'super_admin'
  | 'supplier'
  | 'agent'
  | 'b2b_customer'
  | 'b2c_customer'
  | 'peer_seller';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type AccountStatus =
  | 'PENDING_PAYMENT_REVIEW'
  | 'ACTIVE'
  | 'PAYMENT_REJECTED';

export type VerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'SUSPENDED';

export type BusinessType =
  | 'farmer_grower'
  | 'wholesaler'
  | 'retail_shop'
  | 'broker_agent'
  | 'cooperative'
  | 'individual_buyer';

export interface UserAccount {
  uid: string;
  displayName: string;
  role: UserRole;
  requestedRole?: Exclude<UserRole, 'super_admin'>;
  approvalStatus: ApprovalStatus;
  accountStatus?: AccountStatus;
  verificationStatus?: VerificationStatus;
  verificationReason?: string | null;
  verificationUpdatedAt?: string | null;
  businessType?: BusinessType | string | null;
  isSuspended?: boolean;
  suspendedReason?: string | null;
  suspendedAt?: string | null;
  latestProofId?: string | null;
  paymentRejectionReason?: string | null;
  agentId?: string | null;
  referralCode?: string;
  referredByCode?: string;
  legalTermsAcceptedAt?: string | null;
  privacyAcceptedAt?: string | null;
  preferredLang?: LanguageCode;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegistrationFeeSettings {
  id: 'registration';
  telebirrNumber: string;
  telebirrAccountName: string;
  fees: {
    supplier: number;
    b2b_customer: number;
    b2c_customer: number;
    agent: number;
    peer_seller?: number;
  };
  updatedBy?: string;
  updatedAt?: string;
}

export type RegistrationProofStatus =
  | 'PENDING_PAYMENT_REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export interface ProofDecisionHistoryEntry {
  status: 'APPROVED' | 'REJECTED';
  decidedAt: string;
  decidedByUid: string;
  decidedByName: string;
  reason?: string;
}

export interface RegistrationPaymentProof {
  id: string;
  uid: string;
  applicantName: string;
  role: Exclude<UserRole, 'super_admin'>;
  expectedFeeETB: number;
  amountPaidETB: number;
  transactionId: string;
  paymentDateTime: string;
  telebirrNumber: string;
  screenshotPath: string;
  screenshotUrl?: string | null;
  status: RegistrationProofStatus;
  rejectionReason?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  decisionHistory: ProofDecisionHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface UserPrivatePII {
  uid: string;
  email?: string;
  phone?: string;
  businessName?: string;
  businessType?: string;
  licenseNumber?: string;
  idPhotoPath?: string | null;
  hasIdPhoto?: boolean;
  regionOrSubcity?: string;
  town?: string;
  productsSupplied?: string[];
  address?: string;
  payoutAccount?: string;
  updatedAt?: string;
}

export interface DirectoryUserRecord {
  account: UserAccount;
  pii?: UserPrivatePII;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  unit: UnitType;
  price: number | null; // null means "Gatii gaafadhu" (Price not set)
  stock_quantity: number;
  min_order_quantity: number;
  is_available: boolean;
}

export type ProductCategory = 'fresh' | 'basmati';

export interface Product {
  id: string;
  code: string;
  name: string;
  description: string | null;
  origin: string;
  image_url: string;
  salesUnit: SalesUnit; // 'firii' for 6 fresh varieties, 'kg' for Tacoree and all 5 Basmati grades
  category?: ProductCategory;
  gradeLabel?: string;
  minOrderKg?: number;
  is_available: boolean;
  // Approved zero-inventory marketplace prices (strictly null until Supplier submits & Admin approves)
  approvedRetailPrice: number | null;
  approvedWholesalePrice: number | null;
  wholesaleMinQty: number;
  approvedOfferId?: string | null;
  approvedSupplierId?: string | null;
  approvedSupplierName?: string | null;
  // Legacy preservation
  legacyBundlePrice?: number | null;
  legacyKgPrice?: number | null;
  product_variants: ProductVariant[];
}

export type OfferStatus = 'PENDING_APPROVAL' | 'pending' | 'approved' | 'rejected';

export interface SupplierOffer {
  id: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productCode: string;
  productName: string;
  salesUnit: SalesUnit;
  submittedWholesalePrice: number;
  submittedRetailPrice: number;
  approvedWholesalePrice?: number | null;
  approvedRetailPrice?: number | null;
  availableCapacity: number;
  minWholesaleQty: number;
  notes?: string;
  adminNote?: string;
  status: OfferStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OrderType = 'b2b' | 'b2c';
export type OrderChannel = 'WEBSITE' | 'WHATSAPP' | 'WHATSAPP_MANUAL' | 'website' | 'whatsapp';
export type OrderStatus =
  | 'PRICE_REQUEST'
  | 'pending'
  | 'confirmed'
  | 'in_delivery'
  | 'completed'
  | 'cancelled'
  | 'quoted'
  | 'in_fulfillment'
  | 'delivered';
export type PreferredTime = 'morning' | 'evening';
export type DeliveryStatus =
  | 'unassigned'
  | 'assigned'
  | 'in_transit'
  | 'delivered'
  | "Qophaa'e"
  | 'Konkolaataa irra'
  | 'Geessame'
  | 'Rakkoo';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface MarketplaceOrderItem {
  productId: string;
  productCode: string;
  productName: string;
  salesUnit: SalesUnit;
  quantity: number;
  unitPrice: number | null;
  subtotal: number | null;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedAt: string;
  changedByUid: string;
  changedByName: string;
  note?: string;
}

export interface MarketplaceOrder {
  id: string;
  orderCode: string;
  orderType: OrderType;
  channel: OrderChannel;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  subcity: string;
  specificAddress: string;
  preferredTime?: PreferredTime;
  orderDate?: string; // YYYY-MM-DD
  notes: string;
  productId: string;
  productCode: string;
  productName: string;
  salesUnit: SalesUnit;
  quantity: number;
  unitPrice: number | null;
  subtotal: number | null;
  items?: MarketplaceOrderItem[];
  assignedSupplierId?: string | null;
  assignedSupplierName?: string | null;
  agentId?: string | null;
  referralCode?: string | null;
  deliveryFee: number | null;
  deliveryStatus: DeliveryStatus;
  deliveryBatchId?: string | null;
  courierName?: string | null;
  courierPhone?: string | null;
  status: OrderStatus;
  statusHistory?: OrderStatusHistoryEntry[];
  paymentStatus: PaymentStatus;
  paidAmount?: number;
  isCredit?: boolean;
  paymentDueDate?: string | null; // YYYY-MM-DD for pay-after-sales-day credit
  liveEventId?: string | null;
  createdAt: string;
  updatedAt: string;
}

// Legacy compatibility interface preserved for existing records
export interface OrderItem {
  productId: string;
  productName: string;
  unit: UnitType;
  quantity: number;
  price: number | null;
}

export interface OrderInquiry {
  id: string;
  customerName: string;
  customerPhone: string;
  subcity: string;
  specificAddress: string;
  notes: string;
  items: OrderItem[];
  deliveryFee: number | null;
  status: 'pending' | 'confirmed' | 'delivered' | 'cancelled';
  createdAt: string;
}

export type CommissionCategory = 'supplier' | 'b2b' | 'agent';
export type RateCalculationType = 'fixed_per_unit' | 'percentage';

export interface CommissionRateRule {
  rateType: RateCalculationType;
  rateValue: number;
}

export interface ProductCommissionSetting {
  productId: string;
  productCode: string;
  productName: string;
  salesUnit: SalesUnit;
  supplierRate: CommissionRateRule | null;
  b2bRate: CommissionRateRule | null;
  agentRate: CommissionRateRule | null;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt: string;
}

export interface CommissionRateChangeEntry {
  id: string;
  productId: string;
  productName: string;
  commissionCategory: CommissionCategory;
  previousRate: CommissionRateRule | null;
  newRate: CommissionRateRule | null;
  changedByUid: string;
  changedByName: string;
  changedAt: string;
  note?: string;
}

export type CommissionType =
  | 'supplier_commission'
  | 'b2b_transaction'
  | 'agent_referral'
  | 'delivery_coordination';

export type CommissionRecordStatus = 'EARNED' | 'PAID_OUT' | 'pending' | 'approved' | 'paid';

export interface CommissionRecord {
  id: string;
  orderId: string;
  orderCode: string;
  orderType: OrderType;
  orderDate?: string;
  productId?: string;
  productName?: string;
  recipientId: string;
  recipientRole: 'supplier' | 'agent' | 'platform';
  recipientName: string;
  commissionType: CommissionType;
  grossAmount: number;
  ratePercent: number;
  rateType?: RateCalculationType | 'unset';
  rateValue?: number;
  rateNotSet?: boolean;
  commissionAmount: number;
  status: CommissionRecordStatus;
  payoutDate?: string | null;
  payoutNote?: string | null;
  paidByUid?: string | null;
  paidByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DeliveryStatusValue =
  | "Qophaa'e"
  | 'Konkolaataa irra'
  | 'Geessame'
  | 'Rakkoo'
  | 'scheduled'
  | 'dispatched'
  | 'in_transit'
  | 'delivered'
  | 'failed';

export interface DeliveryRecord {
  id: string;
  orderId: string;
  orderCode: string;
  customerId: string;
  customerName?: string;
  assignedSupplierId?: string | null;
  batchId?: string | null;
  subcity: string;
  specificAddress: string;
  courierName: string;
  courierPhone: string;
  timeSlot?: PreferredTime;
  deliveryDate?: string;
  deliveryFee: number;
  status: DeliveryStatusValue;
  problemNote?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethodValue =
  | 'telebirr'
  | 'cbe'
  | 'cash'
  | 'other'
  | 'cash_on_delivery'
  | 'cbe_birr'
  | 'bank_transfer';

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  customerId?: string | null;
  supplierId?: string | null;
  payerId: string;
  payerName: string;
  direction: 'inbound' | 'supplier_payout' | 'agent_payout';
  method: PaymentMethodValue;
  amount: number;
  paymentDate?: string; // YYYY-MM-DD
  referenceCode?: string;
  screenshotPath?: string | null;
  screenshotUrl?: string | null;
  status: 'pending' | 'verified' | 'settled' | 'rejected';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ExpenseCategory = 'transport' | 'data_phone' | 'wages' | 'other';

export interface ExpenseRecord {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  recordedByUid: string;
  recordedByName: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  labelOm: string;
  labelEn: string;
  completed: boolean;
  descriptionOm: string;
  descriptionEn: string;
}

export interface CommissionRatesConfig {
  supplierCommissionPercent: number;
  b2bTransactionPercent: number;
  agentReferralPercent: number;
  defaultDeliveryFeeETB: number;
}

// =========================================================================
// PHASE 6: PEER-TO-PEER (P2P) MARKETPLACE & ESCROW TYPES
// =========================================================================

export type P2PUnit = 'firii' | 'kg' | 'piece';
export type P2PListingApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';

export interface P2PListing {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  description?: string | null;
  quantity: number;
  unit: P2PUnit;
  location: string;
  photos: string[];
  sellerPrice: number;
  approvedPrice: number | null;
  approvalStatus: P2PListingApprovalStatus;
  adminNote?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  sellerSuspended: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface P2PSettings {
  id: 'p2p';
  commissionRatePercent: number | null; // strictly null until set by Admin; never hardcoded
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

export interface P2PCommissionHistoryEntry {
  id: string;
  previousRatePercent: number | null;
  newRatePercent: number | null;
  changedByUid: string;
  changedByName?: string | null;
  note?: string | null;
  changedAt: string;
}

export type P2POrderStatus =
  | 'PENDING_ESCROW_PAYMENT'
  | 'CONFIRMED_ESCROW_HELD'
  | 'DELIVERED_BY_SELLER'
  | 'COMPLETED_BY_BUYER'
  | 'PAYOUT_COMPLETED'
  | 'CANCELLED';

export type P2PEscrowStatus =
  | 'BUYER_PAID'
  | 'ADMIN_RECEIVED'
  | 'SELLER_DELIVERED'
  | 'BUYER_CONFIRMED'
  | 'PAYOUT_COMPLETED'
  | 'REFUNDED';

export interface P2POrderStatusHistoryEntry {
  status: P2POrderStatus;
  changedAt: string;
  changedByUid: string;
  changedByName: string;
  note?: string;
}

export interface P2POrder {
  id: string;
  orderCode: string;
  listingId: string;
  productTitle: string;
  unit: P2PUnit;
  quantity: number;
  approvedUnitPrice: number;
  totalAmount: number;
  location: string;
  deliveryNotes?: string | null;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  status: P2POrderStatus;
  sellerDeliveredAt?: string | null;
  buyerConfirmedAt?: string | null;
  ratedByBuyer: boolean;
  statusHistory?: P2POrderStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface P2POrderContactPII {
  orderId: string;
  buyerId: string;
  sellerId: string;
  buyerPhone: string;
  sellerPhone?: string | null;
  deliveryAddress?: string | null;
  updatedAt: string;
}

export interface P2PEscrowHistoryEntry {
  escrowStatus: P2PEscrowStatus;
  changedAt: string;
  changedByUid: string;
  changedByName: string;
  note?: string;
}

export interface P2PEscrowRecord {
  id: string;
  orderId: string;
  orderCode: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  grossAmount: number;
  paymentMethod: 'telebirr' | 'cbe' | 'bank_transfer';
  buyerTxId: string;
  buyerPaymentDate?: string | null;
  proofScreenshotPath?: string | null;
  proofScreenshotUrl?: string | null;
  escrowStatus: P2PEscrowStatus;
  adminReceivedAt?: string | null;
  adminReceivedByUid?: string | null;
  commissionRatePercent: number;
  commissionRateWasSet: boolean;
  commissionAmount: number;
  netPayoutAmount: number;
  payoutMethod?: string | null;
  payoutRef?: string | null;
  payoutDate?: string | null;
  payoutNote?: string | null;
  payoutByUid?: string | null;
  history?: P2PEscrowHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface P2PSellerRating {
  id: string;
  orderId: string;
  listingId: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface P2PSellerReport {
  id: string;
  reporterId: string;
  reporterName: string;
  sellerId: string;
  sellerName: string;
  listingId?: string | null;
  orderId?: string | null;
  reason: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  adminNote?: string | null;
  resolvedByUid?: string | null;
  createdAt: string;
  updatedAt: string;
}

// =========================================================================
// PHASE 7 TYPES: COINS WALLET & PAID P2P CHAT
// =========================================================================

export type CoinPaymentMethod = 'TELEBIRR' | 'EBIRR';

export type CoinLedgerEntryType = 'BUY' | 'SPEND' | 'REFUND' | 'ADMIN_ADJUSTMENT';

export type CoinPurchaseStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface CoinSettings {
  id: 'coins';
  coinPriceETB: number; // default 10 ETB per coin
  charsPerCoin: number; // default 160 Unicode code points per coin
  receivingNumber: string; // default '0944 615 768'
  receivingAccountName: string; // default 'Ibsa Naaji'
  allowedMethods: CoinPaymentMethod[]; // ['TELEBIRR', 'EBIRR']
  maxMessageChars: number; // default 1600
  sendCooldownSeconds: number; // default 3
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

export interface CoinWallet {
  uid: string;
  balance: number;
  totalPurchased: number;
  totalSpent: number;
  totalRefunded: number;
  lastSpendTxId?: string | null;
  coinTermsAcceptedAt?: string | null;
  coinTermsVersion?: string | null;
  updatedAt: string;
}

export interface CoinLedgerEntry {
  id: string;
  uid: string;
  userName?: string | null;
  entryType: CoinLedgerEntryType;
  coinDelta: number;
  balanceAfter: number;
  etbValue?: number | null;
  reason: string;
  chatId?: string | null;
  messageId?: string | null;
  purchaseId?: string | null;
  dateKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  createdByUid: string;
  createdAt: string;
}

export interface CoinPurchaseDecisionEntry {
  decision: CoinPurchaseStatus;
  decidedByUid: string;
  decidedByName: string;
  reason?: string;
  decidedAt: string;
}

export interface CoinPurchaseRequest {
  id: string;
  uid: string;
  userName: string;
  coinAmount: number;
  unitPriceETB: number;
  expectedAmountETB: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  receivingNumber: string;
  transactionId: string;
  paymentDateTime: string;
  screenshotPath: string;
  screenshotUrl?: string | null;
  status: CoinPurchaseStatus;
  rejectionReason?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  dateKey: string;
  monthKey: string;
  decisionHistory: CoinPurchaseDecisionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface P2PChat {
  id: string;
  listingId: string;
  listingTitle: string;
  listingUnit: P2PUnit;
  approvedPrice?: number | null;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  participantUids: string[];
  lastMessageText?: string | null;
  lastSenderId?: string | null;
  lastSenderAt?: string | null;
  lastSentMsByBuyer?: number | null;
  lastSentMsBySeller?: number | null;
  unreadByBuyer: number;
  unreadBySeller: number;
  linkedOrderId?: string | null;
  hasConfirmedOrder: boolean;
  isReported: boolean;
  reportedByUid?: string | null;
  reportedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface P2PChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  text: string;
  unicodeCharCount: number;
  coinCost: number;
  isSystem: boolean;
  ledgerEntryId?: string | null;
  createdAtMs: number;
  createdAt: string;
}

export interface P2PUserBlock {
  id: string;
  blockerUid: string;
  blockedUid: string;
  blockedName?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface P2PChatReport {
  id: string;
  chatId: string;
  listingId?: string | null;
  listingTitle?: string | null;
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedUserName: string;
  reason: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  adminNote?: string | null;
  resolvedByUid?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAdminReadLog {
  id: string;
  chatId: string;
  reportId?: string | null;
  adminUid: string;
  adminEmail?: string | null;
  adminName?: string | null;
  reason?: string | null;
  readAt: string;
}

export interface CoinFinanceReportSummary {
  coinsSoldCount: number;
  coinsSoldETB: number;
  coinsSpentCount: number;
  coinsSpentETB: number;
  outstandingCoinsCount: number;
  outstandingCoinsETB: number;
  paidMessagesCount: number;
  dailyIncomeRows: { dateKey: string; etb: number; coinsSold: number; messagesSent: number }[];
  monthlyIncomeRows: { monthKey: string; etb: number; coinsSold: number; messagesSent: number }[];
}

// =========================================================================
// PHASE 8 TYPES: BASMATI (DRIED KHAT) CATALOG & MEDIA GALLERY
// =========================================================================

export type BasmatiMediaType = 'photo' | 'video' | 'video_link';
export type BasmatiMediaScope = 'grade' | 'page';
export type BasmatiVideoPlatform = 'youtube' | 'tiktok';
export type BasmatiMediaApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface BasmatiMediaItem {
  id: string;
  scope: BasmatiMediaScope;
  gradeId?: string | null; // 'bas-001' .. 'bas-005' when scope === 'grade'
  gradeName?: string | null;
  mediaType: BasmatiMediaType;
  videoPlatform?: BasmatiVideoPlatform | null;
  storagePath?: string | null;
  thumbStoragePath?: string | null;
  mediaUrl: string;
  embedUrl?: string | null;
  thumbnailUrl?: string | null;
  caption?: string | null;
  captionOm?: string | null;
  captionAm?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  durationSeconds?: number | null;
  sortOrder: number;
  isHidden: boolean;
  approvalStatus: BasmatiMediaApprovalStatus;
  adminNote?: string | null;
  uploaderUid: string;
  uploaderName: string;
  uploaderRole: 'super_admin' | 'supplier';
  reviewedByUid?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// =========================================================================
// PHASE 9 TYPES: TRUST, VERIFICATION, DIRECTORY FILTERS & DAILY PRICE BOARD
// =========================================================================

export interface SellerPublicProfile {
  uid: string;
  displayName: string;
  role: 'supplier' | 'peer_seller' | 'agent';
  businessType?: string | null;
  town: string;
  productsSupplied: string[];
  verificationStatus: VerificationStatus;
  averageRating: number;
  ratingCount: number;
  completedOrdersCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyPriceBoardEntry {
  id: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  category: ProductCategory;
  salesUnit: SalesUnit;
  marketName: string;
  referencePriceETB: number;
  priceDate: string; // YYYY-MM-DD
  sourceNote?: string | null;
  enteredByUid: string;
  enteredByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovedPriceHistoryEntry {
  id: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  category: ProductCategory;
  salesUnit: SalesUnit;
  approvedRetailPrice?: number | null;
  approvedWholesalePrice?: number | null;
  supplierId?: string | null;
  supplierName?: string | null;
  priceDate: string; // YYYY-MM-DD
  recordedAtMs: number;
  recordedByUid: string;
  createdAt: string;
}

export interface ApprovedDirectoryOffer {
  id: string;
  offerId: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  category: ProductCategory;
  salesUnit: SalesUnit;
  supplierId: string;
  supplierName: string;
  town: string;
  approvedRetailPrice: number | null;
  approvedWholesalePrice: number | null;
  availableQuantity: number;
  minWholesaleQty?: number | null;
  verificationStatus: VerificationStatus;
  isActive: boolean;
  approvedAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceDirectoryFilters {
  category: 'all' | ProductCategory;
  productId: string; // 'all' or specific productId
  town: string; // 'all' or town substring
  minQty: string;
  minPriceETB: string;
  maxPriceETB: string;
  verifiedOnly: boolean;
  sortBy: 'newest' | 'price_asc' | 'price_desc';
}

// =========================================================================
// PHASE 10: LIVE EVENTS (SCHEDULED LIVE SHOWS)
// =========================================================================

export type LiveEventPlatform = 'youtube' | 'tiktok' | 'facebook';
export type LiveEventApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type LiveEventScheduleState = 'UPCOMING' | 'LIVE' | 'REPLAY';
export type LiveEventReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface LiveEvent {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierTown: string;
  creatorRole: 'supplier' | 'super_admin';
  verificationStatus: VerificationStatus;
  title: string;
  description: string;
  scheduledAt: string; // ISO datetime string
  scheduledAtMs: number;
  liveState: LiveEventScheduleState;
  productId: string;
  productCode?: string | null;
  productName: string;
  productCategory: ProductCategory;
  salesUnit: SalesUnit;
  platform: LiveEventPlatform;
  sourceUrl: string;
  embedUrl: string | null;
  thumbnailUrl?: string | null;
  approvalStatus: LiveEventApprovalStatus;
  isHidden: boolean;
  adminNote?: string | null;
  reviewedByUid?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LiveEventReminder {
  id: string; // deterministic: `${eventId}_${userId}`
  eventId: string;
  userId: string;
  eventTitle: string;
  scheduledAt: string;
  createdAt: string;
}

export interface LiveEventClick {
  id: string;
  eventId: string;
  clickType: 'WEBSITE' | 'WHATSAPP';
  productId: string;
  userId: string;
  createdAt: string;
}

export interface LiveEventReport {
  id: string;
  eventId: string;
  eventTitle: string;
  supplierId: string;
  reporterId: string;
  reporterName: string;
  reason: string;
  status: LiveEventReportStatus;
  adminNote?: string | null;
  resolvedByUid?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// =========================================================================
// PHASE 11: SUBSCRIPTION PLANS, FEATURED LISTINGS & SPONSOR BANNERS
// =========================================================================

export type PlanTier = 'FREE' | 'PREMIUM';
export type PlanBillingCycle = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'EXPIRED';
export type FeaturedPlacement = 'HOME_PAGE' | 'CATEGORY_TOP';
export type BannerPlacement = 'HOME_PAGE' | 'CATEGORY_TOP' | 'BASMATI_TOP' | 'DIRECTORY_TOP';
export type FeaturedRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PlanDefinition {
  nameEn: string;
  nameOm: string;
  nameAm: string;
  monthlyPriceETB: number | null; // null until Admin defines price (never hardcoded)
  yearlyPriceETB: number | null; // null until Admin defines price (never hardcoded)
  featuresEn: string[];
  featuresOm: string[];
  featuresAm: string[];
  priorityInSearch: boolean;
  salesAnalytics: boolean;
}

export interface FeaturedPricingRule {
  placement: FeaturedPlacement;
  durationDays: number;
  priceETB: number | null; // null until Admin configures price
}

export interface MonetizationSettings {
  id: 'monetization';
  receivingNumber: string; // '0944 615 768'
  receivingAccountName: string; // 'Ibsa Naaji'
  freePlan: PlanDefinition;
  premiumPlan: PlanDefinition;
  featuredPricing: FeaturedPricingRule[];
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  userName: string;
  userRole: 'supplier' | 'b2b_customer';
  plan: 'PREMIUM';
  billingCycle: PlanBillingCycle;
  expectedPriceETB: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod; // 'TELEBIRR' | 'EBIRR'
  receivingNumber: string;
  transactionId: string;
  paymentDateTime: string;
  screenshotPath: string;
  screenshotUrl?: string | null;
  status: SubscriptionStatus;
  startDate?: string | null; // YYYY-MM-DD
  startAtMs?: number | null;
  expiryDate?: string | null; // YYYY-MM-DD
  expiryAtMs?: number | null;
  rejectionReason?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  dateKey: string;
  monthKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPremiumBadge {
  uid: string;
  plan: PlanTier;
  priorityInSearch: boolean;
  expiryAtMs?: number | null;
  updatedAt: string;
}

export interface FeaturedListingRequest {
  id: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  productCategory: ProductCategory;
  placement: FeaturedPlacement;
  durationDays: number;
  expectedPriceETB: number;
  amountPaidETB: number;
  paymentMethod: CoinPaymentMethod;
  receivingNumber: string;
  transactionId: string;
  paymentDateTime: string;
  screenshotPath: string;
  screenshotUrl?: string | null;
  status: FeaturedRequestStatus;
  rejectionReason?: string | null;
  featuredSlotId?: string | null;
  reviewedByUid?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  dateKey: string;
  monthKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeaturedListingSlot {
  id: string;
  requestId: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productCode?: string | null;
  productName: string;
  productCategory: ProductCategory;
  placement: FeaturedPlacement;
  durationDays: number;
  startDate: string;
  startAtMs: number;
  endDate: string;
  endAtMs: number;
  approvalStatus: 'APPROVED';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorBanner {
  id: string;
  sponsorName: string;
  imageUrl: string;
  storagePath?: string | null;
  linkUrl?: string | null;
  placement: BannerPlacement;
  labelText: 'Beeksisa';
  startDate: string;
  startAtMs: number;
  endDate: string;
  endAtMs: number;
  isActive: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface BannerRevenueRecord {
  id: string;
  bannerId: string;
  sponsorName: string;
  placement: BannerPlacement;
  feeETB: number;
  startDate: string;
  endDate: string;
  dateKey: string;
  monthKey: string;
  recordedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type AdminAuditCategory =
  | 'USER_APPROVAL'
  | 'VERIFICATION'
  | 'PRICE_APPROVAL'
  | 'ORDER_STATUS'
  | 'PAYMENT_ESCROW'
  | 'COMMISSION_RATE'
  | 'COIN_WALLET'
  | 'MODERATION'
  | 'MONETIZATION'
  | 'DATA_EXPORT'
  | 'SETTINGS';

export interface AdminAuditLog {
  id: string;
  category: AdminAuditCategory;
  action: string;
  targetCollection: string;
  targetId: string;
  targetLabel: string;
  summary: string;
  adminUid: string;
  adminEmail: string;
  adminName: string;
  beforeSummary?: string | null;
  afterSummary?: string | null;
  dateKey: string;
  createdAt: string;
}





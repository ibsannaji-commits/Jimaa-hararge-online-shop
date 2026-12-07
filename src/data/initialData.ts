import {
  Product,
  ChecklistItem,
  CommissionRatesConfig,
  RegistrationFeeSettings,
  P2PSettings,
  CoinSettings,
  MonetizationSettings,
} from '../types';

export const DEFAULT_REGISTRATION_SETTINGS: RegistrationFeeSettings = {
  id: 'registration',
  telebirrNumber: '0944 615 768',
  telebirrAccountName: 'Ibsa Naaji',
  fees: {
    supplier: 200,
    b2b_customer: 200,
    b2c_customer: 200,
    agent: 0,
    peer_seller: 200,
  },
};

export const DEFAULT_P2P_SETTINGS: P2PSettings = {
  id: 'p2p',
  commissionRatePercent: null,
};

export const DEFAULT_COIN_SETTINGS: CoinSettings = {
  id: 'coins',
  coinPriceETB: 10,
  charsPerCoin: 160,
  receivingNumber: '0944 615 768',
  receivingAccountName: 'Ibsa Naaji',
  allowedMethods: ['TELEBIRR', 'EBIRR'],
  maxMessageChars: 1600,
  sendCooldownSeconds: 3,
};

// Phase 11 Default Settings: Admin defines all PREMIUM & Featured prices (strictly null until set)
export const DEFAULT_MONETIZATION_SETTINGS: MonetizationSettings = {
  id: 'monetization',
  receivingNumber: '0944 615 768',
  receivingAccountName: 'Ibsa Naaji',
  freePlan: {
    nameEn: 'Free Core Plan',
    nameOm: 'Karoora Bilisaa (Free)',
    nameAm: 'ነፃ መሰረታዊ ዕቅድ (Free)',
    monthlyPriceETB: 0,
    yearlyPriceETB: 0,
    featuresEn: [
      'All existing Fresh & Basmati marketplace features',
      'Standard directory visibility & order management',
      'Live events & daily price board access',
    ],
    featuresOm: [
      'Tajaajila gabaa Jimaa & Basmati hunda bilisaan',
      'Mul’annaa daayirektarii idilee fi bulchiinsa ajajaa',
      'Tamsaasa kallattii fi gabatee gatii guyyaa',
    ],
    featuresAm: [
      'ሁሉም ነባር የገበያ እና የባስማቲ አገልግሎቶች በነፃ',
      'መደበኛ የዳይሬክተሪ ታይነት እና የትዕዛዝ አስተዳደር',
      'የቀጥታ ስርጭት እና የዕለት ዋጋ ሰሌዳ',
    ],
    priorityInSearch: false,
    salesAnalytics: false,
  },
  premiumPlan: {
    nameEn: 'Premium Partner Plan',
    nameOm: 'Karoora Premium',
    nameAm: 'ፕሪሚየም ዕቅድ (Premium)',
    monthlyPriceETB: null,
    yearlyPriceETB: null,
    featuresEn: [
      'Priority placement in Directory & Search results',
      'Sales & volume analytics dashboard in Portal',
      'Verified Premium Partner badge on directory listings',
    ],
    featuresOm: [
      'Dursa barbaacha fi Daayirektarii keessatti argamuu',
      'Xiinxala gurgurtaa fi baay’inaa (Sales Analytics)',
      'Mallattoo Premium daayirektarii irratti',
    ],
    featuresAm: [
      'በፍለጋ እና በዳይሬክተሪ ውስጥ ቅድሚያ መታየት',
      'የሽያጭ እና የትዕዛዝ ትንታኔ (Analytics)',
      'የፕሪሚየም አጋር መለያ በዳይሬክተሪ ላይ',
    ],
    priorityInSearch: true,
    salesAnalytics: true,
  },
  featuredPricing: [
    { placement: 'HOME_PAGE', durationDays: 7, priceETB: null },
    { placement: 'HOME_PAGE', durationDays: 30, priceETB: null },
    { placement: 'CATEGORY_TOP', durationDays: 7, priceETB: null },
    { placement: 'CATEGORY_TOP', durationDays: 30, priceETB: null },
  ],
};

export const BUSINESS_CONFIG = {
  shopName: 'Jimaa Hararge',
  taglineOm: 'Gabaa Dijitaalaa B2B & B2C — Finfinnee, Itoophiyaa',
  taglineAm: 'B2B እና B2C ዲጂታል ገበያ — አዲስ አበባ፣ ኢትዮጵያ',
  taglineEn: 'Zero-Inventory B2B & B2C Marketplace — Addis Ababa',
  ownerName: 'Ibsa Naaji',
  phone: '0944615768',
  whatsappRaw: '0944615768',
  whatsappInternational: '+251944615768',
  whatsappWaMe: '251706615768',
  whatsappOrderBusinessInternational: '+251706615768',
  whatsappOrderBusinessWaMe: '251706615768',
  email: 'jimaahararge98@gmail.com',
  serviceAreaOm: 'Finfinnee (Addis Ababa), Itoophiyaa',
  serviceAreaAm: 'አዲስ አበባ (ፊንፊኔ)፣ ኢትዮጵያ',
  serviceAreaEn: 'Addis Ababa, Ethiopia',
  subcities: [
    'Bole',
    'Yeka',
    'Kirkos',
    'Arada',
    'Lideta',
    'Nifas Silk-Lafto',
    'Gullele',
    'Kolfe Keranio',
    'Akaki Kality',
    'Lemi Kura',
    'CMC / Ayat',
    'Sarbet / Bisrate Gabriel',
    'Kazanchis / Bambis',
    'Piassa / 4 Kilo',
    'Gerji / Jackros',
    'Bole Medhanealem / Atlas'
  ]
};

export const DEFAULT_COMMISSION_RATES: CommissionRatesConfig = {
  supplierCommissionPercent: 8,
  b2bTransactionPercent: 3,
  agentReferralPercent: 2.5,
  defaultDeliveryFeeETB: 200
};

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'jh-001',
    code: 'JH-001',
    name: 'Shafaa Madhichoo',
    description: 'Jimaa filatamaa kutaa Harargee dhiyaa Madhichoo irraa qophaa’u. Cabbii fi baala qal’aa lallaafaa qaba.',
    origin: 'Harargee (Madhichoo)',
    image_url: '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-001-firii',
        product_id: 'jh-001',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-002',
    code: 'JH-002',
    name: 'Shafaa Booke',
    description: 'Gosa jimaa Booke Harargee beekamaa, foolii fi mi’aa adda taateen kan beekamu. Qulqullina olaanaa qaba.',
    origin: 'Harargee (Booke)',
    image_url: '/src/assets/images/khat_shafaa_booke_1793212060988.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-002-firii',
        product_id: 'jh-002',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-003',
    code: 'JH-003',
    name: 'Tacoree',
    description: 'Jimaa magariisa badhaadhaa, qunxurroo lallaafaa fi yeroo dheeraaf qabbanaahuu danda’u. Kiiloodhaan (kg) gurgurama.',
    origin: 'Harargee',
    image_url: '/assets/aistudio/1793998966054_cfa561e1.jpg',
    salesUnit: 'kg',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-003-kg',
        product_id: 'jh-003',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-004',
    code: 'JH-004',
    name: 'Galamsoo',
    description: 'Gosa jimaa Galamsoo Harargee dhihaa, lallaafina baalaa fi dhandhama addaatiin beekamaa kan ta’e.',
    origin: 'Harargee (Galamsoo)',
    image_url: '/src/assets/images/khat_galamsoo_1793212061178.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-004-firii',
        product_id: 'jh-004',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-005',
    code: 'JH-005',
    name: 'Liyyu',
    description: 'Jimaa filatamaa adda ta’e kan qulqullina guddaan qophaa’u. Baala qallaa fi dhandhama suuta deemu qaba.',
    origin: 'Harargee',
    image_url: '/assets/aistudio/f7f71e07d82ded56c375e768339eb271_2_c0ec3936.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-005-firii',
        product_id: 'jh-005',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-006',
    code: 'JH-006',
    name: 'Maxxagasha',
    description: 'Gosa jimaa qunxurroo bareedaa fi jabaataa qabu. Yeroo dheeraaf qulqullina isaa eeggatee tura.',
    origin: 'Harargee',
    image_url: '/assets/aistudio/799e910e2333182d6f4e30c2a8eab8e7_2_0b2cac53.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-006-firii',
        product_id: 'jh-006',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  },
  {
    id: 'jh-007',
    code: 'JH-007',
    name: 'Niqili',
    description: 'Gosa jimaa Niqili filatamaa Harargee, baala lallaafaa fi qulqullina olaanaa qabu. Firiidhaan (firii) gurgurama.',
    origin: 'Harargee',
    image_url: '/assets/aistudio/IMG_19558616-1f74-4d15-8ade-92f3638b1d20_50d98705.jpg',
    salesUnit: 'firii',
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 10,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-jh-007-firii',
        product_id: 'jh-007',
        unit: 'firii',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false
      }
    ]
  }
];

export const BASMATI_GRADES_CATALOG: Product[] = [
  {
    id: 'bas-001',
    code: 'BAS-001',
    name: 'Green No. 1',
    description: 'Jimaa goggogaa Basmati sadarkaa 1ffaa — baala magariisa qulqulluu aduudhaan goggoge, qulqullina olaanaan qophaa’e. Kiiloodhaan (kg) qofa gurgurama.',
    origin: 'Harargee',
    image_url: '/assets/basmati/basmati_green_no1_1796581792471.jpg',
    salesUnit: 'kg',
    category: 'basmati',
    gradeLabel: 'Green No. 1',
    minOrderKg: 1,
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-bas-001-kg',
        product_id: 'bas-001',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      },
    ],
  },
  {
    id: 'bas-002',
    code: 'BAS-002',
    name: 'Dheebottu',
    description: 'Jimaa goggogaa Basmati Dheebottu — baala fi damee xixiqqoo qulqullinaan goggogfaman. Kiiloodhaan (kg) qofa gurgurama.',
    origin: 'Harargee',
    image_url: '/assets/basmati/basmati_dheebottu_1796581792700.jpg',
    salesUnit: 'kg',
    category: 'basmati',
    gradeLabel: 'Dheebottu',
    minOrderKg: 1,
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-bas-002-kg',
        product_id: 'bas-002',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      },
    ],
  },
  {
    id: 'bas-003',
    code: 'BAS-003',
    name: 'Lammaffaa',
    description: 'Jimaa goggogaa Basmati Lammaffaa — baala goggogaa filatamaa sadarkaa lammaffaa, walqixxummaan fo’ame. Kiiloodhaan (kg) qofa gurgurama.',
    origin: 'Harargee',
    image_url: '/assets/basmati/basmati_lammaffaa_1796581793578.jpg',
    salesUnit: 'kg',
    category: 'basmati',
    gradeLabel: 'Lammaffaa',
    minOrderKg: 1,
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-bas-003-kg',
        product_id: 'bas-003',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      },
    ],
  },
  {
    id: 'bas-004',
    code: 'BAS-004',
    name: 'Harari Gurguddoo',
    description: 'Jimaa goggogaa Harari Gurguddoo — baala gurguddoo bal’aa naannoo Harar fi Harargeetti goggogfaman. Kiiloodhaan (kg) qofa gurgurama.',
    origin: 'Harar / Harargee',
    image_url: '/assets/basmati/basmati_harari_gurguddoo_1796581793775.jpg',
    salesUnit: 'kg',
    category: 'basmati',
    gradeLabel: 'Harari Gurguddoo',
    minOrderKg: 1,
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-bas-004-kg',
        product_id: 'bas-004',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      },
    ],
  },
  {
    id: 'bas-005',
    code: 'BAS-005',
    name: 'Harari Xixiqqoo',
    description: 'Jimaa goggogaa Harari Xixiqqoo — baala xixiqqoo fi qunxurroo goggogaa Harar qulqullinaan qophaa’e. Kiiloodhaan (kg) qofa gurgurama.',
    origin: 'Harar / Harargee',
    image_url: '/assets/basmati/basmati_harari_xixiqqoo_1796581793970.jpg',
    salesUnit: 'kg',
    category: 'basmati',
    gradeLabel: 'Harari Xixiqqoo',
    minOrderKg: 1,
    is_available: true,
    approvedRetailPrice: null,
    approvedWholesalePrice: null,
    wholesaleMinQty: 5,
    approvedOfferId: null,
    approvedSupplierId: null,
    approvedSupplierName: null,
    legacyBundlePrice: null,
    legacyKgPrice: null,
    product_variants: [
      {
        id: 'var-bas-005-kg',
        product_id: 'bas-005',
        unit: 'kg',
        price: null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      },
    ],
  },
];

export const INITIAL_CHECKLIST: ChecklistItem[] = [
  {
    id: 'chk-1',
    labelOm: 'Gosa jimaa 7 database keessatti galmeessuu',
    labelEn: 'Register all 7 khat varieties in database',
    descriptionOm: 'Shafaa Madhichoo, Shafaa Booke, Maxxagasha, Liyyu, Niqili, Galamsoo (firii) fi Tacoree (kg) galmaa’aniiru.',
    descriptionEn: 'Shafaa Madhichoo, Shafaa Booke, Maxxagasha, Liyyu, Niqili, Galamsoo (firii) and Tacoree (kg) seeded.',
    completed: true
  },
  {
    id: 'chk-2',
    labelOm: 'Suuraa dhugaa gosa jimaa hundaaf olkaa\'uu',
    labelEn: 'Upload authentic photos for all varieties',
    descriptionOm: 'Suuraaleen qulqullina olaanaa qaban gosa jimaa hundaaf qophaa’aniiru.',
    descriptionEn: 'High-fidelity authentic product images are attached for all 7 varieties.',
    completed: true
  },
  {
    id: 'chk-3',
    labelOm: 'Gatii supplier dhiyeessuu fi Admin mirkaneessuu',
    labelEn: 'Supplier price submissions & Admin approval',
    descriptionOm: 'Gatiin ofumaan hin maxxanfamu; Supplier gatii erga dhiyeessee booda Admin’n mirkaneessa.',
    descriptionEn: 'Suppliers submit prices; Super Admin approves prices before publication on Wholesale/Retail markets.',
    completed: false
  },
  {
    id: 'chk-4',
    labelOm: 'Suppliers, Agents fi Maamiltoota B2B galmeessuu',
    labelEn: 'Onboard verified Suppliers, Agents & B2B Buyers',
    descriptionOm: 'Galmee fi mirkaneessuu dhiyeessitootaa fi bakka bu\'oota gabaa.',
    descriptionEn: 'Register and approve zero-inventory suppliers, referral agents, and wholesale buyers.',
    completed: false
  },
  {
    id: 'chk-5',
    labelOm: 'Lakkoofsa WhatsApp daldalaa qindeessuu',
    labelEn: 'Configure verified WhatsApp business number',
    descriptionOm: 'Lakkoofsi +251944615768 (Ibsa Naaji) qindaa’ee jira.',
    descriptionEn: 'WhatsApp business phone +251944615768 configured for direct chat orders.',
    completed: true
  },
  {
    id: 'chk-6',
    labelOm: 'Delivery fee Finfinnee keessatti ajaja tokkoon tokkoof murteessuu',
    labelEn: 'Confirm delivery fee per order in Addis Ababa',
    descriptionOm: 'Kaffaltii geejjibaa bakka maamilli jiru irratti hundaa’uun Admin’n mirkaneessa.',
    descriptionEn: 'Delivery coordination fee and courier assignment per Addis Ababa sub-city.',
    completed: true
  },
  {
    id: 'chk-7',
    labelOm: 'Ajaja B2B & B2C fi sirna komishinii ijaaruu',
    labelEn: 'Verify B2B/B2C order routing & commission ledger',
    descriptionOm: 'Ajajni maamilaa gara supplier mirkanaa\'eetti qajeelchamuun komishiniin galmaa\'a.',
    descriptionEn: 'Orders route to suppliers while recording platform, B2B, and agent referral commissions.',
    completed: true
  },
  {
    id: 'chk-8',
    labelOm: 'Admin login, RBAC fi nageenya kaffaltii qorachuu',
    labelEn: 'Verify RBAC security rules, Payments & Financial Reports',
    descriptionOm: 'Firebase Auth + Firestore RBAC rules fi gabaasa maallaqaa mirkaneessuu.',
    descriptionEn: 'Firebase Auth, Firestore RBAC rules, payment verification, and financial reporting active.',
    completed: true
  }
];

export const SUPABASE_SQL_SCRIPT = `-- =========================================================
-- Jimaa Hararge — Reference SQL Schema (Legacy / Dual Backup)
-- =========================================================
-- Note: Live multi-role persistence & RBAC run on Firebase Firestore.
alter table if exists public.products
  alter column unit drop not null,
  alter column price drop not null;

alter table if exists public.products
  drop constraint if exists products_unit_check;

alter table if exists public.products
  add constraint products_unit_check
  check (unit is null or unit in ('firii', 'kg', 'bundle'));
`;

export const AVAILABLE_PRODUCT_IMAGES = [
  {
    url: '/assets/aistudio/1793998966054_cfa561e1.jpg',
    label: 'Tacoree (Authentic Kg)'
  },
  {
    url: '/assets/aistudio/f7f71e07d82ded56c375e768339eb271_2_c0ec3936.jpg',
    label: 'Liyyu (Tender Red Shoots)'
  },
  {
    url: '/assets/aistudio/799e910e2333182d6f4e30c2a8eab8e7_2_0b2cac53.jpg',
    label: 'Maxxagasha (Tall Bundle)'
  },
  {
    url: '/assets/aistudio/IMG_19558616-1f74-4d15-8ade-92f3638b1d20_50d98705.jpg',
    label: 'Niqili (Hararghe Variety)'
  },
  {
    url: '/assets/aistudio/IMG_d9eeee0b-0156-4519-81c1-6f6d861e46e8_7dc172ec.jpg',
    label: 'Hararghe Fresh Bundle 1'
  },
  {
    url: '/assets/aistudio/IMG_e2e82f25-fedd-41a7-b904-720aacbcd0a6_ee9a37b9.jpg',
    label: 'Hararghe Fresh Bundle 2'
  },
  {
    url: '/assets/aistudio/IMG_55f95327-6a0c-4abf-a8bc-cd40eb37caf5_307efb58.jpg',
    label: 'Hararghe Fresh Bundle 3'
  },
  {
    url: '/assets/aistudio/IMG_9f6e4d96-e988-4808-b08b-982f6a2f1b61_e338df0f.jpg',
    label: 'Hararghe Fresh Bundle 4'
  },
  {
    url: '/assets/aistudio/IMG_bf1800ff-3212-46a5-8199-640c46d10ffa_35f9beb0.jpg',
    label: 'Hararghe Fresh Bundle 5'
  },
  {
    url: '/assets/aistudio/IMG_300e771d-6dcd-4018-891d-6b0e017a94d4_375d555b.jpg',
    label: 'Hararghe Fresh Bundle 6'
  },
  {
    url: '/assets/aistudio/IMG_15db520d-52b9-4936-b386-32de0c51496a_741da85f.jpg',
    label: 'Hararghe Fresh Bundle 7'
  },
  {
    url: '/assets/aistudio/IMG_c1a68ab6-6d84-41d1-bb69-d8aedf5dd805_3bfd315e.jpg',
    label: 'Hararghe Fresh Bundle 8'
  },
  {
    url: '/assets/aistudio/images__1__ecc7b205.jpeg',
    label: 'Hararghe Fresh Leaves'
  },
  {
    url: '/assets/aistudio/Fresh-Somali-Khat-300x300_5734e4e4.png',
    label: 'Fresh Khat Shoots'
  },
  {
    url: '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg',
    label: 'Shafaa Madhichoo'
  },
  {
    url: '/src/assets/images/khat_shafaa_booke_1793212060988.jpg',
    label: 'Shafaa Booke'
  },
  {
    url: '/src/assets/images/khat_tacoree_1793212061095.jpg',
    label: 'Tacoree Studio'
  },
  {
    url: '/src/assets/images/khat_galamsoo_1793212061178.jpg',
    label: 'Galamsoo'
  },
  {
    url: '/src/assets/images/hero_hararghe_khat_1793212059551.jpg',
    label: 'Hararghe Banana Leaf Wrap'
  },
  {
    url: '/assets/basmati/basmati_green_no1_1796581792471.jpg',
    label: 'Basmati — Green No. 1'
  },
  {
    url: '/assets/basmati/basmati_dheebottu_1796581792700.jpg',
    label: 'Basmati — Dheebottu'
  },
  {
    url: '/assets/basmati/basmati_lammaffaa_1796581793578.jpg',
    label: 'Basmati — Lammaffaa'
  },
  {
    url: '/assets/basmati/basmati_harari_gurguddoo_1796581793775.jpg',
    label: 'Basmati — Harari Gurguddoo'
  },
  {
    url: '/assets/basmati/basmati_harari_xixiqqoo_1796581793970.jpg',
    label: 'Basmati — Harari Xixiqqoo'
  }
];

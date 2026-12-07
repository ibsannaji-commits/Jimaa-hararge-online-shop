import { Product, ProductVariant, OrderInquiry, ChecklistItem, SalesUnit } from '../types';
import { INITIAL_PRODUCTS, BASMATI_GRADES_CATALOG, INITIAL_CHECKLIST } from '../data/initialData';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const PRODUCTS_STORAGE_KEY = 'jimaa_hararge_products_v1';
const ORDERS_STORAGE_KEY = 'jimaa_hararge_orders_v1';
const CHECKLIST_STORAGE_KEY = 'jimaa_hararge_checklist_v1';

const FIRII_IDS = new Set(['jh-001', 'jh-002', 'jh-004', 'jh-005', 'jh-006', 'jh-007']);

/**
 * Non-destructively upgrades legacy localStorage product records:
 * - Preserves existing user-edited fields, prices, and stock
 * - Adds JH-007 (Niqili) if missing
 * - Assigns salesUnit ('firii' for 6 varieties, 'kg' for Tacoree) while preserving legacy prices
 */
function migrateProductsNonDestructively(parsed: Product[]): { products: Product[]; changed: boolean } {
  let changed = false;

  const upgraded = parsed.map((p) => {
    let next = { ...p };
    const isBasmati = p.category === 'basmati' || p.id.startsWith('bas-');
    const expectedUnit: SalesUnit = isBasmati
      ? 'kg'
      : p.id === 'jh-003' || p.code === 'JH-003'
      ? 'kg'
      : 'firii';

    if (isBasmati) {
      if (next.category !== 'basmati') {
        next.category = 'basmati';
        changed = true;
      }
      if (next.salesUnit !== 'kg') {
        next.salesUnit = 'kg';
        changed = true;
      }
      if (!next.minOrderKg || next.minOrderKg < 1) {
        next.minOrderKg = 1;
        changed = true;
      }
    } else if (next.salesUnit !== expectedUnit && (FIRII_IDS.has(p.id) || p.id === 'jh-003')) {
      next.salesUnit = expectedUnit;
      changed = true;
    } else if (!next.salesUnit) {
      next.salesUnit = expectedUnit;
      changed = true;
    }

    if (!isBasmati && !next.category) {
      next.category = 'fresh';
      changed = true;
    }

    // Preserve any legacy prices without discarding them
    const legacyBundle = p.product_variants?.find((v) => v.unit === 'bundle')?.price ?? null;
    const legacyKg = p.product_variants?.find((v) => v.unit === 'kg')?.price ?? null;

    if (next.legacyBundlePrice === undefined && legacyBundle !== null) {
      next.legacyBundlePrice = legacyBundle;
      changed = true;
    }
    if (next.legacyKgPrice === undefined && legacyKg !== null) {
      next.legacyKgPrice = legacyKg;
      changed = true;
    }

    if (next.approvedRetailPrice === undefined) {
      next.approvedRetailPrice = null;
      changed = true;
    }
    if (next.approvedWholesalePrice === undefined) {
      next.approvedWholesalePrice = null;
      changed = true;
    }
    if (next.wholesaleMinQty === undefined) {
      next.wholesaleMinQty = next.salesUnit === 'kg' ? 5 : 10;
      changed = true;
    }

    // Ensure authentic Tacoree image if still on older placeholder
    if (p.id === 'jh-003' && (!p.image_url || p.image_url.includes('khat_tacoree_1793212061095'))) {
      next.image_url = '/assets/aistudio/1793998966054_cfa561e1.jpg';
      changed = true;
    }
    if (p.id === 'jh-005' && (!p.image_url || p.image_url.includes('hero_hararghe_khat'))) {
      next.image_url = '/assets/aistudio/f7f71e07d82ded56c375e768339eb271_2_c0ec3936.jpg';
      changed = true;
    }
    if (p.id === 'jh-006' && (!p.image_url || p.image_url.includes('khat_shafaa_madhichoo'))) {
      next.image_url = '/assets/aistudio/799e910e2333182d6f4e30c2a8eab8e7_2_0b2cac53.jpg';
      changed = true;
    }

    // Ensure a variant matching salesUnit exists while keeping existing variants intact
    const hasActiveSalesVariant = next.product_variants?.some((v) => v.unit === next.salesUnit);
    if (!hasActiveSalesVariant) {
      const existingVariants = next.product_variants ? [...next.product_variants] : [];
      existingVariants.unshift({
        id: `var-${next.id}-${next.salesUnit}`,
        product_id: next.id,
        unit: next.salesUnit,
        price: next.approvedRetailPrice ?? null,
        stock_quantity: 0,
        min_order_quantity: 1,
        is_available: false,
      });
      next.product_variants = existingVariants;
      changed = true;
    }

    return next;
  });

  // Add Niqili (JH-007) if not yet present
  const hasNiqili = upgraded.some(
    (p) => p.id === 'jh-007' || p.code === 'JH-007' || p.name.toLowerCase() === 'niqili'
  );
  if (!hasNiqili) {
    const niqiliSeed = INITIAL_PRODUCTS.find((p) => p.id === 'jh-007');
    if (niqiliSeed) {
      upgraded.push(niqiliSeed);
      changed = true;
    }
  }

  // Non-destructively append any missing Basmati grades (bas-001..bas-005)
  for (const basSeed of BASMATI_GRADES_CATALOG) {
    if (!upgraded.some((p) => p.id === basSeed.id)) {
      upgraded.push(basSeed);
      changed = true;
    }
  }

  return { products: upgraded, changed };
}

export async function fetchProducts(): Promise<Product[]> {
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('products')
        .select(`
          id, name, description, origin, image_url, is_available,
          product_variants (
            id, product_id, unit, price, stock_quantity, min_order_quantity, is_available
          )
        `)
        .order('name');

      if (!error && data && data.length > 0) {
        return migrateProductsNonDestructively(data as Product[]).products;
      }
    } catch (e) {
      console.warn('Could not fetch from Supabase, falling back to local storage', e);
    }
  }

  const stored = localStorage.getItem(PRODUCTS_STORAGE_KEY);
  const fullDefault = [
    ...INITIAL_PRODUCTS.map((p) => ({ ...p, category: 'fresh' as const })),
    ...BASMATI_GRADES_CATALOG,
  ];
  if (!stored) {
    localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(fullDefault));
    return fullDefault;
  }

  try {
    const parsed: Product[] = JSON.parse(stored);
    const { products: synced, changed } = migrateProductsNonDestructively(parsed);
    if (changed) {
      localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(synced));
    }
    return synced;
  } catch {
    return fullDefault;
  }
}

export async function saveProductRecord(
  productData: {
    id?: string;
    code?: string;
    name: string;
    description: string | null;
    origin: string;
    image_url?: string;
    salesUnit?: SalesUnit;
    is_available: boolean;
    approvedRetailPrice?: number | null;
    approvedWholesalePrice?: number | null;
    wholesaleMinQty?: number;
  },
  variantsData: {
    unit: 'firii' | 'kg' | 'bundle';
    price: number | null;
    stock_quantity: number;
    is_available: boolean;
  }[]
): Promise<Product> {
  const currentProducts = await fetchProducts();
  const existingIndex = productData.id
    ? currentProducts.findIndex((p) => p.id === productData.id)
    : -1;

  const existing = existingIndex >= 0 ? currentProducts[existingIndex] : undefined;
  const productId = productData.id || `jh-${Date.now()}`;
  const code = productData.code || existing?.code || `JH-00${currentProducts.length + 1}`;
  const salesUnit: SalesUnit =
    productData.salesUnit || existing?.salesUnit || (code === 'JH-003' ? 'kg' : 'firii');

  const defaultImage =
    existing?.image_url || '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg';

  const processedVariants: ProductVariant[] = variantsData.map((v) => ({
    id: `var-${productId}-${v.unit}`,
    product_id: productId,
    unit: v.unit,
    price: v.price,
    stock_quantity: v.stock_quantity,
    min_order_quantity: 1,
    is_available: v.is_available,
  }));

  const primaryVariantPrice =
    variantsData.find((v) => v.unit === salesUnit)?.price ??
    productData.approvedRetailPrice ??
    existing?.approvedRetailPrice ??
    null;

  const updatedProduct: Product = {
    ...(existing || {}),
    id: productId,
    code,
    name: productData.name.trim(),
    description: productData.description?.trim() || null,
    origin: productData.origin || 'Harargee',
    image_url: productData.image_url || defaultImage,
    salesUnit,
    is_available: productData.is_available,
    approvedRetailPrice:
      productData.approvedRetailPrice !== undefined
        ? productData.approvedRetailPrice
        : primaryVariantPrice,
    approvedWholesalePrice:
      productData.approvedWholesalePrice !== undefined
        ? productData.approvedWholesalePrice
        : existing?.approvedWholesalePrice ?? null,
    wholesaleMinQty: productData.wholesaleMinQty ?? existing?.wholesaleMinQty ?? (salesUnit === 'kg' ? 5 : 10),
    product_variants: processedVariants,
  };

  let updatedList: Product[];
  if (existingIndex >= 0) {
    updatedList = [...currentProducts];
    updatedList[existingIndex] = updatedProduct;
  } else {
    updatedList = [...currentProducts, updatedProduct];
  }

  localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(updatedList));

  if (isSupabaseConfigured) {
    try {
      await supabase.from('products').upsert({
        id: updatedProduct.id,
        name: updatedProduct.name,
        description: updatedProduct.description,
        origin: updatedProduct.origin,
        is_available: updatedProduct.is_available,
      });
    } catch (e) {
      console.error('Supabase sync error:', e);
    }
  }

  return updatedProduct;
}

export function resetProductsToInitial(): Product[] {
  const combined = [
    ...INITIAL_PRODUCTS.map((p) => ({ ...p, category: 'fresh' as const })),
    ...BASMATI_GRADES_CATALOG,
  ];
  localStorage.setItem(PRODUCTS_STORAGE_KEY, JSON.stringify(combined));
  return combined;
}

// Legacy Order Inquiry management preserved intact
export function getStoredInquiries(): OrderInquiry[] {
  const data = localStorage.getItem(ORDERS_STORAGE_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

export function saveOrderInquiry(
  inquiry: Omit<OrderInquiry, 'id' | 'createdAt' | 'status'>
): OrderInquiry {
  const list = getStoredInquiries();
  const newOrder: OrderInquiry = {
    ...inquiry,
    id: `ORD-${Date.now().toString().slice(-6)}`,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  const updated = [newOrder, ...list];
  localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updated));
  return newOrder;
}

export function updateOrderStatus(
  orderId: string,
  status: OrderInquiry['status'],
  deliveryFee?: number
): OrderInquiry[] {
  const list = getStoredInquiries();
  const updated = list.map((o) => {
    if (o.id === orderId) {
      return {
        ...o,
        status,
        deliveryFee: deliveryFee !== undefined ? deliveryFee : o.deliveryFee,
      };
    }
    return o;
  });
  localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

// Checklist management preserved intact
export function getChecklistItems(): ChecklistItem[] {
  const data = localStorage.getItem(CHECKLIST_STORAGE_KEY);
  if (!data) {
    localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(INITIAL_CHECKLIST));
    return INITIAL_CHECKLIST;
  }
  try {
    const parsed: ChecklistItem[] = JSON.parse(data);
    return INITIAL_CHECKLIST.map((initial) => {
      const existing = parsed.find((p) => p.id === initial.id);
      return existing ? { ...initial, completed: existing.completed } : initial;
    });
  } catch {
    return INITIAL_CHECKLIST;
  }
}

export function toggleChecklistItem(id: string): ChecklistItem[] {
  const list = getChecklistItems();
  const updated = list.map((item) =>
    item.id === id ? { ...item, completed: !item.completed } : item
  );
  localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

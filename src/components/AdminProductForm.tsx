import React, { useState } from 'react';
import { LanguageCode, Product, SalesUnit } from '../types';
import { adminSaveProduct } from '../services/marketplaceService';
import { translations } from '../utils/translations';
import { AVAILABLE_PRODUCT_IMAGES } from '../data/initialData';
import { compressProductImage } from '../utils/imageCompressor';
import { Check, AlertCircle, X, Image as ImageIcon, Upload } from 'lucide-react';

interface AdminProductFormProps {
  product?: Product;
  onSaved?: () => void;
  onCancel?: () => void;
  lang?: LanguageCode;
}

/**
 * Custom hook that compresses uploaded product images client-side
 * before saving to Firestore/localStorage to improve page load speed.
 */
function useProductImageCompression() {
  const [compressing, setCompressing] = useState(false);
  const [compressionNote, setCompressionNote] = useState<string | null>(null);

  const compressFile = async (file: File): Promise<string> => {
    setCompressing(true);
    setCompressionNote(null);
    try {
      const originalKb = Math.round(file.size / 1024);
      const dataUrl = await compressProductImage(file, 720, 0.72);
      const compressedKb = Math.round((dataUrl.length * 0.75) / 1024);
      setCompressionNote(`Compressed ${originalKb} KB → ${compressedKb} KB`);
      return dataUrl;
    } finally {
      setCompressing(false);
    }
  };

  return { compressing, compressionNote, compressFile };
}

export function AdminProductForm({
  product,
  onSaved,
  onCancel,
  lang = 'om',
}: AdminProductFormProps) {
  const t = translations[lang];
  const { compressing, compressionNote, compressFile } = useProductImageCompression();

  const [code, setCode] = useState(product?.code ?? '');
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [origin, setOrigin] = useState(product?.origin ?? 'Harargee');
  const [salesUnit, setSalesUnit] = useState<SalesUnit>(product?.salesUnit ?? 'firii');
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? '');

  const [retailPrice, setRetailPrice] = useState(
    product?.approvedRetailPrice !== null && product?.approvedRetailPrice !== undefined
      ? String(product.approvedRetailPrice)
      : ''
  );
  const [wholesalePrice, setWholesalePrice] = useState(
    product?.approvedWholesalePrice !== null && product?.approvedWholesalePrice !== undefined
      ? String(product.approvedWholesalePrice)
      : ''
  );
  const [wholesaleMinQty, setWholesaleMinQty] = useState(
    String(product?.wholesaleMinQty ?? (product?.salesUnit === 'kg' ? 5 : 10))
  );

  const [active, setActive] = useState(product?.is_available ?? true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessage(null);
    try {
      const compressed = await compressFile(file);
      setImageUrl(compressed);
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Image compression failed.',
      });
    }
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);

    try {
      if (!name.trim()) {
        throw new Error(lang === 'om' ? 'Maqaa product guuti.' : 'Please enter variety name.');
      }

      const parsedRetail = retailPrice.trim() !== '' ? Number(retailPrice) : null;
      const parsedWholesale = wholesalePrice.trim() !== '' ? Number(wholesalePrice) : null;
      const parsedMinQty = Math.max(1, Number(wholesaleMinQty) || 1);

      if (parsedRetail !== null && (Number.isNaN(parsedRetail) || parsedRetail < 0)) {
        throw new Error('Invalid retail price.');
      }
      if (parsedWholesale !== null && (Number.isNaN(parsedWholesale) || parsedWholesale < 0)) {
        throw new Error('Invalid wholesale price.');
      }

      const productId = product?.id || `jh-${Date.now()}`;
      const productCode = code.trim() || product?.code || `JH-${String(Date.now()).slice(-3)}`;

      const updated: Product = {
        ...(product || {}),
        id: productId,
        code: productCode,
        name: name.trim(),
        description: description.trim() || null,
        origin: origin.trim() || 'Harargee',
        image_url:
          imageUrl.trim() || '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg',
        salesUnit,
        is_available: active,
        approvedRetailPrice: parsedRetail,
        approvedWholesalePrice: parsedWholesale,
        wholesaleMinQty: parsedMinQty,
        approvedOfferId: parsedRetail !== null || parsedWholesale !== null ? (product?.approvedOfferId ?? null) : null,
        approvedSupplierId: product?.approvedSupplierId ?? null,
        approvedSupplierName: product?.approvedSupplierName ?? null,
        legacyBundlePrice: product?.legacyBundlePrice ?? null,
        legacyKgPrice: product?.legacyKgPrice ?? null,
        product_variants: [
          {
            id: `var-${productId}-${salesUnit}`,
            product_id: productId,
            unit: salesUnit,
            price: parsedRetail,
            stock_quantity: parsedRetail !== null ? 100 : 0,
            min_order_quantity: 1,
            is_available: active && parsedRetail !== null,
          },
        ],
      };

      await adminSaveProduct(updated);

      setMessage({
        type: 'success',
        text: 'Product saved to catalog & Firestore.',
      });

      if (onSaved) {
        setTimeout(() => {
          onSaved();
        }, 500);
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save product.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#ded7ca] p-6 sm:p-8 shadow-sm">
      <div className="flex items-center justify-between pb-4 border-b border-[#eee8db] mb-6">
        <div>
          <h2 className="text-xl font-bold text-[#143521] font-display">
            {product ? t.editProduct : t.addNewProduct}
          </h2>
          <p className="text-xs text-[#637267] mt-0.5">
            6 varieties sell by <strong>firii</strong> · Tacoree sells by <strong>kg</strong>. Leave prices blank for “{t.priceNotSet}”.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-[#738276] hover:text-[#143521] rounded-lg hover:bg-[#f4efe6]"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 mb-6 ${
            message.type === 'success'
              ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
              : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
          }`}
        >
          {message.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1.5">
              {t.productName} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Niqili"
              className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1.5">
              {t.originLabel}
            </label>
            <input
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Harargee"
              className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#143521] mb-1.5">
              {t.selectUnit} *
            </label>
            <select
              value={salesUnit}
              onChange={(e) => setSalesUnit(e.target.value as SalesUnit)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
            >
              <option value="firii">Firii (Piece / Bundle)</option>
              <option value="kg">Kilogram (kg — Tacoree)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#143521] mb-1.5">
            {t.descriptionLabel}
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#d6cec0] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143521]"
          />
        </div>

        {/* Image Upload (with Client-Side Compression) + Gallery Selector */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#143521] flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#256338]" />
              <span>Product Photo (Compressed Upload or Gallery)</span>
            </label>

            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#e8e2d5] border border-[#d6cec0] rounded-lg transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{compressing ? 'Compressing...' : 'Upload & Compress Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
                disabled={compressing}
              />
            </label>
          </div>

          {compressionNote && (
            <p className="text-[11px] font-semibold text-[#1e582e] bg-[#ecf7ed] px-3 py-1.5 rounded-lg inline-block">
              {compressionNote}
            </p>
          )}

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 gap-2">
            {AVAILABLE_PRODUCT_IMAGES.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setImageUrl(img.url)}
                className={`relative aspect-[4/3] rounded-xl overflow-hidden border-2 transition-all p-0.5 ${
                  imageUrl === img.url
                    ? 'border-[#143521] ring-2 ring-[#143521]/30'
                    : 'border-[#ded7ca] hover:border-[#86978a]'
                }`}
                title={img.label}
              >
                <img src={img.url} alt={img.label} className="w-full h-full object-cover rounded-lg" loading="lazy" />
                {imageUrl === img.url && (
                  <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#143521] text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </div>
                )}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="/assets/aistudio/... or compressed data URL"
            className="w-full px-3 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-[#526054]"
          />
        </div>

        {/* Approved Prices (Optional - normally set via Supplier Approval Queue) */}
        <div className="p-4 bg-[#f8f6f1] rounded-xl border border-[#e5dfd2]">
          <p className="text-xs font-bold text-[#143521] mb-3">
            Approved Published Rates ({salesUnit}) — Keep blank if awaiting supplier offers
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3b473e] mb-1">
                Approved B2C Retail Price (ETB/{salesUnit})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={retailPrice}
                onChange={(e) => setRetailPrice(e.target.value)}
                placeholder={t.pricePlaceholder}
                className="w-full px-3 py-2 text-sm bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3b473e] mb-1">
                Approved B2B Wholesale Price (ETB/{salesUnit})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(e.target.value)}
                placeholder={t.pricePlaceholder}
                className="w-full px-3 py-2 text-sm bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3b473e] mb-1">
                Min B2B Order Qty ({salesUnit})
              </label>
              <input
                type="number"
                min="1"
                value={wholesaleMinQty}
                onChange={(e) => setWholesaleMinQty(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs font-semibold text-[#143521]">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 text-[#143521] rounded border-[#cfc5b5]"
            />
            <span>{t.showOnWebsite}</span>
          </label>

          {!product && (
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Code (e.g. JH-008)"
              className="px-3 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
            />
          )}
        </div>
      </div>

      <div className="mt-8 pt-5 border-t border-[#eee8db] flex items-center justify-end gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2.5 text-xs font-semibold text-[#4e5c51] hover:text-[#143521] rounded-xl hover:bg-[#f4efe6]"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy || compressing}
          className="px-6 py-2.5 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl shadow-xs disabled:opacity-50"
        >
          {busy ? 'Saving...' : t.saveProductBtn}
        </button>
      </div>
    </form>
  );
}

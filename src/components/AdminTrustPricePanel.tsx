import React, { useState } from 'react';
import {
  ApprovedPriceHistoryEntry,
  DailyPriceBoardEntry,
  LanguageCode,
  Product,
} from '../types';
import { translations } from '../utils/translations';
import { getLocalDateStr } from '../utils/orderHelpers';
import {
  adminDeleteDailyPriceBoardEntry,
  adminSaveDailyPriceBoardEntry,
} from '../services/trustDirectoryService';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Edit2,
  Plus,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';

interface AdminTrustPricePanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminName: string;
  products: Product[];
  dailyBoard: DailyPriceBoardEntry[];
  priceHistory: ApprovedPriceHistoryEntry[];
  onRefresh: () => Promise<void>;
}

const MARKET_PRESETS = ['Merkato', 'Aweday', 'Booke', 'Chiro', 'Harar', 'Dire Dawa'];

export const AdminTrustPricePanel: React.FC<AdminTrustPricePanelProps> = ({
  lang,
  adminUid,
  adminName,
  products,
  dailyBoard,
  priceHistory,
  onRefresh,
}) => {
  const t = translations[lang];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [productId, setProductId] = useState(products[0]?.id || 'bas-001');
  const [marketName, setMarketName] = useState('Merkato');
  const [referencePrice, setReferencePrice] = useState('');
  const [priceDate, setPriceDate] = useState(getLocalDateStr());
  const [sourceNote, setSourceNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const selectedProduct = products.find((p) => p.id === productId) || products[0];

  const handleEdit = (entry: DailyPriceBoardEntry) => {
    setEditingId(entry.id);
    setProductId(entry.productId);
    setMarketName(entry.marketName);
    setReferencePrice(String(entry.referencePriceETB));
    setPriceDate(entry.priceDate);
    setSourceNote(entry.sourceNote || '');
  };

  const resetForm = () => {
    setEditingId(null);
    setReferencePrice('');
    setSourceNote('');
    setPriceDate(getLocalDateStr());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const numPrice = Number(referencePrice);
    if (!(numPrice > 0)) {
      setNotice({ type: 'error', text: 'Reference price (ETB) must be greater than 0.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await adminSaveDailyPriceBoardEntry({
        id: editingId || undefined,
        productId: selectedProduct.id,
        productCode: selectedProduct.code,
        productName: selectedProduct.name,
        category: selectedProduct.category === 'basmati' ? 'basmati' : 'fresh',
        salesUnit: selectedProduct.salesUnit,
        marketName,
        referencePriceETB: numPrice,
        priceDate,
        sourceNote,
        adminUid,
        adminName,
      });
      resetForm();
      await onRefresh();
      setNotice({
        type: 'success',
        text: `Saved ${t.dailyPriceBoardTitle} reference entry for ${selectedProduct.name} (${marketName}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save daily price entry.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this Daily Price Board entry?')) return;
    setBusy(true);
    setNotice(null);
    try {
      await adminDeleteDailyPriceBoardEntry(id);
      await onRefresh();
      setNotice({ type: 'success', text: 'Daily Price Board entry removed.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete entry.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {notice && (
        <div
          className={`p-3.5 rounded-xl flex items-center gap-2 ${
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

      {/* 1. Daily Price Board ("Gatii guyyaa") Entry Form */}
      <form
        onSubmit={handleSave}
        className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#c2953e]" />
              <span>
                {editingId ? `Edit ${t.dailyPriceBoardTitle}` : `Add ${t.dailyPriceBoardTitle} Entry`}
              </span>
            </h2>
            <p className="text-[#637267]">
              Set daily reference prices per Basmati grade or Fresh khat variety & market. Labeled “{t.dailyPriceBoardTitle}” publicly (never “live”).
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded-lg bg-[#f4f1ea] text-[#143521] font-bold"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Product / Basmati Grade *
            </label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.salesUnit})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Market *</label>
            <input
              type="text"
              list="market-presets"
              required
              value={marketName}
              onChange={(e) => setMarketName(e.target.value)}
              placeholder="e.g. Merkato, Aweday"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <datalist id="market-presets">
              {MARKET_PRESETS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Reference Price (ETB/{selectedProduct?.salesUnit || 'kg'}) *
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={referencePrice}
              onChange={(e) => setReferencePrice(e.target.value)}
              placeholder="e.g. 1800"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Date *</label>
            <input
              type="date"
              required
              value={priceDate}
              onChange={(e) => setPriceDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Source Note</label>
            <input
              type="text"
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
              placeholder="e.g. Aweday morning auction"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl flex items-center gap-1.5 min-h-[42px] disabled:opacity-50"
        >
          <Plus className="w-4 h-4 text-[#89e09d]" />
          <span>{editingId ? 'Update Gatii guyyaa Entry' : 'Publish Gatii guyyaa Entry'}</span>
        </button>
      </form>

      {/* 2. Published Daily Price Board Table */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#143521]">
          Published {t.dailyPriceBoardTitle} Entries ({dailyBoard.length})
        </h3>
        {dailyBoard.length === 0 ? (
          <p className="text-[#637267]">{t.noPriceRecordedLabel}</p>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
            <table className="w-full text-left">
              <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2 px-3">Variety / Grade</th>
                  <th className="py-2 px-3">Market</th>
                  <th className="py-2 px-3">Price</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Source Note</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {dailyBoard.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-3 font-bold text-[#143521]">
                      {d.productName} ({d.salesUnit})
                    </td>
                    <td className="py-2 px-3 text-[#256338] font-semibold">{d.marketName}</td>
                    <td className="py-2 px-3 font-mono-numbers font-bold">
                      {d.referencePriceETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2 px-3 font-mono-numbers">{d.priceDate}</td>
                    <td className="py-2 px-3 text-[#637267]">{d.sourceNote || '—'}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => handleEdit(d)}
                        className="p-1.5 text-[#143521] hover:bg-[#f4f1ea] rounded-lg inline-flex"
                        aria-label="Edit entry"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(d.id)}
                        className="p-1.5 text-[#991b1b] hover:bg-[#fee2e2] rounded-lg inline-flex"
                        aria-label="Delete entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Last 30 Days Approved Supplier Price History */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#256338]" />
          <h3 className="text-sm font-bold text-[#143521]">
            30-Day Approved Supplier Price Log ({priceHistory.length})
          </h3>
        </div>
        {priceHistory.length === 0 ? (
          <p className="text-[#637267]">{t.noPriceRecordedLabel}</p>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl max-h-64 overflow-y-auto">
            <table className="w-full text-left">
              <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Product / Grade</th>
                  <th className="py-2 px-3">B2C Price</th>
                  <th className="py-2 px-3">B2B Price</th>
                  <th className="py-2 px-3">Supplier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {[...priceHistory].reverse().map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 px-3 font-mono-numbers">{h.priceDate}</td>
                    <td className="py-2 px-3 font-bold text-[#143521]">
                      {h.productName} ({h.salesUnit})
                    </td>
                    <td className="py-2 px-3 font-mono-numbers">
                      {h.approvedRetailPrice !== null && h.approvedRetailPrice !== undefined
                        ? `${h.approvedRetailPrice.toLocaleString('en-ET')} ETB`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono-numbers">
                      {h.approvedWholesalePrice !== null && h.approvedWholesalePrice !== undefined
                        ? `${h.approvedWholesalePrice.toLocaleString('en-ET')} ETB`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-[#5d6a60]">{h.supplierName || 'Admin Direct'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Phase 9 Security & Verification Checklist */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-2.5">
        <div className="flex items-center gap-2 font-bold text-sm text-[#143521]">
          <ShieldCheck className="w-4 h-4 text-[#1e582e]" />
          <span>Phase 9 Security & Feature Verification Checklist</span>
        </div>
        <ul className="space-y-1.5 text-[#4a574d]">
          <li>• Firebase Phone Auth SMS OTP enabled with Google login fallback if SMS fails.</li>
          <li>• Optional ID photos stored exclusively under <code>/identity_docs/{'{uid}'}/...</code> — Storage & Firestore rules allow read ONLY by <code>SUPER_ADMIN</code>.</li>
          <li>• Suppliers & Peer Sellers must have <code>verificationStatus == &apos;VERIFIED&apos;</code> (“Mirkanaa&apos;e”) before listing products or submitting prices.</li>
          <li>• Public Seller Profiles & Marketplace pages show zero phone numbers, emails, TIN/license numbers, or ID photos.</li>
          <li>• Order customer phones remain locked until order confirmation; pre-order buyer/seller messaging routes exclusively through Coins Chat.</li>
        </ul>
      </div>
    </div>
  );
};

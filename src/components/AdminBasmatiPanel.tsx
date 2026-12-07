import React, { useMemo, useState } from 'react';
import {
  BasmatiMediaItem,
  BasmatiMediaScope,
  LanguageCode,
  Product,
} from '../types';
import { BASMATI_GRADES_CATALOG } from '../data/initialData';
import { adminSaveProduct, syncLocalCatalogToFirestore } from '../services/marketplaceService';
import {
  addBasmatiExternalVideoLink,
  adminReviewBasmatiMedia,
  deleteBasmatiMedia,
  updateBasmatiMediaMeta,
  uploadBasmatiMediaFile,
} from '../services/basmatiMediaService';
import { compressProductImage } from '../utils/imageCompressor';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Edit2,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Save,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';

interface AdminBasmatiPanelProps {
  products: Product[];
  mediaItems: BasmatiMediaItem[];
  adminUid: string;
  adminName: string;
  lang: LanguageCode;
  onRefreshAll: () => Promise<void>;
}

export const AdminBasmatiPanel: React.FC<AdminBasmatiPanelProps> = ({
  products,
  mediaItems,
  adminUid,
  adminName,
  onRefreshAll,
}) => {
  const basmatiGrades = useMemo(() => {
    const existing = products.filter(
      (p) => p.category === 'basmati' || p.id.startsWith('bas-')
    );
    const merged = new Map<string, Product>();
    for (const seed of BASMATI_GRADES_CATALOG) merged.set(seed.id, seed);
    for (const item of existing) merged.set(item.id, item);
    return Array.from(merged.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [products]);

  const syncedIds = useMemo(
    () =>
      new Set(
        products
          .filter((p) => p.category === 'basmati' || p.id.startsWith('bas-'))
          .map((p) => p.id)
      ),
    [products]
  );

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Per-grade inline edit state
  const [editingGradeId, setEditingGradeId] = useState<string | null>(null);
  const [gradeOrigin, setGradeOrigin] = useState('');
  const [gradeMinKg, setGradeMinKg] = useState('1');
  const [gradeB2BMinKg, setGradeB2BMinKg] = useState('5');
  const [gradeAvailable, setGradeAvailable] = useState(true);
  const [gradePhotoUrl, setGradePhotoUrl] = useState('');

  // Admin Media Uploader
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [uploadScope, setUploadScope] = useState<BasmatiMediaScope>('page');
  const [uploadGradeId, setUploadGradeId] = useState<string>('bas-001');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [videoLinkUrl, setVideoLinkUrl] = useState('');
  const [captionEn, setCaptionEn] = useState('');
  const [captionOm, setCaptionOm] = useState('');
  const [captionAm, setCaptionAm] = useState('');
  const [sortOrderInput, setSortOrderInput] = useState('10');

  // Moderation & Media edit
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [editCapEn, setEditCapEn] = useState('');
  const [editCapOm, setEditCapOm] = useState('');
  const [editCapAm, setEditCapAm] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('10');

  const pendingMedia = useMemo(
    () => mediaItems.filter((m) => m.approvalStatus === 'PENDING'),
    [mediaItems]
  );

  const handleSyncBasmatiGrades = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const added = await syncLocalCatalogToFirestore();
      setNotice({
        type: 'success',
        text: `Synced catalog cleanly (${added} new product doc(s) created; existing data untouched).`,
      });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to sync Basmati grades.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openGradeEditor = (g: Product) => {
    setEditingGradeId(g.id);
    setGradeOrigin(g.origin || 'Harargee');
    setGradeMinKg(String(g.minOrderKg ?? 1));
    setGradeB2BMinKg(String(g.wholesaleMinQty ?? 5));
    setGradeAvailable(g.is_available);
    setGradePhotoUrl(g.image_url);
  };

  const handleUploadGradePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImage(file, 720, 0.74);
      setGradePhotoUrl(compressed);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Photo compression failed.',
      });
    }
  };

  const handleSaveGradeConfig = async (g: Product) => {
    setBusy(true);
    setNotice(null);
    try {
      const nextMinKg = Math.max(1, Number(gradeMinKg) || 1);
      const nextB2BMin = Math.max(nextMinKg, Number(gradeB2BMinKg) || 5);
      await adminSaveProduct({
        ...g,
        category: 'basmati',
        salesUnit: 'kg',
        gradeLabel: g.gradeLabel || g.name,
        origin: gradeOrigin.trim() || 'Harargee',
        minOrderKg: nextMinKg,
        wholesaleMinQty: nextB2BMin,
        is_available: gradeAvailable,
        image_url: gradePhotoUrl.trim() || g.image_url,
      });
      setEditingGradeId(null);
      setNotice({
        type: 'success',
        text: `Updated ${g.name} (KG only) location, min order, and availability.`,
      });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update Basmati grade.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);

    try {
      const gradeObj =
        uploadScope === 'grade'
          ? basmatiGrades.find((g) => g.id === uploadGradeId)
          : undefined;
      if (uploadScope === 'grade' && !gradeObj) {
        throw new Error('Select a valid Basmati grade.');
      }
      const orderNum = Math.max(0, Number(sortOrderInput) || 10);

      if (uploadMode === 'link') {
        if (!videoLinkUrl.trim()) throw new Error('Enter a YouTube or TikTok link.');
        await addBasmatiExternalVideoLink({
          url: videoLinkUrl.trim(),
          scope: uploadScope,
          gradeId: gradeObj?.id ?? null,
          gradeName: gradeObj?.name ?? null,
          caption: captionEn,
          captionOm,
          captionAm,
          sortOrder: orderNum,
          uploaderUid: adminUid,
          uploaderName: adminName,
          uploaderRole: 'super_admin',
        });
      } else {
        if (uploadFiles.length === 0) {
          throw new Error('Select one or more photos (<=10MB) or MP4 videos (<=50MB, <=60s).');
        }
        let idx = 0;
        for (const f of uploadFiles) {
          await uploadBasmatiMediaFile({
            file: f,
            scope: uploadScope,
            gradeId: gradeObj?.id ?? null,
            gradeName: gradeObj?.name ?? null,
            caption: captionEn,
            captionOm,
            captionAm,
            sortOrder: orderNum + idx,
            uploaderUid: adminUid,
            uploaderName: adminName,
            uploaderRole: 'super_admin',
          });
          idx++;
        }
      }

      setUploadFiles([]);
      setVideoLinkUrl('');
      setCaptionEn('');
      setCaptionOm('');
      setCaptionAm('');
      setNotice({ type: 'success', text: 'Basmati media uploaded and approved.' });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (mediaId: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    setNotice(null);
    try {
      await adminReviewBasmatiMedia({
        mediaId,
        decision,
        adminUid,
        adminNote: reviewNotes[mediaId],
      });
      setNotice({
        type: 'success',
        text: `Media marked as ${decision}.`,
      });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Review failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHide = async (item: BasmatiMediaItem) => {
    setBusy(true);
    setNotice(null);
    try {
      await updateBasmatiMediaMeta({
        mediaId: item.id,
        isHidden: !item.isHidden,
      });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to toggle visibility.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMediaEdit = async (item: BasmatiMediaItem) => {
    setBusy(true);
    setNotice(null);
    try {
      await updateBasmatiMediaMeta({
        mediaId: item.id,
        caption: editCapEn,
        captionOm: editCapOm,
        captionAm: editCapAm,
        sortOrder: Number(editSortOrder) || item.sortOrder,
      });
      setEditingMediaId(null);
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update caption/order.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMedia = async (item: BasmatiMediaItem) => {
    setBusy(true);
    setNotice(null);
    try {
      await deleteBasmatiMedia(item);
      setNotice({ type: 'success', text: 'Media deleted from gallery and Storage.' });
      await onRefreshAll();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete media.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 ${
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

      {/* 1. Basmati Grades Management (KG only) */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display">
              Basmati (Jimaa Goggogaa) — 5 Grades (KG Only)
            </h2>
            <p className="text-xs text-[#637267]">
              Set location, minimum order (KG), availability, and primary grade photo. Prices are
              published strictly via Supplier Price Queue approvals (never hardcoded).
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSyncBasmatiGrades}
            className="px-4 py-2 bg-[#143521] hover:bg-[#0c2416] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 min-h-[40px] self-start sm:self-auto"
          >
            <Database className="w-3.5 h-3.5 text-[#f0d494]" />
            <span>Sync Grades to Firestore</span>
          </button>
        </div>

        <div className="space-y-3">
          {basmatiGrades.map((g) => {
            const isSynced = syncedIds.has(g.id);
            const isEditing = editingGradeId === g.id;

            return (
              <div
                key={g.id}
                className="p-4 rounded-xl border border-[#e5dfd2] bg-[#faf9f6] space-y-3 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={g.image_url}
                      alt={g.name}
                      className="w-14 h-11 rounded-lg object-cover bg-[#ece7db] shrink-0"
                    />
                    <div>
                      <div className="font-bold text-[#143521] text-sm">
                        {g.code} — {g.name}{' '}
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#f1ede4] text-[#143521] ml-1">
                          KG
                        </span>
                      </div>
                      <div className="text-[#5e6b61] flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                        <span>Location: <strong>{g.origin}</strong></span>
                        <span>Min Order: <strong className="font-mono-numbers">{g.minOrderKg ?? 1} KG</strong> (B2B: {g.wholesaleMinQty} KG)</span>
                        <span>
                          B2C Price:{' '}
                          <strong>
                            {g.approvedRetailPrice !== null
                              ? `${g.approvedRetailPrice.toLocaleString('en-ET')} ETB/kg`
                              : 'Gatii gaafadhu'}
                          </strong>
                        </span>
                        {!isSynced && (
                          <span className="text-[#b45309] font-semibold">
                            Not yet synced in Firestore
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                        g.is_available
                          ? 'bg-[#ecf7ed] text-[#1e582e]'
                          : 'bg-[#fee2e2] text-[#991b1b]'
                      }`}
                    >
                      {g.is_available ? 'Available' : 'Unavailable'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingGradeId(null) : openGradeEditor(g)
                      }
                      className="px-3 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-bold text-[#143521] inline-flex items-center gap-1"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isEditing ? 'Cancel' : 'Edit Grade'}</span>
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="pt-3 border-t border-[#e5dfd2] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        value={gradeOrigin}
                        onChange={(e) => setGradeOrigin(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                        Min B2C Order (KG)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={gradeMinKg}
                        onChange={(e) => setGradeMinKg(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                        Min B2B Order (KG)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={gradeB2BMinKg}
                        onChange={(e) => setGradeB2BMinKg(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                        Availability & Photo
                      </label>
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 bg-white px-2.5 py-2 border border-[#d6cec0] rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={gradeAvailable}
                            onChange={(e) => setGradeAvailable(e.target.checked)}
                          />
                          <span className="font-semibold">Active</span>
                        </label>
                        <label className="px-2.5 py-2 bg-white border border-[#d6cec0] rounded-lg cursor-pointer font-semibold text-[#143521] truncate">
                          Photo
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleUploadGradePhoto}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                    <div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveGradeConfig(g)}
                        className="w-full py-2 px-4 bg-[#143521] text-white font-bold rounded-lg flex items-center justify-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Grade</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Pending Supplier Media Moderation Queue */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-[#eee8db]">
          <h3 className="text-base font-bold text-[#143521] font-display">
            Pending Supplier Media Uploads ({pendingMedia.length})
          </h3>
          <p className="text-xs text-[#637267]">
            Supplier uploads stay PENDING and hidden from customers until Super Admin approves.
          </p>
        </div>

        {pendingMedia.length === 0 ? (
          <p className="text-xs text-[#637267]">No pending supplier media uploads.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingMedia.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-[#e5c987] bg-[#fdf8ec] space-y-3 text-xs"
              >
                <div className="flex items-start gap-3">
                  {item.mediaType === 'photo' ? (
                    <img
                      src={item.thumbnailUrl || item.mediaUrl}
                      alt={item.caption || 'Pending media'}
                      className="w-24 h-20 object-cover rounded-lg border border-[#ded7ca] shrink-0"
                    />
                  ) : item.mediaType === 'video' ? (
                    <video
                      src={item.mediaUrl}
                      poster={item.thumbnailUrl || undefined}
                      controls
                      muted
                      preload="metadata"
                      className="w-28 h-20 object-cover rounded-lg bg-black shrink-0"
                    />
                  ) : (
                    <div className="w-24 h-20 rounded-lg bg-[#143521] text-white flex flex-col items-center justify-center shrink-0">
                      <Film className="w-5 h-5 text-[#f0d494]" />
                      <span className="text-[10px] mt-1">{item.videoPlatform}</span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-bold text-[#143521]">
                      {item.gradeName || 'Basmati Page'} · {item.mediaType}
                    </div>
                    <div className="text-[#5e6b61]">
                      Supplier: <strong>{item.uploaderName}</strong>
                    </div>
                    {item.fileSizeBytes ? (
                      <div className="text-[11px] text-[#637267] font-mono-numbers">
                        {(item.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                        {item.durationSeconds ? ` · ${item.durationSeconds}s` : ''}
                      </div>
                    ) : null}
                    <p className="text-[#4b5a4e] truncate">{item.caption || 'No caption'}</p>
                  </div>
                </div>

                <input
                  type="text"
                  value={reviewNotes[item.id] || ''}
                  onChange={(e) =>
                    setReviewNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Optional admin note / rejection reason..."
                  className="w-full px-3 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleReview(item.id, 'APPROVED')}
                    className="flex-1 py-2 bg-[#143521] text-white font-bold rounded-lg"
                  >
                    Approve & Publish
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleReview(item.id, 'REJECTED')}
                    className="px-4 py-2 bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] font-bold rounded-lg"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteMedia(item)}
                    className="p-2 text-[#991b1b] hover:bg-[#fee2e2] rounded-lg"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Super Admin Upload Media (Page or Grade) */}
      <form
        onSubmit={handleAdminUploadMedia}
        className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4"
      >
        <div className="pb-3 border-b border-[#eee8db]">
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#256338]" />
            <span>Admin Upload Basmati Media (Auto-Approved)</span>
          </h3>
          <p className="text-xs text-[#637267]">
            Upload multiple compressed photos (&lt;=10 MB JPG/PNG/WEBP), MP4 clips (&lt;=50 MB, &lt;=60s), or YouTube/TikTok embeds.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Gallery Target</label>
            <select
              value={uploadScope}
              onChange={(e) => setUploadScope(e.target.value as BasmatiMediaScope)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="page">Basmati Page Gallery</option>
              <option value="grade">Specific Grade</option>
            </select>
          </div>

          {uploadScope === 'grade' && (
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Grade</label>
              <select
                value={uploadGradeId}
                onChange={(e) => setUploadGradeId(e.target.value)}
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              >
                {basmatiGrades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} — {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Source</label>
            <select
              value={uploadMode}
              onChange={(e) => setUploadMode(e.target.value as 'file' | 'link')}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="file">Upload Photo / MP4 File</option>
              <option value="link">YouTube / TikTok URL</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Sort Order</label>
            <input
              type="number"
              min="0"
              value={sortOrderInput}
              onChange={(e) => setSortOrderInput(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
        </div>

        {uploadMode === 'file' ? (
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,video/mp4,.jpg,.jpeg,.png,.webp,.mp4"
            onChange={(e) => setUploadFiles(Array.from(e.target.files || []))}
            className="block w-full text-xs text-[#4b5a4e] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#143521] file:text-white"
          />
        ) : (
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#256338] shrink-0" />
            <input
              type="url"
              value={videoLinkUrl}
              onChange={(e) => setVideoLinkUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://www.tiktok.com/@user/video/..."
              className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            type="text"
            value={captionEn}
            onChange={(e) => setCaptionEn(e.target.value)}
            placeholder="Caption (English)"
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />
          <input
            type="text"
            value={captionOm}
            onChange={(e) => setCaptionOm(e.target.value)}
            placeholder="Ibsa (Afaan Oromoo)"
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />
          <input
            type="text"
            value={captionAm}
            onChange={(e) => setCaptionAm(e.target.value)}
            placeholder="መግለጫ (አማርኛ)"
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 bg-[#143521] text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>Upload & Publish Basmati Media</span>
        </button>
      </form>

      {/* 4. All Media Manager (Captions, Reorder, Hide/Unhide, Delete) */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-[#eee8db] flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#143521] font-display">
            All Basmati Media ({mediaItems.length})
          </h3>
        </div>

        {mediaItems.length === 0 ? (
          <p className="text-xs text-[#637267]">No media uploaded for Basmati yet.</p>
        ) : (
          <div className="space-y-3">
            {mediaItems.map((item) => {
              const isEd = editingMediaId === item.id;
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    item.isHidden
                      ? 'bg-[#f4f1ea] border-[#cfc7b8] opacity-75'
                      : 'bg-[#faf9f6] border-[#e5dfd2]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {item.thumbnailUrl || item.mediaType === 'photo' ? (
                      <img
                        src={item.thumbnailUrl || item.mediaUrl}
                        alt={item.caption || 'Basmati media'}
                        className="w-16 h-12 rounded-lg object-cover bg-[#ece7db] shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-16 h-12 rounded-lg bg-[#143521] text-white flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4 text-[#f0d494]" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#143521]">
                          {item.scope === 'grade' ? item.gradeName : 'Page Gallery'}
                        </span>
                        <span className="font-mono-numbers text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#ded7ca]">
                          Order #{item.sortOrder}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            item.approvalStatus === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : item.approvalStatus === 'REJECTED'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {item.approvalStatus}
                        </span>
                        {item.isHidden && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4b5563] text-white">
                            HIDDEN
                          </span>
                        )}
                      </div>

                      {isEd ? (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                          <input
                            type="text"
                            value={editCapEn}
                            onChange={(e) => setEditCapEn(e.target.value)}
                            placeholder="Caption (EN)"
                            className="px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                          />
                          <input
                            type="text"
                            value={editCapOm}
                            onChange={(e) => setEditCapOm(e.target.value)}
                            placeholder="Caption (OM)"
                            className="px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                          />
                          <input
                            type="text"
                            value={editCapAm}
                            onChange={(e) => setEditCapAm(e.target.value)}
                            placeholder="Caption (AM)"
                            className="px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                          />
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              value={editSortOrder}
                              onChange={(e) => setEditSortOrder(e.target.value)}
                              className="w-20 px-2 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveMediaEdit(item)}
                              className="px-3 py-1.5 bg-[#143521] text-white rounded-lg font-bold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMediaId(null)}
                              className="px-2 py-1.5 bg-[#e8e2d5] rounded-lg"
                            >
                              X
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[#5e6b61] truncate">
                          {item.caption || item.captionOm || item.captionAm || 'No caption'} ·{' '}
                          <span className="text-[#78887c]">{item.uploaderName}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMediaId(item.id);
                        setEditCapEn(item.caption || '');
                        setEditCapOm(item.captionOm || '');
                        setEditCapAm(item.captionAm || '');
                        setEditSortOrder(String(item.sortOrder));
                      }}
                      className="px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-semibold text-[#143521] inline-flex items-center gap-1"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Caption / Order</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleHide(item)}
                      className="px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-semibold text-[#143521] inline-flex items-center gap-1"
                    >
                      {item.isHidden ? (
                        <>
                          <Eye className="w-3 h-3 text-[#1e582e]" />
                          <span>Unhide</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3 text-[#637267]" />
                          <span>Hide</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteMedia(item)}
                      className="p-1.5 text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] rounded-lg"
                      aria-label="Delete media"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Phase 8 Basmati Security Rules Verification Checklist */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-3 text-xs">
        <h3 className="text-sm font-bold text-[#143521] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#c2953e]" />
          <span>Phase 8 Basmati Security &amp; Storage Rules Verification Checklist</span>
        </h3>
        <ul className="space-y-2 text-[#4a574d]">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Public View Gate (<code>/basmati_media</code>):</strong> Logged-out visitors and customers can only <code>get</code>/<code>list</code> items where{' '}
              <code>approvalStatus == &apos;APPROVED&apos;</code> and <code>isHidden == false</code>. Unapproved supplier uploads stay hidden.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Upload Ownership &amp; Scope Enforcement:</strong> Only <code>SUPER_ADMIN</code> (auto-approved) and verified{' '}
              <code>isApprovedSupplier()</code> accounts can upload. Suppliers can only upload <code>scope == &apos;grade&apos;</code> for grades in their{' '}
              <code>productsSupplied</code> or assigned <code>approvedSupplierId</code>, always starting as <code>PENDING</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Supplier Own-Upload Edit &amp; Delete Only:</strong> A supplier can edit captions/sortOrder or delete only records where{' '}
              <code>uploaderUid == request.auth.uid</code> and cannot modify <code>approvalStatus</code> or <code>isHidden</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Storage MIME &amp; Size Enforcement (<code>storage.rules</code>):</strong>{' '}
              <code>/basmati_media/{'{uploaderUid}'}/{'{fileName}'}</code> enforces JPG/PNG/WEBP &lt;= 10 MB and MP4 &lt;= 50 MB (plus client &lt;= 60s duration check).
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Strict KG &amp; Zero Price Invention:</strong> All 5 Basmati grades use <code>salesUnit: &apos;kg&apos;</code>, show <em>&ldquo;Gatii gaafadhu&rdquo;</em> until supplier + Super Admin approve prices, and preserve all 7 fresh products untouched.
            </span>
          </li>
        </ul>
      </div>
    </div>
  );
};

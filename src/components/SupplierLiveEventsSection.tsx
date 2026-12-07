import React, { useEffect, useState } from 'react';
import {
  LanguageCode,
  LiveEvent,
  LiveEventScheduleState,
  Product,
  VerificationStatus,
} from '../types';
import { translations } from '../utils/translations';
import {
  createLiveEvent,
  deleteOwnDraftLiveEvent,
  fetchMySupplierLiveEvents,
  updateOwnLiveEvent,
} from '../services/liveEventsService';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Radio,
  Trash2,
  Video,
} from 'lucide-react';

interface SupplierLiveEventsSectionProps {
  lang: LanguageCode;
  supplierId: string;
  supplierName: string;
  supplierTown: string;
  verificationStatus: VerificationStatus;
  isSuspended: boolean;
  products: Product[];
}

export const SupplierLiveEventsSection: React.FC<SupplierLiveEventsSectionProps> = ({
  lang,
  supplierId,
  supplierName,
  supplierTown,
  verificationStatus,
  isSuspended,
  products,
}) => {
  const t = translations[lang];
  const isVerified = verificationStatus === 'VERIFIED' && !isSuspended;

  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [productId, setProductId] = useState(products[0]?.id || 'jh-001');
  const [streamUrl, setStreamUrl] = useState('');
  const [liveState, setLiveState] = useState<LiveEventScheduleState>('UPCOMING');

  const activeProducts = products.filter((p) => p.is_available);

  const loadMyEvents = async () => {
    setLoading(true);
    try {
      const list = await fetchMySupplierLiveEvents(supplierId);
      setEvents(list);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load your live events.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (supplierId) {
      loadMyEvents();
    }
  }, [supplierId]);

  useEffect(() => {
    if (!productId && activeProducts.length > 0) {
      setProductId(activeProducts[0].id);
    }
  }, [activeProducts.length]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerified) return;

    const selectedProd =
      activeProducts.find((p) => p.id === productId) || products.find((p) => p.id === productId);
    if (!selectedProd) {
      setNotice({ type: 'error', text: 'Please select a valid featured product or Basmati grade.' });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      await createLiveEvent({
        supplierId,
        supplierName,
        supplierTown,
        creatorRole: 'supplier',
        verificationStatus,
        title,
        description,
        scheduledAt,
        liveState,
        product: selectedProd,
        streamUrl,
      });
      setTitle('');
      setDescription('');
      setScheduledAt('');
      setStreamUrl('');
      setLiveState('UPCOMING');
      await loadMyEvents();
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Tamsaasni kee akka PENDING galmaa’eera. Super Admin erga mirkaneessee booda fuula Live irratti mul’ata.'
            : lang === 'am'
            ? 'የቀጥታ ዝግጅትዎ እንደ PENDING ተመዝግቧል። በአስተዳዳሪ ከጸደቀ በኋላ በLive ገጽ ላይ ይታያል።'
            : 'Live event saved as PENDING. It will appear on the public Live page once Super Admin approves it.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create live event.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStateChange = async (ev: LiveEvent, nextState: LiveEventScheduleState) => {
    setBusy(true);
    setNotice(null);
    try {
      await updateOwnLiveEvent({ eventId: ev.id, liveState: nextState });
      await loadMyEvents();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update live event status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async (ev: LiveEvent) => {
    if (ev.approvalStatus === 'APPROVED') return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteOwnDraftLiveEvent(ev.id);
      await loadMyEvents();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete draft event.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
        <div>
          <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#991b1b]" />
            <span>{t.liveCreateTitle}</span>
          </h2>
          <p className="text-xs text-[#637267]">
            {lang === 'om'
              ? 'Dhiyeessitoota Mirkanaa’oo (VERIFIED) qofaaf. Linkii YouTube, TikTok ykn Facebook Live itti dabali.'
              : lang === 'am'
              ? 'ለተረጋገጡ (VERIFIED) አቅራቢዎች ብቻ። የYouTube፣ TikTok ወይም Facebook Live ሊንክ ያስገቡ።'
              : 'Available to VERIFIED suppliers. Share YouTube, TikTok, or Facebook Live stream links (Admin approval required before public display).'}
          </p>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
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

      {!isVerified ? (
        <div className="p-4 rounded-xl bg-[#fef8e6] border border-[#ebd08a] text-xs text-[#7c5812] flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#9a6f1e]" />
          <div>
            <p className="font-bold text-[#143521]">VERIFIED (&quot;Mirkanaa&apos;e&quot;) Required</p>
            <p className="mt-0.5">
              {lang === 'om'
                ? 'Tamsaasa kallattii uumuuf Super Admin eenyummaa kee VERIFIED gochuu qaba.'
                : lang === 'am'
                ? 'የቀጥታ ስርጭት ለመፍጠር መለያዎ በአስተዳዳሪ VERIFIED መሆን አለበት።'
                : 'Your supplier profile must be marked VERIFIED by Super Admin (and not suspended) before creating live shows.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Event Form */}
          <form onSubmit={handleCreate} className="lg:col-span-5 space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Mata Duree Tamsaasaa *' : lang === 'am' ? 'የዝግጅቱ ርዕስ *' : 'Event Title *'}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fresh Booke Shafaa Morning Harvest Showcase"
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {lang === 'om' ? 'Ibsa Tamsaasaa' : lang === 'am' ? 'መግለጫ' : 'Description'}
              </label>
              <textarea
                rows={3}
                maxLength={1200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Grade highlights, harvest location, expected dispatch window..."
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  {lang === 'om' ? 'Guyyaa fi Sa’aatii *' : lang === 'am' ? 'ቀን እና ሰዓት *' : 'Date & Time *'}
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143521] mb-1">
                  {lang === 'om' ? 'Haala Tamsaasaa' : lang === 'am' ? 'ሁኔታ' : 'Show State'}
                </label>
                <select
                  value={liveState}
                  onChange={(e) => setLiveState(e.target.value as LiveEventScheduleState)}
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  <option value="UPCOMING">Upcoming</option>
                  <option value="LIVE">Live now</option>
                  <option value="REPLAY">Replay</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                {t.liveFeaturedProduct} (Fresh / Basmati Grade) *
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.category === 'basmati' ? 'Basmati KG' : 'Fresh'}] {p.name} ({p.salesUnit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                YouTube / TikTok / Facebook Live HTTPS Link *
              </label>
              <input
                type="url"
                required
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://www.facebook.com/..."
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[44px] disabled:opacity-50"
            >
              {busy
                ? '...'
                : lang === 'om'
                ? 'Tamsaasa Admin’tti Ergi'
                : lang === 'am'
                ? 'ለአስተዳዳሪ ማጽደቂያ ላክ'
                : 'Submit Live Event for Approval'}
            </button>
          </form>

          {/* Own Scheduled Events List */}
          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-sm font-bold text-[#143521]">
              {lang === 'om'
                ? `Tamsaasota Kee (${events.length})`
                : lang === 'am'
                ? `የእርስዎ የቀጥታ ዝግጅቶች (${events.length})`
                : `Your Scheduled Live Events (${events.length})`}
            </h3>
            {loading ? (
              <p className="text-xs text-[#637267]">Loading...</p>
            ) : events.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs text-[#6e7d72]">
                {lang === 'om'
                  ? 'Ammatti tamsaasni uumame hin jiru.'
                  : lang === 'am'
                  ? 'እስካሁን የተፈጠረ የቀጥታ ዝግጅት የለም።'
                  : 'You have not created any live events yet.'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#143521]">{ev.title}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            ev.approvalStatus === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : ev.approvalStatus === 'REJECTED'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {ev.approvalStatus}
                        </span>
                        {ev.isHidden && (
                          <span className="px-2 py-0.5 rounded bg-[#fee2e2] text-[#991b1b] font-bold text-[10px]">
                            HIDDEN BY ADMIN
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-[#5d6a60] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#c2953e]" />
                        {new Date(ev.scheduledAt).toLocaleString()}
                      </span>
                      <span>
                        Product: <strong>{ev.productName}</strong> ({ev.salesUnit})
                      </span>
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1e582e] underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{ev.platform}</span>
                      </a>
                    </div>

                    {ev.adminNote && (
                      <div className="text-[#4b5a4e] italic">Admin note: “{ev.adminNote}”</div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#eae3d6]">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#526054]">State:</span>
                        {(['UPCOMING', 'LIVE', 'REPLAY'] as LiveEventScheduleState[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy || ev.liveState === st}
                            onClick={() => handleStateChange(ev, st)}
                            className={`px-2 py-1 rounded text-[10px] font-bold border ${
                              ev.liveState === st
                                ? 'bg-[#143521] text-white border-[#143521]'
                                : 'bg-white text-[#4a574d] border-[#d6cec0] hover:border-[#143521]'
                            }`}
                          >
                            {st === 'LIVE' ? 'Live now' : st === 'UPCOMING' ? 'Upcoming' : 'Replay'}
                          </button>
                        ))}
                      </div>

                      {ev.approvalStatus !== 'APPROVED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteDraft(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca]"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  LanguageCode,
  LiveEvent,
  LiveEventClick,
  LiveEventReminder,
  LiveEventReport,
  LiveEventScheduleState,
  MarketplaceOrder,
  Product,
} from '../types';
import { BUSINESS_CONFIG } from '../data/initialData';
import {
  adminDeleteLiveEvent,
  adminResolveLiveEventReport,
  adminReviewLiveEvent,
  adminToggleLiveEventHidden,
  adminUpdateLiveEventState,
  createLiveEvent,
} from '../services/liveEventsService';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Flag,
  MousePointerClick,
  Plus,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';

interface AdminLiveEventsPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminName: string;
  products: Product[];
  liveEvents: LiveEvent[];
  reminders: LiveEventReminder[];
  clicks: LiveEventClick[];
  reports: LiveEventReport[];
  orders: MarketplaceOrder[];
  onRefresh: () => Promise<void>;
  onNotice: (notice: { type: 'success' | 'error'; text: string } | null) => void;
}

export const AdminLiveEventsPanel: React.FC<AdminLiveEventsPanelProps> = ({
  lang,
  adminUid,
  adminName,
  products,
  liveEvents,
  reminders,
  clicks,
  reports,
  orders,
  onRefresh,
  onNotice,
}) => {
  const [busy, setBusy] = useState(false);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  // Official Admin Live Event Creator
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [productId, setProductId] = useState(products[0]?.id || 'jh-001');
  const [streamUrl, setStreamUrl] = useState('');
  const [liveState, setLiveState] = useState<LiveEventScheduleState>('UPCOMING');

  const activeProducts = products.filter((p) => p.is_available);

  // Per-event analytics memo
  const analyticsByEvent = useMemo(() => {
    const map: Record<
      string,
      {
        remindersCount: number;
        webClicks: number;
        waClicks: number;
        totalClicks: number;
        ordersCreated: number;
      }
    > = {};

    for (const ev of liveEvents) {
      map[ev.id] = {
        remindersCount: 0,
        webClicks: 0,
        waClicks: 0,
        totalClicks: 0,
        ordersCreated: 0,
      };
    }

    for (const r of reminders) {
      if (map[r.eventId]) map[r.eventId].remindersCount += 1;
    }

    for (const c of clicks) {
      if (map[c.eventId]) {
        map[c.eventId].totalClicks += 1;
        if (c.clickType === 'WHATSAPP') map[c.eventId].waClicks += 1;
        else map[c.eventId].webClicks += 1;
      }
    }

    for (const o of orders) {
      if (o.liveEventId && map[o.liveEventId]) {
        map[o.liveEventId].ordersCreated += 1;
      }
    }

    return map;
  }, [liveEvents, reminders, clicks, orders]);

  const pendingEvents = liveEvents.filter((e) => e.approvalStatus === 'PENDING');
  const openReports = reports.filter((r) => r.status === 'OPEN');

  const handleCreateAdminEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedProd =
      activeProducts.find((p) => p.id === productId) || products.find((p) => p.id === productId);
    if (!selectedProd) {
      onNotice({ type: 'error', text: 'Select a featured product first.' });
      return;
    }

    setBusy(true);
    onNotice(null);
    try {
      await createLiveEvent({
        supplierId: adminUid,
        supplierName: adminName || BUSINESS_CONFIG.ownerName,
        supplierTown: 'Finfinnee / Booke',
        creatorRole: 'super_admin',
        verificationStatus: 'VERIFIED',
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
      await onRefresh();
      onNotice({ type: 'success', text: 'Admin Live Event published as APPROVED.' });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to publish admin live event.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (ev: LiveEvent, decision: 'APPROVED' | 'REJECTED') => {
    setBusy(true);
    onNotice(null);
    try {
      await adminReviewLiveEvent({
        eventId: ev.id,
        decision,
        adminUid,
        adminNote: adminNotes[ev.id] || '',
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Live event "${ev.title}" marked ${decision}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update approval.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStateUpdate = async (ev: LiveEvent, nextState: LiveEventScheduleState) => {
    setBusy(true);
    try {
      await adminUpdateLiveEventState(ev.id, nextState);
      await onRefresh();
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to change stream state.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHide = async (ev: LiveEvent) => {
    setBusy(true);
    try {
      await adminToggleLiveEventHidden(ev.id, !ev.isHidden);
      await onRefresh();
      onNotice({
        type: 'success',
        text: ev.isHidden ? `"${ev.title}" is now visible.` : `"${ev.title}" hidden from public.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to toggle visibility.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (ev: LiveEvent) => {
    setBusy(true);
    try {
      await adminDeleteLiveEvent(ev.id);
      await onRefresh();
      onNotice({ type: 'success', text: `Deleted live event "${ev.title}".` });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete event.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveReport = async (rep: LiveEventReport, status: 'RESOLVED' | 'DISMISSED') => {
    setBusy(true);
    try {
      await adminResolveLiveEventReport({
        reportId: rep.id,
        status,
        adminUid,
        adminNote: reportNotes[rep.id] || '',
      });
      await onRefresh();
      onNotice({ type: 'success', text: `Report marked ${status}.` });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update report.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-xs text-[#6e7d72] block mb-1">Pending Supplier Approvals</span>
          <span className="text-2xl font-bold font-mono-numbers text-[#b45309]">
            {pendingEvents.length}
          </span>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-xs text-[#6e7d72] block mb-1">Total Saved Reminders</span>
          <span className="text-2xl font-bold font-mono-numbers text-[#143521]">
            {reminders.length}
          </span>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-xs text-[#6e7d72] block mb-1">Live Order Clicks</span>
          <span className="text-2xl font-bold font-mono-numbers text-[#1e582e]">
            {clicks.length}
          </span>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-xs text-[#6e7d72] block mb-1">Open Reports</span>
          <span className="text-2xl font-bold font-mono-numbers text-[#991b1b]">
            {openReports.length}
          </span>
        </div>
      </div>

      {/* 1. Pending Approval Queue */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
          <Radio className="w-4 h-4 text-[#b45309]" />
          <span>Supplier Live Events Pending Approval ({pendingEvents.length})</span>
        </h2>

        {pendingEvents.length === 0 ? (
          <p className="text-xs text-[#6e7d72]">No supplier live events waiting for approval.</p>
        ) : (
          <div className="space-y-3">
            {pendingEvents.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-[#143521]">{ev.title}</div>
                    <div className="text-[#637267]">
                      By <strong>{ev.supplierName}</strong> ({ev.supplierTown}) · Product:{' '}
                      <strong>{ev.productName}</strong> ({ev.salesUnit}) ·{' '}
                      {new Date(ev.scheduledAt).toLocaleString()}
                    </div>
                  </div>
                  <a
                    href={ev.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Inspect {ev.platform} stream</span>
                  </a>
                </div>
                {ev.description && <p className="text-[#4a574d]">{ev.description}</p>}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={adminNotes[ev.id] || ''}
                    onChange={(e) =>
                      setAdminNotes((prev) => ({ ...prev, [ev.id]: e.target.value }))
                    }
                    placeholder="Admin review note (optional)"
                    className="flex-1 px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision(ev, 'APPROVED')}
                    className="px-4 py-2 rounded-xl bg-[#1e582e] hover:bg-[#143521] text-white font-bold flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve &amp; Publish</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision(ev, 'REJECTED')}
                    className="px-4 py-2 rounded-xl bg-[#fee2e2] hover:bg-[#fecaca] text-[#991b1b] font-bold flex items-center justify-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Per-Event Analytics + Moderation Table + Admin Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Official Admin Live Event Form */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3 text-xs self-start">
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[#c2953e]" />
            <span>Create Official Admin Live Event</span>
          </h3>
          <form onSubmit={handleCreateAdminEvent} className="space-y-3">
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Live event title *"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Show details / grades featured"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <select
              value={liveState}
              onChange={(e) => setLiveState(e.target.value as LiveEventScheduleState)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="UPCOMING">Upcoming</option>
              <option value="LIVE">Live now</option>
              <option value="REPLAY">Replay</option>
            </select>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.category === 'basmati' ? 'Basmati' : 'Fresh'}] {p.name} ({p.salesUnit})
                </option>
              ))}
            </select>
            <input
              type="url"
              required
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder="https://youtube.com/... | tiktok.com/... | facebook.com/..."
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[42px]"
            >
              Publish Admin Live Event
            </button>
          </form>
        </div>

        {/* All Events Analytics & Moderation Controls */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-4">
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1e582e]" />
            <span>Live Events Analytics &amp; Moderation ({liveEvents.length})</span>
          </h3>

          {liveEvents.length === 0 ? (
            <p className="text-xs text-[#6e7d72]">No live events created yet.</p>
          ) : (
            <div className="space-y-3">
              {liveEvents.map((ev) => {
                const stats = analyticsByEvent[ev.id] || {
                  remindersCount: 0,
                  webClicks: 0,
                  waClicks: 0,
                  totalClicks: 0,
                  ordersCreated: 0,
                };
                return (
                  <div
                    key={ev.id}
                    className="p-4 rounded-xl border border-[#eee8db] bg-[#faf9f6] text-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-[#143521]">{ev.title}</div>
                        <div className="text-[#637267]">
                          {ev.supplierName} ({ev.creatorRole}) · {ev.productName} ({ev.salesUnit}) ·{' '}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(ev.scheduledAt).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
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
                            HIDDEN
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Event Analytics Counters */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2.5 rounded-lg bg-white border border-[#e5dfd2]">
                        <span className="text-[10px] text-[#6e7d72] flex items-center gap-1">
                          <Bell className="w-3 h-3 text-[#c2953e]" />
                          Reminders
                        </span>
                        <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                          {stats.remindersCount}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-[#e5dfd2]">
                        <span className="text-[10px] text-[#6e7d72] flex items-center gap-1">
                          <MousePointerClick className="w-3 h-3 text-[#256338]" />
                          Order Clicks
                        </span>
                        <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                          {stats.totalClicks}{' '}
                          <span className="text-[10px] font-normal text-[#637267]">
                            (Web {stats.webClicks} / WA {stats.waClicks})
                          </span>
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-[#e5dfd2]">
                        <span className="text-[10px] text-[#6e7d72] flex items-center gap-1">
                          <ShoppingBag className="w-3 h-3 text-[#1e582e]" />
                          Orders Created
                        </span>
                        <span className="font-mono-numbers font-bold text-sm text-[#1e582e]">
                          {stats.ordersCreated}
                        </span>
                      </div>
                    </div>

                    {/* Controls: Live State + Hide/Unhide + Delete */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e5dfd2]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(['UPCOMING', 'LIVE', 'REPLAY'] as LiveEventScheduleState[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy || ev.liveState === st}
                            onClick={() => handleStateUpdate(ev, st)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                              ev.liveState === st
                                ? 'bg-[#143521] text-white border-[#143521]'
                                : 'bg-white text-[#4a574d] border-[#d6cec0]'
                            }`}
                          >
                            {st === 'LIVE' ? 'Live now' : st === 'UPCOMING' ? 'Upcoming' : 'Replay'}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleHide(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                        >
                          {ev.isHidden ? (
                            <>
                              <Eye className="w-3.5 h-3.5 text-[#1e582e]" />
                              <span>Unhide</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-[#b45309]" />
                              <span>Hide</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(ev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#fee2e2] hover:bg-[#fecaca] font-bold text-[#991b1b]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Moderation Reports Queue */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
          <Flag className="w-4 h-4 text-[#991b1b]" />
          <span>Reported Live Events Moderation ({reports.length})</span>
        </h3>
        {reports.length === 0 ? (
          <p className="text-xs text-[#6e7d72]">No live event moderation reports submitted.</p>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="p-4 rounded-xl bg-[#faf9f6] border border-[#eee8db] text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#143521]">
                    {rep.eventTitle} · Reporter: {rep.reporterName}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                      rep.status === 'OPEN'
                        ? 'bg-[#fee2e2] text-[#991b1b]'
                        : 'bg-[#ecf7ed] text-[#1e582e]'
                    }`}
                  >
                    {rep.status}
                  </span>
                </div>
                <p className="text-[#4a574d]">{rep.reason}</p>
                {rep.status === 'OPEN' && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={reportNotes[rep.id] || ''}
                      onChange={(e) =>
                        setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                      }
                      placeholder="Moderation note"
                      className="flex-1 px-3 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResolveReport(rep, 'RESOLVED')}
                      className="px-3 py-1.5 rounded-lg bg-[#143521] text-white font-bold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResolveReport(rep, 'DISMISSED')}
                      className="px-3 py-1.5 rounded-lg bg-[#f4f1ea] border border-[#d6cec0] text-[#4a574d] font-bold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Phase 10 Security & Test Checklist */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
        <h3 className="text-sm font-bold text-[#143521] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1e582e]" />
          <span>Phase 10 Live Events Security &amp; Test Checklist</span>
        </h3>
        <ul className="space-y-2 text-[#4a574d]">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Public Visibility Gate:</strong> Visitors read ONLY{' '}
              <code>approvalStatus == &apos;APPROVED&apos; &amp;&amp; isHidden == false</code> events. Pending,
              rejected, and hidden events return <code>PERMISSION_DENIED</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Verified Supplier Ownership Gate:</strong> Only <code>VERIFIED</code>{' '}
              (&quot;Mirkanaa&apos;e&quot;) approved suppliers and <code>SUPER_ADMIN</code> can create{' '}
              <code>/live_events</code>; supplier events start <code>PENDING</code> and suppliers edit only their own.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Zero Autoplay Sound &amp; HTTPS Allowlist:</strong> Only sanitized YouTube,
              TikTok, and Facebook Live HTTPS links load inside lazy click-to-play muted embeds.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Zero Price Invention &amp; Live Order Attribution:</strong> Live event cards pull
              strictly from Admin-approved catalog prices or show <code>Gatii gaafadhu</code>; orders record{' '}
              <code>liveEventId</code> cleanly for Admin analytics.
            </span>
          </li>
        </ul>
      </div>
    </div>
  );
};

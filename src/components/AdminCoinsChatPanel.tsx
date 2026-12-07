import React, { useEffect, useState } from 'react';
import {
  ChatAdminReadLog,
  CoinLedgerEntry,
  CoinPurchaseRequest,
  CoinSettings,
  CoinWallet,
  DirectoryUserRecord,
  LanguageCode,
  P2PChat,
  P2PChatMessage,
  P2PChatReport,
} from '../types';
import {
  adminAdjustUserCoins,
  adminOpenReportedChatWithAudit,
  adminResolveChatReport,
  adminReviewCoinPurchase,
  adminSaveCoinSettings,
  loadPrivateCoinProofUrl,
} from '../services/coinChatService';
import { adminSetPeerSellerSuspension } from '../services/p2pService';
import {
  Ban,
  CheckCircle2,
  Coins,
  Eye,
  Flag,
  History,
  Lock,
  MessageSquare,
  Receipt,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';

interface AdminCoinsChatPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminEmail: string;
  adminName: string;
  coinSettings: CoinSettings;
  coinPurchases: CoinPurchaseRequest[];
  coinWallets: CoinWallet[];
  coinLedger: CoinLedgerEntry[];
  reportedChats: P2PChat[];
  chatReports: P2PChatReport[];
  chatReadLogs: ChatAdminReadLog[];
  users: DirectoryUserRecord[];
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
  onZoomImage: (url: string) => void;
}

export const AdminCoinsChatPanel: React.FC<AdminCoinsChatPanelProps> = ({
  lang,
  adminUid,
  adminEmail,
  adminName,
  coinSettings,
  coinPurchases,
  coinWallets,
  coinLedger,
  reportedChats,
  chatReports,
  chatReadLogs,
  users,
  onRefresh,
  onNotice,
  onZoomImage,
}) => {
  const [busy, setBusy] = useState(false);

  // Settings form state
  const [coinPriceETB, setCoinPriceETB] = useState(String(coinSettings.coinPriceETB));
  const [charsPerCoin, setCharsPerCoin] = useState(String(coinSettings.charsPerCoin));
  const [receivingNumber, setReceivingNumber] = useState(coinSettings.receivingNumber);
  const [receivingAccountName, setReceivingAccountName] = useState(
    coinSettings.receivingAccountName
  );
  const [maxMessageChars, setMaxMessageChars] = useState(String(coinSettings.maxMessageChars));
  const [sendCooldownSeconds, setSendCooldownSeconds] = useState(
    String(coinSettings.sendCooldownSeconds)
  );

  // Purchase review state
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});

  // Manual Coin Adjustment / Refund state
  const [adjustUid, setAdjustUid] = useState('');
  const [adjustType, setAdjustType] = useState<'REFUND' | 'ADMIN_ADJUSTMENT'>('REFUND');
  const [adjustDelta, setAdjustDelta] = useState('5');
  const [adjustReason, setAdjustReason] = useState('');

  // Reported Chat Reader Modal state (logged in /chat_admin_read_logs)
  const [openedChat, setOpenedChat] = useState<P2PChat | null>(null);
  const [openedChatMessages, setOpenedChatMessages] = useState<P2PChatMessage[]>([]);
  const [reportResolutionNotes, setReportResolutionNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    setCoinPriceETB(String(coinSettings.coinPriceETB));
    setCharsPerCoin(String(coinSettings.charsPerCoin));
    setReceivingNumber(coinSettings.receivingNumber);
    setReceivingAccountName(coinSettings.receivingAccountName);
    setMaxMessageChars(String(coinSettings.maxMessageChars));
    setSendCooldownSeconds(String(coinSettings.sendCooldownSeconds));
  }, [coinSettings]);

  // Preload private proof image URLs for pending coin purchases
  useEffect(() => {
    const pending = coinPurchases.filter((p) => p.status === 'PENDING').slice(0, 20);
    if (pending.length === 0) return;
    let active = true;
    Promise.all(
      pending.map(async (p) => {
        try {
          const url = await loadPrivateCoinProofUrl(p.screenshotPath, p.screenshotUrl);
          return [p.id, url] as const;
        } catch {
          return [p.id, ''] as const;
        }
      })
    ).then((entries) => {
      if (!active) return;
      const map: Record<string, string> = {};
      entries.forEach(([id, url]) => {
        if (url) map[id] = url;
      });
      setProofUrls((prev) => ({ ...prev, ...map }));
    });
    return () => {
      active = false;
    };
  }, [coinPurchases]);

  const userNameMap: Record<string, string> = {};
  users.forEach((u) => {
    userNameMap[u.account.uid] = u.pii?.businessName || u.account.displayName;
  });

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onNotice(null);
    try {
      await adminSaveCoinSettings(
        {
          ...coinSettings,
          coinPriceETB: Number(coinPriceETB),
          charsPerCoin: Number(charsPerCoin),
          receivingNumber: receivingNumber.trim(),
          receivingAccountName: receivingAccountName.trim(),
          allowedMethods: ['TELEBIRR', 'EBIRR'],
          maxMessageChars: Number(maxMessageChars),
          sendCooldownSeconds: Number(sendCooldownSeconds),
        },
        adminUid,
        adminName
      );
      await onRefresh();
      onNotice({
        type: 'success',
        text: 'Coin settings saved (coin ETB price, chars/coin, receiving number & anti-spam rules).',
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save coin settings.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewPurchase = async (
    purchase: CoinPurchaseRequest,
    decision: 'APPROVED' | 'REJECTED'
  ) => {
    const reason = rejectReasons[purchase.id]?.trim() || '';
    if (decision === 'REJECTED' && !reason) {
      onNotice({
        type: 'error',
        text: 'Please enter a rejection reason before rejecting.',
      });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      await adminReviewCoinPurchase({
        purchase,
        decision,
        reason,
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `Approved! Credited ${purchase.coinAmount} coins to ${purchase.userName}.`
            : `Rejected coin purchase ${purchase.transactionId}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to review coin purchase.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustUid) {
      onNotice({ type: 'error', text: 'Select a user first.' });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      await adminAdjustUserCoins({
        targetUid: adjustUid,
        targetName: userNameMap[adjustUid] || 'User',
        entryType: adjustType,
        coinDelta: Number(adjustDelta),
        reason: adjustReason,
        adminUid,
      });
      setAdjustReason('');
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Updated coin balance (${Number(adjustDelta) > 0 ? '+' : ''}${adjustDelta} coins) for ${userNameMap[adjustUid] || adjustUid}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to adjust coins.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenReportedChat = async (chat: P2PChat, reportId?: string) => {
    setBusy(true);
    onNotice(null);
    try {
      const msgs = await adminOpenReportedChatWithAudit({
        chat,
        reportId: reportId || null,
        adminUid,
        adminEmail,
        adminName,
        reason: 'Moderation review of reported P2P conversation',
      });
      setOpenedChat(chat);
      setOpenedChatMessages(msgs);
      await onRefresh();
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to open reported chat.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveReport = async (
    report: P2PChatReport,
    status: 'RESOLVED' | 'DISMISSED'
  ) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminResolveChatReport({
        reportId: report.id,
        status,
        adminNote: reportResolutionNotes[report.id] || `${status} by Super Admin`,
        adminUid,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Marked chat report as ${status}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update report.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspendUser = async (targetUid: string, currentlySuspended: boolean) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminSetPeerSellerSuspension({
        sellerUid: targetUid,
        suspend: !currentlySuspended,
        reason: !currentlySuspended ? 'Abusive chat / policy violation reported in P2P Chat' : undefined,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: !currentlySuspended
          ? 'User suspended and blocked from marketplace & P2P chat.'
          : 'User suspension lifted.',
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update suspension.',
      });
    } finally {
      setBusy(false);
    }
  };

  const pendingPurchases = coinPurchases.filter((p) => p.status === 'PENDING');
  const reviewedPurchases = coinPurchases.filter((p) => p.status !== 'PENDING');
  const openReports = chatReports.filter((r) => r.status === 'OPEN');

  return (
    <div className="space-y-6 text-xs">
      {/* 1. COIN RULES & RECEIVING NUMBER SETTINGS */}
      <form
        onSubmit={handleSaveSettings}
        className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? 'Seera Coins & Lakkoofsa Kaffaltii (Admin)'
                  : lang === 'am'
                  ? 'የኮይን ህጎች እና የክፍያ ቁጥር ቅንብር'
                  : 'Coin Rules & Payment Number Settings'}
              </span>
            </h2>
            <p className="text-[#637267]">
              Telebirr &amp; EBIRR only. Changes apply immediately to Coin Wallet &amp; P2P Chat calculations.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#ecf7ed] text-[#1e582e] font-mono-numbers font-bold">
            1 Coin = {coinPriceETB} ETB · {charsPerCoin} chars/coin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Price per 1 Coin (ETB) *
            </label>
            <input
              type="number"
              min="1"
              step="0.5"
              required
              value={coinPriceETB}
              onChange={(e) => setCoinPriceETB(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Unicode Chars per 1 Coin *
            </label>
            <input
              type="number"
              min="10"
              max="1000"
              required
              value={charsPerCoin}
              onChange={(e) => setCharsPerCoin(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Telebirr &amp; EBIRR Receiving Number *
            </label>
            <input
              type="text"
              required
              value={receivingNumber}
              onChange={(e) => setReceivingNumber(e.target.value)}
              placeholder="0944 615 768"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Receiving Account Name *
            </label>
            <input
              type="text"
              required
              value={receivingAccountName}
              onChange={(e) => setReceivingAccountName(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Max Message Length (Chars) *
            </label>
            <input
              type="number"
              min="160"
              max="5000"
              required
              value={maxMessageChars}
              onChange={(e) => setMaxMessageChars(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Anti-Spam Cooldown (Seconds) *
            </label>
            <input
              type="number"
              min="1"
              max="60"
              required
              value={sendCooldownSeconds}
              onChange={(e) => setSendCooldownSeconds(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Save Coin Settings'}
        </button>
      </form>

      {/* 2. PENDING COIN PURCHASES APPROVAL QUEUE */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[#c2953e]" />
              <span>Pending Coin Purchases ({pendingPurchases.length})</span>
            </h2>
            <p className="text-[#637267]">
              Verify Telebirr/EBIRR transaction ID &amp; screenshot before crediting coins once.
            </p>
          </div>
        </div>

        {pendingPurchases.length === 0 ? (
          <p className="text-[#6e7d72]">No pending coin purchase requests.</p>
        ) : (
          <div className="space-y-3">
            {pendingPurchases.map((p) => {
              const previewUrl = proofUrls[p.id];
              return (
                <div
                  key={p.id}
                  className="p-4 rounded-xl bg-[#fdf8ec] border border-[#e5c987] flex flex-col lg:flex-row gap-4 justify-between"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-[#143521]">{p.userName}</strong>
                      <span className="px-2 py-0.5 rounded bg-[#143521] text-white font-mono-numbers font-bold">
                        +{p.coinAmount} Coins
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#d6cec0] font-mono-numbers font-bold text-[#9a6f1e]">
                        {p.amountPaidETB.toLocaleString('en-ET')} ETB · {p.paymentMethod}
                      </span>
                    </div>
                    <div className="text-[#4a574d] font-mono-numbers">
                      TxID: <strong className="text-[#143521]">{p.transactionId}</strong> · Paid:{' '}
                      {p.paymentDateTime}
                    </div>
                    {previewUrl ? (
                      <button
                        type="button"
                        onClick={() => onZoomImage(previewUrl)}
                        className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Telebirr / EBIRR Screenshot</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const url = await loadPrivateCoinProofUrl(
                              p.screenshotPath,
                              p.screenshotUrl
                            );
                            onZoomImage(url);
                          } catch {
                            onNotice({ type: 'error', text: 'Failed to load proof screenshot.' });
                          }
                        }}
                        className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Load Screenshot Proof</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 min-w-[240px]">
                    <input
                      type="text"
                      value={rejectReasons[p.id] || ''}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      placeholder="Rejection reason (required only if rejecting)"
                      className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReviewPurchase(p, 'APPROVED')}
                        className="flex-1 py-2 px-3 bg-[#1e582e] hover:bg-[#143521] text-white font-bold rounded-xl"
                      >
                        Approve &amp; Credit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReviewPurchase(p, 'REJECTED')}
                        className="py-2 px-3 bg-[#fae8e8] hover:bg-[#f5d5d5] text-[#8b3b3b] font-bold rounded-xl"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {reviewedPurchases.length > 0 && (
          <details className="pt-2">
            <summary className="cursor-pointer font-bold text-[#556358]">
              Recent Coin Purchase Decisions ({reviewedPurchases.length})
            </summary>
            <div className="mt-3 overflow-x-auto border border-[#eee8db] rounded-xl">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">User</th>
                    <th className="py-2 px-3">Coins / ETB</th>
                    <th className="py-2 px-3">Method &amp; TxID</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {reviewedPurchases.slice(0, 25).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3 font-semibold text-[#143521]">{p.userName}</td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {p.coinAmount} coins ({p.amountPaidETB} ETB)
                      </td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {p.paymentMethod} · {p.transactionId}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            p.status === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : 'bg-[#fee2e2] text-[#991b1b]'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const url = await loadPrivateCoinProofUrl(
                                p.screenshotPath,
                                p.screenshotUrl
                              );
                              onZoomImage(url);
                            } catch {
                              onNotice({ type: 'error', text: 'Failed to load screenshot.' });
                            }
                          }}
                          className="text-[#143521] font-bold hover:underline"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>

      {/* 3. REPORTED CHATS MODERATION & IMMUTABLE AUDIT LOGS */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#991b1b] font-display flex items-center gap-2">
              <Flag className="w-5 h-5" />
              <span>Reported P2P Chats Moderation ({openReports.length} Open)</span>
            </h2>
            <p className="text-[#637267]">
              Privacy rule: Unreported private chats are hidden from Admin. Opening a reported chat records an immutable entry in{' '}
              <code>/chat_admin_read_logs</code>.
            </p>
          </div>
        </div>

        {chatReports.length === 0 && reportedChats.length === 0 ? (
          <p className="text-[#6e7d72]">No reported P2P chats at this time.</p>
        ) : (
          <div className="space-y-3">
            {chatReports.map((rep) => {
              const matchedChat = reportedChats.find((c) => c.id === rep.chatId);
              const reportedUserRecord = users.find((u) => u.account.uid === rep.reportedUserId);
              const isUserSuspended = Boolean(reportedUserRecord?.account.isSuspended);

              return (
                <div
                  key={rep.id}
                  className={`p-4 rounded-xl border space-y-2.5 ${
                    rep.status === 'OPEN'
                      ? 'bg-[#fef2f2] border-[#fecaca]'
                      : 'bg-[#faf9f6] border-[#e5dfd2]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          rep.status === 'OPEN'
                            ? 'bg-[#991b1b] text-white'
                            : 'bg-[#e5dfd2] text-[#4a574d]'
                        }`}
                      >
                        {rep.status}
                      </span>
                      <strong className="text-[#143521]">{rep.listingTitle}</strong>
                    </div>
                    <span className="text-[11px] font-mono-numbers text-[#5d6a60]">
                      {new Date(rep.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="text-[#4a574d]">
                    Reporter: <strong>{rep.reporterName}</strong> → Reported User:{' '}
                    <strong className="text-[#991b1b]">{rep.reportedUserName}</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-[#eee8db] text-[#143521]">
                    “{rep.reason}”
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {matchedChat && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOpenReportedChat(matchedChat, rep.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white font-bold flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#f0d494]" />
                        <span>Open Reported Chat (Audit Logged)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleToggleSuspendUser(rep.reportedUserId, isUserSuspended)
                      }
                      className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 ${
                        isUserSuspended
                          ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                          : 'bg-[#991b1b] text-white'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>
                        {isUserSuspended
                          ? 'Unsuspend User'
                          : `Suspend ${rep.reportedUserName}`}
                      </span>
                    </button>
                  </div>

                  {rep.status === 'OPEN' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={reportResolutionNotes[rep.id] || ''}
                        onChange={(e) =>
                          setReportResolutionNotes((prev) => ({
                            ...prev,
                            [rep.id]: e.target.value,
                          }))
                        }
                        placeholder="Moderation note..."
                        className="flex-1 min-w-[180px] px-3 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolveReport(rep, 'RESOLVED')}
                        className="px-3 py-1.5 bg-[#1e582e] text-white font-bold rounded-lg"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolveReport(rep, 'DISMISSED')}
                        className="px-3 py-1.5 bg-[#f4f1ea] text-[#556358] font-bold rounded-lg"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Admin Read Audit Log Table */}
        <details className="pt-2">
          <summary className="cursor-pointer font-bold text-[#143521] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#c2953e]" />
            <span>Immutable Admin Chat Read Audit Log ({chatReadLogs.length})</span>
          </summary>
          {chatReadLogs.length === 0 ? (
            <p className="mt-2 text-[#6e7d72]">No reported chats opened by Admin yet.</p>
          ) : (
            <div className="mt-2 overflow-x-auto border border-[#eee8db] rounded-xl">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Date / Time</th>
                    <th className="py-2 px-3">Admin</th>
                    <th className="py-2 px-3">Chat ID</th>
                    <th className="py-2 px-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {chatReadLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3 font-mono-numbers">
                        {new Date(log.readAt).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-semibold text-[#143521]">{log.adminName}</td>
                      <td className="py-2 px-3 font-mono-numbers">{log.chatId}</td>
                      <td className="py-2 px-3">{log.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      </div>

      {/* 4. MANUAL COIN REFUND / ADJUSTMENT & USER WALLETS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleManualAdjust}
          className="lg:col-span-5 p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3"
        >
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#c2953e]" />
            <span>Admin Coin Refund / Adjustment</span>
          </h3>
          <p className="text-[#637267]">
            Appends a <code>REFUND</code> or <code>ADMIN_ADJUSTMENT</code> entry to the immutable ledger.
          </p>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Target User *</label>
            <select
              required
              value={adjustUid}
              onChange={(e) => setAdjustUid(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="">-- Select User --</option>
              {users.map((u) => (
                <option key={u.account.uid} value={u.account.uid}>
                  {u.pii?.businessName || u.account.displayName} ({u.account.role})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Entry Type</label>
              <select
                value={adjustType}
                onChange={(e) =>
                  setAdjustType(e.target.value as 'REFUND' | 'ADMIN_ADJUSTMENT')
                }
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              >
                <option value="REFUND">REFUND</option>
                <option value="ADMIN_ADJUSTMENT">ADMIN_ADJUSTMENT</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                Coins (+/- whole) *
              </label>
              <input
                type="number"
                required
                step="1"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Reason *</label>
            <input
              type="text"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="e.g. Refund for canceled dispute"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !adjustUid}
            className="w-full py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
          >
            Apply Coin Adjustment
          </button>
        </form>

        <div className="lg:col-span-7 p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#256338]" />
            <span>
              User Coin Wallets ({coinWallets.length}) &amp; Recent Ledger ({coinLedger.length})
            </span>
          </h3>
          {coinWallets.length === 0 ? (
            <p className="text-[#6e7d72]">No coin wallets created yet.</p>
          ) : (
            <div className="overflow-x-auto border border-[#eee8db] rounded-xl max-h-64">
              <table className="w-full text-left text-xs min-w-[500px]">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">User</th>
                    <th className="py-2 px-3">Balance</th>
                    <th className="py-2 px-3">Purchased</th>
                    <th className="py-2 px-3">Spent</th>
                    <th className="py-2 px-3">Refunded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {coinWallets.map((w) => (
                    <tr key={w.uid}>
                      <td className="py-2 px-3 font-semibold text-[#143521]">
                        {userNameMap[w.uid] || w.uid.slice(0, 12)}
                      </td>
                      <td className="py-2 px-3 font-mono-numbers font-bold text-[#1e582e]">
                        {w.balance}
                      </td>
                      <td className="py-2 px-3 font-mono-numbers">{w.totalPurchased}</td>
                      <td className="py-2 px-3 font-mono-numbers text-[#991b1b]">
                        {w.totalSpent}
                      </td>
                      <td className="py-2 px-3 font-mono-numbers">{w.totalRefunded}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 5. PHASE 7 SECURITY RULES VERIFICATION CHECKLIST */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
        <h3 className="text-sm font-bold text-[#143521] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1e582e]" />
          <span>Phase 7 Coins Wallet &amp; Paid P2P Chat Security Checklist</span>
        </h3>
        <ul className="space-y-2 text-[#4a574d]">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Wallet &amp; Ledger Immutability:</strong> Users can only read their own{' '}
              <code>/coin_wallets/{'{uid}'}</code> and <code>/coin_ledger</code>. Clients cannot increment their own balance — credits come only from{' '}
              <code>SUPER_ADMIN</code> approval of <code>/coin_purchases</code>, and deductions only decrease balance by &gt; 0 alongside a valid atomic spend.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Atomic Coin Deduction + Message Save:</strong> Sending a chat message runs inside a single Firestore <code>writeBatch</code> enforcing a{' '}
              <code>getAfter</code> check between <code>/coin_wallets</code>, <code>/coin_ledger</code>, and <code>/p2p_chats/{'{chatId}'}/messages</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Telebirr &amp; EBIRR Only + Unique TxID Lock:</strong> Allowed coin payment methods are strictly <code>TELEBIRR</code> and <code>EBIRR</code>. Duplicate transaction IDs are rejected via <code>/coin_used_tx_ids/{'{txId}'}</code>, and screenshots sit privately in <code>storage.rules</code> under <code>/coin_purchase_proofs/{'{uid}'}</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#1e582e] shrink-0 mt-0.5" />
            <span>
              <strong>Reported-Only Admin Chat Access &amp; Audit Log:</strong> <code>firestore.rules</code> allows <code>isAdmin()</code> to read <code>/p2p_chats</code> and <code>/messages</code> ONLY when <code>isReported == true</code>, and every Admin view writes an immutable audit record to <code>/chat_admin_read_logs</code>.
            </span>
          </li>
        </ul>
      </div>

      {/* REPORTED CHAT INSPECTOR MODAL (AUDIT LOGGED) */}
      {openedChat && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setOpenedChat(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#143521] text-white flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase font-bold text-[#f0d494] flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Reported Chat Review · Audit Logged</span>
                </div>
                <h3 className="text-sm font-bold">{openedChat.listingTitle}</h3>
                <p className="text-[11px] text-[#d6e3d9]">
                  {openedChat.buyerName} ↔ {openedChat.sellerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenedChat(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#faf9f6]">
              {openedChatMessages.length === 0 ? (
                <p className="text-center text-[#6e7d72] py-8">No messages inside this chat.</p>
              ) : (
                openedChatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border text-xs ${
                      m.isSystem
                        ? 'bg-[#fdf8ec] border-[#e5c987] text-[#7c5812]'
                        : 'bg-white border-[#ded7ca] text-[#143521]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#6e7d72] mb-1">
                      <strong className="text-[#143521]">{m.senderName}</strong>
                      <span className="font-mono-numbers">
                        {m.coinCost} coin · {m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

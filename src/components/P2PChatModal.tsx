import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CoinSettings,
  LanguageCode,
  P2PChat,
  P2PChatMessage,
  P2PUserBlock,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_COIN_SETTINGS } from '../data/initialData';
import { translations } from '../utils/translations';
import {
  blockP2PUser,
  calculateMessageCoinCost,
  detectContactBypassAttempt,
  fetchCoinSettings,
  fetchMyUserBlocks,
  markChatAsRead,
  reportP2PChat,
  sendPaidP2PChatMessage,
  subscribeChatMessages,
  subscribeMyP2PChats,
  unblockP2PUser,
} from '../services/coinChatService';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Coins,
  Flag,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';

interface P2PChatModalProps {
  lang: LanguageCode;
  initialChatId?: string | null;
  confirmedOrderIdsByListing?: Record<string, string>; // listingId -> confirmed orderId
  onClose: () => void;
  onOpenBuyCoins: () => void;
  onCreateOrderFromChat?: (chat: P2PChat) => void;
}

export const P2PChatModal: React.FC<P2PChatModalProps> = ({
  lang,
  initialChatId = null,
  confirmedOrderIdsByListing = {},
  onClose,
  onOpenBuyCoins,
  onCreateOrderFromChat,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, coinBalance, isSuspended } = useAuth();

  const [coinSettings, setCoinSettings] = useState<CoinSettings>(DEFAULT_COIN_SETTINGS);
  const [chats, setChats] = useState<P2PChat[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(initialChatId);
  const [messages, setMessages] = useState<P2PChatMessage[]>([]);
  const [myBlocks, setMyBlocks] = useState<P2PUserBlock[]>([]);

  const [draftText, setDraftText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Report Modal/Inline State
  const [showReportBox, setShowReportBox] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchCoinSettings().then(setCoinSettings);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    fetchMyUserBlocks(firebaseUser.uid).then(setMyBlocks);
    const unsub = subscribeMyP2PChats(firebaseUser.uid, (list) => {
      setChats(list);
      if (!selectedChatId && initialChatId) {
        setSelectedChatId(initialChatId);
      }
    });
    return () => unsub();
  }, [firebaseUser?.uid]);

  useEffect(() => {
    if (initialChatId) {
      setSelectedChatId(initialChatId);
    }
  }, [initialChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) || null,
    [chats, selectedChatId]
  );

  useEffect(() => {
    if (!activeChat || !firebaseUser) {
      setMessages([]);
      return;
    }
    markChatAsRead(activeChat, firebaseUser.uid);
    const unsub = subscribeChatMessages(activeChat.id, (msgs) => {
      setMessages(msgs);
      markChatAsRead(activeChat, firebaseUser.uid);
    });
    return () => unsub();
  }, [activeChat?.id, firebaseUser?.uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const isBuyerInActiveChat = Boolean(activeChat && firebaseUser?.uid === activeChat.buyerId);
  const otherUserId = activeChat
    ? isBuyerInActiveChat
      ? activeChat.sellerId
      : activeChat.buyerId
    : '';
  const otherUserName = activeChat
    ? isBuyerInActiveChat
      ? activeChat.sellerName
      : activeChat.buyerName
    : '';

  const iBlockedOther = myBlocks.some((b) => b.blockedUid === otherUserId);

  const hasConfirmedOrder = Boolean(
    activeChat &&
      (activeChat.hasConfirmedOrder || confirmedOrderIdsByListing[activeChat.listingId])
  );

  const { charCount, coinCost } = useMemo(
    () => calculateMessageCoinCost(draftText.trim(), coinSettings.charsPerCoin),
    [draftText, coinSettings.charsPerCoin]
  );

  const liveBypassCheck = useMemo(() => {
    if (!draftText.trim() || hasConfirmedOrder) {
      return { blocked: false, reason: null };
    }
    return detectContactBypassAttempt(draftText, lang);
  }, [draftText, hasConfirmedOrder, lang]);

  const requiredCoinsToSend = Math.max(1, coinCost);
  const hasZeroOrLowCoins = coinBalance < requiredCoinsToSend;
  const exceedsMaxChars = charCount > coinSettings.maxMessageChars;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || !firebaseUser || !profile) return;
    if (!draftText.trim()) return;

    setNotice(null);
    if (liveBypassCheck.blocked && liveBypassCheck.reason) {
      setNotice({ type: 'error', text: liveBypassCheck.reason });
      return;
    }
    if (hasZeroOrLowCoins) {
      setNotice({
        type: 'error',
        text: t.zeroCoinsNotice,
      });
      return;
    }

    setBusy(true);
    try {
      await sendPaidP2PChatMessage({
        chat: activeChat,
        senderId: firebaseUser.uid,
        senderName: profile.account.displayName,
        rawText: draftText,
        coinSettings,
        hasConfirmedOrder,
        lang,
      });
      setDraftText('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send message.';
      if (msg.startsWith('ZERO_COINS') || msg.startsWith('INSUFFICIENT_COINS')) {
        setNotice({ type: 'error', text: t.zeroCoinsNotice });
      } else {
        setNotice({ type: 'error', text: msg });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!firebaseUser || !otherUserId) return;
    setBusy(true);
    setNotice(null);
    try {
      if (iBlockedOther) {
        await unblockP2PUser(firebaseUser.uid, otherUserId);
        setNotice({ type: 'success', text: `Unblocked ${otherUserName}.` });
      } else {
        await blockP2PUser({
          blockerUid: firebaseUser.uid,
          blockedUid: otherUserId,
          blockedName: otherUserName,
          reason: `Blocked inside P2P chat (${activeChat?.listingTitle})`,
        });
        setNotice({ type: 'success', text: `Blocked ${otherUserName}.` });
      }
      const updated = await fetchMyUserBlocks(firebaseUser.uid);
      setMyBlocks(updated);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update block status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || !firebaseUser || !profile) return;
    setBusy(true);
    setNotice(null);
    try {
      await reportP2PChat({
        chat: activeChat,
        reporterId: firebaseUser.uid,
        reporterName: profile.account.displayName,
        reportedUserId: otherUserId,
        reportedUserName: otherUserName,
        reason: reportReason,
      });
      setShowReportBox(false);
      setReportReason('');
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Gabaasni haasaa ergameera. Amma Super Admin qofaatu galmee eeyyamaatiin ilaaluu danda’a.'
            : lang === 'am'
            ? 'የውይይት ሪፖርቱ ተልኳል። አሁን ዋና አስተዳዳሪው በኦዲት መዝገብ ማየት ይችላል።'
            : 'Chat reported. Super Admin can now inspect this reported thread (with an audit log).',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to report chat.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#fcfbf9] rounded-3xl max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#ded7ca]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="bg-[#143521] text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-5 h-5 text-[#f0d494] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold font-display truncate">
                {t.p2pChatsTitle}
              </h2>
              <p className="text-[10px] sm:text-[11px] text-[#cfe0d3] truncate">
                1 {t.coinsLabel} / {coinSettings.charsPerCoin} chars · Private end-to-end (reported only)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenBuyCoins}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-[#f0d494] flex items-center gap-1 min-h-[36px]"
            >
              <Coins className="w-3.5 h-3.5" />
              <span className="font-mono-numbers">{coinBalance}</span>
              <span className="hidden sm:inline">· {t.buyCoinsBtn}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white min-w-[36px] min-h-[36px] flex items-center justify-center"
              aria-label="Close P2P chats"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Two-Pane Chat Area */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT PANE: Conversations List (hidden on mobile when thread is open) */}
          <aside
            className={`${
              activeChat ? 'hidden md:flex' : 'flex'
            } w-full md:w-80 border-r border-[#e5dfd2] bg-white flex-col shrink-0`}
          >
            <div className="p-3 border-b border-[#eee8db] text-xs font-bold text-[#143521] flex items-center justify-between">
              <span>Conversations ({chats.length})</span>
              <span className="text-[10px] text-[#6e7d72]">Unread &amp; Latest</span>
            </div>

            {chats.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6e7d72] space-y-2 my-auto">
                <MessageSquare className="w-7 h-7 text-[#9ca89e] mx-auto" />
                <p>No P2P conversations yet.</p>
                <p className="text-[11px]">
                  Click &ldquo;{t.chatSellerBtn}&rdquo; on any approved P2P listing to start messaging.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto divide-y divide-[#eee8db]">
                {chats.map((c) => {
                  const isBuyer = c.buyerId === firebaseUser?.uid;
                  const unread = isBuyer ? c.unreadByBuyer : c.unreadBySeller;
                  const counterpart = isBuyer ? c.sellerName : c.buyerName;
                  const isActive = c.id === selectedChatId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedChatId(c.id);
                        setNotice(null);
                        setShowReportBox(false);
                      }}
                      className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                        isActive ? 'bg-[#ecf7ed]' : 'hover:bg-[#faf9f6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-[#143521] truncate">
                          {c.listingTitle}
                        </span>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#c2953e] text-white text-[10px] font-bold font-mono-numbers shrink-0">
                            {unread}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#4a574d] flex items-center justify-between gap-2">
                        <span className="truncate">
                          {isBuyer ? 'Seller' : 'Buyer'}: <strong>{counterpart}</strong>
                        </span>
                        {c.isReported && (
                          <span className="px-1.5 py-0.5 rounded bg-[#fef2f2] text-[#991b1b] text-[9px] font-bold">
                            Reported
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6e7d72] truncate">
                        {c.lastMessageText || 'No messages yet'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* RIGHT PANE: Active Thread */}
          <div
            className={`${
              activeChat ? 'flex' : 'hidden md:flex'
            } flex-1 flex-col min-w-0 bg-[#faf9f6]`}
          >
            {!activeChat ? (
              <div className="m-auto p-6 text-center text-xs text-[#6e7d72] space-y-2">
                <MessageSquare className="w-8 h-8 text-[#9ca89e] mx-auto" />
                <p className="font-semibold text-[#143521]">
                  Select a P2P conversation to view messages
                </p>
                <p>
                  Reading messages is always free. Sending costs 1 coin per{' '}
                  {coinSettings.charsPerCoin} characters.
                </p>
              </div>
            ) : (
              <>
                {/* Thread Header + Deal / Safety Controls */}
                <div className="bg-white border-b border-[#e5dfd2] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedChatId(null)}
                      className="md:hidden p-2 rounded-xl bg-[#f4f1ea] text-[#143521] min-w-[36px] min-h-[36px] flex items-center justify-center"
                      aria-label="Back to chats"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#143521] truncate">
                        {activeChat.listingTitle}
                      </div>
                      <div className="text-[11px] text-[#5d6a60] truncate">
                        {isBuyerInActiveChat ? 'Seller' : 'Buyer'}:{' '}
                        <strong className="text-[#143521]">{otherUserName}</strong>
                        {activeChat.approvedPrice ? (
                          <span className="font-mono-numbers">
                            {' '}
                            · {activeChat.approvedPrice.toLocaleString('en-ET')} ETB/{activeChat.listingUnit}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Deal ("Create order") + Report + Block */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]">
                    {isBuyerInActiveChat && onCreateOrderFromChat && (
                      <button
                        type="button"
                        onClick={() => onCreateOrderFromChat(activeChat)}
                        className="px-3 py-1.5 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white font-bold flex items-center gap-1 min-h-[36px]"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 text-[#f0d494]" />
                        <span>{t.createOrderDealBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowReportBox((v) => !v)}
                      className="px-2.5 py-1.5 rounded-xl border border-[#f0c4c4] text-[#991b1b] font-bold flex items-center gap-1 min-h-[36px]"
                      title="Report Chat"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Report</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleToggleBlock}
                      className={`px-2.5 py-1.5 rounded-xl border font-bold flex items-center gap-1 min-h-[36px] ${
                        iBlockedOther
                          ? 'bg-[#fef2f2] border-[#991b1b] text-[#991b1b]'
                          : 'border-[#d6cec0] text-[#4a574d] hover:bg-[#f4f1ea]'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{iBlockedOther ? 'Unblock' : 'Block'}</span>
                    </button>
                  </div>
                </div>

                {/* Anti-Bypass / Confirmed Status Banner */}
                {hasConfirmedOrder ? (
                  <div className="px-4 py-2 bg-[#ecf7ed] border-b border-[#c4e4c8] text-[11px] text-[#1e582e] flex items-center gap-2 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Platform escrow order confirmed. Direct contact details are unlocked for coordination.
                    </span>
                  </div>
                ) : (
                  <div className="px-4 py-2 bg-[#fdf8ec] border-b border-[#e5c987] text-[11px] text-[#8a6116] flex items-center gap-2 shrink-0">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'om'
                        ? 'Nageenyaaf: hanga ajajni Escrow mirkanaa’utti bilbila, WhatsApp, Telegram ykn imeelii hin ergin.'
                        : lang === 'am'
                        ? 'ለደህንነት፡ ትዕዛዝ እስኪጸድቅ ድረስ ስልክ፣ WhatsApp፣ Telegram ወይም ኢሜይል አይላኩ።'
                        : 'Anti-bypass active: Phone numbers, WhatsApp/Telegram links, and emails are blocked until order confirmation.'}
                    </span>
                  </div>
                )}

                {/* Report Box */}
                {showReportBox && (
                  <form
                    onSubmit={handleSubmitReport}
                    className="p-3 bg-[#fef2f2] border-b border-[#fecaca] space-y-2 text-xs shrink-0"
                  >
                    <div className="font-bold text-[#991b1b]">
                      Report {otherUserName} &amp; this P2P conversation to Super Admin
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        placeholder="Describe harassment, scam, or bypass attempt..."
                        className="flex-1 px-3 py-2 bg-white border border-[#fecaca] rounded-xl"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 bg-[#991b1b] text-white font-bold rounded-xl min-h-[38px]"
                      >
                        Submit Report
                      </button>
                    </div>
                  </form>
                )}

                {/* Notices */}
                {notice && (
                  <div
                    className={`mx-3 mt-2.5 p-2.5 rounded-xl text-xs flex items-center gap-2 shrink-0 ${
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
                    <span className="flex-1">{notice.text}</span>
                    {hasZeroOrLowCoins && notice.type === 'error' && (
                      <button
                        type="button"
                        onClick={onOpenBuyCoins}
                        className="px-2.5 py-1 bg-[#143521] text-white rounded-lg font-bold shrink-0"
                      >
                        {t.buyCoinsBtn}
                      </button>
                    )}
                  </div>
                )}

                {/* Messages Feed (Always readable even at 0 coins) */}
                <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
                  {messages.length === 0 ? (
                    <div className="text-center text-xs text-[#6e7d72] py-10">
                      Start the conversation about <strong>{activeChat.listingTitle}</strong>.
                    </div>
                  ) : (
                    messages.map((m) => {
                      if (m.isSystem) {
                        return (
                          <div key={m.id} className="flex justify-center">
                            <div className="px-3 py-1.5 rounded-xl bg-[#f1ede4] border border-[#ded7ca] text-[11px] text-[#4a574d] text-center max-w-md">
                              {m.text}
                            </div>
                          </div>
                        );
                      }
                      const isMine = m.senderId === firebaseUser?.uid;
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs ${
                              isMine
                                ? 'bg-[#143521] text-white rounded-br-xs'
                                : 'bg-white border border-[#ded7ca] text-[#1a221b] rounded-bl-xs'
                            }`}
                          >
                            <div
                              className={`text-[10px] font-bold mb-0.5 ${
                                isMine ? 'text-[#f0d494]' : 'text-[#6e7d72]'
                              }`}
                            >
                              {isMine ? 'You' : m.senderName}
                            </div>
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                            <div
                              className={`text-[9px] mt-1 font-mono-numbers flex items-center justify-end gap-2 ${
                                isMine ? 'text-[#cfe0d3]' : 'text-[#8a948c]'
                              }`}
                            >
                              <span>{m.coinCost} coin</span>
                              <span>·</span>
                              <span>
                                {new Date(m.createdAtMs || m.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Composer Footer */}
                <div className="bg-white border-t border-[#e5dfd2] p-3 space-y-2 shrink-0">
                  {isSuspended ? (
                    <div className="p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] font-semibold flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>Your account is suspended from sending chat messages.</span>
                    </div>
                  ) : iBlockedOther ? (
                    <div className="p-3 rounded-xl bg-[#f4f1ea] text-xs text-[#5d6a60] flex items-center justify-between gap-2">
                      <span>You blocked {otherUserName}. Unblock to send messages.</span>
                      <button
                        type="button"
                        onClick={handleToggleBlock}
                        className="px-3 py-1.5 bg-[#143521] text-white font-bold rounded-lg"
                      >
                        Unblock
                      </button>
                    </div>
                  ) : coinBalance === 0 ? (
                    <div className="p-3 rounded-xl bg-[#fdf8ec] border border-[#e5c987] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#8a6116] font-semibold">{t.zeroCoinsNotice}</span>
                      <button
                        type="button"
                        onClick={onOpenBuyCoins}
                        className="px-4 py-2 bg-[#143521] text-white font-bold rounded-xl min-h-[40px] flex items-center gap-1.5"
                      >
                        <Coins className="w-3.5 h-3.5 text-[#f0d494]" />
                        <span>{t.buyCoinsBtn}</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleSendMessage} className="space-y-2">
                      {liveBypassCheck.blocked && liveBypassCheck.reason && (
                        <div className="p-2 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[11px] text-[#991b1b] font-semibold flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{liveBypassCheck.reason}</span>
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <textarea
                          rows={2}
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          placeholder={
                            lang === 'om'
                              ? 'Ergaa barreeffamaa qofa barreessi...'
                              : lang === 'am'
                              ? 'የጽሑፍ መልዕክት ብቻ ይጻፉ...'
                              : 'Write text message (no phone/links before order)...'
                          }
                          className="flex-1 px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-[#143521]"
                        />
                        <button
                          type="submit"
                          disabled={
                            busy ||
                            !draftText.trim() ||
                            liveBypassCheck.blocked ||
                            hasZeroOrLowCoins ||
                            exceedsMaxChars
                          }
                          className="px-4 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[44px] flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                        >
                          <Send className="w-4 h-4" />
                          <span className="text-xs">Send</span>
                        </button>
                      </div>

                      {/* Live Unicode Character Counter + Live Coin Cost */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5d6a60]">
                        <span className="font-mono-numbers">
                          Chars:{' '}
                          <strong className={exceedsMaxChars ? 'text-[#991b1b]' : 'text-[#143521]'}>
                            {charCount}
                          </strong>{' '}
                          / {coinSettings.maxMessageChars} (1 coin / {coinSettings.charsPerCoin} chars)
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-mono-numbers font-bold ${
                              hasZeroOrLowCoins
                                ? 'bg-[#fef2f2] text-[#991b1b]'
                                : 'bg-[#ecf7ed] text-[#1e582e]'
                            }`}
                          >
                            Cost: {coinCost} {t.coinsLabel}
                          </span>
                          {hasZeroOrLowCoins && draftText.trim() && (
                            <button
                              type="button"
                              onClick={onOpenBuyCoins}
                              className="font-bold text-[#9a6f1e] underline"
                            >
                              {t.buyCoinsBtn}
                            </button>
                          )}
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

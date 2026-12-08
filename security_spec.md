# Jimaa Hararge Security Specification (Payload-First Security TDD)

## 1. Data Invariants
1. **Admin Authority**: Only the bootstrapped Super Admin (`ibsannaji@gmail.com` with `email_verified == true`) or UIDs registered in `/admins/{uid}` have Super Admin privileges.
2. **No Self-Assigned Privileges**: A user cannot create or update their `/users/{uid}` document with `role == 'super_admin'`, nor approve their own `supplier`, `agent`, or `b2b_customer` role (`approvalStatus == 'pending'` required on self-registration).
3. **PII Isolation**: Phone numbers, emails, addresses, business licenses, and payout accounts live strictly inside `/users/{uid}/private/{docId}`, accessible only to the owning user (`uid == request.auth.uid`) or Super Admin.
4. **Supplier Data Isolation**: Suppliers can only read/list their own `/supplier_offers` (`supplierId == request.auth.uid`) and orders explicitly assigned to them (`assignedSupplierId == request.auth.uid`). Suppliers cannot view other suppliers' offers, pricing, or orders.
5. **Price Approval Gate**: Only Super Admin can write `/products/{productId}` and publish `approvedRetailPrice` or `approvedWholesalePrice`. Suppliers can only submit `/supplier_offers` with `status == 'pending'`.
6. **Customer & Payment Protection**: Customers can only read/list their own `/orders` (`customerId == request.auth.uid`), `/deliveries`, and `/payments` (`payerId == request.auth.uid`). Only Super Admin can verify/modify payment records or commission payouts.
7. **Temporal Integrity & Immutability**: `createdAt == request.time` on creation, `createdAt` immutable on update, `updatedAt == request.time` on all mutations.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Role Escalation on Registration**: User creates `/users/attacker1` with `{ role: "super_admin", approvalStatus: "approved" }`.
2. **Self-Approval Attack**: Supplier updates `/users/supplier1` changing `approvalStatus` from `"pending"` to `"approved"`.
3. **Ghost Field Injection (Shadow Update)**: User creates `/users/u1` with an extra field `{ isVerifiedAdmin: true }`.
4. **PII Cross-Read**: Customer A attempts `get(/users/customerB/private/pii)`.
5. **Supplier Cross-Read**: Supplier A attempts `list(/supplier_offers)` without `where("supplierId", "==", supplierA_uid)` or attempts `get(/supplier_offers/supplierB_offer1)`.
6. **Direct Catalog Price Hijack**: Supplier attempts `update(/products/jh-001)` to set `approvedRetailPrice: 1`.
7. **Pre-Approved Offer Injection**: Supplier creates `/supplier_offers/offer1` with `{ status: "approved" }`.
8. **Order Identity Spoofing**: Customer A creates `/orders/ord1` with `{ customerId: "customerB" }`.
9. **Payment Forgery**: Customer A attempts `create(/payments/pay1)` with `{ status: "verified", amount: 50000 }`.
10. **Commission Tampering**: Agent attempts `update(/commissions/comm1)` changing `status` to `"paid"` or `commissionAmount` to `999999`.
11. **ID Poisoning**: Attacker creates `/orders/invalid$id_with_1500_chars...` (fails `isValidId()`).
12. **Unverified Email Spoof**: User with `email: "ibsannaji@gmail.com"` and `email_verified: false` attempts Super Admin action.

## 3. Phase 6 P2P Marketplace Invariants
1. **Peer Seller Fee + Admin Approval Gate**: `peer_seller` pays Telebirr registration fee (`PENDING_PAYMENT_REVIEW` -> `ACTIVE`) and requires `approvalStatus == 'approved'` plus `isSuspended != true` before creating or updating `/p2p_listings`.
2. **P2P Price Approval Gate**: Sellers submit `sellerPrice` with `approvalStatus: 'PENDING_APPROVAL'` and `approvedPrice: null`. Only `SUPER_ADMIN` can approve and set `approvedPrice`. Public buyers can list/read only `APPROVED`, `isActive == true`, `sellerSuspended == false` listings.
3. **Platform-Only Ordering & Phone Privacy**: No phone numbers exist on `/p2p_listings` or `/p2p_orders`. Contact PII (`/p2p_orders/{orderId}/private/contact`) is unreadable to both buyer and seller until Admin confirms escrow (`CONFIRMED_ESCROW_HELD` or later).
4. **Escrow Integrity**: Buyer payment creates `p2p_escrow` (`BUYER_PAID`) with locked `/p2p_used_tx_ids/{txId}` and private screenshot (`p2p_escrow_proofs/{buyerUid}/...`). Only Admin marks `ADMIN_RECEIVED` and `PAYOUT_COMPLETED` using the Admin-configured P2P commission rate.
5. **Ratings & Seller Suspension**: Only owning buyers of completed P2P orders can rate sellers once (`rating-${orderId}`). Reports in `/p2p_reports` stay private to reporter and Super Admin. Super Admin can suspend/unsuspend sellers, hiding their listings.

## 4. Phase 7 Coin Wallet & Paid P2P Chat Invariants
1. **Coin Rules & Pricing**: Coin settings (`/settings/coins`: `coinPriceETB = 10`, `charsPerCoin = 160`, `receivingNumber = '0944 615 768'`, `maxMessageChars = 1600`, `sendCooldownSeconds = 3`) are editable ONLY by Super Admin.
2. **Wallet & Ledger Protection**: Users can read ONLY their own `/coin_wallets/{uid}` and `/coin_ledger`. Self-creation allows `balance == 0` only. Direct balance increments or ledger tampering return `PERMISSION_DENIED`.
3. **Atomic Message Payment Lock**: Sending a paid message requires a single Firestore `writeBatch` tying `p2p_chats/{chatId}/messages/{messageId}`, `coin_ledger/{ledgerId}` (`entryType == 'SPEND'`), and `coin_wallets/{uid}` (`balance == oldBalance - coinCost`) via `getAfter` cross-checks — no free message, no unlinked coin loss.
4. **Coin Purchase Gate**: Only `TELEBIRR` and `EBIRR` allowed; `/coin_used_tx_ids/{txId}` prevents transaction ID reuse; screenshots live in private `/coin_purchase_proofs/{uid}/...`; user must accept Draft Coin Terms before purchasing; only `SUPER_ADMIN` approves & credits purchased coins.
5. **Private Chat Privacy & Reported Chat Audit**: `/p2p_chats` and `/messages` are strictly readable ONLY by their two participants. `SUPER_ADMIN` can read a chat/thread ONLY when `isReported == true`, and opening it appends an immutable log to `/chat_admin_read_logs`. Blocked or suspended users cannot send messages.

## 5. Phase 8 Basmati (Dried Khat) Catalog & Media Gallery Invariants
1. **Product Separation & Zero-Price-Invention**: All 5 Basmati grades (`bas-001`..`bas-005`: Green No. 1, Dheebottu, Lammaffaa, Harari Gurguddoo, Harari Xixiqqoo) are sold by `kg` only (`category == 'basmati'`). Existing 7 fresh products remain unmodified. Prices stay strictly `null` ("Gatii gaafadhu") until an approved supplier submits a price and `SUPER_ADMIN` approves it.
2. **Public View Gate on Media**: Visitors and customers can read ONLY `/basmati_media` items where `approvalStatus == 'APPROVED'` and `isHidden == false`. Pending, rejected, or hidden items remain private to the uploading supplier and `SUPER_ADMIN`.
3. **Upload & Ownership Rules**: Only `SUPER_ADMIN` (auto-`APPROVED`, allowed `scope in ['page', 'grade']`) and verified approved suppliers (`scope == 'grade'` for grades listed in their `productsSupplied` or assigned `approvedSupplierId`, always created as `approvalStatus == 'PENDING'` and `isHidden == false`) can upload. Suppliers can update/delete ONLY their own uploads (`uploaderUid == request.auth.uid`) and cannot self-approve (`approvalStatus` and `isHidden` immutable by suppliers).
4. **Media Limits & Storage Rules**: `storage.rules` enforces `/basmati_media/{uploaderUid}/{fileName}` and `/basmati_media_thumbs/{uploaderUid}/{fileName}`: photos strictly `image/(jpeg|jpg|png|webp)` `<= 10 MB`; videos strictly `video/mp4` `<= 50 MB` (plus `<= 60s` client duration check); external video links strictly allowlist `https:` YouTube/TikTok embeds only.
5. **Policy Compliance**: No health claims or export claims anywhere on Basmati catalog, metadata, or UI.

## 6. Phase 9 Trust, Verification, Directory & Daily Price Board Invariants
1. **Phone Auth + Google Fallback**: `isVerifiedUser()` in `firestore.rules` and `storage.rules` permits Firebase Phone Auth (`request.auth.token.phone_number != null`) as well as verified Google accounts (`request.auth.token.email_verified == true`), while `isAdmin()` STRICTLY requires `request.auth.token.email_verified == true` so phone-only accounts can never spoof Super Admin.
2. **Admin-Only Verification Lifecycle**: Accounts default to `verificationStatus == 'UNVERIFIED'`. ONLY `SUPER_ADMIN` can transition `verificationStatus` between `UNVERIFIED`, `VERIFIED` ("Mirkanaa'e"), and `SUSPENDED` on `/users/{uid}` and `/seller_profiles/{uid}`.
3. **Verified Supplier Gate**: `isApprovedSupplier()` and `isApprovedPeerSeller()` require `verificationStatus == 'VERIFIED'` (in addition to `accountStatus == 'ACTIVE'`, `approvalStatus == 'approved'`, and `isSuspended != true`). Unverified or suspended suppliers are blocked at database rules from creating `/supplier_offers`, `/basmati_media`, or `/p2p_listings`.
4. **Private Identity Docs (`/identity_docs/{uid}/...`) & Zero PII Leaks**: Optional ID photos are uploaded only by the verified owner (images <= 5 MB) to private Firebase Storage and readable ONLY by `SUPER_ADMIN`. `/users/{uid}/private/pii` stores `businessType`, `licenseNumber` (TIN), `phone`, `email`, and `idPhotoPath` strictly isolated from public reads. Public `/seller_profiles/{uid}` contains zero phone, email, ID number, or ID photo URL.
5. **Admin-Only Daily Price Board & 30-Day Approved Price History**: `/daily_price_board` ("Gatii guyyaa" reference prices per grade/market/date/sourceNote) and `/approved_price_history` (30-day approved supplier price records) are publicly readable and strictly writable ONLY by `SUPER_ADMIN`. `/approved_directory_offers` mirrors ONLY admin-approved supplier offers (zero pending/rejected quotes).
6. **Pre-Confirmation Contact Privacy**: No open phone numbers appear on public catalog, directory, Basmati, seller profile, or contact screens. Pre-order communication runs through Phase 7 Coins Chat (`/p2p_chats`). Order contact PII (`/orders/{orderId}/private/contact` for assigned suppliers, and `/p2p_orders/{orderId}/private/contact` for buyers/sellers) unlocks ONLY after order confirmation.

### Phase 9 Security & Feature Test Checklist
- [ ] Phone Auth sign-up renders OTP verification flow; Google fallback button signs in if SMS fails.
- [ ] Optional ID photo upload writes to `/identity_docs/{uid}/...` and returns `PERMISSION_DENIED` to any non-`SUPER_ADMIN` reader.
- [ ] Non-admin attempt to update `verificationStatus` to `VERIFIED` on `/users/{uid}` or `/seller_profiles/{uid}` returns `PERMISSION_DENIED`.
- [ ] `UNVERIFIED` or `SUSPENDED` supplier attempt to create `/supplier_offers` or `/p2p_listings` returns `PERMISSION_DENIED`.
- [ ] Seller Profile view shows display name, town, grades supplied, `"Mirkanaa'e"` badge, average rating, completed orders count — with ZERO phone, email, or TIN/ID fields.
- [ ] Non-admin write to `/daily_price_board` or `/approved_price_history` returns `PERMISSION_DENIED`.
- [ ] Pre-confirmed order denies supplier access to `/orders/{orderId}/private/contact`; post-confirmation (`confirmed`+) permits read.

## 7. Phase 10 Live Events (Scheduled Live Shows) Invariants
1. **Verified Supplier + Admin Creation Gate**: Only `VERIFIED` approved non-suspended suppliers (`isApprovedSupplier() && isActiveAccount() && isNotSuspended()`) and `SUPER_ADMIN` (`isAdmin()`) can create `/live_events`. Supplier-created events MUST start with `approvalStatus == 'PENDING'` and `isHidden == false`.
2. **Public Visibility Gate**: Public visitors and logged-in buyers can read/list ONLY `/live_events` where `approvalStatus == 'APPROVED'` and `isHidden == false`. Pending, rejected, or hidden events remain strictly isolated to the owning supplier and `SUPER_ADMIN`.
3. **Strict Ownership & Non-Tampering**: Suppliers can update ONLY their own events (`supplierId == request.auth.uid`) and only content/schedule fields (`title`, `description`, `scheduledAt`, `scheduledAtMs`, `liveState`, `platform`, `sourceUrl`, `embedUrl`, `thumbnailUrl`, `updatedAt`) — never `approvalStatus`, `isHidden`, `adminNote`, or `supplierId`. Only `SUPER_ADMIN` approves/rejects, hides/unhides, or deletes others' events.
4. **No Autoplay With Sound & HTTPS Allowlist**: Stream links strictly validate `https://` URLs on YouTube, TikTok, or Facebook Live only; embeds disable autoplay with audio (`autoplay=0&mute=1` / click-to-load iframe).
5. **No Invented Prices & Order Tracking Integrity**: Live event product pricing reads strictly from `/products` (`approvedRetailPrice` / `approvedWholesalePrice`), showing `"Gatii gaafadhu"` when `null`. Reminders (`/live_event_reminders/{eventId}_{uid}`) and order clicks (`/live_event_clicks`) belong to `request.auth.uid`, are immutable against tampering, and `/live_event_reports` stay private to reporter and `SUPER_ADMIN`.

### Phase 10 Security & Feature Test Checklist
- [ ] Unverified or non-supplier user attempting `create(/live_events/{id})` returns `PERMISSION_DENIED`.
- [ ] Supplier attempting `create(/live_events/{id})` with `approvalStatus: 'APPROVED'` returns `PERMISSION_DENIED`.
- [ ] Public/buyer attempting `get` or `list` on `PENDING` or `isHidden == true` live event returns `PERMISSION_DENIED`.
- [ ] Supplier A attempting to update or delete Supplier B's live event returns `PERMISSION_DENIED`.
- [ ] Public Live Event page shows `"Gatii gaafadhu"` when featured product has `approvedRetailPrice == null` and renders stream embed without autoplay audio.
- [ ] Logged-in user `"Remind me"` toggle persists `/live_event_reminders/{eventId}_{uid}` and displays in Admin per-event analytics alongside order clicks and orders created (`liveEventId`).
- [ ] Report modal submits `/live_event_reports` (`OPEN`) visible only to reporter and `SUPER_ADMIN`.

## 8. Phase 11 Subscription Plans, Featured Listings & Sponsor Banners Invariants
1. **Zero Hardcoded Prices & Free Core Preserved**: All `PREMIUM` monthly/yearly plan prices and `Featured Listing` placement/duration prices live exclusively in `/settings/monetization`, editable ONLY by `SUPER_ADMIN`. Unconfigured prices remain `null` until Admin sets them. `FREE` tier always preserves 100% of existing core marketplace features.
2. **Subscription Ownership & Payment Privacy**: `/subscriptions/{subId}` (including Telebirr/EBIRR transaction IDs and `/monetization_proofs/{uid}/...` screenshots) are readable strictly by the owning user (`userId == request.auth.uid`) and `SUPER_ADMIN`. Transaction ID reuse is blocked across accounts and requests by `/monetization_used_tx_ids/{txId}`. Only `SUPER_ADMIN` can activate a `PREMIUM` subscription or set `startDate`/`expiryDate`; expired subscriptions downgrade automatically to `FREE` without deleting any records.
3. **Non-PII Public Search Priority Badge**: Public directory priority sorting reads non-PII `/premium_badges/{uid}` (`plan: 'FREE' | 'PREMIUM'`, `expiryAtMs`), writable ONLY by `SUPER_ADMIN` (with expiry-gated downgrade to `'FREE'`). Zero payment details or PII exist in `/premium_badges`.
4. **Featured Listings ("Filatamaa") Privacy Separation**: Supplier payment proofs stay isolated inside private `/featured_requests/{reqId}` (readable only by owning `VERIFIED` supplier & `SUPER_ADMIN`). Only `SUPER_ADMIN` approves a request to publish a clean public `/featured_listings/{slotId}` slot (`approvalStatus == 'APPROVED'`, `startAtMs`, `endAtMs`). Active slots expire automatically when `now > endAtMs` and rotate fairly among paying suppliers.
5. **Admin-Only Sponsor Banners ("Beeksisa")**: Only `SUPER_ADMIN` can create, edit, upload (`/sponsor_banners/...`), toggle, or delete `/sponsor_banners` or `/banner_revenues`. Self-serve advertising is strictly disabled at Firestore and Storage rules; external links validate `https://` only; zero health or export claims appear anywhere.

### Phase 11 Security & Feature Test Checklist
- [ ] Non-admin attempting to write `/settings/monetization`, `/sponsor_banners`, or `/banner_revenues` returns `PERMISSION_DENIED`.
- [ ] Customer A or Visitor attempting `get` or `list` on Customer B's `/subscriptions`, `/featured_requests`, or `/storage/monetization_proofs/...` returns `PERMISSION_DENIED`.
- [ ] User attempting to create `/subscriptions/{id}` with `status: 'ACTIVE'` or `plan: 'FREE'` (self-upgrade) or a reused `transactionId` returns `PERMISSION_DENIED`.
- [ ] Unverified or non-supplier user attempting `create(/featured_requests/{id})` returns `PERMISSION_DENIED`.
- [ ] Public `/featured_listings` and `/premium_badges` contain ZERO transaction IDs, screenshots, or user PII.
- [ ] Expired `PREMIUM` subscription displays 7-day expiry notice beforehand and auto-downgrades to `FREE` upon expiry with all existing user data intact.
- [ ] Admin Financial Reports & CSV export reflect active subscribers, new/expired this month, MRR, featured income, banner income, and expiring soon (<= 7 days).

## 9. Final Phase Whole-Platform Hardening Invariants (Phases 1–12)
1. **TxID Ownership Isolation**: `allow get` on `/used_tx_ids`, `/p2p_used_tx_ids`, `/coin_used_tx_ids`, and `/monetization_used_tx_ids` permits reads only when the document does not exist yet (`resource == null`), is owned by `request.auth.uid`, or requester is `SUPER_ADMIN` — preventing TxID/ownerUid enumeration while keeping duplicate TxID protection enforced.
2. **Terminal Double-Approval Locks**: `firestore.rules` AND atomic client `runTransaction()` checks block re-approving already `APPROVED`/`ACTIVE` `/registration_proofs`, `/coin_purchases`, `/subscriptions`, `/featured_requests`, and `/p2p_escrow` records, eliminating duplicate coin credits, duplicate seller payouts, or double activation.
3. **Order-Backed Chat Anti-Bypass Lock**: Non-admin participants cannot flip `hasConfirmedOrder` to `true` on `/p2p_chats/{chatId}` unless `linkedOrderId` references an existing `/p2p_orders` document owned by the chat's buyer and seller with escrow confirmed (`CONFIRMED_ESCROW_HELD` or later).
4. **Immutable Admin Audit Log (`/admin_audit_logs`)**: Every Super Admin approval, verification change, price approval, order/escrow transition, commission/coin/monetization rate update, moderation decision, and data export writes an append-only `/admin_audit_logs/{logId}` document (`allow update, delete: if false;`).
5. **Legal Consent & Rate Limiting**: Registration records `legalTermsAcceptedAt` and `privacyAcceptedAt`; OTP SMS sends, email/Google sign-in attempts, and media uploads are rate-limited cleanly; optional Firebase App Check protects Firebase endpoints when `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` is configured.
6. **Storage Bucket Anti-Enumeration**: Public catalog asset folders (`/p2p_listings`, `/basmati_media`, `/basmati_media_thumbs`, `/sponsor_banners`) allow direct object `get` for verified download URLs while denying bucket directory `list` (`allow list: if false`); all payment screenshots and ID photos stay private to owner (or `SUPER_ADMIN` only for IDs).


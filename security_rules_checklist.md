# Phase 2 Firestore Security Rules & Verification Checklist

This checklist verifies the security requirements enforced in `firestore.rules` (deployed to Firestore database `ai-studio-jimaaharargeshop-b6d4bd1e-b273-4a1d-ae12-9b1dfd288bc4`).

---

## 1. Supplier Account & Profile Isolation (`/users/{uid}` & `/users/{uid}/private/pii`)

- [ ] **Create Supplier Profile (Owner):** Signed-in verified Google user `uid = supA` creates `/users/supA` with `role: 'supplier'`, `approvalStatus: 'pending'`, and `/users/supA/private/pii` with `town` (default `Booke`) and `productsSupplied` -> **ALLOWED**.
- [ ] **Self-Approval Escalation Blocked:** Signed-in user `supA` attempts to create `/users/supA` with `role: 'supplier'` and `approvalStatus: 'approved'`, or update their existing doc to `approvalStatus: 'approved'` or `role: 'super_admin'` -> **DENIED**.
- [ ] **Cross-Supplier Read/Write Blocked:** Supplier `supA` attempts to `get` or `update` `/users/supB` or `/users/supB/private/pii`, or `list` `/users` -> **DENIED**.

## 2. Supplier Price Submissions (`/supplier_offers/{offerId}`)

- [ ] **Pending Supplier Blocked:** Supplier `supPending` (`approvalStatus: 'pending'`) or `supRejected` (`approvalStatus: 'rejected'`) attempts to `create` `/supplier_offers/off-1` -> **DENIED** by `isApprovedSupplier()`.
- [ ] **Approved Supplier Creates Pending Submission:** Approved Supplier `supA` (`approvalStatus: 'approved'`) creates `/supplier_offers/off-1` with `supplierId: 'supA'`, `status: 'PENDING_APPROVAL'`, valid `productId` existing in `/products` -> **ALLOWED**.
- [ ] **Approved Supplier Cannot Self-Publish Price:** Approved Supplier `supA` attempts to create or update `/supplier_offers/off-1` with `status: 'approved'` or modify `approvedWholesalePrice` / `approvedRetailPrice` / `adminNote` -> **DENIED**.
- [ ] **Cross-Supplier Submission Read/Write Blocked:** Supplier `supA` queries `supplier_offers` where `supplierId == 'supB'` or gets `off-of-supB` -> **DENIED**.

## 3. Customer Read-Only Approved Published Prices (`/products` & `/supplier_offers`)

- [ ] **Public / Customer Cannot Read Unapproved Offers:** Customer or unauthenticated user attempts `get` or `list` on `/supplier_offers` -> **DENIED**.
- [ ] **Public / Customer Reads Active Catalog Only:** Customer queries `/products` with `where('isActive', '==', true)` -> **ALLOWED**. Deactivated products (`isActive == false`) are **DENIED** to non-admin reads (`allow get/list` requires `isActive == true || isAdmin()`).
- [ ] **Unapproved Products Show "Gatii gaafadhu":** When `approvedRetailPrice == null` and `approvedWholesalePrice == null`, UI renders `"Gatii gaafadhu"` and never invents/hardcodes prices.

## 4. Super Admin Only Approvals (`/users`, `/supplier_offers`, `/products`)

- [ ] **Non-Admin Blocked from Approving Suppliers:** Supplier, Agent, B2B Customer, or B2C Customer attempts to update `/users/{uid}` `approvalStatus` -> **DENIED**.
- [ ] **Non-Admin Blocked from Approving Prices or Updating Catalog:** Any non-`SUPER_ADMIN` user attempts to write `/products/{productId}` or approve `/supplier_offers/{offerId}` -> **DENIED**.
- [ ] **Super Admin Approves Supplier:** Signed-in `SUPER_ADMIN` updates `/users/supA` `approvalStatus` to `'approved'` or `'rejected'` -> **ALLOWED**.
- [ ] **Super Admin Approves/Edits/Rejects Offer & Publishes Catalog Price:** Signed-in `SUPER_ADMIN` updates `/supplier_offers/{offerId}` (`status: 'approved' | 'rejected'`, `approvedWholesalePrice`, `approvedRetailPrice`, `adminNote`, `reviewedBy`, `reviewedAt`) and writes published prices to `/products/{productId}` -> **ALLOWED**.

---

## Manual End-to-End Test Walkthrough

1. **Product Catalog Setup (Admin):**
   - Open **Admin** -> Sign in with Super Admin Google account -> **Sync Catalog to Firestore** -> open **Catalog** tab.
   - Verify all 7 varieties (`Shafaa Madhichoo`, `Shafaa Booke`, `Maxxagasha`, `Liyyu`, `Niqili`, `Galamsoo` as `firii`; `Tacoree` as `kg`) start with `"Gatii gaafadhu"`.
   - Click **Deactivate** on one variety, refresh B2C/B2B pages, confirm it disappears; click **Activate** to restore it.
2. **Supplier Registration & Approval:**
   - Open **Portal** with a test Google account -> choose **Supplier**, enter full name, phone/WhatsApp, keep/edit town (`Booke`), check products supplied -> submit.
   - Confirm status starts as `pending` and price form is locked.
   - In **Admin -> Users & Roles**, confirm town (`Booke`) and `Products Supplied` appear, then click **Approve**.
3. **Price Submission (`PENDING_APPROVAL`) & Admin Decision History:**
   - Refresh **Portal** as the approved Supplier -> submit B2B price, B2C price, and daily available quantity for a variety -> confirm it saves as `PENDING_APPROVAL` and does NOT appear on B2C/B2B pages yet.
   - In **Admin -> Price Queue**, adjust final B2B/B2C price if desired, enter an **Admin Decision Note**, and click **Approve & Publish** (or **Reject**).
   - Verify B2C and B2B pages now display the final admin-approved price, and both **Admin -> Price Queue (Submission & Decision History)** and **Supplier Portal** show the submission, final approved price, and Admin note.

---

# Phase 3 Order Security Rules & Verification Checklist

The following rules are enforced in `firestore.rules` and verified for B2C Orders, B2B Multi-Item Orders, WhatsApp Orders, and Agent Totals:

## 1. Customer Order Isolation (`/orders/{orderId}` & `/orders/{orderId}/private/contact`)

- [ ] **Customer Reads Own Orders Only:** Signed-in B2C or B2B customer (`uid = custA`) queries `/orders` with `where('customerId', '==', 'custA')` -> **ALLOWED**.
- [ ] **Cross-Customer Read Blocked:** Customer `custA` attempts `get` on `/orders/ord-of-custB` or queries `where('customerId', '==', 'custB')` -> **DENIED**.
- [ ] **No Fake Prices or Forged Status on Create:** Non-admin `create` on `/orders/{orderId}` must have `status in ['pending', 'PRICE_REQUEST']`, `channel in ['WEBSITE', 'WHATSAPP', 'website', 'whatsapp']`, `assignedSupplierId == null`, and MUST NOT include `customerPhone` on the main order document -> **ENFORCED**.

## 2. Supplier Strict Privacy (`/orders/{orderId}` & `/orders/{orderId}/private/contact`)

- [ ] **Supplier Reads Assigned Orders Only:** Approved Supplier `supA` queries `/orders` with `where('assignedSupplierId', '==', 'supA')` -> **ALLOWED** (returns product, items, quantity, delivery area, preferred time, status).
- [ ] **Supplier Read of Customer Phone Blocked:** Supplier `supA` attempts `get` on `/orders/{orderId}/private/contact` -> **DENIED** (only `customerId`, linked `agentId`, and `isAdmin()` may read `/orders/{orderId}/private/contact`).
- [ ] **Supplier Read of Unassigned Orders Blocked:** Supplier `supA` attempts `get` on an unassigned order or an order assigned to `supB` -> **DENIED**.

## 3. Agent Scope (`/orders/{orderId}` & `/agent_codes/{code}`)

- [ ] **Agent Reads Own Customers' Orders Only:** Approved Agent `agtA` queries `/orders` with `where('agentId', '==', 'agtA')` -> **ALLOWED** (powers Agent Totals and Agent order history).
- [ ] **Cross-Agent Read Blocked:** Agent `agtA` queries orders where `agentId == 'agtB'` or all `/orders` -> **DENIED**.

## 4. Super Admin Only Status Flow & Supplier Assignment

- [ ] **Non-Admin Update Blocked:** Customer, Supplier, or Agent attempts to `update` `/orders/{orderId}` (status, assignedSupplierId, statusHistory) -> **DENIED** (`allow update: if isAdmin()`).
- [ ] **Super Admin Status Flow & Assignment Allowed:** Signed-in `SUPER_ADMIN` (`ibsannaji@gmail.com`) updates `status` (`PRICE_REQUEST` / `pending` Eegaa -> `confirmed` Mirkanaa'e -> `in_delivery` Geejjibame -> `completed` Xumurame / `cancelled` Haqame), assigns `assignedSupplierId`, and appends to `statusHistory` -> **ALLOWED**.

---

## Phase 3 End-to-End Test Walkthrough

1. **B2C Order & Unpriced `PRICE_REQUEST` Flow:**
   - Open Retail Shop -> tap **Ask/Order** on an unpriced variety -> Sign in with Google -> choose quantity, delivery area, and **Morning/Evening** (`preferredTime`) -> notice `"Gatii gaafadhu"` -> submit -> confirm order saves in Portal with status `Gatii gaafadhu (PRICE_REQUEST)`.
   - Repeat on an Admin-priced variety -> confirm price is auto-loaded from catalog and order saves as `Eegaa` (`pending`).
2. **WhatsApp Save-First Order (`WHATSAPP`):**
   - Tap **Order via WhatsApp** on any product card or inside the order modal / B2B builder -> confirm the order saves first with `channel = WHATSAPP` and an `orderCode` (e.g. `B2C-...` or `B2B-...`), then opens `https://wa.me/251706615768?text=...` with the order code, product(s), quantity, and unit.
3. **B2B Multi-Product Order, Agent Link & 1-Tap Repeat:**
   - In **Portal**, sign in as an approved B2B Customer (with an Agent code linked during registration or assigned in **Admin -> Users & Roles**).
   - Add 2+ products in the **B2B Multi-Product Order** builder -> submit -> click **Repeat Order** on the saved order card -> verify a new order is created in 1 tap with current catalog prices.
4. **Admin Orders, Manual WhatsApp Order (`WHATSAPP_MANUAL`), Supplier Assignment & Privacy:**
   - In **Admin -> Orders**: test filters (Date, Status, Channel, Product, Customer search), enter a **Manual WhatsApp Order** (`WHATSAPP_MANUAL`), change an order's status through `Eegaa` -> `Mirkanaa'e` -> `Geejjibame` -> `Xumurame` with a note, assign an approved Supplier, and verify **Status Change History** logs timestamp and admin name.
   - Sign in as the assigned Supplier in **Portal**: verify the order displays product, quantity, delivery area, and Morning/Evening time, with **NO customer phone** and **NO status edit buttons**.
5. **Agent Totals (Admin & Agent Views):**
   - Place 2+ non-cancelled orders linked to the same Agent on today's date (plus 1 cancelled order).
   - In **Admin -> Agent Totals** and in the **Agent Portal ("My Customers' Daily Product Totals")**, pick today's date -> verify summed per-product totals (e.g., `2+3 = 5 KG`), customer breakdown list, and exclusion of cancelled orders.

---

# Registration Fee, Telebirr Proof & Private Storage Checklist

The following rules are enforced across `firestore.rules` and `storage.rules`:

## 1. Firebase Storage Private Proof Isolation (`storage.rules`)

- [ ] **Owner Read/Upload Only (`registration_proofs/{userId}/{fileName}`):** Signed-in verified user `uid = userA` uploads an image (`image/png`, `image/jpeg`, `image/webp`, or `image/gif`, `<= 5 MB`) to `registration_proofs/userA/...` -> **ALLOWED**.
- [ ] **Non-Image or Oversized Upload Blocked:** Upload exceeding `5 * 1024 * 1024` bytes or non-`image/*` content type -> **DENIED**.
- [ ] **Cross-User / Supplier / Agent Read Blocked:** Another user (`userB`), approved Supplier, or Agent attempts to `getDownloadURL` or read `registration_proofs/userA/...` -> **DENIED**.
- [ ] **Super Admin Read Allowed:** Signed-in `SUPER_ADMIN` (`ibsannaji@gmail.com`) views any proof screenshot in Admin Review -> **ALLOWED**.

## 2. Registration Fee & Unique Telebirr TxID Rules (`firestore.rules`)

- [ ] **Fee-Required Roles Start `PENDING_PAYMENT_REVIEW`:** When `/settings/registration.fees[role] > 0` (Supplier = `200`, B2B = `200`, B2C = `200`), non-admin `/users/{uid}` create MUST set `accountStatus: 'PENDING_PAYMENT_REVIEW'` -> **ENFORCED**.
- [ ] **Zero-Fee Role Starts `ACTIVE`:** When Agent fee is `0`, Agent registration starts `accountStatus: 'ACTIVE'` without payment proof -> **ENFORCED**.
- [ ] **Duplicate Telebirr Transaction ID Blocked:** User `userB` attempts to create `/used_tx_ids/{txId}` with a Telebirr transaction ID already claimed by `userA` -> **DENIED** (`!exists(/used_tx_ids/{txId})` on create, `resource.data.userId == request.auth.uid` on update for owner resubmission).
- [ ] **Unapproved Payment Cannot Order or Submit Prices:** User with `accountStatus == 'PENDING_PAYMENT_REVIEW'` or `'PAYMENT_REJECTED'` attempts to `create` `/orders/{orderId}` or `/supplier_offers/{offerId}` -> **DENIED** by `isActiveAccount()`.
- [ ] **Proof Isolation (`/registration_proofs/{proofId}`):** Only proof `userId` and `SUPER_ADMIN` can `get`/`list`; only `SUPER_ADMIN` can `update` (`status`, `rejectionReason`, `decisionHistory`).
- [ ] **Fee Settings Admin-Only Write (`/settings/registration`):** Public authenticated users can `get` settings to see current fee and Telebirr account info; only `SUPER_ADMIN` can `write`.

## 3. End-to-End Test Walkthrough (Registration Fee + Telebirr)

1. **Admin Fee & Telebirr Settings:**
   - Open **Admin -> Reg. Fees & Proofs** -> verify default fees (`Supplier: 200`, `B2B: 200`, `B2C: 200`, `Agent: 0` ETB) and Telebirr `0944 615 768` + Account Name. Edit Account Name or fees and click **Save Settings**.
2. **Customer/Supplier Registration with Telebirr Proof:**
   - Sign in with a new test Google account in **Portal**, select **B2C Customer**, **B2B Customer**, or **Supplier**.
   - Click **Copy number** next to `0944 615 768`, enter Telebirr Transaction ID (e.g. `TX12345678`), payment date/time, amount `200`, and upload a `< 5 MB` image screenshot (verify `> 5 MB` or non-image file is rejected).
   - Submit -> confirm status shows `PENDING_PAYMENT_REVIEW` and Orders / Submit Price / Retail Checkout are locked.
3. **Duplicate Transaction ID Rejection:**
   - Sign in with a second test Google account and attempt to register using the exact same `TX12345678` -> confirm submission is blocked with duplicate transaction ID error.
4. **Admin Reject -> Resubmit & Approve -> Active:**
   - In **Admin -> Reg. Fees & Proofs**, view the uploaded screenshot (click to zoom), enter a rejection reason, and click **Reject**.
   - Refresh the user's **Portal** -> confirm `PAYMENT_REJECTED`, rejection reason displayed, and resubmission form works with a new screenshot/TxID.
   - In **Admin -> Reg. Fees & Proofs**, click **Approve** -> verify **Decision History** records admin name and timestamp, user status becomes `ACTIVE` (B2C/B2B can now place orders; Supplier proceeds to Admin Supplier approval).

---

# Phase 4 Security Rules & Verification Checklist (Commissions, Deliveries, Payments, Expenses, Reports)

The following rules are enforced in `firestore.rules` (deployed) and `storage.rules`:

## 1. Admin-Only Settings, Expenses, Reports & Reference Locks (`firestore.rules`)

- [ ] **Commission Settings & Rate History Admin-Only (`/commission_settings`, `/commission_rate_history`):** Customer, Supplier, or Agent attempts to `get`, `list`, or `write` -> **DENIED**. Only `SUPER_ADMIN` (`isAdmin()`) can read/write per-product commission settings and append rate change history.
- [ ] **Expenses Admin-Only (`/expenses/{expenseId}`):** Non-admin user attempts `get`, `list`, `create`, or `delete` -> **DENIED**. Only `SUPER_ADMIN` can manage expenses (`transport`, `data_phone`, `wages`, `other`).
- [ ] **Unique Payment Reference Lock (`/used_payment_refs/{refId}`):** Only `SUPER_ADMIN` can read/write; reusing an existing reference/transaction ID from `/used_payment_refs` or `/used_tx_ids` is blocked.

## 2. Commission Records Isolation (`/commissions/{commissionId}`)

- [ ] **Agent Reads Own Commissions Only:** Approved Agent `agtA` queries `/commissions` with `where('recipientId', '==', 'agtA')` and `where('recipientRole', '==', 'agent')` -> **ALLOWED**.
- [ ] **Agent Cross-Read & Customer/Supplier Read Blocked:** Customer or Supplier queries `/commissions`, or Agent `agtA` queries Agent `agtB` commissions -> **DENIED**.
- [ ] **Admin-Only Commission Creation & `PAID_OUT`:** Non-admin attempts to create or update `/commissions` -> **DENIED**. Cancelled orders never generate commissions; commissions generate automatically ONLY when order is `Xumurame` (`completed`) AND `paymentStatus == 'paid'`.

## 3. Payment Records & Private Payment Screenshots (`/payments` & `storage.rules`)

- [ ] **Customer Reads Own Inbound Payments Only:** Customer `custA` queries `/payments` with `where('direction', '==', 'inbound')` and `where('customerId', '==', 'custA')` -> **ALLOWED**. Cross-customer reads or reading supplier payouts -> **DENIED**.
- [ ] **Supplier Reads Own Payouts Only:** Supplier `supA` queries `/payments` with `where('direction', '==', 'supplier_payout')` and `where('supplierId', '==', 'supA')` -> **ALLOWED**. Customer payment details remain hidden from Suppliers and Agents.
- [ ] **Private Payment Receipt Storage (`payment_proofs/{ownerUid}/{fileName}`):** Image-only (`<= 5 MB`), upload/write strictly by `SUPER_ADMIN`, read strictly by `request.auth.uid == ownerUid || isSuperAdmin()`.

---

## Phase 4 End-to-End Test Walkthrough

1. **Per-Product Commission Settings & "Rate not set" Warning:**
   - Open **Admin -> Commissions** -> before setting a rate on a product, verify all three cards (Supplier, B2B, Agent) show `Rate not set (0)`.
   - Set a fixed ETB/unit rate or percentage rate on a product with an optional note -> click **Save Rate** -> confirm it appears in **Commission Rate Change History**.
2. **Automatic Commission Generation (`Xumurame` + Paid) & Cancelled Exclusion:**
   - Create/pick a B2B order linked to an Agent and assigned to a Supplier. Mark it `cancelled` -> confirm 0 commission records are created.
   - Take an active order: mark it `completed` (`Xumurame`) in **Admin -> Orders** and record full payment in **Admin -> Payments** -> verify `supplier_commission`, `b2b_transaction`, and `agent_referral` records auto-create in **Admin -> Commissions** with status `EARNED` (and `0` + `"Rate not set"` badge if any rate wasn't set).
   - Enter Payout Date & Note and click **Mark PAID_OUT** -> sign in as that Agent in **Portal** and confirm status shows `PAID_OUT` with payout date and note.
3. **Delivery Dispatch (Driver, Time Slot, Batch Fee, `Rakkoo` Note):**
   - Open **Admin -> Deliveries** -> select 2 orders, enter Driver Name + Phone, select `morning`/`evening`, enter a Delivery Fee and test `Total Split Across Batch`, pick status `Qophaa'e` -> **Assign Batch**.
   - Update one delivery to `Konkolaataa irra`, then test `Rakkoo` (confirm note is required), then `Geessame` -> verify linked order status syncs automatically.
4. **Partial Payments, Credit ("Pay After Sales Day"), Overdue, Unique Ref ID & Supplier Payouts:**
   - Open **Admin -> Payments** -> record a partial payment (e.g., half the total) with `Telebirr` or `CBE`, a unique Ref ID, and an optional image receipt (`<= 5 MB`) -> verify customer order shows `partial` and exact remaining balance.
   - Try reusing the same Ref ID -> confirm duplicate Reference ID is blocked.
   - Mark an unpaid order as Credit (`Set Credit Due Date` to a past date) -> confirm **Customer Balances** table and the Customer's Portal show Balance Due + `Xd overdue`.
   - Record a separate **Supplier Payout** -> check **Supplier Balances** decreases and sign in as the Supplier in **Portal** to view the payout and private receipt.
5. **Expenses & Financial Reports (Day / Month + CSV):**
   - Open **Admin -> Expenses** -> record expenses across `transport`, `data/phone`, `wages`, and `other`.
   - Open **Admin -> Financial Reports** -> switch between **By Day**, **By Month**, and **All Time** -> verify Total Sales, Commissions Earned/Paid Out, Delivery Fees, Approved Registration Fees, Expenses, Net Income, Product/Supplier/Agent breakdowns, and Customer/Supplier outstanding balances -> click **Export CSV**.




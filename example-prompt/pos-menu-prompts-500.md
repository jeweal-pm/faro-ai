# GIS POS menu: 500 natural-language prompt ideas

- **Prepared:** 25 November 2026 (Asia/Bangkok)
- **Count:** 500 prompts · 15 menu modules · 33–34 prompts per module
- **Scope:** Read-only discovery ideas based on the actual `/app/pos/menu` tiles. These are candidates for FaroAI; the list does not mean every prompt already works in production.
- **Data safety:** All prompts below request lookup, list, or summary only. No create, edit, approve, cancel, refund, receive, or other write action is included.

## Distribution and duplicate check

- Distribution: POS, Custom, Exchange, Refund, and Reserve have 34 prompts each; the other 10 modules have 33 each (500 total).
- Checked against `short-form-prompt-patterns.md`/`.json`, `birthday-prompt-list.md`, `sales-report-promt.md`, and the earlier 300-prompt menu draft. Existing PO shortcuts, customer-birthday prompts, generic product-name/price prompts, and admin sales-report prompts were not copied into this catalog. The Customer, POS, and Catalog starter lists were revised to focus on distinct module-specific intents; the 200 additions extend those intents without repeating the starter prompts.
- Prompt text is unique in this file after case/whitespace normalization. Similar placeholders (for example, different fields on one record) remain separate only where they ask for a different data field or query result.

## How to read readiness

- **Available** means the project has a matching read MCP capability documented or observed. It still requires the tool to be deployed, approved for the tenant, and authorized for the GIS user.
- **Partly available** means only a narrower read operation exists; prompts outside that exact contract need a new tool or confirmed fields before implementation.
- **Needs GIS read MCP** means the menu exists in GIS, but FaroAI needs a tenant-scoped, permission-checked read tool before these prompts can be implemented safely.
- Placeholders such as `{customer}` or `{date}` are values the user supplies; the system must resolve names against that tenant’s GIS records and must not guess IDs or return another tenant’s data.

## Menu map

| # | Menu module | GIS route | Readiness |
|---:|---|---|---|
| 1 | POS | `/app/pos/posscreen` | Needs GIS read MCP |
| 2 | Custom | `/app/pos/custom/custom` | Needs GIS read MCP |
| 3 | Exchange | `/app/pos/exchange` | Needs GIS read MCP |
| 4 | Refund | `/app/pos/refund` | Needs GIS read MCP |
| 5 | Reserve | `/app/pos/reserve` | Needs GIS read MCP |
| 6 | Receive | `/app/pos/receive` | Needs GIS read MCP |
| 7 | Repair | `/app/pos/repair` | Needs GIS read MCP |
| 8 | Wishlist | `/app/pos/wishlist` | Needs GIS read MCP |
| 9 | Customer | `/app/pos/customer/customer` | Partly available: search_customers |
| 10 | Quotation | `/app/pos/Quotation` | Needs GIS read MCP |
| 11 | Catalog | `/app/pos/catalog/CollectionList` | Available: search_products |
| 12 | Gift Card | `/app/pos/card` | Needs GIS read MCP |
| 13 | Appointment | `/app/pos/appointment` | Needs GIS read MCP |
| 14 | Zone | `/app/pos/zone` | Partly available: list_location_zones |
| 15 | Quickview | `/app/pos/Quickview` | Partly available: get_inventory_stock |

## Prompt catalog

### 1. POS · 34 prompts

- **Menu route:** `/app/pos/posscreen`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_pos_transactions / get_pos_transaction`

| # | Prompt |
|---:|---|
| 01 | `POS receipt {number}` |
| 02 | `receipt lines {number}` |
| 03 | `receipt payment split {number}` |
| 04 | `receipt tender {number}` |
| 05 | `transactions by terminal {date}` |
| 06 | `transactions by channel {date}` |
| 07 | `discounted receipts {date}` |
| 08 | `voided receipts {date}` |
| 09 | `cancelled receipts {date}` |
| 10 | `receipt customer {number}` |
| 11 | `receipt cashier {number}` |
| 12 | `receipt item quantities {number}` |
| 13 | `cash drawer totals {date}` |
| 14 | `POS tender breakdown {date}` |
| 15 | `receipts with tax {date}` |
| 16 | `receipt discount details {number}` |
| 17 | `POS transaction count {date}` |
| 18 | `receipts by cashier {name}` |
| 19 | `receipts by payment type {date}` |
| 20 | `receipt tax details {number}` |
| 21 | `receipt refunds linked {number}` |
| 22 | `receipt item price {number}` |
| 23 | `sales receipt search {query}` |
| 24 | `POS transaction reference {id}` |
| 25 | `receipt timestamp {number}` |
| 26 | `POS register activity {date}` |
| 27 | `payment split summary {date}` |
| 28 | `receipts by register {name}` |
| 29 | `POS receipts by status {status}` |
| 30 | `receipt subtotal {number}` |
| 31 | `receipt tax total {number}` |
| 32 | `receipts with customer {date}` |
| 33 | `receipt transaction channel {number}` |
| 34 | `POS settlement summary {date}` |

### 2. Custom · 34 prompts

- **Menu route:** `/app/pos/custom/custom`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_custom_orders / get_custom_order`

| # | Prompt |
|---:|---|
| 01 | `custom orders` ( Show all ) |
| 02 | `custom orders pending` |
| 03 | `custom orders completed` |
| 04 | `custom orders overdue` |
| 05 | `custom orders today` |
| 06 | `custom orders this month` |
| 07 | `custom order {number}` |
| 08 | `custom order {customer}` |
| 09 | `custom orders {customer}` |
| 10 | `custom orders {location}` |
| 11 | `custom delivery dates` |
| 12 | `custom orders due today` |
| 13 | `custom orders due this week` |
| 14 | `custom order balance {number}` |
| 15 | `custom order items {number}` |
| 16 | `custom orders by status` |
| 17 | `custom orders by date` |
| 18 | `custom order summary {number}` |
| 19 | `custom orders recently updated` |
| 20 | `custom order totals this month` |
| 21 | `custom design notes {number}` |
| 22 | `custom order measurements {number}` |
| 23 | `custom order deposit status {number}` |
| 24 | `custom production stage {number}` |
| 25 | `custom order workshop queue` |
| 26 | `custom orders awaiting design` |
| 27 | `custom orders awaiting customer` |
| 28 | `custom order material list {number}` |
| 29 | `custom order promised date {number}` |
| 30 | `custom order completion date {number}` |
| 31 | `custom order quote history {number}` |
| 32 | `custom order payment schedule {number}` |
| 33 | `custom order balance due {date}` |
| 34 | `custom order delays by reason {period}` |

### 3. Exchange · 34 prompts

- **Menu route:** `/app/pos/exchange`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_exchange_transactions / get_exchange`

| # | Prompt |
|---:|---|
|  | `exchange`  (show same exchange transactions ) |
| 01 | `exchange transactions` |
| 02 | `exchange transactions today` |
| 03 | `exchange transactions this month` |
| 04 | `exchange transactions yesterday` |
| 05 | `exchange {number}` |
| 06 | `exchange by customer {name}` |
| 07 | `exchange by cashier {name}` |
| 08 | `exchange by location {name}` |
| 09 | `exchange status {status}` |
| 10 | `exchange items {number}` |
| 11 | `exchange reasons this month` |
| 12 | `exchange totals today` |
| 13 | `exchange totals this month` |
| 14 | `recent exchanges` |
| 15 | `pending exchanges` |
| 16 | `completed exchanges` |
| 17 | `exchange date {date}` |
| 18 | `exchange products {sku}` |
| 19 | `exchange summary {number}` |
| 20 | `exchange count this month` |
| 21 | `exchange linked sale {number}` |
| 22 | `exchange original item {number}` |
| 23 | `exchange replacement item {number}` |
| 24 | `exchange price difference {number}` |
| 25 | `exchange tax details {number}` |
| 26 | `exchange payment adjustment {number}` |
| 27 | `exchange by receipt {number}` |
| 28 | `exchange product quantity {number}` |
| 29 | `exchange policy reason {number}` |
| 30 | `exchange processing time {period}` |
| 31 | `exchange items by SKU {sku}` |
| 32 | `exchange customer history {name}` |
| 33 | `exchange ledger {number}` |
| 34 | `exchange register summary {date}` |

### 4. Refund · 34 prompts

- **Menu route:** `/app/pos/refund`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_refunds / get_refund`

| # | Prompt |
|---:|---|
|  | `refund` ( same refund transactions ) |
| 01 | `refund transactions` |
| 02 | `refunds today` |
| 03 | `refunds yesterday` |
| 04 | `refunds this month` |
| 05 | `refund {number}` |
| 06 | `refund by customer {name}` |
| 07 | `refund by cashier {name}` |
| 08 | `refund by location {name}` |
| 09 | `refund status {status}` |
| 10 | `refund items {number}` |
| 11 | `refund reasons this month` |
| 12 | `refund totals today` |
| 13 | `refund totals this month` |
| 14 | `recent refunds` |
| 15 | `pending refunds` |
| 16 | `completed refunds` |
| 17 | `refunds by date {date}` |
| 18 | `refunds for {sku}` |
| 19 | `refund summary {number}` |
| 20 | `refund count this month` |
| 21 | `refund linked receipt {number}` |
| 22 | `refund original payment {number}` |
| 23 | `refund payment method {number}` |
| 24 | `refund tax breakdown {number}` |
| 25 | `refund approval status {number}` |
| 26 | `refund reason breakdown {period}` |
| 27 | `refund amount by cashier {name}` |
| 28 | `refund amount by location {name}` |
| 29 | `refund item quantity {number}` |
| 30 | `refund settlement status {number}` |
| 31 | `refunds linked to {sku}` |
| 32 | `refund processing time {period}` |
| 33 | `refund ledger {number}` |
| 34 | `refund receipt reference {number}` |

### 5. Reserve · 34 prompts

- **Menu route:** `/app/pos/reserve`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_reservations / get_reservation`

| # | Prompt |
|---:|---|
| 01 | `reservations`  ( show all )|
| 02 | `reservations today` |
| 03 | `reservations this month` |
| 04 | `reservations pending` |
| 05 | `reservations expired` |
| 06 | `reservation {number}` |
| 07 | `reservation for {customer}` |
| 08 | `reservations for {customer}` |
| 09 | `reservations at {location}` |
| 10 | `reservation status {status}` |
| 11 | `reservation items {number}` |
| 12 | `reservation expiry dates` |
| 13 | `reservations expiring today` |
| 14 | `reservations expiring this week` |
| 15 | `reservation deposits {number}` |
| 16 | `reservation totals this month` |
| 17 | `recent reservations` |
| 18 | `reservations by product {sku}` |
| 19 | `reservation summary {number}` |
| 20 | `reservation count by status` |
| 21 | `reservation deposit status {number}` |
| 22 | `reservation customer phone {number}` |
| 23 | `reservation pickup date {number}` |
| 24 | `reservation hold expiry {number}` |
| 25 | `reservation product size {number}` |
| 26 | `reservation product options {number}` |
| 27 | `reservation payment history {number}` |
| 28 | `reservations awaiting pickup` |
| 29 | `reservations awaiting deposit` |
| 30 | `reservation cancellation history {period}` |
| 31 | `reservation source {number}` |
| 32 | `reservation linked receipt {number}` |
| 33 | `reservation item count {number}` |
| 34 | `reservation delivery method {number}` |

### 6. Receive · 33 prompts

- **Menu route:** `/app/pos/receive`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_receipts / get_inventory_receipt`

| # | Prompt |
|---:|---|
|  | `receipts`  ( show all ) |
| 01 | `receipts today` |
| 02 | `receipts this month` |
| 03 | `recent receipts` |
| 04 | `pending receipts` |
| 05 | `completed receipts` |
| 06 | `receipt {number}` |
| 07 | `receipt for {supplier}` |
| 08 | `receipts from {supplier}` |
| 09 | `receipts at {location}` |
| 10 | `receipt status {status}` |
| 11 | `receipt items {number}` |
| 12 | `receipt quantities {number}` |
| 13 | `receipt date {date}` |
| 14 | `receipts for {sku}` |
| 15 | `receipts awaiting approval` |
| 16 | `received stock today` |
| 17 | `receipt totals this month` |
| 18 | `receipt summary {number}` |
| 19 | `receipt count this month` |
| 20 | `inventory received {date}` |
| 21 | `receipt linked PO {number}` |
| 22 | `receipt supplier reference {number}` |
| 23 | `receipt delivery note {number}` |
| 24 | `receipt line discrepancies {number}` |
| 25 | `receipt short quantities {number}` |
| 26 | `receipt overages {number}` |
| 27 | `receipt pending review {number}` |
| 28 | `receipt inspection status {number}` |
| 29 | `receipt lot references {number}` |
| 30 | `receipt batch details {number}` |
| 31 | `receipt by purchase order {number}` |
| 32 | `receipt exception summary {period}` |
| 33 | `receipt posted quantities {number}` |

### 7. Repair · 33 prompts

- **Menu route:** `/app/pos/repair`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_repair_orders / get_repair_order`

| # | Prompt |
|---:|---|
   | `repair`( show all ) |
| 01 | `repair orders` ( show all )|
| 02 | `repairs today` |
| 03 | `repairs this month` |
| 04 | `repairs pending` |
| 05 | `repairs overdue` |
| 06 | `repair order {number}` |
| 07 | `repair for {customer}` |
| 08 | `repairs for {customer}` |
| 09 | `repairs at {location}` |
| 10 | `repair status {status}` |
| 11 | `repair items {number}` |
| 12 | `repair due dates` |
| 13 | `repairs due today` |
| 14 | `repairs due this week` |
| 15 | `repair estimate {number}` |
| 16 | `repair balance {number}` |
| 17 | `recent repairs` |
| 18 | `repairs by product {sku}` |
| 19 | `repair summary {number}` |
| 20 | `repair count by status` |
| 21 | `repair intake condition {number}` |
| 22 | `repair technician notes {number}` |
| 23 | `repair parts used {number}` |
| 24 | `repair labor charges {number}` |
| 25 | `repair warranty status {number}` |
| 26 | `repair customer approval {number}` |
| 27 | `repair inspection result {number}` |
| 28 | `repair service history {name}` |
| 29 | `repair turnaround time {period}` |
| 30 | `repair handover status {number}` |
| 31 | `repair quote details {number}` |
| 32 | `repair item serial {number}` |
| 33 | `repair completion notes {number}` |

### 8. Wishlist · 33 prompts

- **Menu route:** `/app/pos/wishlist`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_wishlists / get_customer_wishlist`

| # | Prompt |
|---:|---|
| 01 | `wishlists` |
| 02 | `wishlist for {customer}` |
| 03 | `customer {name} wishlist` |
| 04 | `wishlist item {sku}` |
| 05 | `wishlist items {customer}` |
| 06 | `wishlist by product {sku}` |
| 07 | `recent wishlist additions` |
| 08 | `wishlist additions today` |
| 09 | `wishlist additions this month` |
| 10 | `wishlist at {location}` |
| 11 | `wishlist customer details {name}` |
| 12 | `wishlist item availability {sku}` |
| 13 | `wishlist price {sku}` |
| 14 | `wishlist count by customer` |
| 15 | `most wished products` |
| 16 | `wishlist summary {customer}` |
| 17 | `wishlist created {date}` |
| 18 | `wishlist recently updated` |
| 19 | `wishlist customers for {sku}` |
| 20 | `wishlist item details {sku}` |
| 21 | `wishlist created by {customer}` |
| 22 | `wishlist item added {date}` |
| 23 | `wishlist item removed {date}` |
| 24 | `wishlist product preferences {customer}` |
| 25 | `wishlist customer count {sku}` |
| 26 | `wishlist by collection {name}` |
| 27 | `wishlist by gemstone {name}` |
| 28 | `wishlist by metal {name}` |
| 29 | `wishlist items by size {size}` |
| 30 | `wishlist item notes {sku}` |
| 31 | `wishlist source channel {period}` |
| 32 | `wishlist conversion count {period}` |
| 33 | `wishlist conversion rate {period}` |

### 9. Customer · 34 prompts

- **Menu route:** `/app/pos/customer/customer`
- **Readiness:** Partly available: search_customers
- **Candidate GIS read tool:** `search_customers`

| # | Prompt |
|---:|---|
| 01 | `customer purchase history {name}` |
| 02 | `customer last purchase {name}` |
| 03 | `customer spend summary {name}` |
| 04 | `customer sales history {name}` |
| 05 | `customer open balance {name}` |
| 06 | `customer payment history {name}` |
| 07 | `customer partial payments {name}` |
| 08 | `customer credit notes {name}` |
| 09 | `customer purchase count {name}` |
| 10 | `customers by spend range {range}` |
| 11 | `customers with open balance` |
| 12 | `customers with recent purchases` |
| 13 | `customer preferred products {name}` |
| 14 | `customer purchase categories {name}` |
| 15 | `customer transaction count {name}` |
| 16 | `customer first purchase {name}` |
| 17 | `customer latest transaction {name}` |
| 18 | `customer account activity {name}` |
| 19 | `customer purchase summary {name}` |
| 20 | `customer loyalty balance {name}` |
| 21 | `customers with unpaid invoices` |
| 22 | `customers by purchase period {period}` |
| 23 | `customer returns history {name}` |
| 24 | `customer quotations {name}` |
| 25 | `customers with credit notes` |
| 26 | `customer payment status {name}` |
| 27 | `customer spending by year {year}` |
| 28 | `customer transaction totals {name}` |
| 29 | `customer order history {name}` |
| 30 | `customer account summary {name}` |
| 31 | `customer repeat buyers {period}` |
| 32 | `customer purchase frequency {name}` |
| 33 | `customer outstanding amount {name}` |

### 10. Quotation · 33 prompts

- **Menu route:** `/app/pos/Quotation`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_quotations / get_quotation`

| # | Prompt |
|---:|---|
| 01 | `quotations` |
| 02 | `quotations today` |
| 03 | `quotations this month` |
| 04 | `quotations pending` |
| 05 | `quotations expired` |
| 06 | `quotation {number}` |
| 07 | `quotation for {customer}` |
| 08 | `quotations for {customer}` |
| 09 | `quotation at {location}` |
| 10 | `quotation status {status}` |
| 11 | `quotation items {number}` |
| 12 | `quotation totals {number}` |
| 13 | `quotation expiry dates` |
| 14 | `quotations expiring this week` |
| 15 | `quotation date {date}` |
| 16 | `recent quotations` |
| 17 | `quotation by product {sku}` |
| 18 | `quotation summary {number}` |
| 19 | `quotation count by status` |
| 20 | `quotation totals this month` |
| 21 | `quotation linked order {number}` |
| 22 | `quotation conversion status {number}` |
| 23 | `quotation revision history {number}` |
| 24 | `quotation salesperson {number}` |
| 25 | `quotation customer reference {number}` |
| 26 | `quotation discount details {number}` |
| 27 | `quotation tax breakdown {number}` |
| 28 | `quotation payment terms {number}` |
| 29 | `quotation delivery terms {number}` |
| 30 | `quotation approval history {number}` |
| 31 | `quotation view activity {number}` |
| 32 | `quotation acceptance date {number}` |
| 33 | `quotation response status {number}` |

### 11. Catalog · 34 prompts

- **Menu route:** `/app/pos/catalog/CollectionList`
- **Readiness:** Available: search_products
- **Candidate GIS read tool:** `search_products / preview_product`

| # | Prompt |
|---:|---|
| 01 | `products matching {metal} {stone}` |
| 02 | `{collection} rings` |
| 03 | `{style} with {stone}` |
| 04 | `{metal} {jewelry type}` |
| 05 | `products by collection {name}` |
| 06 | `products by gemstone shape {shape}` |
| 07 | `products by stone color {color}` |
| 08 | `products by setting {setting}` |
| 09 | `products by clarity {clarity}` |
| 10 | `products by metal color {color}` |
| 11 | `catalog items by tag {tag}` |
| 12 | `products matching {theme}` |
| 13 | `products for occasion {occasion}` |
| 14 | `catalog search {description}` |
| 15 | `products with {stone group}` |
| 16 | `products by item type {item}` |
| 17 | `products by cut {cut}` |
| 18 | `products by stone size {size}` |
| 19 | `products by metal purity {purity}` |
| 20 | `catalog matches for {prompt}` |
| 21 | `items in collection {name}` |
| 22 | `products in style {name}` |
| 23 | `products with setting {setting}` |
| 24 | `products by gemstone {name}` |
| 25 | `catalog results for {query}` |
| 26 | `products with color {color}` |
| 27 | `jewelry type {type} catalog` |
| 28 | `products with shape {shape}` |
| 29 | `products by clarity grade {grade}` |
| 30 | `catalog by material {material}` |
| 31 | `products by category {name}` |
| 32 | `show matching catalog items {query}` |
| 33 | `product master values {type}` |

### 12. Gift Card · 33 prompts

- **Menu route:** `/app/pos/card`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_gift_cards / get_gift_card`

| # | Prompt |
|---:|---|
| 01 | `gift cards`|
| 02 | `gift cards active` |
| 03 | `gift cards expired` |
| 04 | `gift cards unused` |
| 05 | `gift card {number}` |
| 06 | `gift card for {customer}` |
| 07 | `gift cards for {customer}` |
| 08 | `gift card balance {number}` |
| 09 | `gift cards issued today` |
| 10 | `gift cards issued this month` |
| 11 | `gift card status {status}` |
| 12 | `gift card expiry {number}` |
| 13 | `gift cards expiring this month` |
| 14 | `gift card transactions {number}` |
| 15 | `gift card totals this month` |
| 16 | `recent gift cards` |
| 17 | `gift card by location {location}` |
| 18 | `gift card by date {date}` |
| 19 | `gift card summary {number}` |
| 20 | `gift card count by status` |
| 21 | `gift card original value {number}` |
| 22 | `gift card remaining value {number}` |
| 23 | `gift card redemption history {number}` |
| 24 | `gift card redeemed at {location}` |
| 25 | `gift card purchaser {number}` |
| 26 | `gift card recipient {number}` |
| 27 | `gift card issue reference {number}` |
| 28 | `gift card payment reference {number}` |
| 29 | `gift card redemption count {number}` |
| 30 | `gift cards by value range {range}` |
| 31 | `gift card liability summary {period}` |
| 32 | `gift card adjustment history {number}` |
| 33 | `gift card source transaction {number}` |

### 13. Appointment · 33 prompts

- **Menu route:** `/app/pos/appointment`
- **Readiness:** Needs GIS read MCP
- **Candidate GIS read tool:** `search_appointments / get_appointment`

| # | Prompt |
|---:|---|
   | `appointments` (show all) |
| 01 | `appointments today` |
| 02 | `appointments tomorrow` |
| 03 | `appointments this week` |
| 04 | `appointments this month` |
| 05 | `appointments pending` |
| 06 | `appointments confirmed` |
| 07 | `appointments cancelled` |
| 08 | `appointment {number}` |
| 09 | `appointment for {customer}` |
| 10 | `appointments for {customer}` |
| 11 | `appointments at {location}` |
| 12 | `appointment status {status}` |
| 13 | `appointment schedule {date}` |
| 14 | `appointments with {staff}` |
| 15 | `appointments by service {service}` |
| 16 | `upcoming appointments` |
| 17 | `overdue appointments` |
| 18 | `appointment summary {number}` |
| 19 | `appointment count today` |
| 20 | `appointment count this month` |
| 21 | `appointment customer notes {number}` |
| 22 | `appointment service duration {number}` |
| 23 | `appointment staff availability {date}` |
| 24 | `appointment resource availability {date}` |
| 25 | `appointment reminder status {number}` |
| 26 | `appointment arrival status {number}` |
| 27 | `appointment completion notes {number}` |
| 28 | `appointment reschedule history {number}` |
| 29 | `appointment source channel {period}` |
| 30 | `appointment service count {period}` |
| 31 | `appointment no show list {date}` |
| 32 | `appointment waitlist {date}` |
| 33 | `appointment linked sale {number}` |

### 14. Zone · 33 prompts

- **Menu route:** `/app/pos/zone`
- **Readiness:** Partly available: list_location_zones
- **Candidate GIS read tool:** `list_location_zones`

| # | Prompt |
|---:|---|
| 01 | `zones` |
| 02 | `zones at {location}` |
| 03 | `location zones {location}` |
| 04 | `list store zones` |
| 05 | `list warehouse zones` |
| 06 | `zone {name}` |
| 07 | `zone details {name}` |
| 08 | `active zones` |
| 09 | `inactive zones` |
| 10 | `zones by type {type}` |
| 11 | `zones by location {location}` |
| 12 | `zone count {location}` |
| 13 | `zones created this month` |
| 14 | `recently updated zones` |
| 15 | `zone capacity {name}` |
| 16 | `zone stock {name}` |
| 17 | `zone inventory {name}` |
| 18 | `zone occupancy {name}` |
| 19 | `zone summary {location}` |
| 20 | `all location zones` |
| 21 | `zone code lookup {code}` |
| 22 | `zone type details {name}` |
| 23 | `zone parent location {name}` |
| 24 | `zone active status {name}` |
| 25 | `zones without assigned type` |
| 26 | `zones with assigned products` |
| 27 | `zone transfer history {name}` |
| 28 | `zone product count {name}` |
| 29 | `zone item list {name}` |
| 30 | `zone capacity usage {name}` |
| 31 | `zone configuration summary {location}` |
| 32 | `zone barcode {name}` |
| 33 | `zone last updated {name}` |

### 15. Quickview · 33 prompts

- **Menu route:** `/app/pos/Quickview`
- **Readiness:** Partly available: get_inventory_stock
- **Candidate GIS read tool:** `get_inventory_stock`

| # | Prompt |
|---:|---|
| 01 | `stock` ( show all )|
| 01 | `stock {sku}` |
| 02 | `stock for {product}` |
| 03 | `inventory {sku}` |
| 04 | `inventory at {location}` |
| 05 | `stock at {location}` |
| 06 | `low stock products` |
| 07 | `out of stock products` |
| 08 | `available stock {sku}` |
| 09 | `reserved stock {sku}` |
| 10 | `stock by location {sku}` |
| 11 | `stock summary {location}` |
| 12 | `stock count {location}` |
| 13 | `products with stock {query}` |
| 14 | `stock status {sku}` |
| 15 | `inventory quantity {sku}` |
| 16 | `stock on hand {sku}` |
| 17 | `current stock {sku}` |
| 18 | `stock for {collection}` |
| 19 | `inventory by category {category}` |
| 20 | `quick stock check {sku}` |
| 21 | `stock by zone {name}` |
| 22 | `stock by variant {sku}` |
| 23 | `stock movement summary {sku}` |
| 24 | `stock reserved by order {sku}` |
| 25 | `stock available by size {size}` |
| 26 | `stock by metal {metal}` |
| 27 | `stock by collection {collection}` |
| 28 | `stock aging for {sku}` |
| 29 | `stock below threshold {number}` |
| 30 | `stock changes {period}` |
| 31 | `stock at all locations {sku}` |
| 32 | `inventory discrepancy {location}` |
| 33 | `stock count date {location}` |

## Inspection notes

- The live URL returned the GIS React application shell. In the unauthenticated browser session it displayed the Login screen, so role-dependent visible tiles could not be confirmed interactively.
- The source route/component inspection found 15 POS menu tiles: POS, Custom, Exchange, Refund, Reserve, Receive, Repair, Wishlist, Customer, Quotation, Catalog, Gift Card, Appointment, Zone, and Quickview. Visibility can vary with the signed-in user’s GIS View permissions and organization settings.
- Faro Search is a separate icon/link to `/app/pos/catalog/smart-search`; it is not one of these 15 POS menu modules.
- Inventory and administrative reports are reached from separate menus/routes and are not counted in these 500 prompts.
- Current evidence supports catalog lookup (`search_products`), customer lookup (`search_customers`, with PII controls), stock lookup (`get_inventory_stock`), location-zone listing (`list_location_zones`), and separately existing sales reports. The other prompt groups are feature candidates and require read-only MCP contracts, per-user GIS View authorization, bounded responses, tenant isolation, and honest empty/error states.
- This is a prompt opportunity catalog, not a live-data test. No prompt was submitted to GIS and no records were changed.

## Source references

- GIS frontend menu component: `/home/joke/dev/jw-gis-frontend/src/pos/menu/menu.js`
- GIS frontend route registry: `/home/joke/dev/jw-gis-frontend/src/Route/PosRoutes.js`
- FaroAI read-prompt capability notes: `../documents/spec/short-form-read-prompts.md`
- Existing sales report contract: `../documents/spec/tenant-scoped-gis-sales-reports.md`

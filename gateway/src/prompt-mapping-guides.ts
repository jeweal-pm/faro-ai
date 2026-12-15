export type PromptMappingParameterSuggestion = {
  id: string;
  label: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type PromptMappingTargetGuide = {
  description: string;
  parameter_help: string;
  placeholder: string;
  suggestions: PromptMappingParameterSuggestion[];
};

const suggestion = (
  id: string,
  label: string,
  description: string,
  parameters: Record<string, unknown>,
): PromptMappingParameterSuggestion => ({ id, label, description, parameters });

const menuList = (description: string, filterExamples: PromptMappingParameterSuggestion[], parameterHelp?: string) => ({
  description,
  parameter_help: parameterHelp ?? 'JSON object merged into the GIS MCP request. Use query (up to 500 characters), limit (1–100), offset (0–100000), and only the filters shown below for this function. Date ranges need both start_date and end_date. GIS rejects unknown fields; do not add tenant IDs or unrestricted location IDs. A fixed query overrides the search text derived from the prompt.',
  placeholder: '{\n  "filters": {\n    "customer_name": "Mina"\n  },\n  "limit": 20,\n  "offset": 0\n}',
  suggestions: [
    suggestion('query', 'Search text', 'Optionally set a fixed search phrase. This overrides the phrase generated from the submitted prompt.', { query: 'Mina' }),
    ...filterExamples,
    suggestion('page-size', 'Page size', 'Return up to 100 records on each page.', { limit: 20, offset: 0 }),
  ],
});

const dateRange = (dateField: string) => suggestion(
  `date-range-${dateField}`,
  'Date range',
  `Add both YYYY-MM-DD boundaries and the ${dateField} date field. Replace the example dates; the range cannot exceed 367 calendar days.`,
  { filters: { start_date: '2026-12-01', end_date: '2026-12-14', date_field: dateField } },
);

export const PROMPT_MAPPING_TARGET_GUIDES: Record<string, PromptMappingTargetGuide> = {
  search_products: {
    description: 'Search active catalog products by prompt text and optional catalog filters. GIS validates master values and returns at most ten verified products.',
    parameter_help: 'Use query (required), optional language (en/th/fr), and filters.item, metal, gemstone, color, style, price, or exclude_terms. Price needs a 3-letter currency plus at least one boundary. Filter values must resolve to a unique active GIS master.',
    placeholder: '{\n  "filters": {\n    "metal": "gold",\n    "gemstone": "diamond"\n  }\n}',
    suggestions: [
      suggestion('product-query', 'Fixed product query', 'Set a fixed query. This replaces the prompt text submitted by the user.', { query: 'diamond ring' }),
      suggestion('item', 'Jewelry type or item', 'Filter by one unique active GIS Item master, such as ring.', { filters: { item: 'ring' } }),
      suggestion('metal', 'Metal', 'Filter by one unique active GIS Metal master, such as gold.', { filters: { metal: 'gold' } }),
      suggestion('gemstone', 'Gemstone', 'Filter by one unique active GIS Stone master, such as diamond.', { filters: { gemstone: 'diamond' } }),
      suggestion('color', 'Color', 'Filter by one unique active GIS Color master.', { filters: { color: 'white' } }),
      suggestion('style', 'Style', 'Filter by one unique active GIS Style master.', { filters: { style: 'classic' } }),
      suggestion('price', 'Price range', 'Use at least min or max and an ISO 4217 currency code; min must not exceed max.', { filters: { price: { min: 10000, currency: 'THB' } } }),
      suggestion('exclude-terms', 'Exclude terms', 'Exclude up to ten words from catalog text and stored attributes.', { filters: { exclude_terms: ['plated'] } }),
      suggestion('language', 'Language', 'Choose the response language accepted by this tool.', { language: 'en' }),
    ],
  },
  search_purchase_orders: {
    description: 'Search purchase orders by PO number or note, with optional supplier, location, status, date and line-detail filters.',
    parameter_help: 'Supported fields: query, supplier_id, location_id, status, paired start_date/end_date, date_field (transaction_date, delivery_date, or created_at), include_lines, limit (1–100), and offset (0–10000). Status: 0 cancelled, 1 completed, 2 pending approval, 3 approved. supplier_id and location_id must be real 24-character GIS ObjectIds.',
    placeholder: '{\n  "query": "PO-21",\n  "status": 3,\n  "include_lines": true,\n  "limit": 20,\n  "offset": 0\n}',
    suggestions: [
      suggestion('po-number', 'PO number or note', 'Search by a PO number or text in the PO note.', { query: 'PO-21' }),
      suggestion('po-status', 'PO status', 'Choose 0 cancelled, 1 completed, 2 pending approval, or 3 approved.', { status: 3 }),
      suggestion('po-date-range', 'Date range', 'Add both YYYY-MM-DD dates. PO ranges are limited to 367 inclusive calendar days.', { start_date: '2026-12-01', end_date: '2026-12-14', date_field: 'transaction_date' }),
      suggestion('po-lines', 'Include line details', 'Set true to return PO lines with the summary; detailed results are capped at 20 POs and 1,000 lines.', { include_lines: true }),
      suggestion('po-page', 'Page size', 'Set a page size from 1 to 100 and an offset from 0 to 10000.', { limit: 20, offset: 0 }),
    ],
  },
  search_outstanding_purchase_orders: {
    description: 'List approved POs that still have quantity to receive. Pending POs are excluded and status is already fixed by this function.',
    parameter_help: 'Supported fields: search, supplier_query or supplier_id, location_id, paired start_date/end_date, date_field (transaction_date, delivery_date, or created_at), limit (1–100), and offset (0–10000). supplier_query and supplier_id cannot be combined; supplier_query requires an exact tenant supplier match. supplier_id and location_id must be real 24-character GIS ObjectIds.',
    placeholder: '{\n  "search": "PO-21",\n  "limit": 20,\n  "offset": 0\n}',
    suggestions: [
      suggestion('outstanding-po', 'PO number', 'Search outstanding POs by PO number.', { search: 'PO-21' }),
      suggestion('outstanding-supplier', 'Exact supplier name', 'Supplier lookup is exact and fails closed if the name is missing or ambiguous.', { supplier_query: 'Hamilton Jewelry MFG' }),
      suggestion('outstanding-date-range', 'Date range', 'Add both YYYY-MM-DD dates; range is limited to 367 inclusive calendar days.', { start_date: '2026-12-01', end_date: '2026-12-14', date_field: 'transaction_date' }),
      suggestion('outstanding-page', 'Page size', 'Set limit from 1 to 100 and offset from 0 to 10000.', { limit: 20, offset: 0 }),
    ],
  },
  get_sales_report: {
    description: 'Read one GIS sales report. The selected canonical prompt determines the report type; the same MCP function supports all sales report menus.',
    parameter_help: 'FaroAI supplies report_type from the selected canonical prompt. Add optional date boundaries, exact location names/codes, pagination, and only filters that belong to that report. Do not set report_type manually.',
    placeholder: '{\n  "start_date": "2026-12-01",\n  "end_date": "2026-12-14",\n  "page": 1,\n  "limit": 25\n}',
    suggestions: [
      suggestion('sales-date-range', 'Date range', 'Narrow the report using both YYYY-MM-DD dates.', { start_date: '2026-12-01', end_date: '2026-12-14' }),
      suggestion('sales-location', 'Exact location names', 'Use exact active GIS branch names or codes; each must resolve uniquely.', { location_names: ['Central World'] }),
      suggestion('sales-country', 'Location country', 'Filter Sales by Location using GIS country labels.', { location_countries: ['Thailand'] }),
      suggestion('sales-search', 'Report search', 'Add a short report-level search term where the selected report supports it.', { search: 'diamond' }),
      suggestion('sales-page', 'Page size', 'Set page from 1 and limit from 1 to 100.', { page: 1, limit: 25 }),
    ],
  },
  search_pos_transactions: menuList('Search POS transactions by order number, customer, SKU, stock ID, or date. Cashier, register, tender, and status filters are not supported.', [
    suggestion('pos-number', 'Order number', 'Match a POS order number.', { filters: { number: 'POS-1042' } }),
    suggestion('pos-customer', 'Customer name', 'Search for a customer by name.', { filters: { customer_name: 'Mina' } }),
    suggestion('pos-sku', 'SKU', 'Filter transactions containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('pos-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('transaction_date'),
  ]),
  search_custom_orders: menuList('Search custom and mix-and-match orders by number, customer, SKU, stock ID, and supported dates. Workflow stage, workshop, measurements, and notes are not supported filters.', [
    suggestion('custom-number', 'Order number', 'Match a custom order number.', { filters: { number: 'CO-1042' } }),
    suggestion('custom-customer', 'Customer name', 'Search custom orders for a customer.', { filters: { customer_name: 'Mina' } }),
    suggestion('custom-sku', 'SKU', 'Filter custom orders containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('custom-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('created_at'),
    dateRange('due_date'),
    dateRange('delivery_date'),
  ]),
  search_exchange_transactions: menuList('Search Exchange transactions by order number, customer, SKU, stock ID, and supported dates. Cashier, register, payment, tender, reason, tax, and line-specific filters are not supported.', [
    suggestion('exchange-number', 'Exchange number', 'Match an Exchange order number.', { filters: { number: 'EX-1042' } }),
    suggestion('exchange-customer', 'Customer name', 'Search Exchange transactions by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('exchange-sku', 'SKU', 'Filter Exchange transactions containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('exchange-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('transaction_date'),
  ]),
  search_refunds: menuList('Search refund orders by number, customer, SKU, stock ID, and supported dates. Refund reason, payment, cashier, and status are not supported filters.', [
    suggestion('refund-number', 'Refund number', 'Match a refund order number.', { filters: { number: 'RF-1042' } }),
    suggestion('refund-customer', 'Customer name', 'Search refund orders by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('refund-sku', 'SKU', 'Filter refunds containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('refund-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('transaction_date'),
  ]),
  search_reservations: menuList('Search Reserve transactions by order number, customer, SKU, stock ID, and supported dates. Expiry, pickup, and hold-until filters are not supported.', [
    suggestion('reserve-number', 'Reservation number', 'Match a reservation number.', { filters: { number: 'RS-1042' } }),
    suggestion('reserve-customer', 'Customer name', 'Search reservations by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('reserve-sku', 'SKU', 'Filter reservations containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('reserve-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('delivery_date'),
  ]),
  search_receipts: menuList('Search Inventory stock-receiving records in GIS. This is not POS lay-by receipt data. Discrepancy, expected quantity, inspection, linked PO, and supplier-reference details are unsupported.', [
    suggestion('receipt-number', 'Receipt number', 'Match the stock receipt number.', { filters: { number: 'RC-1042' } }),
    suggestion('receipt-supplier', 'Supplier name', 'Use the exact tenant supplier name.', { filters: { supplier_name: 'Hamilton Jewelry MFG' } }),
    suggestion('receipt-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    suggestion('receipt-status', 'Receiving status', 'Use one of the supported values: In transit, Received/Completed, or Cancelled.', { filters: { status: 'Received/Completed' } }),
    dateRange('delivery_date'),
    dateRange('created_at'),
  ]),
  search_repair_orders: menuList('Search repair orders by number, customer, SKU, stock ID, and supported dates. Workshop, warranty, parts, and labor filters are not supported.', [
    suggestion('repair-number', 'Repair order number', 'Match a repair order number.', { filters: { number: 'RP-1042' } }),
    suggestion('repair-customer', 'Customer name', 'Search repair orders by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('repair-sku', 'SKU', 'Filter repair orders containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('repair-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('delivery_date'),
  ]),
  search_wishlists: menuList('Search wishlist entries by SKU, location, or supported dates. Preferences, prices, and customer contact fields are not searched or returned.', [
    suggestion('wishlist-sku', 'SKU', 'Find wishlist entries for this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('wishlist-location', 'Location name', 'Use a location name visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('created_at'),
  ]),
  search_customer_transactions: menuList('Search customer transactions across POS, custom, Exchange, refund, Reserve, and repair orders. Contact details and aggregate lifetime spend/count are unsupported.', [
    suggestion('customer-tx-name', 'Customer name', 'Search transactions for a customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('customer-tx-number', 'Order number', 'Match an order number across supported transaction types.', { filters: { number: 'POS-1042' } }),
    suggestion('customer-tx-sku', 'SKU', 'Filter customer transactions containing this SKU.', { filters: { sku: 'CLEO-B1' } }),
    suggestion('customer-tx-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('transaction_date'),
  ]),
  search_quotations: menuList('Search quotations by quote/order number, customer, location, or supported date ranges. Acceptance and revision filters are unsupported.', [
    suggestion('quotation-number', 'Quotation number', 'Match a quote or order number.', { filters: { number: 'QT-1042' } }),
    suggestion('quotation-customer', 'Customer name', 'Search quotations by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('quotation-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('transaction_date'),
    dateRange('created_at'),
    dateRange('due_date'),
  ]),
  search_gift_cards: menuList('Search gift cards by masked voucher number, location, or supported dates. Card codes, balance, redemption history, recipient, and purchaser filters are not available.', [
    suggestion('gift-card-number', 'Voucher number', 'Search by voucher number. The response masks the identifier.', { filters: { number: 'GC-1042' } }),
    suggestion('gift-card-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('expiry_date'),
  ]),
  search_appointments: menuList('Search appointments by reference/name, customer, location, status, or supported dates. Phone, email, address, message, and URL are excluded.', [
    suggestion('appointment-reference', 'Appointment reference', 'Match an appointment name or reference.', { filters: { number: 'AP-1042' } }),
    suggestion('appointment-customer', 'Customer name', 'Search appointments by customer name.', { filters: { customer_name: 'Mina' } }),
    suggestion('appointment-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('appointment_date'),
    dateRange('created_at'),
  ], 'JSON object merged into the GIS MCP request. Use query (up to 500 characters), limit (1–100), offset (0–100000), and filters: number, customer_name, location_name, status, paired start_date/end_date, and date_field (created_at or appointment_date). Status is a tenant-specific GIS value; enter the exact value used in your GIS data. GIS rejects unknown fields; do not add tenant IDs or unrestricted location IDs.'
  ),
  search_location_zones: menuList('Search location zones by name, type, location, or supported dates. Capacity and occupancy metrics are not available from this function.', [
    suggestion('zone-name', 'Zone name', 'Match a zone name.', { filters: { zone_name: 'Display A' } }),
    suggestion('zone-type', 'Zone type', 'Match a zone type name.', { filters: { zone_type: 'Showcase' } }),
    suggestion('zone-location', 'Location name', 'Use a location visible to the signed-in GIS user.', { filters: { location_name: 'Central World' } }),
    dateRange('created_at'),
  ]),
  search_customers: {
    description: 'Read-only customer lookup by name, birthday, birth year, or upcoming birthday. Personal data is returned only through the tenant-approved GIS tool and Customer View permission.',
    parameter_help: 'Use at least one selector: query, birthday_month, birthday_day with birthday_month, birth_year, or upcoming=true. upcoming cannot combine with exact birthday/birth year; horizon_days and as_of require upcoming=true.',
    placeholder: '{\n  "upcoming": true,\n  "horizon_days": 90,\n  "limit": 25,\n  "offset": 0\n}',
    suggestions: [
      suggestion('customer-query', 'Customer name', 'Search by part or all of a customer name; email and phone are not search fields.', { query: 'Mina' }),
      suggestion('birthday-month', 'Birthday month', 'Search recurring birthdays by month (1–12).', { birthday_month: 12 }),
      suggestion('birthday-day', 'Birthday month and day', 'Day requires a valid month; birth year is ignored for recurring birthday matches.', { birthday_month: 12, birthday_day: 14 }),
      suggestion('birth-year', 'Birth year', 'Match the exact four-digit birth year. Do not combine with upcoming birthdays.', { birth_year: 1990 }),
      suggestion('upcoming-birthday', 'Upcoming birthdays', 'List birthdays in the next 90 days, sorted by next occurrence.', { upcoming: true, horizon_days: 90, limit: 25, offset: 0 }),
      suggestion('customer-status', 'Customer status', 'Use active, inactive, or all. Default is active.', { status: 'active' }),
    ],
  },
  get_inventory_stock: {
    description: 'Search positive-quantity physical inventory records. This is different from catalog product search and uses Quickview View permission.',
    parameter_help: 'Use query, limit (1–100), offset (0–100000), and optionally a real GIS location_id ObjectId. Any location_id is intersected with the signed-in actor’s allowed locations. Out-of-stock, reserved, aging, discrepancy, and grouped filters are unsupported.',
    placeholder: '{\n  "query": "CLEO-B1",\n  "limit": 20,\n  "offset": 0\n}',
    suggestions: [
      suggestion('inventory-query', 'SKU or stock text', 'Search inventory by SKU or other supported inventory text.', { query: 'CLEO-B1' }),
      suggestion('inventory-page', 'Page size', 'Set limit from 1 to 100 and offset from 0 to 100000.', { limit: 20, offset: 0 }),
    ],
  },
  'base.jewelry-search': {
    description: 'Search the jewelry catalog using FaroAI Base Skill product and facet filters.',
    parameter_help: 'Supported fields: product_type, metal, metal_color, metal_karat, stone_type, stone_shape, price_min, price_max, price_currency, and selected_facets. Strings are limited to 120 characters; prices must be non-negative numbers. selected_facets accepts known facet labels and string values.',
    placeholder: '{\n  "metal": "gold",\n  "stone_type": "ruby"\n}',
    suggestions: [
      suggestion('skill-product-type', 'Jewelry type', 'Filter by a product type such as ring, bracelet, or earrings.', { product_type: 'ring' }),
      suggestion('skill-metal', 'Metal', 'Filter by metal name.', { metal: 'gold' }),
      suggestion('skill-metal-color', 'Metal color', 'Filter by metal color, such as yellow, white, or rose.', { metal_color: 'white' }),
      suggestion('skill-karat', 'Metal karat', 'Filter by karat, such as 18K.', { metal_karat: '18K' }),
      suggestion('skill-stone', 'Stone type and shape', 'Filter by gemstone and/or shape.', { stone_type: 'ruby', stone_shape: 'oval' }),
      suggestion('skill-price', 'Price range', 'Set a non-negative boundary and matching currency; replace the example with the tenant currency.', { price_min: 10000, price_currency: 'THB' }),
      suggestion('skill-facets', 'Facet selection', 'Use the exact facet labels and string values shown by FaroAI, such as Metal or Gemstone.', { selected_facets: { Metal: 'Gold', Gemstone: 'Ruby' } }),
    ],
  },
  'base.knowledge-answer': {
    description: 'Answer a question using tenant-approved Knowledge Base content.',
    parameter_help: 'This Base Skill does not accept custom JSON parameters; the prompt itself supplies the question.',
    placeholder: '{}',
    suggestions: [],
  },
};

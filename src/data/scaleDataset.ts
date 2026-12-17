import type { RawCsvBundle } from './warehouse';

/**
 * Deterministic seeded PRNG (Mulberry32) so the 1,200-order production-scale
 * warehouse dataset is 100% reproducible across sessions and reloads.
 */
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'John', 'Jane', 'Alice', 'Robert', 'Elena', 'Marcus', 'Priya', 'Liam',
  'Sofia', 'Noah', 'Chloe', 'Lucas', 'Maya', 'Daniel', 'Hannah', 'Oliver',
  'Clara', 'Ethan', 'Nadia', 'Samuel', 'Grace', 'Victor', 'Amara', 'Felix',
  'Isabelle', 'Henry', 'Zara', 'Leo', 'Tessa', 'Julian', 'Mei', 'Owen',
];

const LAST_NAMES = [
  'Smith', 'Doe', 'Williams', 'Patel', 'Garcia', 'Miller', 'Chen', 'Kowalski',
  'Dubois', 'Rossi', 'Tanaka', 'Campbell', 'Nielsen', 'Brooks', 'Alvarez', 'Wright',
  'Foster', 'Kim', 'Bennett', 'Hughes', 'Moreau', 'Weber', 'Singh', 'Reid',
];

const COUNTRIES: { country: string; currency: string; weight: number }[] = [
  { country: 'USA', currency: 'USD', weight: 0.42 },
  { country: 'UK', currency: 'GBP', weight: 0.16 },
  { country: 'Germany', currency: 'EUR', weight: 0.14 },
  { country: 'Canada', currency: 'CAD', weight: 0.11 },
  { country: 'France', currency: 'EUR', weight: 0.09 },
  { country: 'Australia', currency: 'AUD', weight: 0.08 },
];

const PRODUCTS: {
  id: number;
  name: string;
  category: string;
  basePrice: number;
  driftPrices?: number[];
  weight: number;
}[] = [
  { id: 101, name: 'Wireless Headphones', category: 'Electronics', basePrice: 150, driftPrices: [150, 140], weight: 14 },
  { id: 102, name: 'Running Shoes', category: 'Sports', basePrice: 110, driftPrices: [89.5, 95, 110], weight: 13 },
  { id: 103, name: 'Bluetooth Speaker', category: 'Electronics', basePrice: 120, driftPrices: [90, 120], weight: 10 },
  { id: 104, name: 'Yoga Mat', category: 'Sports', basePrice: 65, weight: 8 },
  { id: 105, name: 'Leather Wallet', category: 'Accessories', basePrice: 280, driftPrices: [280, 320], weight: 7 },
  { id: 106, name: 'Coffee Maker', category: 'Home', basePrice: 175, driftPrices: [145, 175, 185], weight: 11 },
  { id: 107, name: 'Desk Lamp', category: 'Home', basePrice: 95, driftPrices: [85, 95, 115], weight: 9 },
  { id: 108, name: 'Backpack', category: 'Accessories', basePrice: 230, driftPrices: [220, 230, 250], weight: 10 },
  { id: 109, name: 'Phone Case', category: 'Accessories', basePrice: 45, weight: 12 },
  { id: 110, name: 'Tennis Racket', category: 'Sports', basePrice: 135, weight: 6 },
  { id: 111, name: 'Smart Watch', category: 'Electronics', basePrice: 210, weight: 9 },
  { id: 112, name: 'Gym Bag', category: 'Sports', basePrice: 160, weight: 7 },
  { id: 113, name: 'Water Bottle', category: 'Sports', basePrice: 38, weight: 11 },
  { id: 114, name: 'Headphone Stand', category: 'Accessories', basePrice: 125, weight: 5 },
  { id: 115, name: 'Mechanical Keyboard', category: 'Electronics', basePrice: 145, weight: 10 },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addMonths(year: number, month: number, offset: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + offset;
  return {
    year: Math.floor(total / 12),
    month: (total % 12) + 1,
  };
}

function pickWeighted<T extends { weight: number }>(items: T[], rand: () => number): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = rand() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

let cachedScaleBundle: RawCsvBundle | null = null;

/**
 * Generates a realistic 18-month (2023-01 to 2024-06) multi-currency
 * e-commerce warehouse dataset (~320 customers, ~1,200 orders, ~2,000 items)
 * with genuine seasonality, multi-month cohort retention, and a handful of
 * deliberate anomalies (reconciliation deltas, price drift, quarantined rows).
 */
export function getProductionScaleBundle(): RawCsvBundle {
  if (cachedScaleBundle) return cachedScaleBundle;

  const rand = createRng(20240615);

  const customerLines = ['customer_id,first_name,last_name,email,created_at,country'];
  const orderLines = ['order_id,customer_id,order_date,status,total_amount,currency'];
  const itemLines = [
    'order_item_id,order_id,product_id,product_name,category,quantity,unit_price,total_price',
  ];

  interface GenCustomer {
    id: number;
    joinMonthOffset: number; // 0..17
    country: string;
    currency: string;
    loyaltyTier: number; // higher = more likely to repeat
  }

  const customers: GenCustomer[] = [];
  const totalCustomers = 320;

  for (let id = 1; id <= totalCustomers; id += 1) {
    const first = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
    const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
    const geo = pickWeighted(COUNTRIES, rand);
    // Weight acquisition slightly higher in Q4 2023 and Q1-Q2 2024
    const rawOffset = Math.floor(Math.pow(rand(), 0.92) * 18);
    const joinMonthOffset = Math.min(17, rawOffset);
    const { year, month } = addMonths(2023, 1, joinMonthOffset);
    const day = 1 + Math.floor(rand() * 26);
    const email = `${first.toLowerCase()}.${last.toLowerCase()}${id}@commerce-demo.io`;

    customerLines.push(`${id},${first},${last},${email},${year}-${pad2(month)}-${pad2(day)},${geo.country}`);
    customers.push({
      id,
      joinMonthOffset,
      country: geo.country,
      currency: geo.currency,
      loyaltyTier: rand(),
    });
  }

  // Seasonal multiplier across 18 months (Jan 2023 .. Jun 2024)
  const monthSeasonality = [
    0.85, 0.88, 0.96, 1.0, 1.05, 1.08, 1.04, 1.12, 1.18, 1.24, 1.52, 1.65,
    1.12, 1.16, 1.25, 1.31, 1.38, 1.44,
  ];

  let nextOrderId = 2001;
  let nextItemId = 1;

  for (const cust of customers) {
    // Every customer places an initial order in their join month
    const orderMonthOffsets: number[] = [cust.joinMonthOffset];

    // Realistic retention decay for subsequent months after acquisition
    for (let m = cust.joinMonthOffset + 1; m < 18; m += 1) {
      const age = m - cust.joinMonthOffset;
      const baseProb = cust.loyaltyTier > 0.68 ? 0.34 : cust.loyaltyTier > 0.32 ? 0.16 : 0.05;
      const decay = Math.pow(0.86, age - 1);
      const seasonal = monthSeasonality[m] ?? 1.0;
      if (rand() < baseProb * decay * seasonal) {
        orderMonthOffsets.push(m);
      }
    }

    for (const mOffset of orderMonthOffsets) {
      const orderId = nextOrderId;
      nextOrderId += 1;
      const { year, month } = addMonths(2023, 1, mOffset);
      const day = 1 + Math.floor(rand() * 27);
      const orderDate = `${year}-${pad2(month)}-${pad2(day)}`;

      const statusRoll = rand();
      const status = statusRoll < 0.91 ? 'completed' : statusRoll < 0.96 ? 'cancelled' : 'pending';

      const lineCount = rand() < 0.56 ? 1 : rand() < 0.86 ? 2 : 3;
      let orderLineSum = 0;
      const usedProducts = new Set<number>();

      for (let l = 0; l < lineCount; l += 1) {
        let prod = pickWeighted(PRODUCTS, rand);
        let guard = 0;
        while (usedProducts.has(prod.id) && guard < 5) {
          prod = pickWeighted(PRODUCTS, rand);
          guard += 1;
        }
        usedProducts.add(prod.id);

        const qty = rand() < 0.78 ? 1 : rand() < 0.94 ? 2 : 3;
        let unitPrice = prod.basePrice;
        if (prod.driftPrices && prod.driftPrices.length > 1) {
          const priceIdx = Math.min(
            prod.driftPrices.length - 1,
            Math.floor((mOffset / 18) * prod.driftPrices.length)
          );
          unitPrice = prod.driftPrices[priceIdx];
        }

        const totalPrice = Math.round(qty * unitPrice * 100) / 100;
        orderLineSum = Math.round((orderLineSum + totalPrice) * 100) / 100;

        itemLines.push(
          `${nextItemId},${orderId},${prod.id},${prod.name},${prod.category},${qty},${unitPrice.toFixed(2)},${totalPrice.toFixed(2)}`
        );
        nextItemId += 1;
      }

      // Inject 3 deterministic reconciliation discrepancies so the Audit view catches real issues
      let headerTotal = orderLineSum;
      if (orderId === 2042) headerTotal = Math.round((orderLineSum + 18.5) * 100) / 100;
      if (orderId === 2319) headerTotal = Math.round((orderLineSum + 125.0) * 100) / 100;
      if (orderId === 2784) headerTotal = Math.round((orderLineSum - 12.0) * 100) / 100;

      orderLines.push(
        `${orderId},${cust.id},${orderDate},${status},${headerTotal.toFixed(2)},${cust.currency}`
      );
    }
  }

  // Add 2 realistic malformed records to show Quarantine working out of the box
  customerLines.push('bad_cust_id,Jordan,Incomplete,missing-at-symbol.io,2024-05-10,USA');
  itemLines.push(`${nextItemId},2005,101,Wireless Headphones,Electronics,0,150.00,0.00`);

  cachedScaleBundle = {
    customers: customerLines.join('\n'),
    orders: orderLines.join('\n'),
    orderItems: itemLines.join('\n'),
  };
  return cachedScaleBundle;
}

/**
 * Generates an incremental daily ingestion batch (new completed orders + 1 bad
 * row that gets quarantined) so recruiters can trigger live incremental runs.
 */
export function buildIncrementalBatch(
  currentBundle: RawCsvBundle,
  batchNumber: number
): { nextBundle: RawCsvBundle; newOrders: number; newItems: number; newBadRows: number } {
  const rand = createRng(9000 + batchNumber * 137);
  const existingOrders = currentBundle.orders.trim().split(/\r?\n/);
  const existingItems = currentBundle.orderItems.trim().split(/\r?\n/);
  const existingCustomers = currentBundle.customers.trim().split(/\r?\n/);

  let maxOrderId = 3000;
  for (let i = 1; i < existingOrders.length; i += 1) {
    const id = Number.parseInt(existingOrders[i].split(',')[0], 10);
    if (!Number.isNaN(id) && id > maxOrderId) maxOrderId = id;
  }

  let maxItemId = 5000;
  for (let i = 1; i < existingItems.length; i += 1) {
    const id = Number.parseInt(existingItems[i].split(',')[0], 10);
    if (!Number.isNaN(id) && id > maxItemId) maxItemId = id;
  }

  const validCustomerIds: number[] = [];
  for (let i = 1; i < existingCustomers.length; i += 1) {
    const id = Number.parseInt(existingCustomers[i].split(',')[0], 10);
    if (!Number.isNaN(id)) validCustomerIds.push(id);
  }

  const newOrderRows: string[] = [];
  const newItemRows: string[] = [];
  const day = Math.min(28, 1 + ((batchNumber * 3) % 27));
  const batchDate = `2024-07-${pad2(day)}`;
  const batchSize = 12;

  for (let n = 0; n < batchSize; n += 1) {
    maxOrderId += 1;
    const custId = validCustomerIds[Math.floor(rand() * validCustomerIds.length)] ?? 1;
    const geo = pickWeighted(COUNTRIES, rand);
    const prod = pickWeighted(PRODUCTS, rand);
    const qty = rand() < 0.72 ? 1 : 2;
    const total = Math.round(qty * prod.basePrice * 100) / 100;

    maxItemId += 1;
    newOrderRows.push(`${maxOrderId},${custId},${batchDate},completed,${total.toFixed(2)},${geo.currency}`);
    newItemRows.push(
      `${maxItemId},${maxOrderId},${prod.id},${prod.name},${prod.category},${qty},${prod.basePrice.toFixed(2)},${total.toFixed(2)}`
    );
  }

  // Add 1 malformed order record to demonstrate quarantine routing during incremental run
  const badOrderRow = `bad_ord_${batchNumber},1,invalid-date,completed,-40.00,USD`;

  return {
    nextBundle: {
      customers: currentBundle.customers,
      orders: `${currentBundle.orders.trim()}\n${newOrderRows.join('\n')}\n${badOrderRow}`,
      orderItems: `${currentBundle.orderItems.trim()}\n${newItemRows.join('\n')}`,
    },
    newOrders: batchSize,
    newItems: batchSize,
    newBadRows: 1,
  };
}

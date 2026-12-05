import { DatabaseFixture, DatasetPresetId } from './types';

const BASE_CUSTOMERS = [
  { customer_id: 1, customer_name: 'Asha', city: 'Delhi' },
  { customer_id: 2, customer_name: 'Dev', city: 'Gurugram' },
  { customer_id: 3, customer_name: 'Mira', city: 'Mumbai' },
];

const BASE_PRODUCTS = [
  { product_id: 101, product_name: 'Wireless Keyboard', category: 'Accessories' },
  { product_id: 102, product_name: 'Ergonomic Mouse', category: 'Accessories' },
  { product_id: 103, product_name: '27" IPS Monitor', category: 'Displays' },
  { product_id: 104, product_name: 'USB-C Hub', category: 'Peripherals' },
  { product_id: 105, product_name: 'Laptop Stand', category: 'Office' },
];

const BASE_ORDER_ITEMS = [
  { order_id: 1, product_id: 103, quantity: 2, unit_price: 800 },
  { order_id: 2, product_id: 101, quantity: 3, unit_price: 150 },
  { order_id: 3, product_id: 102, quantity: 5, unit_price: 70 },
  { order_id: 4, product_id: 104, quantity: 2, unit_price: 150 },
  { order_id: 5, product_id: 103, quantity: 2, unit_price: 900 },
  { order_id: 5, product_id: 105, quantity: 4, unit_price: 100 },
];

export const DATASET_FIXTURES: Record<DatasetPresetId, DatabaseFixture> = {
  base_fixture: {
    id: 'base_fixture',
    label: 'Base Fixture (Appendix A)',
    subtitle: 'Exact 5-order demonstration dataset: Asha leads revenue (1,600), Dev leads count (3) in 2025.',
    customers: BASE_CUSTOMERS,
    orders: [
      { order_id: 1, customer_id: 1, order_date: '2025-01-01', order_amount: 1600 },
      { order_id: 2, customer_id: 2, order_date: '2025-04-11', order_amount: 450 },
      { order_id: 3, customer_id: 2, order_date: '2025-05-10', order_amount: 350 },
      { order_id: 4, customer_id: 2, order_date: '2025-12-31', order_amount: 300 },
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
    ],
    products: BASE_PRODUCTS,
    order_items: BASE_ORDER_ITEMS,
  },
  dev_800: {
    id: 'dev_800',
    label: 'Sensitivity Run 1: Dev Raised (450 → 800)',
    subtitle: 'Section 5.4 Run 1 — Dev total becomes 1,450; Asha remains first in 2025 at 1,600.',
    customers: BASE_CUSTOMERS,
    orders: [
      { order_id: 1, customer_id: 1, order_date: '2025-01-01', order_amount: 1600 },
      { order_id: 2, customer_id: 2, order_date: '2025-04-11', order_amount: 800 },
      { order_id: 3, customer_id: 2, order_date: '2025-05-10', order_amount: 350 },
      { order_id: 4, customer_id: 2, order_date: '2025-12-31', order_amount: 300 },
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
    ],
    products: BASE_PRODUCTS,
    order_items: BASE_ORDER_ITEMS,
  },
  tie_950: {
    id: 'tie_950',
    label: 'Sensitivity Run 2: Exact Tie (450 → 950)',
    subtitle: 'Section 5.4 Run 2 — Both Asha & Dev equal 1,600; Asha wins tie via lower customer_id = 1.',
    customers: BASE_CUSTOMERS,
    orders: [
      { order_id: 1, customer_id: 1, order_date: '2025-01-01', order_amount: 1600 },
      { order_id: 2, customer_id: 2, order_date: '2025-04-11', order_amount: 950 },
      { order_id: 3, customer_id: 2, order_date: '2025-05-10', order_amount: 350 },
      { order_id: 4, customer_id: 2, order_date: '2025-12-31', order_amount: 300 },
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
    ],
    products: BASE_PRODUCTS,
    order_items: BASE_ORDER_ITEMS,
  },
  flip_951: {
    id: 'flip_951',
    label: 'Sensitivity Run 3: 1-Unit Flip (450 → 951)',
    subtitle: 'Section 5.4 Run 3 — Dev reaches 1,601 and flips the 2025 revenue winner by exactly 1 unit.',
    customers: BASE_CUSTOMERS,
    orders: [
      { order_id: 1, customer_id: 1, order_date: '2025-01-01', order_amount: 1600 },
      { order_id: 2, customer_id: 2, order_date: '2025-04-11', order_amount: 951 },
      { order_id: 3, customer_id: 2, order_date: '2025-05-10', order_amount: 350 },
      { order_id: 4, customer_id: 2, order_date: '2025-12-31', order_amount: 300 },
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
    ],
    products: BASE_PRODUCTS,
    order_items: BASE_ORDER_ITEMS,
  },
  empty_2025: {
    id: 'empty_2025',
    label: 'Sensitivity Run 4: Empty 2025 Population',
    subtitle: 'Section 5.4 Run 4 — Only Mira (2026) remains; 2025 queries return an explicit empty result.',
    customers: BASE_CUSTOMERS,
    orders: [
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
    ],
    products: BASE_PRODUCTS,
    order_items: BASE_ORDER_ITEMS.filter((oi) => oi.order_id === 5),
  },
  extended_enterprise: {
    id: 'extended_enterprise',
    label: 'Extended 4-Table Schema Dataset',
    subtitle: 'Multi-city customers & rich product order lines for broader analytical viva demos.',
    customers: [
      { customer_id: 1, customer_name: 'Asha', city: 'Delhi' },
      { customer_id: 2, customer_name: 'Dev', city: 'Gurugram' },
      { customer_id: 3, customer_name: 'Mira', city: 'Mumbai' },
      { customer_id: 4, customer_name: 'Kabir', city: 'Delhi' },
      { customer_id: 5, customer_name: 'Riya', city: 'Gurugram' },
      { customer_id: 6, customer_name: 'Vikram', city: 'Bengaluru' },
    ],
    orders: [
      { order_id: 1, customer_id: 1, order_date: '2025-01-01', order_amount: 1600 },
      { order_id: 2, customer_id: 2, order_date: '2025-04-11', order_amount: 450 },
      { order_id: 3, customer_id: 2, order_date: '2025-05-10', order_amount: 350 },
      { order_id: 4, customer_id: 2, order_date: '2025-12-31', order_amount: 300 },
      { order_id: 5, customer_id: 3, order_date: '2026-01-01', order_amount: 2200 },
      { order_id: 6, customer_id: 4, order_date: '2025-07-19', order_amount: 920 },
      { order_id: 7, customer_id: 5, order_date: '2025-11-04', order_amount: 780 },
      { order_id: 8, customer_id: 4, order_date: '2026-02-14', order_amount: 1150 },
      { order_id: 9, customer_id: 6, order_date: '2026-03-22', order_amount: 640 },
    ],
    products: [
      ...BASE_PRODUCTS,
      { product_id: 106, product_name: 'Mechanical Keypad', category: 'Accessories' },
    ],
    order_items: [
      ...BASE_ORDER_ITEMS,
      { order_id: 6, product_id: 101, quantity: 4, unit_price: 150 },
      { order_id: 6, product_id: 105, quantity: 3, unit_price: 106 },
      { order_id: 7, product_id: 102, quantity: 6, unit_price: 80 },
      { order_id: 7, product_id: 104, quantity: 2, unit_price: 150 },
      { order_id: 8, product_id: 103, quantity: 1, unit_price: 850 },
      { order_id: 8, product_id: 106, quantity: 3, unit_price: 100 },
      { order_id: 9, product_id: 102, quantity: 8, unit_price: 80 },
    ],
  },
};

export const SCHEMA_METADATA = [
  {
    table: 'customers',
    purpose: 'Customer master records with city attribute',
    columns: [
      { name: 'customer_id', type: 'INTEGER', key: 'PK' },
      { name: 'customer_name', type: 'VARCHAR(100)', key: '' },
      { name: 'city', type: 'VARCHAR(80)', key: '' },
    ],
  },
  {
    table: 'orders',
    purpose: 'Order headers; one row per purchase event',
    columns: [
      { name: 'order_id', type: 'INTEGER', key: 'PK' },
      { name: 'customer_id', type: 'INTEGER', key: 'FK → customers' },
      { name: 'order_date', type: 'DATE', key: '' },
      { name: 'order_amount', type: 'NUMERIC(12,2)', key: '' },
    ],
  },
  {
    table: 'products',
    purpose: 'Product catalogue with category classification',
    columns: [
      { name: 'product_id', type: 'INTEGER', key: 'PK' },
      { name: 'product_name', type: 'VARCHAR(120)', key: '' },
      { name: 'category', type: 'VARCHAR(60)', key: '' },
    ],
  },
  {
    table: 'order_items',
    purpose: 'Line-item bridge connecting orders and products',
    columns: [
      { name: 'order_id', type: 'INTEGER', key: 'FK → orders' },
      { name: 'product_id', type: 'INTEGER', key: 'FK → products' },
      { name: 'quantity', type: 'INTEGER', key: '' },
      { name: 'unit_price', type: 'NUMERIC(12,2)', key: '' },
    ],
  },
];

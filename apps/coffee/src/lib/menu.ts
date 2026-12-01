/**
 * Menu prices in Rappen (CHF cents), keyed by item id. Single source of truth for
 * both the displayed menu and online pre-order totals: the checkout route only ever
 * charges these amounts, never a price sent by the browser.
 *
 * Names and descriptions live in the dictionaries (`menu.tabs[].items[]`), matched by `id`.
 * PLACEHOLDER prices: confirm with the client before taking real orders.
 */
export const prices = {
  espresso: 420,
  doppio: 520,
  cortado: 500,
  cappuccino: 550,
  "flat-white": 600,
  "latte-macchiato": 580,
  "matcha-latte": 650,
  "iced-matcha-latte": 680,
  "iced-coffee": 600,
  "iced-latte": 650,
  cay: 350,
  "hot-chocolate": 550,
  "butter-croissant": 280,
  "chocolate-croissant": 350,
  "cinnamon-bun": 480,
  "banana-bread": 450,
  "dessert-of-the-day": 650,
} as const satisfies Record<string, number>;

export type ItemId = keyof typeof prices;

export const isItemId = (id: unknown): id is ItemId => typeof id === "string" && Object.hasOwn(prices, id);

/** 420 → "4.20" */
export const formatPrice = (rappen: number) => (rappen / 100).toFixed(2);

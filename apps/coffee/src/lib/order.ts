import { hasLocale, type Locale } from "@/i18n/config";
import { timeSlots } from "./booking";
import { isItemId, prices, type ItemId } from "./menu";

/**
 * Online pre-orders: pay via SumUp, pick up at the counter.
 * Shared by the order sheet (client) and the checkout route (server), so both apply
 * the same limits. The server re-validates everything and computes the total itself.
 */

export const MAX_QTY_PER_ITEM = 10;
export const MAX_UNITS = 30;
export const NAME_MAX = 60;
export const NOTE_MAX = 200;
/** How many upcoming open days (today included, while slots remain) can be picked for pickup. */
export const PICKUP_DAYS = 3;
/** Scan this far ahead for open days. */
const PICKUP_LOOKAHEAD_DAYS = 14;

export type Cart = Partial<Record<ItemId, number>>;
export type OrderLine = { id: ItemId; qty: number };

export type OrderRequest = {
  lang: Locale;
  name: string;
  /** YYYY-MM-DD, shop-local (Europe/Zurich) */
  pickupDate: string;
  /** HH:MM */
  pickupTime: string;
  note?: string;
  items: { id: string; qty: number }[];
};

export type ValidOrder = Omit<OrderRequest, "items"> & { items: OrderLine[]; total: number };

export type OrderError = "invalid_order" | "pickup_unavailable";

export const cartLines = (cart: Cart): OrderLine[] =>
  Object.entries(cart).flatMap(([id, qty]) => (isItemId(id) && qty && qty > 0 ? [{ id, qty }] : []));

export const linesTotal = (lines: OrderLine[]) => lines.reduce((sum, l) => sum + prices[l.id] * l.qty, 0);
export const linesCount = (lines: OrderLine[]) => lines.reduce((sum, l) => sum + l.qty, 0);

/** Wall-clock "now" in the shop's time zone, independent of where the server runs. */
export function zurichNow(d = new Date()) {
  return new Date(d.toLocaleString("en-US", { timeZone: "Europe/Zurich" }));
}

export const toISODate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function fromISODate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return toISODate(d) === s ? d : null;
}

/** Upcoming days that still have pickup slots, starting today. */
export function pickupDays(now = new Date(), count = PICKUP_DAYS): Date[] {
  const days: Date[] = [];
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < PICKUP_LOOKAHEAD_DAYS && days.length < count; i++) {
    if (timeSlots(day, now).length) days.push(new Date(day));
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/** Validates an untrusted order body. `now` must be shop-local wall time (see `zurichNow`). */
export function parseOrder(
  body: unknown,
  now: Date,
): { ok: true; order: ValidOrder } | { ok: false; error: OrderError } {
  const invalid = { ok: false, error: "invalid_order" } as const;
  if (!body || typeof body !== "object") return invalid;
  const b = body as Record<string, unknown>;

  if (typeof b.lang !== "string" || !hasLocale(b.lang)) return invalid;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > NAME_MAX) return invalid;
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > NOTE_MAX) return invalid;
  if (typeof b.pickupDate !== "string" || typeof b.pickupTime !== "string") return invalid;

  if (!Array.isArray(b.items) || !b.items.length) return invalid;
  const merged = new Map<ItemId, number>();
  for (const raw of b.items) {
    const { id, qty } = (raw ?? {}) as Record<string, unknown>;
    if (!isItemId(id) || !Number.isInteger(qty) || (qty as number) < 1) return invalid;
    merged.set(id, (merged.get(id) ?? 0) + (qty as number));
  }
  const items = [...merged].map(([id, qty]) => ({ id, qty }));
  if (items.some((l) => l.qty > MAX_QTY_PER_ITEM) || linesCount(items) > MAX_UNITS) return invalid;

  const date = fromISODate(b.pickupDate);
  if (!date) return invalid;
  const allowedDays = pickupDays(now).map(toISODate);
  if (!allowedDays.includes(b.pickupDate) || !timeSlots(date, now).includes(b.pickupTime)) {
    return { ok: false, error: "pickup_unavailable" };
  }

  return {
    ok: true,
    order: {
      lang: b.lang,
      name,
      note: note || undefined,
      pickupDate: b.pickupDate,
      pickupTime: b.pickupTime,
      items,
      total: linesTotal(items),
    },
  };
}

/** Order reference shown to the guest and used as SumUp `checkout_reference`, e.g. "3V-K7QM2P". */
export const ORDER_REF_PATTERN = /^3V-[A-HJ-NP-Z2-9]{6}$/;

export function newOrderRef() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `3V-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")}`;
}

export type DescriptionCopy = { prefix: string; pickup: string; note: string };

/**
 * One-line summary stored as the SumUp checkout `description`. It is what the shop sees
 * in the SumUp dashboard and what the order page shows, so it must stand on its own.
 */
export function orderDescription(
  ref: string,
  order: ValidOrder,
  names: Map<string, string>,
  copy: DescriptionCopy,
  intl: string,
) {
  const date = fromISODate(order.pickupDate)!.toLocaleDateString(intl, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const items = order.items.map((l) => `${l.qty}× ${names.get(l.id) ?? l.id}`).join(", ");
  const parts = [`${copy.prefix} ${ref}`, `${copy.pickup} ${date}, ${order.pickupTime}`, order.name, items];
  if (order.note) parts.push(`${copy.note}: ${order.note}`);
  return parts.join(" · ");
}

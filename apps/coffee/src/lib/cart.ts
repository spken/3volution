"use client";

import { useSyncExternalStore } from "react";
import { isItemId } from "./menu";
import { MAX_QTY_PER_ITEM, MAX_UNITS, type Cart } from "./order";

/**
 * Pre-order cart, kept in sessionStorage so it survives the round trip to SumUp's
 * hosted checkout (and a failed payment). Cleared once the order page sees it paid.
 */
const KEY = "3v-order";
const EMPTY: Cart = {};
const listeners = new Set<() => void>();
let snapshot: Cart | undefined;

function sanitize(raw: unknown): Cart {
  if (!raw || typeof raw !== "object") return EMPTY;
  const cart: Cart = {};
  for (const [id, qty] of Object.entries(raw)) {
    if (isItemId(id) && Number.isInteger(qty) && qty > 0) cart[id] = Math.min(qty, MAX_QTY_PER_ITEM);
  }
  return cart;
}

function read(): Cart {
  if (!snapshot) {
    try {
      snapshot = sanitize(JSON.parse(sessionStorage.getItem(KEY) ?? "{}"));
    } catch {
      snapshot = EMPTY;
    }
  }
  return snapshot;
}

function write(next: Cart) {
  snapshot = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode / storage full: the cart still works for this page view
  }
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Empty during SSR and hydration, the stored cart afterwards. */
export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function setQty(id: keyof Cart, qty: number) {
  const next = { ...read() };
  delete next[id];
  const others = Object.values(next).reduce((sum, n) => sum + (n ?? 0), 0);
  const q = Math.max(0, Math.min(MAX_QTY_PER_ITEM, MAX_UNITS - others, Math.floor(qty)));
  if (q) next[id] = q;
  else delete next[id];
  write(next);
}

export const clearCart = () => write(EMPTY);

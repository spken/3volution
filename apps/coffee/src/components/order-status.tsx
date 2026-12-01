"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { clearCart } from "@/lib/cart";

/** Empties the pre-order cart once the order page has confirmed payment. */
export function ClearCart() {
  useEffect(() => clearCart(), []);
  return null;
}

/** Re-renders the server status while SumUp still reports the checkout as pending. */
export function RefreshWhilePending({ every = 3000, max = 20 }: { every?: number; max?: number }) {
  const router = useRouter();
  useEffect(() => {
    let runs = 0;
    const timer = setInterval(() => {
      if (++runs > max) return clearInterval(timer);
      router.refresh();
    }, every);
    return () => clearInterval(timer);
  }, [router, every, max]);
  return null;
}

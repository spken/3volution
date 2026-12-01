import type { NextRequest } from "next/server";
import { siteUrl } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { newOrderRef, orderDescription, parseOrder, zurichNow } from "@/lib/order";
import { createCheckout, merchantCode } from "@/lib/sumup";

/**
 * Creates a SumUp hosted checkout for a menu pre-order and returns its URL.
 *
 * Body: OrderRequest (see src/lib/order.ts). Prices come from src/lib/menu.ts, never
 * from the request. The guest is redirected to SumUp, then back to /[lang]/order?ref=….
 * Final status is read from SumUp (order page + webhook), not from this response.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseOrder(body, zurichNow());
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const order = parsed.order;
  const t = await getDictionary(order.lang);
  const names = new Map(t.menu.tabs.flatMap((tab) => tab.items.map((i) => [i.id, i.name] as const)));
  const ref = newOrderRef();
  const origin = siteUrl ?? request.nextUrl.origin;

  try {
    const checkout = await createCheckout({
      checkout_reference: ref,
      amount: order.total / 100,
      currency: "CHF",
      merchant_code: await merchantCode(),
      description: orderDescription(ref, order, names, t.order.description, order.lang === "de" ? "de-CH" : "en-GB"),
      redirect_url: `${origin}/${order.lang}/order?ref=${ref}`,
      // SumUp can only call a public URL, so the webhook is registered once SITE_URL is set.
      ...(siteUrl && { return_url: `${siteUrl}/api/payments/sumup/webhook` }),
      hosted_checkout: { enabled: true },
    });
    if (!checkout.hosted_checkout_url) throw new Error(`No hosted_checkout_url for checkout ${checkout.id}`);

    return json({ ref, url: checkout.hosted_checkout_url });
  } catch (err) {
    console.error(`[sumup] creating checkout ${ref} failed`, err);
    return json({ error: "payment_unavailable" }, 502);
  }
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

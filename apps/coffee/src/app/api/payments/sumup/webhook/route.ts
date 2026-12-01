import { getCheckout, SumUpError } from "@/lib/sumup";

/**
 * SumUp checkout status webhook (the checkout's `return_url`).
 *
 * Payload: { "event_type": "CHECKOUT_STATUS_CHANGED", "id": "<checkout id>" }. It only
 * names the checkout, so the real status is always re-fetched from SumUp before use.
 * Must answer 2xx with an empty body; anything else is retried (1 min, 5 min, 20 min, 2 h),
 * so handling has to be idempotent. Unknown event types are acknowledged and ignored.
 *
 * Nothing is stored: the shop sees paid pre-orders (with the order summary as description)
 * in the SumUp dashboard/app. Hook a notification (e-mail, push) in here when needed.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { event_type?: unknown; id?: unknown } | null;
  if (body?.event_type !== "CHECKOUT_STATUS_CHANGED" || typeof body.id !== "string") {
    return new Response(null, { status: 204 });
  }

  try {
    const checkout = await getCheckout(body.id);
    console.info(
      `[sumup] checkout ${checkout.checkout_reference} (${checkout.id}) is ${checkout.status}: CHF ${checkout.amount} · ${checkout.description ?? ""}`,
    );
  } catch (err) {
    // Unknown checkout (e.g. a forged call): nothing to retry
    if (err instanceof SumUpError && err.status === 404) return new Response(null, { status: 204 });
    console.error(`[sumup] webhook could not verify checkout ${body.id}`, err);
    // Ask SumUp to retry later
    return new Response(null, { status: 503 });
  }

  return new Response(null, { status: 204 });
}

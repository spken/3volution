/**
 * Minimal SumUp REST client. SERVER-ONLY: reads SUMUP_API_KEY, never import from a client component.
 *
 * Auth needs a *secret* API key (`sup_sk_…`, SumUp Dashboard → Developers → API keys).
 * The public key (`sup_pk_…`) is for client SDKs only and gets 401 on every call here.
 * Docs: https://developer.sumup.com/api/checkouts
 */

const API = "https://api.sumup.com";

export type CheckoutStatus = "PENDING" | "FAILED" | "PAID" | "EXPIRED";

export type SumUpCheckout = {
  id: string;
  checkout_reference: string;
  amount: number;
  currency: string;
  status: CheckoutStatus | (string & {});
  description?: string;
  date?: string;
  hosted_checkout_url?: string;
};

export type CreateCheckout = {
  checkout_reference: string;
  /** Major units, e.g. 15.7 = CHF 15.70 */
  amount: number;
  currency: "CHF";
  merchant_code: string;
  description?: string;
  /** Server-to-server status webhook (must be publicly reachable). */
  return_url?: string;
  /** Where the guest lands after paying on the hosted page. */
  redirect_url?: string;
  hosted_checkout?: { enabled: boolean };
};

export class SumUpError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`SumUp API error ${status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
    this.name = "SumUpError";
  }
}

async function sumup<T>(path: string, init?: RequestInit): Promise<T> {
  const key = process.env.SUMUP_API_KEY;
  if (!key) throw new SumUpError(0, "SUMUP_API_KEY is not set");

  const res = await fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    signal: init?.signal ?? AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new SumUpError(res.status, body);
  return body as T;
}

let merchantCodeLookup: Promise<string> | undefined;

/** SUMUP_MERCHANT_CODE if set, otherwise looked up once from the account behind the API key. */
export function merchantCode(): Promise<string> {
  const fromEnv = process.env.SUMUP_MERCHANT_CODE?.trim();
  if (fromEnv) return Promise.resolve(fromEnv);

  merchantCodeLookup ??= sumup<{ merchant_profile?: { merchant_code?: string } }>("/v0.1/me")
    .then((me) => {
      const code = me.merchant_profile?.merchant_code;
      if (!code) throw new SumUpError(0, "merchant_code missing from /v0.1/me, set SUMUP_MERCHANT_CODE");
      return code;
    })
    .catch((err) => {
      merchantCodeLookup = undefined; // retry on the next request
      throw err;
    });
  return merchantCodeLookup;
}

export const createCheckout = (input: CreateCheckout) =>
  sumup<SumUpCheckout>("/v0.1/checkouts", { method: "POST", body: JSON.stringify(input) });

export const getCheckout = (id: string) => sumup<SumUpCheckout>(`/v0.1/checkouts/${encodeURIComponent(id)}`);

/** Our order reference is the checkout_reference, so the order page needs no stored id. */
export async function findCheckoutByReference(ref: string): Promise<SumUpCheckout | null> {
  const list = await sumup<SumUpCheckout[]>(`/v0.1/checkouts?checkout_reference=${encodeURIComponent(ref)}`);
  return list.find((c) => c.checkout_reference === ref) ?? null;
}

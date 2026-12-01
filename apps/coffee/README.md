# 3volution Coffee

Landing page for 3volution Coffee, Boulevard Lilienthal 39, Glattpark. Next.js 16 (App Router, Cache Components), Tailwind v4, Motion and Lenis.
Brand facts and decisions: see [BRAND-INFO.md](../../BRAND-INFO.md).

## Where things live

| What | File |
|---|---|
| All copy (DE / EN) | `src/i18n/dictionaries/de.ts` (source of truth), `en.ts` |
| Address, phone, links | `src/lib/site.ts` |
| Photos | `src/assets/images/*.jpg`, wired in `src/lib/images.ts` |
| Colours, fonts, type scale | `src/app/globals.css` (`@theme`) |
| Sections | `src/components/*.tsx`, composed in `src/app/[lang]/page.tsx` |
| Locale redirect (`/` → `/de` or `/en`) | `src/proxy.ts` |
| Menu prices (display + online orders) | `src/lib/menu.ts` (names stay in the dictionaries, matched by `id`) |
| Online pre-orders (SumUp) | see below |

## Online pre-orders (SumUp)

Guests add items with + on the menu, pick a pickup day/time and pay on SumUp's hosted checkout. Nothing is stored on our side; SumUp is the record.

1. `src/components/order-sheet.tsx`: cart bar + sheet. Cart lives in sessionStorage (`src/lib/cart.ts`).
2. `POST /api/payments/sumup/checkout`: validates the order (`src/lib/order.ts`), prices it from `src/lib/menu.ts`, creates a checkout with `hosted_checkout.enabled`, returns `hosted_checkout_url`. The order summary goes into the checkout `description`, so the shop sees it in the SumUp dashboard/app.
3. SumUp redirects back to `/[lang]/order?ref=3V-XXXXXX`, which reads the live status from SumUp (`GET /v0.1/checkouts?checkout_reference=…`).
4. `POST /api/payments/sumup/webhook`: SumUp status callback, registered only when `SITE_URL` is set (SumUp can't reach localhost). Re-fetches the checkout and logs it; add a shop notification here.

Env: `SUMUP_API_KEY` (secret `sup_sk_…` key), optional `SUMUP_MERCHANT_CODE`, `SITE_URL` for the webhook.

## Placeholders to replace before launch

- **Photos**: Unsplash stock. Replace the files in `src/assets/images/` and keep the same names.
- **Menu and prices**: names in `menu.tabs` (both dictionaries), prices in `src/lib/menu.ts`. Remove `menu.note` once the prices are real. Online pre-orders charge these prices, so confirm them before going live.
- **Pre-order notifications**: the shop only sees paid pre-orders in SumUp. Add an e-mail/push in the webhook before relying on it.
- **Opening hours**: `visit.hours` and `visit.hoursNote`. Add `openingHours` to the JSON-LD in `page.tsx`.
- **Story copy**: draft, needs client approval.
- **Impressum**: owner name and UID (TODO markers in `src/app/[lang]/impressum/page.tsx`).
- **Datenschutz**: generic draft that needs legal review.
- **Domain**: set `SITE_URL=https://…` to enable the canonical URL and hreflang alternates.
- **Footer year**: hard-coded to 2026 in `src/components/footer.tsx`.

## Develop

```bash
npm run dev:coffee   # from the repo root
```

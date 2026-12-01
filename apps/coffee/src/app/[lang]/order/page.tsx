import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { hasLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import type { Dictionary } from "@/i18n/dictionaries/de";
import { whatsappUrl } from "@/lib/booking";
import { ORDER_REF_PATTERN } from "@/lib/order";
import { findCheckoutByReference, type SumUpCheckout } from "@/lib/sumup";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { WhatsAppIcon } from "@/components/brand";
import { ClearCart, RefreshWhilePending } from "@/components/order-status";

/**
 * Where SumUp's hosted checkout sends the guest back to: /[lang]/order?ref=3V-XXXXXX.
 * The status is always read live from SumUp; the URL alone proves nothing.
 */
export async function generateMetadata({ params }: PageProps<"/[lang]/order">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = await getDictionary(lang);
  return { title: t.order.status.metaTitle, robots: { index: false } };
}

export default async function OrderPage({ params, searchParams }: PageProps<"/[lang]/order">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = await getDictionary(lang);
  const s = t.order.status;

  return (
    <>
      <div id="top" />
      <Header lang={lang} nav={t.nav} />
      <main id="main" className="mx-auto max-w-3xl px-5 pb-28 pt-36 sm:px-8 lg:pt-48">
        <p className="eyebrow mb-6 text-rust">{s.eyebrow}</p>
        <Suspense fallback={<StatusView title={s.pendingTitle} text={s.pendingText} />}>
          <OrderStatus lang={lang} t={t} searchParams={searchParams} />
        </Suspense>
      </main>
      <Footer lang={lang} t={t.footer} nav={t.nav} onHome={false} />
    </>
  );
}

async function OrderStatus({
  lang,
  t,
  searchParams,
}: {
  lang: Locale;
  t: Dictionary;
  searchParams: PageProps<"/[lang]/order">["searchParams"];
}) {
  const s = t.order.status;
  const { ref } = await searchParams;
  const backToMenu = (
    <Link href={`/${lang}#menu`} className={primaryLink}>
      {s.retry}
    </Link>
  );

  if (typeof ref !== "string" || !ORDER_REF_PATTERN.test(ref)) {
    return <StatusView title={s.notFoundTitle} text={s.notFoundText} actions={backToMenu} />;
  }

  let checkout: SumUpCheckout | null = null;
  let failed = false;
  try {
    checkout = await findCheckoutByReference(ref);
  } catch (err) {
    console.error(`[sumup] loading order ${ref} failed`, err);
    failed = true;
  }

  const contact = (
    <a
      href={whatsappUrl(s.contactMessage.replace("{ref}", ref))}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 text-sm text-ink/70 underline-offset-4 hover:text-ink hover:underline"
    >
      <WhatsAppIcon className="size-4" />
      {s.contact}
    </a>
  );

  if (failed) {
    return (
      <StatusView
        title={s.errorTitle}
        text={s.errorText}
        actions={
          <>
            <Link href={`/${lang}/order?ref=${ref}`} className={primaryLink}>
              {s.reload}
            </Link>
            {contact}
          </>
        }
      />
    );
  }
  if (!checkout) {
    return <StatusView title={s.notFoundTitle} text={s.notFoundText} actions={<>{backToMenu}{contact}</>} />;
  }

  // Description is "<prefix> <ref> · <pickup> · <name> · <items>[ · <note>]", see orderDescription()
  const details = (checkout.description ?? "").split(" · ").slice(1);
  const summary = (
    <dl className="mt-12 grid gap-x-8 gap-y-6 border-t border-ink/15 pt-8 sm:grid-cols-[auto_1fr]">
      <dt className="eyebrow text-rust">{s.ref}</dt>
      <dd className="font-display text-2xl font-semibold tracking-wide">{ref}</dd>
      {checkout.status === "PAID" && (
        <>
          <dt className="eyebrow text-rust">{s.amount}</dt>
          <dd className="font-display text-xl tabular-nums">
            {checkout.currency} {checkout.amount.toFixed(2)}
          </dd>
        </>
      )}
      {details.length > 0 && (
        <>
          <dt className="eyebrow text-rust">{s.details}</dt>
          <dd className="space-y-1 text-ink/85">
            {details.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </dd>
        </>
      )}
    </dl>
  );

  switch (checkout.status) {
    case "PAID":
      return (
        <>
          <ClearCart />
          <StatusView title={s.paidTitle} text={s.paidText} actions={contact}>
            {summary}
          </StatusView>
        </>
      );
    case "FAILED":
    case "EXPIRED":
      return (
        <StatusView title={s.failedTitle} text={s.failedText} actions={<>{backToMenu}{contact}</>}>
          {summary}
        </StatusView>
      );
    default:
      return (
        <>
          <RefreshWhilePending />
          <StatusView title={s.pendingTitle} text={s.pendingText} actions={contact}>
            {summary}
          </StatusView>
        </>
      );
  }
}

const primaryLink =
  "inline-flex items-center rounded-full bg-ink px-6 py-3.5 text-sm text-cream transition-colors hover:bg-rust";

function StatusView({
  title,
  text,
  actions,
  children,
}: {
  title: string;
  text: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div role="status">
      <h1 className="text-display-lg">{title}</h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/80">{text}</p>
      {children}
      {actions && <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">{actions}</div>}
    </div>
  );
}

"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog } from "radix-ui";
import { LoaderCircleIcon, MinusIcon, PlusIcon, ShoppingBagIcon, XIcon } from "lucide-react";
import type { Dictionary } from "@/i18n/dictionaries/de";
import type { Locale } from "@/i18n/config";
import { timeSlots } from "@/lib/booking";
import { setQty, useCart } from "@/lib/cart";
import { formatPrice, prices, type ItemId } from "@/lib/menu";
import {
  cartLines,
  linesCount,
  linesTotal,
  NAME_MAX,
  NOTE_MAX,
  pickupDays,
  toISODate,
  zurichNow,
  type OrderError,
  type OrderRequest,
} from "@/lib/order";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type T = Dictionary["order"];
type Props = { t: T; menu: Dictionary["menu"]; lang: Locale };

const EASE = [0.16, 1, 0.3, 1] as const;
const control = "h-11 rounded-xl bg-cream px-3.5 text-base md:text-base";

/** +/− stepper, shared by the menu list and the order sheet. */
export function QtyControl({ id, name, qty, t }: { id: ItemId; name: string; qty: number; t: T }) {
  const btn =
    "grid size-8 shrink-0 place-items-center rounded-full border border-ink/25 transition-colors duration-300 hover:border-ink hover:bg-ink hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rust";
  return (
    <div className="flex items-center gap-2">
      {qty > 0 && (
        <>
          <button type="button" className={btn} aria-label={`${t.remove}: ${name}`} onClick={() => setQty(id, qty - 1)}>
            <MinusIcon className="size-3.5" />
          </button>
          <span className="w-5 text-center font-display text-lg tabular-nums" aria-live="polite">
            {qty}
          </span>
        </>
      )}
      <button
        type="button"
        className={`${btn} ${qty > 0 ? "" : "border-rust/40 text-rust"}`}
        aria-label={`${t.add}: ${name}`}
        onClick={() => setQty(id, qty + 1)}
      >
        <PlusIcon className="size-3.5" />
      </button>
    </div>
  );
}

/** Floating "view order" bar + the pre-order sheet (cart, pickup, pay via SumUp). */
export function OrderSheet({ t, menu, lang }: Props) {
  const cart = useCart();
  const lines = cartLines(cart);
  const count = linesCount(lines);
  const total = linesTotal(lines);
  const [open, setOpen] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <AnimatePresence>
        {count > 0 && !open && (
          <motion.div
            initial={{ y: 96, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 96, opacity: 0 }}
            transition={{ duration: 0.6, ease: EASE }}
            className="fixed inset-x-0 bottom-5 z-40 flex justify-center px-5"
          >
            <Dialog.Trigger asChild>
              <button
                type="button"
                className="group flex items-center gap-4 rounded-full bg-ink py-3 pr-3 pl-5 text-cream shadow-[0_20px_50px_-20px_rgba(43,22,19,.8)] transition-colors hover:bg-oxblood"
              >
                <ShoppingBagIcon className="size-4.5 text-senf" />
                <span className="text-sm">
                  {count === 1 ? t.itemsOne : t.itemsMany.replace("{n}", String(count))}
                  <span className="mx-2 text-cream/40">·</span>
                  <span className="tabular-nums">
                    {menu.currency} {formatPrice(total)}
                  </span>
                </span>
                <span className="rounded-full bg-senf px-4 py-2 text-sm font-bold text-ink transition-colors group-hover:bg-cream">
                  {t.bar}
                </span>
              </button>
            </Dialog.Trigger>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-ink/50 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          data-lenis-prevent
          className="fixed inset-x-0 bottom-0 z-[90] flex max-h-[92dvh] flex-col overflow-y-auto overscroll-contain rounded-t-[1.75rem] bg-foam text-ink shadow-2xl duration-500 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-[32rem] sm:rounded-none sm:rounded-l-[1.75rem] sm:data-[state=closed]:slide-out-to-right sm:data-[state=open]:slide-in-from-right"
        >
          <OrderForm t={t} menu={menu} lang={lang} lines={lines} total={total} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type Errors = Partial<Record<"name" | "time", string>>;

/** Mounted only while the sheet is open, so "now" is always the visitor's now. */
function OrderForm({
  t,
  menu,
  lang,
  lines,
  total,
}: Props & { lines: ReturnType<typeof cartLines>; total: number }) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const intl = lang === "de" ? "de-CH" : "en-GB";

  // Shop-local time, so offered slots match what the server accepts
  const [now] = useState(() => zurichNow());
  const days = pickupDays(now);

  const [name, setName] = useState("");
  const [day, setDay] = useState(() => (days[0] ? toISODate(days[0]) : ""));
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLButtonElement>(null);

  const dayDate = days.find((d) => toISODate(d) === day);
  const slots = dayDate ? timeSlots(dayDate, now) : [];
  const items = new Map(menu.tabs.flatMap((tab) => tab.items.map((i) => [i.id, i] as const)));
  // Menu order, not the order items were added in
  const ordered = [...items.keys()].flatMap((key) => lines.filter((l) => l.id === key));

  const dayLabel = (d: Date) =>
    toISODate(d) === toISODate(now)
      ? t.today
      : d.toLocaleDateString(intl, { weekday: "short", day: "numeric", month: "short" });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !lines.length) return;
    const next: Errors = {
      name: name.trim() ? undefined : t.errors.name,
      time: time ? undefined : t.errors.time,
    };
    setErrors(next);
    setServerError(undefined);
    if (next.name) return nameRef.current?.focus();
    if (next.time) return timeRef.current?.focus();

    setSubmitting(true);
    const body: OrderRequest = {
      lang,
      name: name.trim(),
      pickupDate: day,
      pickupTime: time,
      note: note.trim() || undefined,
      items: lines,
    };
    try {
      const res = await fetch("/api/payments/sumup/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: OrderError | "payment_unavailable" };
      if (res.ok && data.url) {
        window.location.assign(data.url);
        return; // keep the spinner until SumUp loads
      }
      if (data.error === "pickup_unavailable") setTime("");
      setServerError(t.errors[data.error ?? "payment_unavailable"] ?? t.errors.payment_unavailable);
    } catch {
      setServerError(t.errors.payment_unavailable);
    }
    setSubmitting(false);
  };

  return (
    <>
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 bg-foam/95 px-6 pt-6 pb-4 backdrop-blur sm:px-8 sm:pt-8">
        <div>
          <Dialog.Title className="font-display text-2xl font-semibold sm:text-3xl">{t.title}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-ink/70">{t.lead}</Dialog.Description>
        </div>
        <Dialog.Close
          className="grid size-10 shrink-0 place-items-center rounded-full border border-ink/20 transition-colors hover:bg-ink hover:text-cream"
          aria-label={t.close}
        >
          <XIcon className="size-4" />
        </Dialog.Close>
      </div>

      <div className="flex-1 px-6 pb-8 sm:px-8">
        {ordered.length === 0 ? (
          <p className="py-10 text-ink/70">{t.empty}</p>
        ) : (
          <>
            <ul className="border-y border-ink/15">
              <AnimatePresence initial={false}>
                {ordered.map((l) => {
                  const item = items.get(l.id);
                  if (!item) return null;
                  return (
                    <motion.li
                      key={l.id}
                      layout
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.35, ease: EASE }}
                      className="flex items-center gap-4 border-b border-ink/10 py-3.5 last:border-b-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg font-medium">{item.name}</p>
                        <p className="text-xs text-ink/60 tabular-nums">
                          {menu.currency} {formatPrice(prices[l.id])}
                        </p>
                      </div>
                      <QtyControl id={l.id} name={item.name} qty={l.qty} t={t} />
                      <span className="w-16 text-right font-display text-lg tabular-nums">
                        {formatPrice(prices[l.id] * l.qty)}
                      </span>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
            <div className="flex items-baseline justify-between py-4">
              <span className="eyebrow text-rust">{t.total}</span>
              <span className="font-display text-2xl font-semibold tabular-nums">
                {menu.currency} {formatPrice(total)}
              </span>
            </div>
            <p className="-mt-2 mb-6 text-xs text-ink/55">{menu.note}</p>

            <form noValidate onSubmit={onSubmit}>
              <FieldGroup className="gap-6">
                <Field data-invalid={!!errors.name}>
                  <FieldLabel htmlFor={id("name")}>{t.name}</FieldLabel>
                  <Input
                    ref={nameRef}
                    id={id("name")}
                    name="name"
                    autoComplete="name"
                    maxLength={NAME_MAX}
                    placeholder={t.namePlaceholder}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setErrors((er) => ({ ...er, name: undefined }));
                    }}
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? id("name-error") : undefined}
                    className={control}
                  />
                  <FieldError id={id("name-error")}>{errors.name}</FieldError>
                </Field>

                <fieldset>
                  <legend className="mb-3 text-sm font-medium">{t.day}</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {days.map((d) => {
                      const value = toISODate(d);
                      const selected = value === day;
                      return (
                        <label
                          key={value}
                          className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-rust ${
                            selected ? "border-ink bg-ink text-cream" : "border-input bg-cream hover:border-ink/50"
                          }`}
                        >
                          <input
                            type="radio"
                            name="day"
                            value={value}
                            checked={selected}
                            onChange={() => {
                              setDay(value);
                              if (time && !timeSlots(d, now).includes(time)) setTime("");
                            }}
                            className="sr-only"
                          />
                          {dayLabel(d)}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <Field data-invalid={!!errors.time}>
                  <FieldLabel htmlFor={id("time")}>{t.time}</FieldLabel>
                  <Select
                    value={time}
                    onValueChange={(v) => {
                      setTime(v);
                      setErrors((er) => ({ ...er, time: undefined }));
                    }}
                  >
                    <SelectTrigger
                      ref={timeRef}
                      id={id("time")}
                      aria-invalid={!!errors.time}
                      aria-describedby={errors.time ? id("time-error") : undefined}
                      className={`w-full tabular-nums data-[size=default]:h-11 ${control}`}
                    >
                      <SelectValue placeholder={t.timePlaceholder} />
                    </SelectTrigger>
                    <SelectContent position="popper" className="z-[100]! max-h-72 bg-foam">
                      {slots.map((s) => (
                        <SelectItem key={s} value={s} className="py-2 text-base tabular-nums md:text-sm">
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError id={id("time-error")}>{errors.time}</FieldError>
                </Field>

                <Field>
                  <FieldLabel htmlFor={id("note")}>
                    {t.note} <span className="font-normal text-muted-foreground">({t.optional})</span>
                  </FieldLabel>
                  <Textarea
                    id={id("note")}
                    name="note"
                    rows={2}
                    maxLength={NOTE_MAX}
                    placeholder={t.notePlaceholder}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="min-h-20 rounded-xl bg-cream px-3.5 py-3 text-base md:text-base"
                  />
                </Field>

                <div className="space-y-4 pt-2">
                  {serverError && (
                    <p role="alert" className="rounded-xl bg-rust/10 px-4 py-3 text-sm text-rust-deep">
                      {serverError}
                    </p>
                  )}
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="h-13 w-full gap-2.5 rounded-full text-base hover:bg-rust-deep"
                  >
                    {submitting ? (
                      <>
                        <LoaderCircleIcon className="size-5 animate-spin" />
                        {t.submitting}
                      </>
                    ) : (
                      <>
                        {t.submit}
                        <span className="tabular-nums opacity-80">
                          · {menu.currency} {formatPrice(total)}
                        </span>
                      </>
                    )}
                  </Button>
                  <FieldDescription className="text-center text-xs">{t.disclaimer}</FieldDescription>
                </div>
              </FieldGroup>
            </form>
          </>
        )}
      </div>
    </>
  );
}

"use client";
import { useActionState } from "react";
import { accountClaimAction, guestClaimAction, requestLinkAction, type FormState } from "@/app/(site)/access/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";

const RECEIPT_HINT = "Find it in your Etsy purchase confirmation email or under You → Purchases. Example: 3456789012.";

export function GuestClaimForm({ bundle }: { bundle?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(guestClaimAction, null);
  if (state?.ok) {
    return (
      <Notice tone="success" title="Check your inbox">
        If that order can be verified, you’ll receive an email within a few minutes. Open the link in it to confirm your address and continue. The link works for 60 minutes.
      </Notice>
    );
  }
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="bundle" value={bundle ?? ""} />
      <Field label="Etsy order number" htmlFor="receipt" hint={RECEIPT_HINT} error={state?.fieldErrors?.receipt}>
        <Input id="receipt" name="receipt" inputMode="numeric" autoComplete="off" required placeholder="3456789012" aria-invalid={Boolean(state?.fieldErrors?.receipt)} />
      </Field>
      <Field label="Email used on Etsy" htmlFor="email" hint="We’ll send a confirmation link here. It must be an inbox you can open." error={state?.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" aria-invalid={Boolean(state?.fieldErrors?.email)} />
      </Field>
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-3 hover:text-ink">Add a note for our team (optional)</summary>
        <div className="mt-3"><Textarea name="note" rows={3} maxLength={1000} placeholder="For example: I bought this as a gift, or my Etsy email has changed." /></div>
      </details>
      {state?.message && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Sending…" : "Access my purchase"}</Button>
      <p className="text-[13px] leading-5 text-ink-3">An order number alone never unlocks files. We confirm your email and check the order with Etsy or by hand — so nobody else can open what you bought.</p>
    </form>
  );
}

export function AccountClaimForm({ bundle }: { bundle?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(accountClaimAction, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="bundle" value={bundle ?? ""} />
      <Field label="Etsy order number" htmlFor="receipt" hint={RECEIPT_HINT} error={state?.fieldErrors?.receipt}>
        <Input id="receipt" name="receipt" inputMode="numeric" autoComplete="off" required placeholder="3456789012" />
      </Field>
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-3 hover:text-ink">Add a note (optional)</summary>
        <div className="mt-3"><Textarea name="note" rows={3} maxLength={1000} placeholder="For example: I used a different email on Etsy." /></div>
      </details>
      {state?.message && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Checking…" : "Add to my library"}</Button>
    </form>
  );
}

export function RequestLinkForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestLinkAction, null);
  if (state?.ok) return <Notice tone="success" title="Check your inbox">If that email has verified purchases, a new access link is on its way.</Notice>;
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field label="Email used for your purchase" htmlFor="email" error={state?.fieldErrors?.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      {state?.message && <Notice tone="danger">{state.message}</Notice>}
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : "Email me a new link"}</Button>
    </form>
  );
}

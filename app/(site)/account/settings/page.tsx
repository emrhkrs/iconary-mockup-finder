import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { userDb } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

async function saveProfile(form: FormData) {
  "use server";
  const user = await requireUser("/account/settings");
  const db = await userDb(); // column grants: only display_name / marketing_opt_in are writable
  await db.from("profiles").update({
    display_name: String(form.get("display_name") ?? "").trim().slice(0, 80) || null,
    marketing_opt_in: form.get("marketing_opt_in") === "on",
  }).eq("id", user.id);
  revalidatePath("/account");
}

export default async function SettingsPage() {
  const user = await requireUser("/account/settings");
  const db = await userDb();
  const { data: profile } = await db.from("profiles").select("display_name, marketing_opt_in").eq("id", user.id).single();
  return (
    <div className="space-y-8">
      <PageHeader title="Settings" />
      <Card className="max-w-xl p-5 sm:p-6">
        <form action={saveProfile} className="space-y-5">
          <Field label="Email" htmlFor="email" hint="Used to sign in and to match your Etsy orders."><Input id="email" value={user.email} disabled /></Field>
          <Field label="Display name" htmlFor="display_name"><Input id="display_name" name="display_name" defaultValue={profile?.display_name ?? ""} maxLength={80} autoComplete="name" /></Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="marketing_opt_in" defaultChecked={profile?.marketing_opt_in} className="mt-0.5 h-4 w-4 accent-ink" />
            <span>Email me about new collections and offers. <span className="text-ink-3">Optional — order and membership emails are always sent.</span></span>
          </label>
          <Button type="submit">Save changes</Button>
        </form>
      </Card>
      <form action="/auth/sign-out" method="post"><Button type="submit" variant="secondary">Sign out</Button></form>
    </div>
  );
}

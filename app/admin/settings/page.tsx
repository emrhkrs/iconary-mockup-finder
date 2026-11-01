import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { etsyConfigured, etsyConnected } from "@/lib/etsy/client";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { AdminPage, Section } from "@/components/admin/ui";
import { savePlan, saveSetting, toggleFlag } from "../actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const flash = await searchParams;
  const db = adminDb();
  const [{ data: flags }, { data: settings }, { data: plans }, configured, connected] = await Promise.all([
    db.from("feature_flags").select("*").order("key"), db.from("site_settings").select("*").order("key"),
    db.from("membership_plans").select("*").order("sort_order"), Promise.resolve(etsyConfigured()), etsyConnected(),
  ]);
  return (
    <AdminPage title="Settings & plans" flash={flash}>
      <Section title="Etsy connection" aside={connected ? <Badge tone="success">connected</Badge> : <Badge tone="warning">not connected</Badge>}>
        <p className="text-sm text-ink-2">Connecting lets the site verify orders automatically using Etsy’s official Open API (read-only: orders and listings).</p>
        <div className="mt-3">{configured ? <ButtonLink href="/api/admin/etsy/connect" variant="secondary" size="sm" prefetch={false}>{connected ? "Reconnect Etsy" : "Connect Etsy shop"}</ButtonLink> : <p className="text-sm text-warning">Set ETSY_API_KEYSTRING, ETSY_SHARED_SECRET and ETSY_SHOP_ID in the environment first.</p>}</div>
      </Section>
      <Section title="Feature flags">
        <ul className="divide-y divide-line">
          {(flags ?? []).map((f) => (
            <li key={f.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="font-mono text-sm">{f.key}</p><p className="text-xs text-ink-3">{f.description}</p></div>
              <form action={toggleFlag}><input type="hidden" name="key" value={f.key} /><input type="hidden" name="enabled" value={String(!f.enabled)} />
                <Button size="sm" variant={f.enabled ? "primary" : "secondary"} aria-pressed={f.enabled}>{f.enabled ? "On" : "Off"}</Button></form>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Membership plans">
        <div className="space-y-6">
          {(plans ?? []).map((p) => (
            <form key={p.id} action={savePlan} className="grid gap-3 border-b border-line pb-6 md:grid-cols-3">
              <input type="hidden" name="id" value={p.id} />
              <Field label="Name" htmlFor={`n${p.id}`}><Input id={`n${p.id}`} name="name" defaultValue={p.name} /></Field>
              <Field label="Price shown" htmlFor={`pr${p.id}`} hint="Display only."><Input id={`pr${p.id}`} name="price_display" defaultValue={p.price_display ?? ""} placeholder="$12.99" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Length" htmlFor={`dc${p.id}`}><Input id={`dc${p.id}`} name="duration_count" type="number" min={1} defaultValue={p.duration_count} /></Field>
                <Field label="Unit" htmlFor={`du${p.id}`}><Select id={`du${p.id}`} name="duration_unit" defaultValue={p.duration_unit}><option value="day">days</option><option value="month">months</option><option value="year">years</option></Select></Field>
              </div>
              <div className="md:col-span-3"><Field label="Description" htmlFor={`d${p.id}`}><Input id={`d${p.id}`} name="description" defaultValue={p.description ?? ""} /></Field></div>
              <Field label="Highlights (one per line)" htmlFor={`h${p.id}`}><Textarea id={`h${p.id}`} name="highlights" rows={3} defaultValue={(p.highlights ?? []).join("\n")} /></Field>
              <Field label="Feature limits (JSON)" htmlFor={`f${p.id}`}><Textarea id={`f${p.id}`} name="features" rows={3} defaultValue={JSON.stringify(p.features)} className="font-mono text-xs" /></Field>
              <Field label="External checkout URL" htmlFor={`u${p.id}`} hint="Shown only if checkout is enabled AND the etsy_membership_checkout flag is on."><Input id={`u${p.id}`} name="external_checkout_url" defaultValue={p.external_checkout_url ?? ""} /></Field>
              <div className="flex flex-wrap items-center gap-5 text-sm md:col-span-3">
                <label className="flex items-center gap-2"><input type="checkbox" name="checkout_enabled" defaultChecked={p.checkout_enabled} /> Checkout link enabled</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={p.active} /> Plan visible</label>
                <Button size="sm" variant="secondary">Save plan</Button>
              </div>
            </form>
          ))}
        </div>
      </Section>
      <Section title="Site settings">
        <ul className="divide-y divide-line">
          {(settings ?? []).map((s) => (
            <li key={s.key} className="py-3">
              <form action={saveSetting} className="grid gap-2 md:grid-cols-[260px_1fr_auto] md:items-start">
                <input type="hidden" name="key" value={s.key} />
                <div><p className="font-mono text-sm">{s.key}</p><p className="text-xs text-ink-3">{s.description}</p></div>
                <Textarea name="value" rows={1} defaultValue={JSON.stringify(s.value)} className="font-mono text-xs" aria-label={`Value for ${s.key}`} />
                <Button size="sm" variant="secondary">Save</Button>
              </form>
            </li>
          ))}
        </ul>
      </Section>
    </AdminPage>
  );
}

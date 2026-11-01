import { requestNow } from "@/lib/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { formatDate, formatInZone } from "@/lib/format";
import { Badge, ClaimBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { AdminPage, Section, Table, td } from "@/components/admin/ui";
import { activateMembershipAction, correctMembershipEnd, grantEntitlement, revokeEntitlement, setMembershipStatus } from "../../actions";

export default async function CustomerDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const flash = await searchParams;
  const db = adminDb();
  const [{ data: p }, authUser, ents, claims, grants, events, plans, projects, tz] = await Promise.all([
    db.from("profiles").select("*").eq("id", id).maybeSingle(),
    db.auth.admin.getUserById(id),
    db.from("entitlements").select("id, scope, source, note, created_at, revoked_at, revoke_reason, bundles(slug, title), mockups(file_number)").eq("user_id", id).order("created_at", { ascending: false }),
    db.from("purchase_claims").select("id, receipt_id, status, created_at").eq("claimant_user_id", id).order("created_at", { ascending: false }),
    db.from("membership_grants").select("id, status, starts_at, ends_at, payment_provider, payment_reference, notes, membership_plans(name)").eq("user_id", id).order("starts_at", { ascending: false }),
    db.from("membership_events").select("type, details, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20),
    db.from("membership_plans").select("id, name, duration_unit, duration_count").eq("active", true).order("sort_order"),
    db.from("studio_projects").select("id", { count: "exact", head: true }).eq("owner_user_id", id),
    getSetting<string>("business_timezone", "UTC"),
  ]);
  if (!p) notFound();
  const verified = Boolean(authUser.data.user?.email_confirmed_at);
  const now = requestNow();

  return (
    <AdminPage title={p.email} flash={flash} description={<><Link href="/admin/customers" className="underline">← Customers</Link> · joined {formatDate(p.created_at)} · {projects.count ?? 0} saved projects</>}
      actions={<>{verified ? <Badge tone="success">email verified</Badge> : <Badge tone="warning">email not verified</Badge>}{p.role === "admin" && <Badge tone="danger">admin</Badge>}</>}>
      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Access (purchases & lifetime)">
          <Table head={["What", "Source", "Granted", ""]} empty={!ents.data?.length}>
            {(ents.data ?? []).map((e) => {
              const what = e.scope === "bundle" ? (e.bundles as unknown as { title: string })?.title : e.scope === "mockup" ? (e.mockups as unknown as { file_number: string })?.file_number : "Lifetime Whole Shop";
              return (
                <tr key={e.id} className={e.revoked_at ? "opacity-50" : ""}>
                  <td className={td}>{what}{e.note && <p className="text-xs text-ink-3">{e.note}</p>}</td>
                  <td className={td}>{e.source}</td>
                  <td className={td}>{formatDate(e.created_at)}</td>
                  <td className={td}>{e.revoked_at ? <Badge tone="danger">revoked: {e.revoke_reason}</Badge> : (
                    <details><summary className="cursor-pointer text-xs text-danger">Revoke</summary>
                      <form action={revokeEntitlement} className="mt-2 space-y-2">
                        <input type="hidden" name="user_id" value={id} /><input type="hidden" name="entitlement_id" value={e.id} />
                        <Input name="reason" placeholder="Reason (e.g. refunded)" className="h-9" required />
                        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="confirm" /> I confirm</label>
                        <Button size="sm" variant="danger">Revoke</Button>
                      </form></details>)}</td>
                </tr>
              );
            })}
          </Table>
          <details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Grant access manually</summary>
            <form action={grantEntitlement} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="user_id" value={id} />
              <Field label="Type" htmlFor="scope"><Select id="scope" name="scope"><option value="bundle">Bundle</option><option value="mockup">Single mockup</option><option value="whole_shop_lifetime">Lifetime Whole Shop</option></Select></Field>
              <Field label="Bundle slug / file number" htmlFor="target" hint="Leave empty for Lifetime"><Input id="target" name="target" /></Field>
              <div className="sm:col-span-2"><Field label="Reason / reference (required)" htmlFor="gnote"><Input id="gnote" name="note" placeholder="e.g. Etsy order 3456789012 verified by message" required /></Field></div>
              <div><Button size="sm" variant="secondary">Grant</Button></div>
            </form></details>
        </Section>

        <Section title="Membership">
          <Table head={["Plan", "Period", "Reference", "Status", ""]} empty={!grants.data?.length}>
            {(grants.data ?? []).map((g) => {
              const live = g.status === "active" && new Date(g.starts_at).getTime() <= now && new Date(g.ends_at).getTime() > now;
              return (
                <tr key={g.id}>
                  <td className={td}>{(g.membership_plans as unknown as { name: string })?.name}</td>
                  <td className={`${td} text-xs tabular-nums`}>{formatInZone(g.starts_at, tz)}<br />→ {formatInZone(g.ends_at, tz)}</td>
                  <td className={`${td} text-xs`}>{g.payment_provider} {g.payment_reference}</td>
                  <td className={td}><Badge tone={live ? "accent" : g.status === "active" ? "neutral" : "danger"}>{live ? "active" : g.status === "active" ? (new Date(g.ends_at).getTime() <= now ? "expired" : "scheduled") : g.status}</Badge></td>
                  <td className={td}>
                    <details><summary className="cursor-pointer text-xs">Manage</summary>
                      <form action={setMembershipStatus} className="mt-2 space-y-2">
                        <input type="hidden" name="user_id" value={id} /><input type="hidden" name="grant_id" value={g.id} />
                        <Select name="status" className="h-9"><option value="suspended">Suspend</option><option value="active">Resume</option><option value="revoked">Revoke</option></Select>
                        <Input name="reason" placeholder="Reason" className="h-9" required /><Button size="sm" variant="secondary">Apply</Button>
                      </form>
                      <form action={correctMembershipEnd} className="mt-3 space-y-2 border-t border-line pt-2">
                        <input type="hidden" name="user_id" value={id} /><input type="hidden" name="grant_id" value={g.id} />
                        <Input name="ends_at" type="datetime-local" className="h-9" required /><p className="text-xs text-ink-3">Interpreted in {tz}.</p>
                        <Input name="reason" placeholder="Reason for correction" className="h-9" required /><Button size="sm" variant="secondary">Correct end</Button>
                      </form>
                    </details>
                  </td>
                </tr>
              );
            })}
          </Table>
          <details className="mt-4" open={!grants.data?.length}>
            <summary className="cursor-pointer text-sm font-medium">Activate or renew membership</summary>
            <form action={activateMembershipAction} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="user_id" value={id} />
              <Field label="Plan" htmlFor="plan_id"><Select id="plan_id" name="plan_id">{(plans.data ?? []).map((pl) => <option key={pl.id} value={pl.id}>{pl.name} ({pl.duration_count} {pl.duration_unit})</option>)}</Select></Field>
              <Field label="Mode" htmlFor="mode" hint="Renew extends from the current end date when still active."><Select id="mode" name="mode"><option value="activate">New activation</option><option value="renew">Renewal</option></Select></Field>
              <Field label="Payment source" htmlFor="provider"><Select id="provider" name="provider"><option value="etsy">Etsy order</option><option value="other">Other legitimate payment</option><option value="manual">Complimentary</option></Select></Field>
              <Field label="Order / payment reference" htmlFor="reference"><Input id="reference" name="reference" placeholder="Etsy order number" /></Field>
              <Field label="Purchase date" htmlFor="purchased_at"><Input id="purchased_at" name="purchased_at" type="date" /></Field>
              <Field label="Activation date (optional)" htmlFor="start_at" hint={`In ${tz}. Empty = now (activate) or policy (renew).`}><Input id="start_at" name="start_at" type="datetime-local" /></Field>
              <Field label="Override duration count (optional)" htmlFor="duration"><Input id="duration" name="duration" type="number" min={1} max={36} /></Field>
              <div className="sm:col-span-2"><Field label="Notes" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} /></Field></div>
              <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="email_confirmed" className="mt-0.5" disabled={!verified} /> I confirmed this is the customer who paid ({p.email}{verified ? ", verified" : " — not verified, cannot activate"}).</label>
              <p className="text-xs text-ink-3 sm:col-span-2">The exact expiration is calculated by calendar months in the business timezone ({tz}) and shown after activation. Membership never renews automatically.</p>
              <div><Button variant="accent" disabled={!verified}>Activate membership</Button></div>
            </form>
          </details>
          {events.data && events.data.length > 0 && (
            <ul className="mt-4 space-y-1 border-t border-line pt-3 text-xs text-ink-3">{events.data.map((e, i) => <li key={i}>{formatInZone(e.created_at, tz)} · <span className="font-medium text-ink-2">{e.type}</span> {(e.details as { reason?: string })?.reason ?? ""}</li>)}</ul>
          )}
        </Section>
      </div>
      <Section title="Etsy order claims">
        {claims.data?.length ? <ul className="divide-y divide-line text-sm">{claims.data.map((c) => <li key={c.id} className="flex justify-between py-2"><Link href={`/admin/claims/${c.id}`} className="font-mono underline-offset-4 hover:underline">#{c.receipt_id}</Link><span className="flex items-center gap-3 text-ink-3">{formatDate(c.created_at)} <ClaimBadge status={c.status} admin /></span></li>)}</ul> : <p className="text-sm text-ink-3">No claims.</p>}
      </Section>
    </AdminPage>
  );
}

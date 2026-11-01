import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { formatInZone } from "@/lib/format";
import { hashEmail } from "@/lib/security/tokens";
import { MANUAL_REASON_LABELS } from "@/lib/etsy/parse";
import { ClaimBadge, Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";
import { AdminPage, Section, Table, td } from "@/components/admin/ui";
import { approveClaim, recheckEtsy, recordReceiptItems, regrantClaim, rejectClaim, reopenClaim, requestClaimInfo } from "../../actions";

export default async function ClaimDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const flash = await searchParams;
  const db = adminDb();
  const { data: c, error } = await db.from("purchase_claims").select("*, profiles:claimant_user_id(email)").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!c) notFound();
  const claimantEmail = (c.profiles as { email: string } | null)?.email ?? c.guest_email;
  const [receipt, items, others, ents, auditRows] = await Promise.all([
    db.from("etsy_receipts").select("*").eq("receipt_id", c.receipt_id).maybeSingle(),
    db.from("etsy_receipt_items").select("id, listing_id, title, refunded, transaction_id").eq("receipt_id", c.receipt_id).order("id"),
    db.from("purchase_claims").select("id, status, guest_email, claimant_user_id, created_at").eq("receipt_id", c.receipt_id).neq("id", id),
    db.from("entitlements").select("id, scope, bundle_id, mockup_id, revoked_at").eq("claim_id", id),
    db.from("audit_log").select("action, actor_label, created_at, details").eq("target_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  const listingIds = (items.data ?? []).map((i) => i.listing_id);
  const { data: maps } = listingIds.length ? await db.from("etsy_listings").select("listing_id, product_kind, bundles(slug, title), mockups(file_number), membership_plans(name)").in("listing_id", listingIds) : { data: [] };
  const mapOf = new Map((maps ?? []).map((m) => [m.listing_id, m]));
  const emailMatch = receipt.data?.buyer_email_hash && claimantEmail ? receipt.data.buyer_email_hash === hashEmail(claimantEmail) : null;
  const decision = (c.verification_detail as { decision?: string })?.decision;
  const approvedOther = others.data?.find((o) => o.status === "approved");

  return (
    <AdminPage title={`Order #${c.receipt_id}`} flash={flash} description={<><Link href="/admin/claims" className="underline">← Queue</Link></>}
      actions={<ClaimBadge status={c.status} admin />}>
      {approvedOther && <Notice tone="danger" title="Ownership conflict">This order is already approved for another owner (<Link className="underline" href={`/admin/claims/${approvedOther.id}`}>see claim</Link>). Approving here will be blocked; reject this claim or revoke the other after investigation.</Notice>}
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <Section title="Verification">
            <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-sm">
              <dt className="text-ink-3">Claimant</dt><dd>{claimantEmail} <Badge>{c.claimant_user_id ? "account" : "guest"}</Badge> {c.email_verified_at && <Badge tone="success">email verified</Badge>}</dd>
              <dt className="text-ink-3">Etsy receipt</dt><dd>{receipt.data ? <>{receipt.data.source === "etsy_api" ? "From Etsy API" : "Entered manually"} · {receipt.data.status}{receipt.data.is_paid === false && " · not paid"}</> : <span className="text-warning">Not recorded yet</span>}</dd>
              <dt className="text-ink-3">Buyer email</dt><dd>{receipt.data?.buyer_email_hint ?? "Unknown"} {emailMatch === true && <Badge tone="success">matches claimant</Badge>}{emailMatch === false && <Badge tone="danger">does not match</Badge>}</dd>
              <dt className="text-ink-3">Auto-check</dt><dd>{decision ? MANUAL_REASON_LABELS[decision] ?? decision.replace(/_/g, " ") : "—"}</dd>
              <dt className="text-ink-3">PDF link hint</dt><dd>{c.bundle_hint ?? "—"}</dd>
              <dt className="text-ink-3">Submitted</dt><dd>{c.submitted_at ? formatInZone(c.submitted_at) : "awaiting email confirmation"}</dd>
              {c.customer_note && <><dt className="text-ink-3">Customer note</dt><dd className="whitespace-pre-wrap">{c.customer_note}</dd></>}
            </dl>
          </Section>
          <Section title="Line items" aside={<form action={recheckEtsy}><input type="hidden" name="claim_id" value={id} /><input type="hidden" name="receipt_id" value={c.receipt_id} /><Button size="sm" variant="secondary">Recheck via Etsy API</Button></form>}>
            <Table head={["Listing", "Title", "Maps to", ""]} empty={!items.data?.length}>
              {(items.data ?? []).map((i) => {
                const m = mapOf.get(i.listing_id) as unknown as { product_kind: string; bundles?: { slug: string; title: string }; mockups?: { file_number: string }; membership_plans?: { name: string } } | undefined;
                return (
                  <tr key={i.id}>
                    <td className={`${td} font-mono`}>{i.listing_id}</td>
                    <td className={td}>{i.title ?? "—"}</td>
                    <td className={td}>{!m ? <Link href={`/admin/listings?listing=${i.listing_id}`} className="text-danger underline">Unmapped — map it</Link>
                      : m.product_kind === "bundle" ? `Bundle: ${m.bundles?.title}` : m.product_kind === "mockup" ? `Mockup ${m.mockups?.file_number}` : m.product_kind === "membership_plan" ? <span className="text-warning">Membership ({m.membership_plans?.name}) — activate manually</span> : m.product_kind.replace(/_/g, " ")}</td>
                    <td className={td}>{i.refunded && <Badge tone="danger">refunded</Badge>}</td>
                  </tr>
                );
              })}
            </Table>
            <details className="mt-4" open={!items.data?.length}>
              <summary className="cursor-pointer text-sm font-medium">Record line items manually</summary>
              <form action={recordReceiptItems} className="mt-3 space-y-3">
                <input type="hidden" name="claim_id" value={id} /><input type="hidden" name="receipt_id" value={c.receipt_id} />
                <Textarea name="listings" rows={3} placeholder="Etsy listing IDs or URLs from the order, separated by spaces or new lines" required />
                <p className="text-xs text-ink-3">Check the order in Etsy Shop Manager → Orders first: confirm it’s paid, not refunded, and the buyer matches the claimant.</p>
                <Button size="sm" variant="secondary">Save line items</Button>
              </form>
            </details>
          </Section>
          {ents.data && ents.data.length > 0 && (
            <Section title="Granted from this claim">
              <ul className="text-sm">{ents.data.map((e) => <li key={e.id}>{e.scope} {e.bundle_id ?? e.mockup_id ?? ""} {e.revoked_at && <Badge tone="danger">revoked</Badge>}</li>)}</ul>
            </Section>
          )}
        </div>
        <div className="space-y-4">
          <Section title="Decision">
            {c.status === "approved" ? (
              <form action={regrantClaim} className="space-y-2"><input type="hidden" name="claim_id" value={id} /><p className="text-sm text-ink-3">Approved. If you mapped a previously unknown listing, grant the remaining items:</p><Button size="sm" variant="secondary">Re-run granting</Button></form>
            ) : (
              <div className="space-y-5">
                <form action={approveClaim} className="space-y-2">
                  <input type="hidden" name="claim_id" value={id} />
                  <Input name="note" placeholder="Internal note (how you verified)" />
                  <Button variant="accent" className="w-full" disabled={!items.data?.length || Boolean(approvedOther)}>Approve & grant access</Button>
                  {!items.data?.length && <p className="text-xs text-warning">Record the order’s line items first.</p>}
                </form>
                <form action={requestClaimInfo} className="space-y-2 border-t border-line pt-4">
                  <input type="hidden" name="claim_id" value={id} />
                  <Textarea name="message" rows={2} placeholder="What do you need from the customer?" />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked /> Email the customer</label>
                  <Button size="sm" variant="secondary">Request more information</Button>
                </form>
                <form action={rejectClaim} className="space-y-2 border-t border-line pt-4">
                  <input type="hidden" name="claim_id" value={id} />
                  <Textarea name="message" rows={2} placeholder="Reason shown to the customer (optional)" />
                  <Input name="note" placeholder="Internal note" />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked /> Email the customer</label>
                  <Button size="sm" variant="danger">Reject</Button>
                </form>
                {["rejected", "needs_info", "conflict"].includes(c.status) && <form action={reopenClaim}><input type="hidden" name="claim_id" value={id} /><Button size="sm" variant="ghost">Reopen as pending</Button></form>}
              </div>
            )}
          </Section>
          {others.data && others.data.length > 0 && (
            <Section title="Other claims for this order">
              <ul className="space-y-1 text-sm">{others.data.map((o) => <li key={o.id} className="flex justify-between"><Link href={`/admin/claims/${o.id}`} className="underline">{o.guest_email ?? "account"}</Link><ClaimBadge status={o.status} admin /></li>)}</ul>
            </Section>
          )}
          <Section title="History">
            <ul className="space-y-1.5 text-sm">{(auditRows.data ?? []).map((a, i) => <li key={i}><span className="font-medium">{a.action}</span> <span className="text-ink-3">· {a.actor_label ?? "system"} · {formatInZone(a.created_at)}</span></li>)}</ul>
          </Section>
        </div>
      </div>
    </AdminPage>
  );
}

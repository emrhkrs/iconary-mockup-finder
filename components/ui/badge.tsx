import type { ReactNode } from "react";
import type { AccessReason } from "@/lib/access/viewer";

type Tone = "neutral" | "accent" | "gold" | "success" | "warning" | "danger";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-2",
  accent: "bg-accent-soft text-accent",
  gold: "bg-gold-soft text-gold",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

const ACCESS: Record<AccessReason | "preview", { label: string; tone: Tone }> = {
  purchased: { label: "Purchased", tone: "success" },
  lifetime: { label: "Lifetime Access", tone: "gold" },
  membership: { label: "Included in Membership", tone: "accent" },
  preview: { label: "Preview only", tone: "neutral" },
};

export function AccessBadge({ reason, className = "" }: { reason: AccessReason | null | undefined; className?: string }) {
  const a = ACCESS[reason ?? "preview"];
  return <Badge tone={a.tone} className={className}>{a.label}</Badge>;
}

const CLAIM: Record<string, { label: string; tone: Tone }> = {
  awaiting_email: { label: "Confirm your email", tone: "warning" },
  pending: { label: "In review", tone: "warning" },
  needs_info: { label: "More info needed", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Not approved", tone: "danger" },
  conflict: { label: "Under review", tone: "warning" },
  canceled: { label: "Canceled", tone: "neutral" },
};

export function ClaimBadge({ status, admin = false }: { status: string; admin?: boolean }) {
  const c = CLAIM[status] ?? { label: status, tone: "neutral" as Tone };
  // Customers see "Under review" for conflicts; admins see the real state.
  const label = admin && status === "conflict" ? "Conflict" : admin && status === "pending" ? "Pending" : c.label;
  return <Badge tone={admin && status === "conflict" ? "danger" : c.tone}>{label}</Badge>;
}

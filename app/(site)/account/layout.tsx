import { requireUser } from "@/lib/auth/session";
import { Container } from "@/components/ui/layout";
import { AccountNav } from "@/components/library/account-nav";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/account");
  return (
    <Container className="py-8 sm:py-10">
      <AccountNav />
      <div className="mt-8">{children}</div>
    </Container>
  );
}

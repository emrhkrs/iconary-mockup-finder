import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "Terms of Service", robots: { index: false } };
export default function Page() {
  return (
    <Prose title="Terms of Service" draft>
      <p>The final Terms of Service text must be supplied by ICONARY. It is intentionally not generated, because it defines legal and commercial terms.</p>
    </Prose>
  );
}

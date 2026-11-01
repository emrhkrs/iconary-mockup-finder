import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "Privacy Policy", robots: { index: false } };
export default function Page() {
  return (
    <Prose title="Privacy Policy" draft>
      <p>The final Privacy Policy text must be supplied by ICONARY. It is intentionally not generated, because it defines legal and commercial terms.</p>
    </Prose>
  );
}

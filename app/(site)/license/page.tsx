import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "License", robots: { index: false } };
export default function Page() {
  return (
    <Prose title="License" draft>
      <p>The final License text must be supplied by ICONARY. It is intentionally not generated, because it defines legal and commercial terms.</p>
    </Prose>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "How it works" };
export default function Page() {
  return (
    <Prose title="How ICONARY works">
      <h2>1. Find your mockups</h2><p>Browse by garment (Comfort Colors C1717, Gildan 18000, Bella+Canvas 3001…), color, view and season, or paste an Etsy listing link or file number into search.</p>
      <h2>2. Buy on Etsy</h2><p>Individual mockups and bundles are sold in the <a href="https://iconary.etsy.com/" target="_blank" rel="noopener noreferrer">ICONARY Etsy shop</a>. Your download PDF includes a link back here.</p>
      <h2>3. Open your purchase</h2><p>Enter your Etsy order number on <Link href="/access">Etsy purchase access</Link>. We confirm your email and verify the order, then your files are always one click away — with or without an account.</p>
      <h2>4. Keep everything together</h2><p>A free account collects every order into My Library. <Link href="/pricing">Membership</Link> optionally opens every eligible collection for a fixed period.</p>
    </Prose>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "Help & FAQ" };

const DEFAULT_FAQ = [
  { q: "Where do I find my Etsy order number?", a: "In your Etsy purchase confirmation email, or on Etsy under You → Purchases and reviews. It’s a number like 3456789012." },
  { q: "Why do you need my email?", a: "An order number alone isn’t proof of purchase. We send a confirmation link to make sure only the buyer can open the files." },
  { q: "My order wasn’t verified instantly.", a: "Older orders, gifts and orders placed with a different email are checked by our team, usually within one business day. You’ll get an email when it’s approved." },
  { q: "Do I need an account?", a: "No. Guest access works without one. A free account keeps all your Etsy orders in one library." },
  { q: "What happens when my membership ends?", a: "Membership-only mockups lock again. Everything you purchased stays yours and your projects are kept." },
  { q: "I have Lifetime Whole Shop access.", a: "Add your Lifetime order like any other Etsy order. Lifetime rights are permanent and separate from membership." },
];

export default async function HelpPage() {
  const custom = await getSetting<{ q: string; a: string }[]>("public.faq", []);
  const faq = custom.length ? custom : DEFAULT_FAQ;
  const jsonLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
  return (
    <Prose title="Help & FAQ">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {faq.map((f) => <div key={f.q}><h2>{f.q}</h2><p>{f.a}</p></div>)}
      <h2>Still stuck?</h2><p><Link href="/contact">Contact us</Link> with your order number and we’ll help.</p>
    </Prose>
  );
}

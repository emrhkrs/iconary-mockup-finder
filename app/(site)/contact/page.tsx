import type { Metadata } from "next";
import { Prose } from "@/components/site/prose";
export const metadata: Metadata = { title: "Contact" };
export default async function Page({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  return (
    <Prose title="Contact">
      {topic === "membership" && <p><strong>About membership:</strong> tell us which plan you’re interested in and the email of your ICONARY account. We’ll reply with how to purchase and activate it.</p>}
      <p>The fastest way to reach us is through <a href="https://iconary.etsy.com/" target="_blank" rel="noopener noreferrer">Etsy messages</a> on the ICONARY shop. Please include your Etsy order number if your question is about a purchase.</p>
      <p>You can also find us on <a href="https://www.instagram.com/iconarymockup/" target="_blank" rel="noopener noreferrer">Instagram</a>.</p>
    </Prose>
  );
}

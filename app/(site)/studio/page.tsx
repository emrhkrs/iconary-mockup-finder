import type { Metadata } from "next";
import { Container } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "ICONARY Studio", description: "Place your design on real ICONARY apparel photography — upload once, preview everywhere, export listing-ready images." };

export default function StudioPage() {
  return (
    <Container className="py-12 sm:py-20">
      <div className="mx-auto max-w-3xl text-center">
        <Badge tone="warning">In development</Badge>
        <h1 className="mt-4 font-display text-5xl leading-tight sm:text-6xl">Upload your design once. See it on every shirt.</h1>
        <p className="mt-5 text-[17px] leading-7 text-ink-2">ICONARY Studio places your artwork on Studio-ready mockups with realistic fabric light and perspective — without changing a single pixel of your design. It isn’t available yet; we’ll announce it to account holders first.</p>
        <div className="mt-8 flex justify-center gap-3"><ButtonLink href="/sign-up">Create a free account</ButtonLink><ButtonLink href="/mockups" variant="secondary">Explore mockups</ButtonLink></div>
      </div>
      <div className="mx-auto mt-16 grid max-w-5xl gap-8 md:grid-cols-4">
        {[["Choose", "Pick a mockup or a whole collection."], ["Upload", "Drop in a transparent PNG."], ["Position", "Drag, scale and center within the print area."], ["Export", "Download JPG/PNG, one or many as a ZIP."]].map(([t, d], i) => (
          <div key={t}><span className="font-display text-3xl text-ink-4">0{i + 1}</span><h2 className="mt-1 font-medium">{t}</h2><p className="mt-1 text-sm text-ink-3">{d}</p></div>
        ))}
      </div>
    </Container>
  );
}

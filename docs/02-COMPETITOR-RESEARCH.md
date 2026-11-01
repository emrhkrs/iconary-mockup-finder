# ICONARY — Competitor Research

## Method and limits (read first)

This session's network policy blocked direct access to all six sites (`standout-engine.com`, `mocksy.se`, `colormockups.com`, `mock-it.co`, `kittl.com`, `sellermockups.com` all failed DNS resolution from the sandbox). I used web search instead. Results:

| Competitor | Verification level |
|---|---|
| **Kittl** | **Verified** from Kittl's own help center and blog (dashboard mockups: upload once, preview across the library, fine-tune individual results, checkbox multi-select, single bulk download, open in full editor; 3000×3000 watermark-free downloads on older product pages). |
| Mock It | **Partially verified** from third-party listings only (drag-and-drop editor, ~5,000 apparel templates incl. Gildan/Next Level/LA Apparel, ~$9/mo subscription). Treat as unconfirmed. |
| ColorMockups, Mocksy, StandOut Engine, SellerMockups | **Not verified.** Search returned no first-party pages. Every feature below attributed to them comes **from the ICONARY brief**, not from inspection. Adjacent tools that were verifiable (Dynamic Mockups, Mockup Maestro, Mockey AI, Printify's generator) were used to sanity-check the market patterns. |

To complete the research properly, add these domains to the environment's allowed network list (or review them manually) and re-run this pass. None of the architecture below depends on an unverified claim.

Labels used: **[V]** verified · **[B]** from the brief · **[M]** observed in the wider market (adjacent verified tools).

## 1. Most valuable features

1. **Upload once → preview everywhere** [V Kittl] — the single biggest time-saver. One artwork instantly rendered across many templates, then the user picks winners.
2. **One design × many garment colors** [B ColorMockups, M Mockup Maestro] — POD sellers list every color variant; doing this by hand is the main pain.
3. **Multi-select + one-click bulk download** [V Kittl, M Dynamic Mockups] — ZIP with predictable names.
4. **Quick adjust vs. full editor split** [V Kittl "fine-tune individual results" then "open in editor"] — most users never need the full editor.
5. **Library filtering by brand/model/color/view** [B Mock It] — essential when the catalog is thousands of photos.
6. **Garment-specific templates (C1717, Gildan 64000)** [M Mockup Maestro, Dynamic Mockups] — sellers search by blank, not by "t-shirt".
7. **Step-by-step guided flows** [B StandOut Engine, Mocksy] — Shirt → Design → Mockup in ≤4 steps lowers onboarding friction.

## 2. Interaction patterns worth adopting

- **Persistent "current design" tray**: once uploaded, the artwork follows the user while they browse templates; every thumbnail shows *their* design, not a blank shirt.
- **Placement memory per garment model**: positioning on a C1717 front view carries to every other C1717 front view (normalized print-area coordinates).
- **Select-mode grid**: checkbox on hover (desktop) / long-press or a "Select" toggle (mobile) → sticky action bar "Download 12".
- **Progressive disclosure**: basic controls (move, scale, center) visible; rotation/warp/blend under "More".
- **Guest-first, account-later**: let people experience the result before asking for an email (StandOut Engine pattern [B]); ICONARY applies this to *purchase access* — the Etsy buyer gets their files before being asked to register.

## 3. Mobile UX — strengths and weaknesses (market-wide)

- Strengths seen [M]: PWA install, full-screen preview, bottom-sheet controls.
- Weaknesses typical of desktop-first editors (Kittl/Canva-style) [V/M]: dense toolbars, pinch-zoom fighting page scroll, tiny drag handles, batch ZIPs that crash mobile Safari memory.
- ICONARY response: mobile editor uses a fixed-height canvas with `touch-action: none`, one bottom sheet per task, ≥44 px targets, and batches > N items render server-side or sequentially with a hard memory budget.

## 4. Opportunities competitors miss

1. **Purchase continuity with Etsy.** None of the reviewed tools connects to a seller's *existing Etsy purchases*. ICONARY's customers already own bundles; letting them claim and use those inside a Studio is unique.
2. **Real photography, not AI scenes.** AI-generated mockups are commoditizing [M]. ICONARY's catalog is authentic photography of real blanks — color fidelity is a selling point, if we're honest about it (see §5).
3. **Lifetime + membership hybrid.** Most tools are pure subscriptions. Respecting perpetual purchases builds trust.
4. **Color honesty.** Tools recolor a single photo with a hex fill and call it "Pepper" [M]. ICONARY uses real photos of each dye — say so, and label recolored previews as approximations.

## 5. Features ICONARY should avoid

- Hex-tint "recolor any shirt" presented as manufacturer-accurate.
- AI regeneration that touches the customer's artwork (text gets misspelled).
- Credit systems with opaque per-render costs.
- Aggressive modal upsells, fake "limited time" countdowns, "cancel by phone" patterns.
- Auto-renew language before real recurring billing exists.

## 6. Recommended ICONARY-specific innovations

1. **Etsy PDF deep link → instant purchase claim** (`/access?bundle=c1717-bundle-209`).
2. **"My Library" across Etsy + membership + lifetime**, with honest access labels: *Purchased · Lifetime · Included in Membership · Preview only*.
3. **Blank-first navigation**: Comfort Colors C1717 / Gildan 64000 / Bella+Canvas 3001 as top-level entry points.
4. **Placement presets per garment model**, defined once by an admin in the Template Manager.
5. **Listing-ready export sets** (later): the 8–10 images an Etsy listing needs, named in order.

## 7. MVP vs. future

| MVP (Phases 1–5) | Future (Phase 6+) |
|---|---|
| Catalog + filters, bundle pages, Buy on Etsy | Printify import |
| Etsy order claim (guest + account), admin review | AI scene generation (never alters artwork) |
| Personal library with entitlement labels | Video mockups |
| Studio: single editor with perspective + fabric shading | Background removal |
| Upload once → preview many → bulk ZIP | Etsy listing kits, social sizes |
| Manual membership activation + expiry emails | Payment provider checkout + webhooks |

## Sources

- Kittl help: [Create mockups from your dashboard](https://help.kittl.com/editing-and-design/create-mockups-from-your-dashboard), [New in Kittl mockups](https://www.kittl.com/blogs/new-in-kittl-mockups/), [Mockup generator help](https://www.kittl.com/help/design/mockup-generator)
- Mock It (third-party): [AlternativeTo — Mock It](https://alternativeto.net/software/mock-it-1/about), [Dynamic Mockups — Mockit alternatives](https://dynamicmockups.com/?p=25911)
- Market patterns: [Dynamic Mockups bulk generator](https://dynamicmockups.com/features/bulk-mockup-generator/), [Mockup Maestro bulk generator](https://mockupmaestro.com/features/bulk-mockup-generator/), [Mockup Maestro for Printify](https://mockupmaestro.com/blog/guides/cheap-bulk-mockup-generator-for-printify/), [Mockey AI on AppSumo](https://appsumo.com/products/mockey/)

---
name: artifact-template-evidence-led-presentations
description: "Create or revise evidence-led presentations with varied page compositions and a consistent visual identity. Use for the saved Beyond the Chat Window style, a new topic in that style, or an explicitly restyled version of this presentation method. Includes native Google Slides exemplars, precise geometry, visual references, and concise factual storytelling."
---

# Evidence Led Presentations

Make different ideas visually distinct while keeping the deck recognizably one family. The reference is a visual system and evidence standard, not a fixed topic, slide count, or left-text/right-image formula.

## Choose the mode

1. **Same style, new topic (default):** retain the reference typography, palette, spacing rhythm and information hierarchy; select a composition per narrative role. Change content and meaning-bearing media. Variation in alignment, image position and layout is expected.
2. **Exact reproduction:** copy the complete native snapshot from `artifact-template.json`. Preserve its native objects and geometry, including recorded reference quirks. Never rebuild this mode from a screenshot or a PPTX round trip.
3. **New style, same method:** use a new user-supplied visual reference or explicit design direction. Read `references/restyling.md`; remap typography, palette, proportions and layout together. Retain concise factual storytelling and evidence-led page decisions.

Explicit user choices override defaults. Unless changed, use concise English on slides and native editable Google Slides. Infer the audience, timing and scope from the request; ask only for material missing information. Do not impose 15 pages, three products, a product comparison, an agenda or a live demo on every topic.

## Start with the right reference

- Read `artifact-template.json`, `references/visual-system.md` and `references/layout-catalog.md`. Inspect `assets/contact-sheet.png` and the full-size images of the exemplars actually selected, not just this prose.
- `assets/native-snapshot.json` retains native structure; `references/design-system.json` and `references/exemplar-index.json` provide measured geometry and style runs. These are point-in-time references, not current product facts. Read selected records rather than all raw JSON into context.
- For new Google Slides decks, load the installed Google Drive `google-slides` skill, copy the complete native source to the output destination, and edit the copy. The source and retained assets are read-only. Use the connected Drive workflow for access, export and mutations.
- For edits to an existing user deck, read its latest live state first and edit in place. Do not restore deleted slides or replace recent user edits with the saved reference. Restrict writes to the requested pages and objects.
- Keep the user's latest page order, pictures and wording decisions above earlier conversation drafts. An explicit image lock includes image bytes, crop, size, transform, rotation and layer order.

## Decide content before layout

Read `references/editorial-method.md` for source handling, case writing, notes and optional demos. For each planned page record: audience takeaway, narrative role, source/evidence, chosen exemplar, native objects to reuse, media keep/replace/delete mapping, any locked objects, and whether motion would clarify the takeaway. For animated pages, add the element ID, target object, trigger, timing and resting state. A compact working table is enough.

- Explain relationships with shapes, arrows or comparisons. Use editable tables for repeated factual attributes. Use real screenshots, photos or source posts when they carry evidence.
- Product introductions state what it is, where/how it runs, what tools it uses and what returns to the user. Replace marketing slogans with concrete information.
- Feature pages are not forced diagrams or long bullet lists: use a concise colored table when attributes benefit from scanning. The original Feature/Details format is an exemplar, not a mandatory universal schema.
- Case captions must explain the actual evidence shown: who requested what, what happened, and the result. Distinguish a proposed step, work in progress and verified completion.
- Vary compositions by meaning: centered hero, left/right media, paired screenshots, full-width table, relational diagram, side-by-side comparison or evidence plus a small process. Do not mechanically alternate sides or create novelty unrelated to the message.
- Shorten flexible copy and move nuance to notes before reducing type. Preserve the exemplar's scale and hierarchy. Avoid uniform style updates across mixed heading/body/source text runs.

## Integrate motion with Motion Prompt

Consider motion while planning new or adapted pages: use it to direct attention, reveal a sequence or explain a relationship when it serves the brief. Load the installed `$motion-prompt` skill and [references/motion-prompt.md](references/motion-prompt.md) when animation is requested or useful to the agreed presentation. Keep static pages when movement adds no meaning. Exact reproduction and scoped edits retain their existing motion unless the user requests a change.

- Use the user's selected IDs or gallery picks. When the brief delegates animation choices, search the live catalog for the relevant scene; otherwise offer the gallery when a choice is needed. Do not invent catalog IDs or reproduce an effect from its name alone.
- Keep this skill responsible for the narrative, layout, typography and evidence. Motion Prompt supplies the movement: fetch its spec, code and required kit, then apply it to the deck's own content and visual system.
- Match implementation to the requested output and available authoring tools. Preserve native editable slide content; confirm actual animation support before promising native effects. Read the reference for native Slides/PPTX, web and video routes, timing, attribution and playback checks.
- Verify playback as well as rendered pages. Report the IDs used, their slides, meaningful adaptations and any unsupported effects; distinguish implemented animation from a plan in speaker notes.

## Compose and verify

- Use the selected native exemplar's coordinates, styles, object types and paragraph settings as the starting point. Same-style adaptations may move or resize content for a concrete narrative/fit reason; they must keep the established hierarchy, spacing and visual weight.
- Preserve image aspect ratio. Fit UI, posts, charts and diagrams without cropping meaningful content. Fill-cropping is for suitable decorative photography. Do not inherit a distorted image transform from an exceptional source slide.
- Native text, tables and diagrams stay editable. Rasterized text is acceptable only inside authentic source media or an explicitly labeled illustration.
- Keep visible, clickable official/source links where useful; detailed citations, source status, script, timing and demonstration guidance belong in speaker notes. Remove stale source links and notes when repurposing a page.
- Follow the Google Slides workflow's structural checks and complete-deck render. Compare the output contact sheet and full-size edited pages with their source exemplars. Check hierarchy, legibility, alignment, margins, media proportions, source-to-caption accuracy and style consistency.
- Collect defects and repair them together. Prefer one consolidated correction, with at most a second when concrete issues remain. A structural change invalidates previous output renders.
- Read `references/qa-and-examples.md` for behavioral acceptance checks and invocation examples. Do not declare success from API responses or structure alone. State access/export limitations plainly if visual verification is blocked.

## Reference boundaries

The snapshot was captured on 2026-10-15 from Beyond the Chat Window. It contains third-party screenshots and presenter observations. Do not carry its products, numbers, claims, private example content or screenshots into unrelated deliverables unless relevant and requested. Re-check time-sensitive facts for the new task. Reference defects are documented in the catalog; preserve them only when exact duplication is requested.

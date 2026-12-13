# Page families and selection

See `exemplar-index.json` for native IDs, object-level text, point-space bounds and font/color runs. See `../assets/slides/slide-NN.png` for each actual layout. The immutable native source URL is in `../artifact-template.json`.

| Source page / native ID | Narrative role | Reuse when | Composition and adaptation |
|---|---|---|---|
| 1 / p1 | Cover | One theme with an identifiable hero | Oversized left title, orange subtitle, right cutout hero. Map the mascot to replace/delete explicitly. |
| 2 / h406c466d1bbdae29_0_27 | Distributed workflow | One actor manages many projects or sessions | Native stacked boxes and arrows. Rebuild the relationship, not merely node labels. See clipping exception below. |
| 3 / h406c466d1bbdae29_0_49 | Delegation architecture | One interface routes to tools and subordinate roles | Large orange role labels, restrained outlines, stack for multiplicity. Preserve arrow meaning and hierarchy. |
| 4 / h406c466d1bbdae29_0_105 | Before / after | Matched changes across several dimensions | Two aligned columns; old state neutral, new state accent. Last row can be a small workflow instead of text. |
| 5 / p6 | Overview, landscape media | A concrete product or system definition plus a wide screen | Left definition and short paragraphs; large right image; visible official URL. Preserve current media only in exact mode. |
| 6 / en14_dot_features | Attributes, six rows | Repeated factual attributes | Wide two-column editable table with categorized row fills and a short qualified footnote. |
| 7 / p7 | Several tasks, one piece of evidence | One demonstration covers related tasks | Left concise case labels; upper-right fixed image; lower-right workflow and source. Image lock is especially useful here. |
| 8 / p9 | Overview, portrait media | A mobile/app entry point | Definition and short paragraphs left; portrait screenshot fitted right. Keep enough screenshot width to see the interface. |
| 9 / en14_muse_features | Attributes, seven rows | One extra feature compared with p6 | Same table family, denser but still readable; do not duplicate the old topic's fields automatically. |
| 10 / p10 | Paired visual evidence | Two frames or posts make one case | Two portrait screenshots with a short accent takeaway and source/date line. No long bullet column. |
| 11 / p12 | Overview, square/dark UI | Persistent workspace or collaboration UI | Concrete left description, large right screen. Let screenshot contrast coexist with the cream canvas. |
| 12 / en14_grok_features | Attributes with qualified terms | Pricing or capability needs short multi-line entries | Native table; maintain left/right hierarchy and concise limitations outside cells. |
| 13 / p13 | Annotated real case | A user or organization does something specific | Three short captions alongside a dominant screenshot. Captions must match the depicted employee/trainer relationship. |
| 14 / en14_future | Evidence and future implication | A source motivates a clearly labeled prediction | Original post/profile evidence plus small A2A diagram. Never present the forecast as released functionality. |
| 15 / obj16_cue | Service process | A short flow connects to a real-world interface | Short explanation and vertical steps on left, official two-screen demonstration on right, visible source. |

## Selecting and changing an exemplar

Select by takeaway, evidence orientation, required detail and relationships. A three-step service flow should not become a feature table merely because the table is easy to fill. Use recurring families consistently for genuinely repeated sections while varying other page roles.

Before duplication, record every media object as keep, replace or delete. For a new topic, remove unrelated product screenshots, mascot, source links, speaker notes and old assertions. Use content-related sources or explicitly labeled illustrations. Do not leave a giant empty slot after deleting the principal image; select another family or create a coherent native diagram in the intended evidence region.

Object transforms, text runs, table properties, inherited layouts and native media are part of the reference. Duplicate and edit them rather than recreating a generic imitation. For long replacement text preserve mixed styles by reconstructing the corresponding text ranges. Geometry from raw `size` alone can mislead, especially for tables and groups; use measured bounds and native column/row dimensions.

## Known reference exceptions

- Page 2's lowest project/session group extends below the canvas. Preserve in exact snapshot reproduction; keep every node in bounds in new work. This is not an intended universal pattern.
- The user-inserted page 5 image has unequal scale factors. Preserve its transform only for exact reproduction or an explicit image lock. Newly inserted screenshots must retain their intrinsic aspect ratio.
- Some diagram objects use Arial and individual diagram borders differ from the main ink. Exact mode preserves the source; adaptations should follow the dominant hierarchy without spreading accidental inconsistencies.
- Current page 6's speed/computer-use observation is not clearly labeled on canvas. New work must label presenter observations; preserving an archived page does not make its claim verified.
- Current page 14's visible link and post identity may differ. Retain the archive, but verify the actual source before reusing that evidence.
- Earlier drafts had 16–20 pages and a live-demo ending. The captured reference has 15 pages and ends with Cue. Do not restore removed pages from history.

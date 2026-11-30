# Current visual system

Use this with the actual PNGs and measured native records. A label such as 'minimal' is not an adequate specification.

## Canvas and hierarchy

- Native canvas: 960 × 540 pt, 16:9. Convert EMU to points with 12,700 EMU/pt; positions in the machine index are already points.
- Warm cream background `#F7F3EB`; main dark ink `#17242C`; orange emphasis approximately `#D85C35`; secondary slate `#55636B`. Exact object colors, including diagram border variations, are in the native records.
- Primary family: Noto Sans TC, including English copy. Original diagram objects also contain Arial. Exact mode preserves those runs; new same-style content uses Noto Sans TC by default.
- Cover: 70 pt title and 32 pt accent subtitle. Content titles typically 40 pt, future-title variant 36 pt. Definition 23 pt bold; body around 20–24 pt; feature table 22 pt; diagram roles around 26–38 pt. Captions/links commonly 15–17 pt. These are role-specific source values, not a uniform minimum or maximum.
- Common content title origin x54/y35 pt; titles generally span a wide top region. Most large content starts near y120 pt. Typical outer margins around 54 pt, but overview/case variants intentionally use different left anchors. Use measured exemplar geometry, not a forced global grid that erases those distinctions.
- Sparse compositions use large purposeful gaps. Text is generally left aligned; diagram nodes and short relationship labels may be centered. Alignment follows the content axis and neighboring objects.

## How to preserve the feel with different layouts

Keep type hierarchy, line-length discipline, generous separation, restrained color and the relative weight of evidence vs explanation. Change the positions of image/text groups as a unit; re-establish shared edges and spacing after swapping. Do not simply mirror all coordinates, including text alignment and source links.

Media-led pages let the authentic image be the principal object. Overview pages use roughly 35–40% explanatory width and 55–60% media width; exact proportions vary with landscape vs portrait images. Case pages can allocate about two thirds to evidence or use two portrait screenshots. Tables and diagrams are intentional exceptions to the picture-heavy pattern.

New compositions are allowed when no exemplar fits. Anchor the new composition to a specific source family: title placement, font role values, palette, margins, line treatment and source-link styling. Explain the layout choice in the working map, not on the slide.

## Tables

Reference dot table starts x54/y120 pt, width852 pt; left column230 pt, right622 pt. Header uses dark ink fill and white bold text. Left labels bold; right details regular. Model row pale blue-gray (`#E4ECEF`), Price row pale peach (`#F6E3D7`), functional rows alternate white and warm gray. Reference row height46 pt and 22 pt type; use the exact chosen table's row and column properties for other variants.

Color has a reading function: categories and emphasis, not a different arbitrary color per row. Prefer one or two short lines per cell. If content needs much more space, split the topic or choose another page role instead of shrinking the whole table.

## Media, sources and notes

- Preserve screenshot details necessary to understand the claim; an unreadable screenshot is not useful evidence. Prefer a relevant excerpt only when the user permits cropping, and preserve source context.
- Official product screens and supplied photos are evidence, not interchangeable decor. Choose content-relevant replacement media for new topics.
- Accent source links are commonly near the lower edge of the relevant content group, not always at one global footer coordinate.
- The text in an authentic screenshot can remain in its source language even when newly authored text is English.
- The current deck's style is the reference. Do not revert to its earlier Simple Dark Mode starting template.

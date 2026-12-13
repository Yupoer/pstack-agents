# Motion Prompt for evidence-led presentations

Read the installed `motion-prompt/SKILL.md` and its `references/porting.md` before implementing an effect. Resolve the sibling skill from the personal skills directory; `<motion-skill>` below is that installed directory. Keep catalog knowledge in Motion Prompt instead of copying a fixed list of IDs here.

## Select movement for the message

Start from the page's takeaway and chosen exemplar. Examples of useful motion roles include a title entrance, a process revealed in order, a relationship traced on a diagram, or a transition between two states. Choose from what the current catalog actually provides. Evidence screenshots, captions, tables and citations need time to be read; keep them stable during the reading hold. A counting effect ends at the sourced value, and intermediate numbers are animation rather than additional observations.

Use picks, IDs and demo links supplied by the user exactly as the Motion Prompt selection workflow describes. If the user delegates choices, search by the needed movement; if they want to choose visually, use `pick --pack motion` or the relevant pack. Translate a Chinese motion description into short English or Japanese search terms supported by the CLI. Never require the user to memorize names.

```text
node <motion-skill>/scripts/motion-prompt.mjs search reveal text --pack motion
node <motion-skill>/scripts/motion-prompt.mjs get <selected-id>
node <motion-skill>/scripts/motion-prompt.mjs kit <required-pack>
```

Read `Needs: kit ...` from each fetched element; fetch each required kit once. Use the current session's retrieved code and spec, including duration, delay, easing, distance, scale and overshoot. Map the sample palette and fonts to this deck's visual system and replace sample copy and numbers with the actual content. Do not import the demo's card layout as a new slide template.

For animated pages record: slide/object, communication purpose, ID/name/demo URL, trigger (click or automatic), entrance, reading hold, exit, final state, and implementation method. Keep this alongside the existing page plan; put presenter cues in notes. Coordinate entrances so the audience follows one focal action at a time.

## Implement in the requested format

### Native Google Slides or PPTX

Inspect the actual editor, connector or library capabilities for the current task before adding effects. The catalog's Canvas code does not itself create native slide animations. Preserve native text, tables, shapes, diagrams and the chosen exemplar's geometry. Use native effects only when the available tool can create them and playback can verify them.

When a native effect approximates the source, record the substituted easing, timing or other limitation. When the current workflow cannot write the effect, keep the editable slide and explain the gap. Offer a concrete route appropriate to the brief: presenter-controlled build slides, an animation plan for manual application, or an optional embedded clip/web companion when media or another format is acceptable. Build slides are separate pages, notes are instructions, and a clip is media; do not report them as native object animation. Preserve existing page order/count constraints and scope; a companion never silently replaces the requested native deck.

### Web presentation or animation/video deliverable

Use the existing renderer and the porting guide: Canvas, Remotion, CSS/SVG/Lottie or After Effects as appropriate. With no established renderer, follow Motion Prompt's own default only when a web/video output is part of the brief. Derive video time from the frame clock. Keep separate pack kits in separate scopes and scale coordinates consistently with the source card proportions. Reuse the deck's fonts and palette.

For web playback honor `prefers-reduced-motion`, showing the complete resting state. Avoid replaying entrance/exit loops over text while the speaker is explaining it. Play an entrance once, hold at the source element's resting phase, and run an exit only when the scene actually ends. Fit a fixed slot by adjusting its hold before rescaling movement, following the source porting rules and reporting any rescaling.

Keep element and kit MIT attribution headers in ported source. For native keyframes or media without code comments, retain the element attribution, ID and demo URL in speaker notes or accompanying source/credits as the format permits.

## Verify and hand off

Check the beginning, moving phase and resting frame of every effect, plus scene handovers and any loop boundary. Compare movement to the retrieved spec and demo where viewable. In the intended presentation player verify click order, automatic timing, reading holds, object visibility, text fit, image proportions and absence of flashes or jumps. Test embedded media playback when used. For web output also check reduced motion.

Keep a complete, readable static fallback for PDF/handouts and environments that do not play effects. Export the final content state so facts and citations do not disappear. A contact sheet verifies layout, not animation playback. If playback is unavailable, state exactly what was structurally checked and what remains unverified.

At delivery list each used element's ID, name, slide/scene, demo link and material adaptation; identify native implementation, approximate effect, embedded media or notes-only plan accurately. Retain the existing complete-deck visual QA and reference-asset boundaries.

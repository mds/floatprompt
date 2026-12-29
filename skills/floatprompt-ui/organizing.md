# Organizing a panel

How to sort a panel's controls into groups and wells. Follow these five steps directly from the person's words and the codebase; ask a question only when the person's words do not settle where something goes. For exact component routing and section JSON blueprints, use [rules.md](rules.md) or run `npx floatprompt section <name>`.

## The five steps

1. **List.** Every value the person asked for, one per line, in their words. Cross out anything they did not ask for.
2. **Name what each value changes.**
   - **Visual styling on one thing (or page tokens):** Name the panel for it ("Card"), and use canonical visual groups in exact order: `Content`, `Layout` (includes sizing and `Radius`), `Spacing` (flat sided `Padding` / `Margin` + `Gap`), `Typography`, `Fill`, `Stroke`, `Effects`, `Transform`, `Motion`, `Design Tokens`. Leave out empty groups.
   - **App or prototype behavior:** Use plain domain nouns (`View`, `Navigation`, `Variants`, or the component name like `Capsule`), applying the exact same Component Router from [rules.md](rules.md) inside.
   - **Several distinct components on one page:** One top-level group per thing, in top-to-bottom page order, using the same visual order for rows inside each group.
3. **Pick the exact built-in component for each value** using the first-match-wins router in [rules.md](rules.md) (or `npx floatprompt choose`):
   - CSS `box-shadow` -> `shadows` (in `Effects`), CSS `border` -> `border` (in `Stroke`), CSS gradient -> `gradient` (in `Fill`), all-around padding/margin -> flat sided `slider` (in `Spacing`, no extra well wrapper), corner radius -> sided `slider` (in `Layout`).
4. **Fold related custom parts.**
   - **Can the whole custom feature turn off completely?** (backdrop blur, outer glow, hover lift) Use a **switch well** (`switchgroup`): the switch turns it on and off, and its rows show while on. Never use `switchgroup` for real CSS `box-shadow` or `border`.
   - **Otherwise** (any 3+ vertical `choice` list alongside sibling controls, or a secondary group of custom knobs), use a **chevron well** (`group`): wrap each vertical `choice` list in its own collapsible chevron well (omitting `label` and passing `id` + `name` so the well title is the only heading; FloatPrompt locks every `choice` onto the `108px` right spine automatically and auto-folds bare 3+ choices at runtime). When a parent group uses nested chevron wells, you can also bundle remaining sibling single-row controls (`tabs`, `switch`, `slider`, `color`, `action`) into their own collapsible chevron well (for example `Options`) for clean visual separation.
5. **Open what was asked about.** Groups and wells the person named start open (capped around **8 visible rows** on load). Everything else starts closed (`open: false`).

## Checks

- **Every control belongs inside a named collapsible top-level group (`groups: [...]`).** Never leave bare controls at `top`, `controls`, or `rows`.
- **No well inside a well.** Maximum depth is 2: top-level group -> well -> rows.
- **No single-row chevron well.** Move a single one-line row up into its parent group. Allowed exceptions: a `switchgroup`, a sided `slider`, or a tall multi-option `choice` list.
- **Separate style tools from copy.** Keep visual typography controls in `Typography` and copy fields (`text` / `textarea`) in `Content`.
- **Around eight rows open at once, at most.** Fold secondary parts into closed wells (`open: false`).
- **Labels inside a group or well drop the group/well's name:** `Width`, not `Card width`; `Blur`, not `Backdrop blur amount`; `Lift`, not `Hover lift`.
- **Clean option labels (no prefixes or colons):** Never write `A: ...`, `B: ...`, or `1. ...` in option lists. Use plain 1-to-3 word names and put extra detail (prices, counts) in `end` or `desc`.
- **One name per thing** across the whole panel.

## An example

The person asks: "Let me adjust the card: its corners, padding, shadow, border, and glass blur. Hover lift too, if it's easy."

```
Card                     top group (one thing)
  Radius                 sided slider (all 4 corners + Smoothing)
  Padding                flat sided slider (All / X-Y / per-side)
  Shadows                built-in shadows control (multi-layer drop/inner)
  Border                 built-in border control (All / per-side)
  Backdrop blur     ●    switchgroup (custom feature that turns completely off)
    Blur
    Saturate
  Hover             ⌄    chevron well, closed (secondary ask)
    Lift
    Scale
```

For exact component routing and declaration shapes, see [rules.md](rules.md) and [references/build-panel.md](references/build-panel.md).

# Organizing a panel

How to sort a panel's controls into groups and wells. Use this for any panel with more than a few controls, and whenever a panel is hard to scan. Follow these five steps directly from the person's words and the codebase; ask a question only when the person's words do not settle where something goes.

## The five steps

1. **List.** Every value the person asked for, one per line, in their words. Cross out anything they didn't ask for.
2. **Name what each value changes.** The card, the nav, the button.
   - **One thing:** the panel is named for it ("Card"), and its top-level groups follow the design-tool categories below.
   - **Several things:** one top-level group per thing, in the order they sit on the page, top to bottom.
3. **Sort by kind**, in a design tool's order: `Layout` (including sizing and corner radius), `Spacing`, `Typography`, `Fill`, `Stroke`, `Effects`, `Motion`. Leave out any kind with nothing in it. Inside a per-component group, keep the same order for its rows and wells.
4. **Fold the parts.** Values that only make sense together belong in a well: a shadow's offset, blur, and color; a border's width and color; padding's vertical and horizontal sides. Then ask one question of each well:
   - **Can the whole feature turn off completely?** (no shadow, no border) Use a **switch well** (`switchgroup`): the switch turns it on and off, and its rows show while it is on.
   - **Otherwise**, use a **chevron well** (`group`): it exists solely to expand and collapse related rows.
5. **Open what was asked about.** Groups and wells the person named start open (capped around 8 visible rows on load). Everything else starts closed (`open: false`).

## Checks

- **Every control belongs inside a named collapsible top-level group (`groups: [...]`).** Never leave bare ungrouped controls at the panel root (`top`, `controls`, or `rows`) without a title and chevron toggle.
- **No well inside a well.** Maximum depth is 2: a top-level group holds rows and wells, and a well holds rows.
- **No single-row chevron well.** A nested chevron well with a single one-line row (one slider, one switch) loses its well wrapper and moves up into its parent group (never out to the bare panel root). Merge a lone top-level row into a related group. **Three allowed exceptions:**
  1. A **switch well** with one row (`Border` with `Width`).
  2. A **sided slider** (`Padding` / `Margin` with `sides`, or `Radius` with individual corners and `Smoothing`).
  3. A **tall multi-option choice list** (`Hero`, `Ground`, `Card look`) so it can collapse out of the way.
- **Separate style tools from copy.** In Typography (or any section mixing visual styling and copy), keep style tools together (`Font`, `Size`, `Leading`, `Align`) and put text copy (`Title`, `Subhead`) in its own **Content** collapsible well.
- **Around eight rows open at once, at most.** Past that, fold related parts into wells and close secondary sections (`open: false`).
- **Labels inside a well drop the well's name:** `Offset Y`, not `Shadow offset Y`; `Width`, not `Border width`.
- **One name per thing** across the whole panel. If it is `Padding` in one group, it is `Padding` in every group.
- **Never use a switch purely to show or hide rows.** That is a chevron well (`group`). Conversely, never use a chevron well for a feature that turns on and off. That is a switch well (`switchgroup`).

## An example

The person asks: "Let me adjust the card: its corners, padding, shadow and border, and its badge. Hover too, if it's easy."

```
Card                     a top group: one thing
  Radius                 a row
  Padding           ⌃    a chevron well, open: asked about
    Vertical
    Sides
  Shadow            ●    a switch well: a card can have no shadow
    Offset Y
    Blur
  Border            ○    a switch well, off: its rows hidden
    Width
  Hover             ⌄    a chevron well, closed: an aside, not the ask
    Lift
    Scale
  Badge             ●    a switch row
```

For control types, declaration syntax, and exact thresholds, see [references/build-panel.md](references/build-panel.md) and [rules.md](rules.md).

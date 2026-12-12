# Setting up custom controls with the person

Use this when the person asks for help setting up custom FloatPrompt controls (for example "Help me set up FloatPrompt to customize my design", "set up FloatPrompt", or "what should I put in FloatPrompt?"). They want custom controls on a page or component, but haven't named the exact knobs yet. Find out with a few short questions, then build it.

> **Zero-config check:** If the person only wants to tweak existing DOM styles (spacing, typography, color, layout, copy) on the page, zero-config FloatPrompt design tools (on by default on local dev pages) with Target mode already handle that with no custom controls needed. Confirm whether they actually want persistent custom controls (component variants, motion springs, states, or design-token panels) before adding code.

## First, look

Before you ask anything, check whether `floatprompt` is already installed and wired in the repo (if not, plan to run `npx floatprompt init -y`), and read the page and its code: its components, CSS variables and tokens, and hand-tuned values. Every question you ask offers two or three concrete examples from what you found, in the person's own words ("the hero's spacing", "the pricing cards' shadow"), never a generic list.

If you can't tell which page or part they mean, ask that first: "Which page or part are we working on? The one I see open is the pricing page."

## The questions

Ask them one at a time. Wait for each answer. Skip any that earlier answers already settle. Never ask more than three.

1. **"Is there any part of the design you're not sure about yet?"** For example: "the space between the hero and the cards, or how big the headline is." What they name goes in the panel, open.
2. **"Is there anything you'd like to try a few options for?"** For example: "two layouts for the hero, or three button styles." Each one becomes a choice between variants: you build every variant in code behind one value, and the panel switches between them (`tabs` for 2 short labels, `choice` for 2 longer labels or 3-6 options; see [references/build-panel.md](references/build-panel.md)).
3. **"Anything you keep changing by hand?"** For example: "the card radius, the accent color." Those become sliders, colors, and switches.

If they say "not sure" or "you pick", choose for them: up to five values on that page most likely to need tuning (spacing between sections, type sizes, the accent color, corner radius, a shadow), and tell them which ones you chose.

## Then build it

1. **Say the outline back** in a few lines, showing only the groups and wells (sorted by [organizing.md](organizing.md)), and build it unless they ask to change it. Don't ask "should I go ahead?"
2. **Write the declaration** with [references/build-panel.md](references/build-panel.md) and [rules.md](rules.md): every control inside a named collapsible group in `groups: [...]`, every value read from code with its `source` (`file:line`), and nothing they didn't ask for.
3. **Tell them how to use it** in three lines: open the local dev page (design tools open by default; hide or show anytime with `?float=hide`, `?float`, the Hide button, or `Cmd+Shift+F`), adjust values until it looks right, then click **Copy** and paste the output back to you so you write the changed values directly into source. Never write `?float` into code, links, or tests.

## Never

- Never ask more than three questions, and never two at once.
- Never ask a question without concrete examples from their own page.
- Never put a value in the panel the person didn't name or agree to.
- Never skip checking whether `floatprompt` is already wired in the project before adding hooks.

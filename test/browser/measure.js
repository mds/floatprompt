// Runs in the test page. Measures a drawn panel the way the lab was checked by hand: row heights, the label column, the
// icon line, the line model and the header. Each check comes back as { what, measured, expected }; the spec asserts
// every one within half a pixel. The expected numbers come from the component files (panel.md, group.md, header.md)
// and the tokens, read from the page, never from the engine's own stamps.

;(() => {
  const LEAF = ".floatprompt-row, .floatprompt-header, .floatprompt-footbar, .floatprompt-headrow, .floatprompt-note, .floatprompt-notice, .floatprompt-buttonbox, .floatprompt-count, .floatprompt-statusline"
  const shown = (el) => {
    if (!el.isConnected) return false
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return false
    for (let e = el; e; e = e.parentElement) {
      if (e.hidden) return false
      const cs = getComputedStyle(e)
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false
    }
    return true
  }
  const box = (el) => el.getBoundingClientRect()
  const leaves = (scope) => [...scope.querySelectorAll(LEAF)].filter((el) => shown(el) && !el.parentElement.closest(LEAF))
  // A leaf that reads as a closed band: a heading, a switch row, the header, a filter, a hint, a notice.
  const closed = (leaf) =>
    leaf.matches(".floatprompt-headrow, .floatprompt-header, .floatprompt-footbar, .floatprompt-filter, .floatprompt-hint, .floatprompt-notice") || leaf.matches('.floatprompt-row[data-row="switch"]')
  // Grid items of a row, looking through parts that display as contents.
  const gridItems = (row) => {
    const out = []
    const walk = (el) => {
      for (const child of el.children) {
        if (getComputedStyle(child).display === "contents") walk(child)
        else if (shown(child) && getComputedStyle(child).position !== "absolute") out.push(child)
      }
    }
    walk(row)
    return out
  }

  window.fpMeasure = (root) => {
    const surface = root.querySelector(".floatprompt-surface")
    const S = box(surface)
    const cs = getComputedStyle(surface)
    const px = (name) => parseFloat(cs.getPropertyValue(name))
    const t = {
      row: px("--fp-row"),
      inset: px("--fp-icon-inset"),
      labelCol: px("--fp-label-col"),
      labelGap: px("--fp-label-gap"),
      indent: px("--fp-indent"),
      gap: px("--fp-gap"),
      lineSpace: px("--fp-line-space"),
      lineAbove: px("--fp-line-above"),
      edge: px("--fp-edge-y"),
      edgeX: px("--fp-edge-x"),
      textInset: px("--fp-text-inset"),
    }
    const checks = []
    const check = (what, measured, expected) => checks.push({ what, measured: Math.round(measured * 100) / 100, expected })
    const name = (el) => (el.querySelector(".floatprompt-labeltext, .floatprompt-headname")?.textContent ?? el.className).trim().slice(0, 40)

    // Every row, heading, option and header is at least one row tall.
    for (const el of surface.querySelectorAll(".floatprompt-row, .floatprompt-head, .floatprompt-header, .floatprompt-option")) {
      if (!shown(el)) continue
      const h = box(el).height
      if (h < t.row - 0.01) check(`row height: ${name(el)}`, h, t.row)
    }

    // The label column: 104px at depth 0 (after the 4px text inset), shorter by 8px per depth (96px at depth 1, 88px at
    // depth 2), so every control starts on the exact 120px center spine.
    const mode = root.dataset.labels ?? "cut"
    const controlLine = S.left + t.edgeX + t.labelCol + t.labelGap
    for (const row of surface.querySelectorAll(".floatprompt-row")) {
      if (!shown(row) || row.hasAttribute("data-full") || row.hasAttribute("data-stacked") || row.dataset.row === "switch" || row.classList.contains("floatprompt-play")) continue
      if (mode !== "cut" && mode !== "wrap") continue
      const items = gridItems(row)
      if (items.length < 2) continue
      const depth = Number(row.dataset.depth ?? 0)
      check(`label column: ${name(row)}`, box(items[0]).width, t.labelCol - t.textInset - depth * t.indent)
      check(`control start: ${name(row)}`, box(items[1]).left, controlLine)
    }

    // The icon line: every icon on the right centered 12px in from the content edge.
    const iconLine = S.right - t.edgeX - t.inset
    const icons = []
    for (const el of surface.querySelectorAll(".floatprompt-head .floatprompt-chev, .floatprompt-selectfield .floatprompt-chev, .floatprompt-plus")) {
      if (shown(el)) icons.push([el.closest(".floatprompt-head") ? "group chevron" : el.matches(".floatprompt-plus") ? "image plus" : "dropdown chevron", el])
    }
    const header = surface.querySelector(".floatprompt-header")
    // The ghost is the launcher's trigger, outside the root, drawn over its place in the header.
    const ghost = root.closest('[data-floatprompt="launcher"]')?.querySelector(".floatprompt-ghostmark") ?? null
    if (header && shown(header)) {
      // The header's right-most part: the last mode's icon, or (right-hand corners) the ghost.
      const parts = [...header.querySelectorAll(".floatprompt-mode svg"), ...(ghost ? [ghost] : [])].filter(shown)
      const last = parts.sort((a, b) => box(b).right - box(a).right)[0]
      if (last) {
        const label = last.matches(".floatprompt-ghostmark") ? "ghost (right corner)" : "mode icon"
        if (label !== "ghost (right corner)" || ["tr", "br"].includes(root.dataset.corner)) icons.push([label, last])
      }
    }
    for (const [label, el] of icons) {
      const r = box(el)
      check(`icon line: ${label}`, r.left + r.width / 2, iconLine)
    }
    // The ghost's ink starts on the 12px text edge, directly over H1 headings.
    const svg = ghost?.querySelector("svg")
    const heading = [...surface.querySelectorAll(".floatprompt-headname")].find(shown)
    if (svg && heading && shown(svg) && !["tr", "br"].includes(root.dataset.corner)) {
      const vb = svg.viewBox.baseVal
      const ink = box(svg).left + ((svg.getBBox().x - vb.x) / vb.width) * box(svg).width
      const words = document.createRange()
      words.selectNodeContents(heading)
      check("the ghost's ink on the words' edge", Math.round(ink), Math.round(words.getBoundingClientRect().left))
    }

    // The line model. Bands are separated by solid lines (or the invisible line beside a header).
    const bands = [...surface.children].filter((el) => el.classList.contains("floatprompt-band") && shown(el))
    const lineWidth = (el, side) => parseFloat(getComputedStyle(el)[`border${side}Width`]) || 0
    bands.forEach((band, i) => {
      const own = leaves(band)
      if (!own.length) return
      const first = own[0]
      const last = own.at(-1)
      const B = box(band)
      if (i === 0) check(`top edge before "${name(first)}"`, box(first).top - S.top, closed(first) ? t.edge : t.lineAbove)
      if (i === bands.length - 1) {
        const tailEdge = Boolean(last.closest('.floatprompt-stack[data-tail="edge"]'))
        check(
          `bottom edge after "${name(last)}"`,
          S.bottom - box(last).bottom,
          band.dataset.kind === "foot" || closed(last) ? t.edge : tailEdge ? t.lineAbove + t.gap : t.lineAbove,
        )
      }
      if (i > 0) {
        const prev = leaves(bands[i - 1]).at(-1)
        const line = lineWidth(band, "Top")
        const header = band.dataset.kind === "header"
        // Under the header, a dashed line has the header's own top space above it. An open section ending in a closed
        // sub-group or switch row adds 4px (8px total) above a solid line.
        const dashed = band.dataset.line === "dashed" && bands[i - 1].dataset.kind === "header"
        const prevInStack = Boolean(prev?.closest(".floatprompt-stack"))
        const prevFilter = bands[i - 1].hasAttribute("data-filter-band")
        const prevBottomLine = lineWidth(bands[i - 1], "Bottom")
        const aboveWant = prevFilter ? 2 * t.gap : dashed ? t.edge : header ? t.lineSpace : closed(prev) ? (prevInStack ? t.lineSpace + t.gap : t.lineSpace) + prevBottomLine : t.lineAbove
        if (prev) check(`above the line before "${name(first)}"`, B.top - box(prev).bottom, aboveWant)
        // Right under the header's hairline there's 4px of breathing room; right under Filter there's no extra top
        // padding (Filter owns the 8px gap below). When the foot shows the full-bleed Get the Mac app bar above the
        // footbar, skip the footbar top-gap check since the bar sits flush on top.
        const getAppBar = band.dataset.kind === "foot" ? band.querySelector('[data-pill="getapp"]') : null
        const hasGetAppBar = Boolean(getAppBar && shown(getAppBar))
        if (!hasGetAppBar) {
          check(`below the line before "${name(first)}"`, box(first).top - (B.top + line), band.hasAttribute("data-filter-band") ? t.gap : prevFilter ? 0 : band.dataset.kind === "foot" ? t.edge : t.lineSpace)
        }
      }
      // Inside a band: 4px between items, or the dashed lines' model where a well's line sits between two items.
      const wells = [...band.querySelectorAll(".floatprompt-well")].filter(shown)
      for (let k = 1; k < own.length; k++) {
        const a = own[k - 1]
        const b = own[k]
        const A = box(a)
        const Bb = box(b)
        // Side by side (Reset and Copy values share a row): the row's own gap, not a stack's.
        if (Bb.top < A.bottom - 0.5 && Bb.left >= A.right - 0.5) {
          check(`beside "${name(a)}"`, Bb.left - A.right, t.gap)
          continue
        }
        const lines = []
        for (const w of wells) {
          const W = box(w)
          if (lineWidth(w, "Top") && W.top >= A.bottom - 0.5 && W.top < Bb.top) lines.push({ y: W.top, kind: "top" })
          if (lineWidth(w, "Bottom") && W.bottom - 1 >= A.bottom - 0.5 && W.bottom - 1 < Bb.top) lines.push({ y: W.bottom - 1, kind: "bottom" })
        }
        if (!lines.length) {
          // The foot's helper text sits right under Values, and two gaps above the buttons.
          // The first item inside an open stack sits 2px (gap / 2) under its heading.
          const hint = (el) => el.classList.contains("floatprompt-foothint")
          const stackB = b.closest(".floatprompt-stack")
          const entersStack = Boolean(stackB && !stackB.contains(a))
          const extraGap =
            a.matches(".floatprompt-row[data-stacked]") ||
            (a.classList.contains("floatprompt-buttonbox") && !b.classList.contains("floatprompt-buttonbox")) ||
            (!a.classList.contains("floatprompt-buttonbox") && b.classList.contains("floatprompt-buttonbox"))
          check(
            `between "${name(a)}" and "${name(b)}"`,
            Bb.top - A.bottom,
            hint(b) ? 0 : hint(a) || extraGap ? 2 * t.gap : entersStack ? t.gap / 2 : t.gap,
          )
          continue
        }
        const line = lines[0]
        check(`above a dashed line before "${name(b)}"`, line.y - A.bottom, closed(a) ? t.lineSpace : t.lineAbove)
        const below = line.kind === "bottom" && !closed(b) ? t.lineAbove : t.lineSpace
        check(`below a dashed line before "${name(b)}"`, Bb.top - (line.y + 1), below)
      }
    })

    // The ghost sits on its place in the header, centered on it, in every corner.
    const spot = header?.querySelector(".floatprompt-ghostspot")
    if (ghost && spot && shown(spot) && shown(ghost)) {
      const G = box(ghost)
      const P = box(spot)
      check("ghost on its place: x", G.left + G.width / 2, P.left + P.width / 2)
      check("ghost on its place: y", G.top + G.height / 2, P.top + P.height / 2)
    }

    // The header, and its mirror at the bottom (header.md): 8 from the edge, 4 + 1 + 4 to the rows.
    let headerSpace = null
    if (header && shown(header)) {
      const H = box(header)
      const all = leaves(surface)
      const at = all.indexOf(header)
      headerSpace = {
        edgeAbove: at === 0 ? H.top - S.top : null,
        rowBelow: at === 0 && all[1] ? box(all[1]).top - H.bottom : null,
        rowAbove: at === all.length - 1 && all[at - 1] ? H.top - box(all[at - 1]).bottom : null,
        edgeBelow: at === all.length - 1 ? S.bottom - H.bottom : null,
        firstRowTop: at === all.length - 1 && all[0] ? box(all[0]).top - S.top : null,
      }
    }

    // A title only on a label (a cut label's full words) or contrast badge; every other hover hint is a tooltip.
    const titles = [...root.querySelectorAll("[title]")].filter((el) => !el.classList.contains("floatprompt-label") && !el.classList.contains("floatprompt-cp-badge")).map((el) => el.outerHTML.slice(0, 80))

    return { checks, headerSpace, titles, width: S.width }
  }
})()

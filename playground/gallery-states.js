// Companion specimens for the control wall. Hold transient feedback in the
// declaration so the reader can compare states without racing a timer.
{
  const slider = (label, value, options) => ({ type: "slider", label, value, min: 0, max: 64, ...options })
  const group = (label, controls) => ({ label, controls, open: true })
  const state = (col, caption, declaration, options = {}) =>
    addPanel(col, declaration, { caption, tileClass: declaration.header ? "inflow" : "", ...options })

  // The renderer decides when to show the download link, including the platform check.
  for (const status of ["connected", "recording", "hidden", "off", "missing", "update"]) {
    const title = {
      connected: "Connected", recording: "Recording", hidden: "Helper only",
      off: "Offline", missing: "App missing", update: "Update available",
    }[status]
    state(0, title, {
      header: true, pick: true, status, corner: "tl",
      groups: [group("Surface", { radius: slider("Radius", 16) })],
      foot: { count: 0 },
    }, { keywords: "launcher ghost connection status " + status })
  }

  state(1, "Copied", {
    groups: [group("Spacing", { space: slider("Gap", 12) })],
    foot: { count: 1, copied: true },
  }, { afterMount: (view) => view.applyValue("space", 24) })

  state(1, "Clipboard blocked", {
    groups: [group("Shape", { radius: slider("Radius", 16) })],
    foot: { count: 1, notice: { text: "The clipboard refused. Copy this by hand:", detail: '{ "radius": 28 }' } },
  }, {
    keywords: "error failure denied manual copy",
    afterMount(view) {
      view.applyValue("radius", 28)
      view.root.querySelector(".floatprompt-notice").setAttribute("data-shown", "")
    },
  })

  state(1, "Compare with code", {
    groups: [group("Card", { pad: slider("Padding", 12), gap: slider("Gap", 8) })],
    foot: { count: 2 },
  }, {
    keywords: "changed dirty reset eye",
    afterMount(view) {
      view.applyValue("pad", 24)
      view.applyValue("gap", 16)
      requestAnimationFrame(() => view.root.querySelector('[data-foot="eye"] button').click())
    },
  })

  state(1, "Notes, hints and notices", {
    groups: [group("Layout", [
      { type: "note", text: "Spacing applies to all four sides." },
      { type: "number", id: "inset", label: "Inset", value: 24, min: 0, max: 96, unit: "px" },
      { type: "hint", text: "Hold Shift for larger steps." },
      { type: "notice", text: "No matching element.", detail: "main > .card:nth-child(3)" },
    ])],
  })

  state(1, "Filter with results", {
    top: [{ type: "filter", id: "filled-filter", value: "gap", count: "2 of 5" }],
    groups: [group("Grid spacing", { row: slider("Row gap", 12), column: slider("Column gap", 20) })],
  })

  state(1, "Empty filter", {
    top: [{ type: "filter", id: "empty-filter", value: "shadow", count: "0 of 5" }],
    rows: [{ type: "hint", text: "No matching controls." }],
  })

  state(1, "Actions", {
    groups: [group("Preview", [
      { type: "action", id: "render", label: "Render preview" },
      { type: "action", id: "busy", label: "Rendering…", pending: true },
    ])],
  }, {
    keywords: "pending loading spinner",
    renderOpts: { onAction: () => new Promise((resolve) => setTimeout(resolve, 1400)) },
  })

  const reason = "The parent layout controls this value."
  state(2, "Unavailable controls", {
    groups: [group("Inherited", {
      dimWidth: slider("Width", 40, { reason }),
      dimAlign: { type: "tabs", label: "Align", options: ["Start", "End"], value: "Start", reason },
      dimLayout: { type: "select", label: "Layout", options: ["Flex", "Grid"], value: "Flex", reason },
      dimClip: { type: "switch", label: "Clip", value: true, reason },
      dimFit: { type: "choice", label: "Fit", options: ["Fill", "Contain", "Cover"], value: "Contain", reason },
    })],
  }, { keywords: "disabled dimmed help tooltip" })

  state(2, "Keyboard and pointer", {
    groups: [group("Navigation", {
      step: { type: "number", label: "Columns", value: 4, min: 1, max: 12, help: "Use the arrow keys to change the value." },
      snap: { type: "switch", label: "Snap", value: true },
      view: { type: "tabs", label: "View", options: ["List", "Grid"], value: "Grid" },
      layer: { type: "select", label: "Layer", value: "Card", groups: [
        { label: "Containers", options: ["Page", "Card", "Footer"] },
        { label: "Text", options: ["Title", "Caption"] },
      ] },
      help: { type: "hint", text: "Tab through the fields. Hover Columns for help." },
    })],
  }, { keywords: "focus hover tooltip grouped dropdown menu" })

  state(2, "Scrollable choices", {
    groups: [group("Export", [{
      type: "choice", id: "format", name: "Format", layout: "scroll", value: "PNG", cap: 5,
      options: [
        { heading: "Raster" }, { label: "PNG", desc: "Transparent", end: "2×" },
        { label: "JPEG", desc: "Compressed", end: "1×" }, { label: "WebP", disabled: true },
        { heading: "Vector" }, { label: "SVG" }, { label: "PDF" },
      ],
    }])],
  }, { keywords: "disabled option list resize headings description" })

  state(2, "Full width fields", {
    groups: [group("Copy", {
      title: { type: "text", label: "Title", value: "The shape of sound", full: true },
      body: { type: "textarea", label: "Body", value: "A listening room for new music.\nDoors open at eight.", full: true },
      language: { type: "tabs", label: "Language", options: ["English", "Français"], value: "English", full: true },
    })],
  }, { keywords: "multiline input editing" })

  state(2, "Numeric limits", {
    groups: [group("Range", {
      low: slider("Minimum", 0), high: slider("Maximum", 64),
      offset: slider("Negative", -12, { min: -32, max: 32 }),
      centered: slider("Zero", 0, { min: -32, max: 32 }),
      ratio: slider("Fraction", 0.375, { max: 1, step: 0.001 }),
      rotation: slider("Angle", 135, { min: -180, max: 180, unit: "deg" }),
      time: slider("Delay", 180, { max: 500, step: 10, unit: "ms" }),
    })],
  })

  state(3, "Physics spring", {
    groups: [group("Physics", {
      physics: { type: "spring", open: true, label: "Curve", value: { type: "spring", stiffness: 420, damping: 26, mass: 1 } },
    })],
  })
  state(3, "Cubic Bézier", {
    groups: [group("Easing", {
      cubic: { type: "spring", open: true, label: "Curve", value: { type: "cubic", duration: 0.45, curve: [0.14, 0.93, 0.3, 1] } },
    })],
  })
  state(3, "Radial gradient", {
    groups: [group("Background", {
      radial: { type: "gradient", label: "Fill", open: true, value: "radial-gradient(circle, #FFF0B8 0%, #FFC2DC 44%, #D2C4FF 100%)" },
    })],
  })
  state(3, "Inset shadow", {
    groups: [group("Depth", {
      inset: { type: "shadows", label: "Shadows", value: "inset 0px 2px 8px -2px #21212C40" },
    })],
  }, { keywords: "inner" })
  state(3, "Empty effects", {
    groups: [group("Layers", {
      empty: { type: "shadows", label: "Shadows", value: "none" },
      image: { type: "image", label: "Image", images: [] },
    })],
  }, { keywords: "upload file add" })

  for (const [mode, title] of Object.entries({ cut: "Truncated", wrap: "Wrapped", fit: "Fitted", icons: "Icon" })) {
    const example = mode === "icons" ? "Padding" : "Horizontal padding"
    state(4, title + " labels", {
      labels: mode,
      groups: [group("Layout", {
        pad: slider(example, 24, { help: "The space between content and its container." }),
        gap: slider("Gap", 12), radius: slider("Radius", 8),
      })],
    }, { keywords: "label " + mode })
  }

  state(4, "Token bindings", {
    groups: [group("Theme", {
      linked: { type: "color", label: "Accent", value: "#D2C4FF", token: "--accent", tokens: { "--accent": "#D2C4FF", "--sky": "#9BE7FF" } },
      alpha: { type: "color", label: "Transparent", value: "#FFFFFF00", alpha: true },
      space: { type: "token", label: "Spacing", open: true, value: "--space-3", tokens: [
        { name: "--space-1", value: "4px" }, { name: "--space-2", value: "8px" },
        { name: "--space-3", value: "12px" }, { name: "--space-4", value: "16px" },
      ] },
    })],
  }, { keywords: "swatch alpha color picker" })

  state(4, "Full width pad", {
    groups: [group("Origin", {
      origin: { type: "pad", label: "Origin", x: [0, -1, 1, 0.01], y: [0, -1, 1, 0.01], full: true },
    })],
  }, { keywords: "center xy" })
}

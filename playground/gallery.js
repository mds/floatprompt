// Gallery navigation and appearance. Keep the real controls mounted while filtering.
{
  const root = document.documentElement
  const search = document.querySelector(".search")
  const main = document.querySelector("main")
  const sections = [...main.querySelectorAll(".collection")]
  const views = [...document.querySelectorAll("[data-view]")]
  const frames = []
  let theme = "light"
  let size = "11"
  let strokeOpacity
  const frameOrigin = location.protocol === "file:" ? "*" : location.origin

  function syncFrame(frame) {
    frame.contentWindow?.postMessage({ gallery: true, theme, size, strokeOpacity }, frameOrigin)
  }

  // Keep the latest opacity for lazy frames and per-example reloads, too.
  window.addEventListener("message", ({ source, data }) => {
    if (data?.gallery !== true || !frames.some((frame) => frame.contentWindow === source)) return
    const value = data.strokeOpacity
    if (!Number.isFinite(value) || value < 0 || value > 100 || value === strokeOpacity) return
    strokeOpacity = value
    for (const frame of frames) {
      if (frame.contentWindow !== source) frame.contentWindow?.postMessage({ gallery: true, strokeOpacity }, frameOrigin)
    }
  })

  // Each example runs in its own viewport so fixed launchers, document-level
  // shortcuts, and overlays behave as they do on a page.
  const examples = [
    ["target", "Selection and spacing grips", "target pick outline margin padding album artwork stroke width opacity rings"],
    ["comments", "Comment pins", "feedback hover edit notes review"],
    ["grid", "Pixel grid and guides", "rulers grid"],
    ["columns", "Column grid", "grid gutters margin stretch"],
    ["rows", "Row grid", "grid rows center"],
    ["xray", "X-Ray", "wireframe xray outline"],
  ]
  // A full-size panel and its target must both fit, even at Large on a phone.
  const fitFrames = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (!contentRect.width) continue
      const frame = target.querySelector("iframe")
      const width = Math.max(608, contentRect.width)
      const scale = contentRect.width / width
      frame.style.width = width + "px"
      frame.style.transform = "scale(" + scale + ")"
      target.style.height = Math.round(frame.offsetHeight * scale) + 2 + "px"
    }
  })
  for (const [id, title, keywords] of examples) {
    const figure = document.createElement("figure")
    figure.className = "scene"
    figure.dataset.keywords = keywords
    figure.dataset.example = id
    const caption = document.createElement("figcaption")
    caption.textContent = title
    const reset = document.createElement("button")
    reset.type = "button"
    reset.textContent = "Reset"
    reset.setAttribute("aria-label", "Reset " + title)
    const frame = document.createElement("iframe")
    frame.title = title
    frame.loading = "lazy"
    frame.addEventListener("load", () => syncFrame(frame))
    const load = () => { frame.src = "gallery-scene.html?example=" + id + "&theme=" + theme + "&size=" + size }
    reset.addEventListener("click", load)
    caption.append(reset)
    const viewport = document.createElement("div")
    viewport.className = "viewport"
    viewport.append(frame)
    figure.append(caption, viewport)
    fitFrames.observe(viewport)
    document.querySelector(".scenes").append(figure)
    frames.push(frame)
    load()
  }

  // Index the initial copy only. Editing a field or closing a disclosure
  // shouldn't make the specimen vanish while it's being inspected.
  const catalog = sections.map((section) => {
    const items = [...section.querySelectorAll(".tile, .scene")].map((tile) => {
      const words = [
        tile.dataset.controls, tile.dataset.keywords, tile.dataset.example, tile.innerText,
        ...[...tile.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")),
      ]
      return { tile, words: words.join(" ").toLowerCase() }
    })
    return { section, items }
  })

  function layout() {
    const css = getComputedStyle(root)
    const gap = parseFloat(css.getPropertyValue("--lab-gap"))
    const width = parseFloat(css.getPropertyValue("--lab-col-w"))
    const count = Math.max(1, Math.min(5, Math.floor((main.clientWidth + gap) / (width + gap))))
    main.style.setProperty("--columns", count)
    main.style.setProperty("--tile-scale", Math.min(1, main.clientWidth / width))
    for (const wall of main.querySelectorAll(".wall")) {
      const matches = search.value.trim() && wall.querySelectorAll(".tile:not([hidden])").length
      wall.classList.toggle("flow", count < 5 || !!matches)
      wall.classList.toggle("single-row", !!matches && matches <= count)
    }
  }

  function filter() {
    const view = views.find((b) => "#" + b.dataset.view === location.hash)?.dataset.view ?? "all"
    const terms = search.value.trim().toLowerCase().split(/\s+/)
    for (const button of views) button.setAttribute("aria-pressed", String(button.dataset.view === view))
    let shown = 0
    for (const { section, items } of catalog) {
      let count = 0
      for (const { tile, words } of items) {
        tile.hidden = !terms.every((term) => words.includes(term))
        if (!tile.hidden) count++
      }
      section.hidden = !count || (view !== "all" && section.id !== view)
      section.querySelector("h2 span").textContent = count
      if (!section.hidden) shown += count
    }
    document.getElementById("empty").hidden = shown !== 0
    layout()
  }

  function showView() {
    filter()
    window.scrollTo(0, 0)
  }
  for (const button of views) {
    button.addEventListener("click", () => {
      history.pushState(null, "", "#" + button.dataset.view)
      showView()
    })
  }
  window.addEventListener("hashchange", showView)
  search.addEventListener("input", showView)
  document.getElementById("clear").addEventListener("click", () => {
    search.value = ""
    showView()
    search.focus()
  })

  function appearance() {
    root.dataset.canvasTheme = theme
    if (size === "11") delete root.dataset.labSize
    else root.dataset.labSize = size
    for (const button of document.querySelectorAll("[data-theme-btn], [data-size-btn]")) {
      button.setAttribute("aria-pressed", String(button.dataset.themeBtn === theme || button.dataset.sizeBtn === size))
    }
    for (const el of [...mountedRoots, ...mountedLaunchers]) {
      el.dataset.theme = theme
      if (size === "11") delete el.dataset.size
      else el.dataset.size = size
    }
    for (const control of document.querySelectorAll(".tile [data-id='floatprompt-theme'], .tile [data-id='floatprompt-size']")) {
      control.api?.setValue(control.dataset.id === "floatprompt-theme" ? theme : size)
    }
    for (const frame of frames) syncFrame(frame)
    layout()
    requestAnimationFrame(() => {
      for (const pop of colorFlyouts) pop.dispatchEvent(new CustomEvent("openchange", { detail: { value: true } }))
    })
  }

  for (const button of document.querySelectorAll("[data-theme-btn], [data-size-btn]")) {
    button.addEventListener("click", () => {
      theme = button.dataset.themeBtn ?? theme
      size = button.dataset.sizeBtn ?? size
      appearance()
    })
  }
  new ResizeObserver(layout).observe(main)
  filter()
}

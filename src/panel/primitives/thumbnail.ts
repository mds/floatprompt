// Shared square previews for navigation actions and choices. Only the preview's CSS crop changes.

import { attr } from "../render/html.ts"
import type { Thumb } from "../types.ts"

/** A centered cover, an automatically framed image, or a color. */
export function thumbnailMarkup(thumb: Thumb): string {
  const source = typeof thumb === "string" ? attr("data-thumb", thumb)
    : "color" in thumb ? attr("data-swatch", thumb.color)
    : attr("data-thumb", thumb.src) + attr("data-crop", thumb.crop)
  return `<i class="floatprompt-thumb"${source} aria-hidden="true"></i>`
}

/** Pick a square window that retains the artwork while trimming empty background. */
export function thumbnailCrop({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): { zoom: number; x: number; y: number } {
  const side = Math.min(width, height)
  const stride = width + 1
  const sums = new Float32Array(stride * (height + 1))
  const light = (i: number) => (data[i]! + data[i + 1]! + data[i + 2]!) / 3
  const lastRow = (height - 1) * width * 4
  const lastCol = (width - 1) * 4
  const ground = (light(0) + light(lastCol) + light(lastRow) + light(lastRow + lastCol)) / 4

  // A summed-area table lets us compare crops in constant time per candidate.
  // Cap chroma so a bright accent cannot outweigh the surrounding artwork.
  // Contrast keeps type and monochrome detail, even against pale backgrounds.
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const r = data[i]!
      const g = data[i + 1]!
      const b = data[i + 2]!
      const chroma = Math.min(64, Math.max(r, g, b) - Math.min(r, g, b))
      const contrast = Math.max(0, Math.abs(light(i) - ground) - 24)
      row += ((4 + chroma + 0.75 * contrast) * data[i + 3]!) / 255
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1]! + row
    }
  }
  let best = 0
  let crop = { zoom: 1, x: 0.5, y: 0.5 }
  // Dividing by side balances total detail and density. Keep some context
  // around small objects and prefer the center when scores are similar.
  for (let size = side; size >= side / 1.8; size--) {
    for (let y = 0; y <= height - size; y++) {
      for (let x = 0; x <= width - size; x++) {
        const top = y * stride + x
        const bottom = top + size * stride
        const sum = sums[bottom + size]! - sums[bottom]! - sums[top + size]! + sums[top]!
        const dx = (2 * x + size - width) / width
        const dy = (2 * y + size - height) / height
        const score = (sum / size) * (1 - 0.25 * (dx * dx + dy * dy))
        if (score <= best) continue
        best = score
        crop = { zoom: side / size, x: width === size ? 0.5 : x / (width - size), y: height === size ? 0.5 : y / (height - size) }
      }
    }
  }
  return crop
}

/** Sample local covers once at low resolution. Unreadable images keep the ordinary centered cover. */
export function bindThumbnail(el: HTMLElement): void {
  const src = el.dataset.thumb
  if (!src) return
  el.style.setProperty("--fp-live-thumb", `url(${JSON.stringify(src)})`)
  if (el.dataset.crop !== "auto") return
  const doc = el.ownerDocument
  let url: URL
  try {
    url = new URL(src, doc.baseURI)
  } catch {
    return
  }
  if (url.origin !== doc.location?.origin && url.protocol !== "data:") return
  const image = doc.createElement("img")
  image.decoding = "async"
  image.onload = () => {
    if (!el.isConnected || !image.naturalWidth || !image.naturalHeight) return
    const canvas = doc.createElement("canvas")
    const scale = 64 / Math.max(image.naturalWidth, image.naturalHeight)
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return
    let pixels: ImageData
    try {
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    } catch {
      return
    }
    const { zoom, x, y } = thumbnailCrop(pixels)
    const width = 100 * Math.max(1, image.naturalWidth / image.naturalHeight) * zoom
    el.style.setProperty("--fp-live-thumb-size", `${width}% auto`)
    el.style.setProperty("--fp-live-thumb-position", `${x * 100}% ${y * 100}%`)
  }
  image.src = url.href
}

// Markup helpers. Every string from a declaration is page content: escaped before it reaches the markup, never run.

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }

/** Text made safe for markup and attribute values. */
export const esc = (value: unknown): string => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

/** One attribute, with a leading space, its value escaped. */
export const attr = (name: string, value: string | number): string => ` ${name}="${esc(value)}"`

/** A boolean attribute when on, nothing when off. */
export const flag = (name: string, on: unknown): string => (on ? ` ${name}` : "")

/** Turns markup into nodes, through a template so nothing in it runs. */
export function fragment(markup: string): DocumentFragment {
  const template = document.createElement("template")
  template.innerHTML = markup
  return template.content
}

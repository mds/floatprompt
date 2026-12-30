// The floatprompt command (src/panel/cli.ts, bin/floatprompt.mjs): check, choose and read, with their exit codes. The command's
// code is called directly, and once through the real bin, which runs the build's dist/cli.js.

import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { runUnifiedCli } from "../src/cli/index.ts"
import { AGENT_RULE, AGENTS_BRIEF, claudeReferencesAgents, detectPackageManager, packageInstallSpec, runInit, runRemove } from "../src/cli/init.ts"
import { chooseControl } from "../src/panel/choose-control.ts"
import { copyReview, type ReviewComment } from "../src/panel/comment-data.ts"
import { COPY_HEADER } from "../src/panel/floatdata.ts"
import { checkRules, checkSource, EXIT, parseRecords, plainProblems, readValue, recordWords, run, sourcesIn, valueWords, type CliIo } from "../src/panel/cli.ts"

const PACKAGE = join(import.meta.dirname, "..")
const CLI = join(import.meta.dirname, "fixtures", "cli")
const REPO = join(CLI, "repo")

/** Runs a command from the fixtures folder and keeps what it said. */
function cli(...argv: string[]): { code: number; out: string; err: string } {
  const out: string[] = []
  const err: string[] = []
  const io: CliIo = { cwd: CLI, out: (l) => out.push(l), err: (l) => err.push(l) }
  const code = run(argv, io)
  return { code, out: out.join("\n"), err: err.join("\n") }
}

describe("floatprompt check", () => {
  it("passes a valid declaration, short forms included, and warns about each source it can't find, without failing", () => {
    const r = cli("check", "card.json", "--root", "repo")
    expect(r.code).toBe(EXIT.done)
    expect(r.out).toContain("card.json is a valid FloatPrompt declaration.")
    expect(r.out).toContain("3 sources to look at:")
    expect(r.out).toContain("/controls/accent: src/theme.css isn't in this repo")
    expect(r.out).toContain("/controls/gap: src/card.css has 13 lines, so line 40 isn't there.")
    expect(r.out).toContain(`/controls/blur: "the card's shadow" isn't a file:line, so it wasn't checked.`)
    expect(r.out).not.toContain("/controls/padding")
  })

  it("fails a declaration that can't be drawn, and says plainly what's wrong, each thing once", () => {
    const r = cli("check", "broken.json", "--root", "repo")
    expect(r.code).toBe(EXIT.wrong)
    expect(r.out.split("\n")).toEqual([
      "broken.json can't be drawn. Fix these and check again:",
      "  /controls/motion: A list is a slider only as [default, min, max] or [default, min, max, step], all numbers. For options, pass them as hints.options.",
      "  /controls/radius: must have required property 'max'",
      '  /controls/accent: a color has no field "colour".',
      "  /controls/layout/options: must NOT have more than 2 items",
    ])
  })

  it("checks a source against the repo: there, a missing file, a line past the end, not a file:line", () => {
    expect(checkSource("src/card.css:8", REPO)).toBeUndefined()
    expect(checkSource("src/card.css:8:3", REPO)).toBeUndefined()
    expect(checkSource("src/none.css:1", REPO)).toContain("isn't in this repo")
    expect(checkSource("src/card.css:0", REPO)).toContain("line 0 isn't there")
    expect(checkSource(".card padding", REPO)).toContain("isn't a file:line")
  })

  it("finds every source, nested groups included", () => {
    const sources = sourcesIn({ controls: { a: { source: "x:1" }, g: { type: "group", controls: [{ source: "y:2" }] } } })
    expect(sources).toEqual([
      { path: "/controls/a", source: "x:1" },
      { path: "/controls/g/controls/0", source: "y:2" },
    ])
  })

  it("leaves out the schema's repeats but keeps a field a control doesn't take", () => {
    const problems = ['/controls/r: must have required property \'max\'', '/controls/r: must match "then" schema', "/controls/r: must NOT have unevaluated properties (min)", "/controls/r: must NOT have unevaluated properties (colour)"]
    expect(plainProblems({ controls: { r: { type: "slider" } } }, problems)).toEqual(["/controls/r: must have required property 'max'", '/controls/r: a slider has no field "colour".'])
  })

  it("says what's wrong with the command itself, with exit code 2", () => {
    expect(cli("check").code).toBe(EXIT.usage)
    expect(cli("check", "missing.json").err).toContain("Couldn't read")
    expect(cli("check", "repo/src/card.css").err).toContain("isn't JSON")
    expect(cli("check", "card.json", "--colour").err).toContain("There's no option --colour.")
  })

  it("warns on skill rule violations (filter threshold, choice layout/counts, nested wells, duplicates, em dashes)", () => {
    const warnings = checkRules({
      panel: "Page",
      top: [{ type: "filter", id: "search" }],
      controls: {
        g1: {
          type: "group",
          label: "Layout",
          controls: {
            nested: {
              type: "group",
              label: "Hero",
              controls: {
                tooDeep: { type: "group", label: "Inner", controls: { a: { type: "switch", label: "Flag", value: false } } },
              },
            },
            twoChoice: { type: "choice", label: "Mode", options: ["A", "B"], value: "A" },
            scrollChoice: { type: "choice", label: "Look", layout: "scroll", options: ["A", "B", "C"], value: "A" },
            manyChoice: { type: "choice", label: "Font", options: ["1", "2", "3", "4", "5", "6", "7"], value: "1" },
          },
        },
        g2: {
          type: "group",
          label: "Spacing",
          controls: {
            dup: { type: "action", label: "Reset" },
            dash: { type: "text", label: "Copy \u2014 bad", value: "hi" },
            mixedFull: { type: "textarea", label: "Body", full: true, value: "hello" },
          },
        },
        g3: {
          type: "group",
          label: "Effects",
          open: false,
          controls: {
            ro: { type: "text", label: "Info", readonly: true, value: "x" },
          },
        },
      },
    })
    const text = warnings.map((w) => `${w.path}: ${w.words}`).join("\n")
    expect(text).toContain('omit { "type": "filter" }')
    expect(text).toContain("No well inside a well")
    expect(text).toContain('type: "tabs"')
    expect(text).toContain('layout: "scroll"')
    expect(text).toContain('type: "select"')
    expect(text).toContain("built into FloatPrompt")
    expect(text).toContain("em dashes")
    expect(text).toContain("full: true")
    expect(text).toContain("uneditable readout")
  })

  it("warns on text tabs labels longer than 9 characters and allows 2-option vertical choice when labels are long", () => {
    const warnings = checkRules({
      panel: "Settings",
      groups: [
        {
          label: "Layout",
          controls: {
            badTabs: {
              type: "tabs",
              label: "Layout",
              value: "scene",
              options: [
                { label: "Scene", value: "scene" },
                { label: "Full gradient", value: "fg" },
              ],
            },
            goodChoice: {
              type: "choice",
              label: "Mode",
              value: "scene",
              options: [
                { label: "Scene", value: "scene" },
                { label: "Full gradient", value: "fg" },
              ],
            },
            goodTabs: {
              type: "tabs",
              label: "Sidebar",
              value: "panel",
              options: [
                { label: "Panel", value: "panel" },
                { label: "Gradient", value: "gradient" },
              ],
            },
          },
        },
      ],
    })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.path).toBe("/groups/0/controls/badTabs")
    expect(warnings[0]?.words).toContain('Tab label "Full gradient" is 13 characters (max 9')
  })
  it("warns on bare ungrouped controls at the panel root outside groups", () => {
    const warnings = checkRules({
      panel: "Capture",
      header: true,
      controls: {
        tool: { type: "tabs", label: "Tool", value: "pointer", options: ["Pointer", "Pencil"] },
      },
      groups: [
        { label: "Timing", controls: { wait: { type: "slider", label: "Wait", value: 1, min: 0, max: 5, unit: "s" } } },
      ],
    })
    expect(warnings.some((w) => w.path === "/controls" && w.words.includes("named collapsible group"))).toBe(true)
  })
})

describe("floatprompt choose", () => {
  it("prints chooseControl's pick as JSON, so agents never guess", () => {
    const r = cli("choose", "16px", "--property", "padding")
    expect(r.code).toBe(EXIT.done)
    expect(JSON.parse(r.out)).toEqual(chooseControl("16px", { property: "padding" }))
    expect(JSON.parse(r.out)).toMatchObject({ type: "slider", value: 16, min: 0, max: 64, step: 1, unit: "px" })
  })

  it("reads JSON values as JSON and everything else as words", () => {
    expect(JSON.parse(cli("choose", "[24, 0, 64]").out)).toMatchObject({ type: "slider", value: 24, min: 0, max: 64 })
    expect(JSON.parse(cli("choose", "true").out)).toEqual({ type: "switch", value: true })
    expect(JSON.parse(cli("choose", "#3d5afe").out)).toEqual({ type: "color", value: "#3d5afe" })
    expect(JSON.parse(cli("choose", "ease-out").out)).toMatchObject({ type: "choice", value: "ease-out" })
    expect(readValue("24")).toBe(24)
    expect(readValue('"24"')).toBe("24")
    expect(readValue("16px")).toBe("16px")
    expect(readValue("[1, 2")).toBe("[1, 2")
  })

  it("takes options, a unit, a label and exact typing", () => {
    expect(JSON.parse(cli("choose", "Stack", "--options", "Stack,Grid").out)).toEqual({ type: "tabs", options: ["Stack", "Grid"], value: "Stack" })
    expect(JSON.parse(cli("choose", "Grid", "--options", "Stack, Grid, Flow").out)).toEqual({ type: "choice", options: ["Stack", "Grid", "Flow"], value: "Grid" })
    expect(JSON.parse(cli("choose", "2", "--unit", "rem").out)).toMatchObject({ type: "slider", unit: "rem", step: 0.25 })
    expect(JSON.parse(cli("choose", "24", "--property", "padding", "--exact", "--label", "Padding").out)).toMatchObject({ type: "number", label: "Padding" })
    expect(JSON.parse(cli("choose", "300", "--property=transition-duration").out)).toMatchObject({ unit: "ms", step: 10 })
    // Commas inside CSS functions like cubic-bezier(...) stay intact inside --options.
    expect(JSON.parse(cli("choose", "cubic-bezier(0.22, 1, 0.36, 1)", "--options", "cubic-bezier(0.22, 1, 0.36, 1),ease-out,linear").out)).toEqual({
      type: "choice",
      options: ["cubic-bezier(0.22, 1, 0.36, 1)", "ease-out", "linear"],
      value: "cubic-bezier(0.22, 1, 0.36, 1)",
    })
  })

  it("says when no control fits, with exit code 1, and the reason to ask the person", () => {
    const r = cli("choose", "var(--x)")
    expect(r.code).toBe(EXIT.wrong)
    expect(r.err).toContain("No control fits: var(--x) is a CSS variable")
  })

  it("needs exactly one value", () => {
    expect(cli("choose").code).toBe(EXIT.usage)
    expect(cli("choose", "a", "b").code).toBe(EXIT.usage)
    expect(cli("choose", "1", "--property").err).toContain("--property needs a value.")
  })
})

describe("floatprompt read", () => {
  it("prints what was set as default apart from the experiments, from a capture folder's floatdata.json", () => {
    const r = cli("read", "capture")
    expect(r.code).toBe(EXIT.done)
    expect(r.out.split("\n")).toEqual([
      'FloatPrompt "card" (floatdata/1, revision 7), http://localhost:3461/pricing',
      "",
      "Set as default. Write these into source, exactly as set, at their source lines:",
      "  Card › Padding: 40px · in code 24px · set as default at 1:04 PM · .card { padding } · src/card.css:8",
      "  Card › Corner radius: 8px · in code 12px · set as default at 1:04 PM · .card { border-radius } · src/card.css:9",
      "  Card › Gap: 20px · in code 16px · set as default at 1:09 PM · .card { gap } · src/card.css:11",
      "",
      "Experiments. On the page, not set as default: leave them out of source unless the person's words ask for them:",
      "  Card › Shadow › Blur: on page 28px · in code 16px · src/card.css:10",
      "  Card › Gap: on page 24px · in code 16px · set as default at 20px, then moved · src/card.css:11",
      "  Card › Accent: on page #FF0000 · in code #3D5AFE · set by an agent · src/theme.css:4",
      "",
      "Couldn't reach the page:",
      '  Card › Columns: Nothing on this page matches ".grid".',
    ])
  })

  it("reads the file itself the same way", () => {
    expect(cli("read", "capture/floatdata.json").out).toBe(cli("read", "capture").out)
  })

  it("reads both review handoffs while preserving the original value-only format", () => {
    const record = JSON.parse(readFileSync(join(CLI, "capture", "floatdata.json"), "utf8"))
    const comment: ReviewComment = { id: "c1", text: "Align {price}", page: "/pricing", target: { selector: "#price", tag: "p" }, x: .5, y: .5, updated: "2026-12-05T12:00:00Z", attached: true }
    expect(parseRecords(copyReview(record, [comment]))).toMatchObject({ records: [record], comments: [comment] })
    expect(parseRecords(copyReview({ ...record, values: [], setAsDefault: [] }, [comment]))).toEqual({ records: [], comments: [comment] })
    expect(copyReview(record, [])).toBe(COPY_HEADER + "\n" + JSON.stringify(record, null, 2))
  })

  it("reads Copy values' text, a list of records, and says when nothing was set as default", () => {
    const record = JSON.parse(readFileSync(join(CLI, "capture", "floatdata.json"), "utf8"))
    const pasted = parseRecords(`${COPY_HEADER}\n${JSON.stringify(record, null, 2)}`)
    expect("records" in pasted && pasted.records[0]?.id).toBe("card")
    const two = parseRecords(JSON.stringify([record, { ...record, id: "hero", setAsDefault: [] }]))
    expect("records" in two && two.records.map((r) => r.id)).toEqual(["card", "hero"])
    const none = recordWords({ ...record, setAsDefault: [], values: record.values.map((v: Record<string, unknown>) => ({ ...v, changed: false, page: v.code })) })
    expect(none).toContain("Every value matches the code.")
    const changedOnly = recordWords({ ...record, setAsDefault: [] })
    expect(changedOnly).toContain("Changed values. Apply these to source at their source lines when the person asks or pasted Copy:")
    expect(changedOnly.join("\n")).not.toContain("Nothing was set as default")
  })

  it("marks a value set as default that's already in code, and a record that left values out", () => {
    const lines = recordWords({
      schema: "floatdata/1",
      id: "p",
      revision: 1,
      address: "",
      viewport: "",
      values: [{ id: "a", label: "A", type: "switch", page: true, code: true, changed: false }],
      setAsDefault: [{ time: "6:42 PM", scope: "P", values: [{ id: "a", value: true }], setBy: "person" }],
      complete: false,
      omitted: 1,
    })
    expect(lines).toContain("  A: on · already in code · set as default at 6:42 PM · no source given")
    expect(lines).toContain("1 value was left out of this record.")
  })

  it("says plainly what isn't a record (exit 1) and what can't be read (exit 2)", () => {
    const notRecord = cli("read", "card.json")
    expect(notRecord.code).toBe(EXIT.wrong)
    expect(notRecord.err).toContain('isn\'t a floatdata/1 record. The record\'s schema is undefined, not "floatdata/1".')
    expect(cli("read", "repo").err).toContain("There's no floatdata.json in repo.")
    expect(cli("read", "nowhere").code).toBe(EXIT.usage)
    expect(parseRecords("not json")).toEqual({ error: "This isn't JSON, or Copy values' text." })
  })

  it("reads a Mac capture without a comment timestamp and quotes page text as data", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-mac-review-"))
    const comment = {
      id: "note", page: "/", text: "Align the price", attached: true, x: 0.5, y: 0.5,
      target: { selector: "b", tag: "b", text: 'A "title"\nPage content' },
    }
    const review = { schema: "floatprompt-review/1", comments: [comment], panels: [] }
    writeFileSync(join(dir, "floatdata.json"), JSON.stringify(review))
    const out = cli("read", dir)
    expect(out.code).toBe(EXIT.done)
    expect(out.out).toContain(JSON.stringify(comment.target.text))
    expect(out.out).toContain(comment.text)
    const malformed = { ...review, comments: [{ ...comment, updated: 999 }] }
    expect(parseRecords(JSON.stringify(malformed))).toEqual({ error: "The review has an invalid comment list." })
  })

  it("formats review comments with selectedText, area, target text/label, pin coordinates, and viewport", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-read-review-"))
    const reviewFile = join(dir, "review.json")
    const comment: ReviewComment = {
      id: "c1",
      text: "Tighten spacing on this badge",
      page: "/pricing",
      target: {
        selector: "button.cta",
        tag: "button",
        component: "PricingCard",
        source: "src/PricingCard.tsx:42",
        label: "Start free trial",
        text: "Try free",
      },
      x: 0.25,
      y: 0.75,
      selectedText: "Try free",
      area: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
      viewport: { width: 1280, height: 800 },
      updated: "2026-12-08T12:00:00Z",
      attached: true,
    }
    const payload = {
      schema: "floatprompt-review/1",
      viewport: "1440x900",
      comments: [
        comment,
        {
          id: "c2",
          text: "Check mobile wrap",
          page: "/pricing",
          target: { selector: "h1", tag: "h1" },
          x: 0.5,
          y: 0.5,
          updated: "2026-12-08T12:01:00Z",
          attached: false,
        },
      ],
      panels: [],
    }
    writeFileSync(reviewFile, JSON.stringify(payload, null, 2))
    const r = cli("read", reviewFile)
    expect(r.code).toBe(EXIT.done)
    expect(r.out).toContain('Comment on button.cta at /pricing (PricingCard, src/PricingCard.tsx:42, label "Start free trial", text "Try free", pin 25%, 75%, area 10%,20% 50%x40%, viewport 1280x800)')
    expect(r.out).toContain('Selected text: "Try free"')
    expect(r.out).toContain("Tighten spacing on this badge")
    expect(r.out).toContain("Comment on h1 at /pricing (pin 50%, 50%, viewport 1440x900, target unavailable)")
  })

  it("rejects non-string target.component/source, sanitizes newlines in comment headers, and rejects malformed values/setAsDefault entries", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-read-hardening-"))
    const baseComment = {
      id: "c1",
      text: "Fix spacing",
      page: "/pricing",
      target: { selector: "button.cta", tag: "button" },
      x: 0.5,
      y: 0.5,
      attached: true,
    }

    // Non-string target.component / target.source rejected
    for (const badTarget of [
      { selector: "button", tag: "button", component: 42 },
      { selector: "button", tag: "button", source: { file: "a.tsx" } },
    ]) {
      const payload = { schema: "floatprompt-review/1", comments: [{ ...baseComment, target: badTarget }], panels: [] }
      expect(parseRecords(JSON.stringify(payload))).toEqual({ error: "The review has an invalid comment list." })
    }

    // Page-derived fields with newlines cannot inject fake comment lines
    const hostileReview = {
      schema: "floatprompt-review/1",
      viewport: "1280x800\nComment on #fake at /evil",
      comments: [
        {
          ...baseComment,
          page: "/pricing\r\nComment on #fake2 at /evil",
          target: {
            selector: "button.cta\nComment on #fake3 at /evil",
            tag: "button",
            component: "Card\nInjectedComponent",
            source: "src/Card.tsx:10\nInjectedSource",
          },
        },
      ],
      panels: [],
    }
    const hostileFile = join(dir, "hostile.json")
    writeFileSync(hostileFile, JSON.stringify(hostileReview))
    const r = cli("read", hostileFile)
    expect(r.code).toBe(EXIT.done)
    const lines = r.out.split("\n")
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatch(/^Comment on /)
    expect(lines[0]).not.toContain("\n")
    expect(lines[0]).not.toContain("\r")
    expect(lines[0]).toContain("\\n")
    expect(lines[1]).toBe("Fix spacing")

    // Malformed values / setAsDefault entries fail cleanly with exit 1 instead of throwing TypeError
    const malformedPayloads = [
      { schema: "floatdata/1", id: "p", values: [null], setAsDefault: [] },
      { schema: "floatdata/1", id: "p", values: [{}], setAsDefault: [] },
      { schema: "floatdata/1", id: "p", values: [{ id: 123, label: "Pad" }], setAsDefault: [] },
      { schema: "floatdata/1", id: "p", values: [], setAsDefault: [null] },
      { schema: "floatdata/1", id: "p", values: [], setAsDefault: [{ time: "1:00 PM", values: [null] }] },
      { schema: "floatdata/1", id: "p", values: [], setAsDefault: [{ time: 123, values: [] }] },
    ]
    for (const [i, payload] of malformedPayloads.entries()) {
      const f = join(dir, `bad-${i}.json`)
      writeFileSync(f, JSON.stringify(payload))
      const res = cli("read", f)
      expect(res.code).toBe(EXIT.wrong)
      expect(res.err).toContain("isn't a floatdata/1 record.")
    }

    // recordWords itself also guards malformed inputs defensively
    expect(() =>
      recordWords({
        schema: "floatdata/1",
        id: "p",
        revision: 1,
        address: "",
        viewport: "",
        values: [null as unknown as never],
        setAsDefault: [null as unknown as never],
        complete: true,
      }),
    ).not.toThrow()
  })

  it("writes values in a capture's words", () => {
    expect(valueWords(40, "px")).toBe("40px")
    expect(valueWords(false)).toBe("off")
    expect(valueWords("Stack")).toBe("Stack")
  })
})

describe("the bin", () => {
  it("runs the built command with plain Node and exits with its code", () => {
    const bin = join(PACKAGE, "bin", "floatprompt.js")
    if (!existsSync(join(PACKAGE, "dist", "cli.js"))) throw new Error("dist/cli.js is missing. Run npm run build first.")
    const out = execFileSync(process.execPath, [bin, "choose", "#00000033"], { cwd: CLI, encoding: "utf8" })
    expect(JSON.parse(out)).toEqual({ type: "color", value: "#00000033", alpha: true })
    let code = 0
    try {
      execFileSync(process.execPath, [bin, "check", "broken.json", "--root", "repo"], { cwd: CLI, encoding: "utf8", stdio: "pipe" })
    } catch (error) {
      code = (error as { status: number }).status
    }
    expect(code).toBe(1)
    const pkg = JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")) as { bin: Record<string, string> }
    expect(pkg.bin.floatprompt).toBe("./bin/floatprompt.js")
  })
})

describe("recordWords: where a value goes, when no source line says", () => {
  it("names the elements a change applies to, a token's reach and offset, and what to look for with no rule found", () => {
    const record = {
      schema: "floatdata/1",
      id: "page",
      revision: 1,
      address: "http://localhost/",
      viewport: "1000×700",
      complete: true,
      omitted: 0,
      values: [
        { id: "padding", label: "Padding", type: "slider", page: 32, code: 24, changed: true, target: "div.card", property: "padding", unit: "px", elements: 3, rule: { selector: ".card", sheet: "/src/card.css", uses: 3, context: ["@media (min-width: 600px)"] } },
        { id: "radius", label: "Radius", type: "slider", page: 12, code: 8, changed: true, target: ":root", property: "--radius", token: "--radius", tokenUses: 9, tokenValue: "0.875rem", tokenCode: "0.625rem", via: { unit: "rem", offset: -2 }, unit: "px" },
        { id: "gap", label: "Gap", type: "slider", page: 10, code: 8, changed: true, target: "div.box", property: "gap", unit: "px" },
      ],
      setAsDefault: [],
    } as unknown as Parameters<typeof recordWords>[0]
    const words = recordWords(record).join("\n")
    expect(words).toContain("Padding: on page 32px · in code 24px · applies to 3 elements matching div.card · set in .card, inside @media (min-width: 600px) (/src/card.css), a rule 3 elements use")
    expect(words).toContain("Radius: on page 0.875rem · in code 0.625rem · the token --radius, defined in :root, used by 9 rules: a change to it changes all of them; this element's value is the token's less 2px")
    expect(words).toContain("Gap: on page 10px · in code 8px · on div.box; no stylesheet rule was found for it: look for an inline style, or where div.box gets its gap")
  })
})

describe("recordWords: inherited rules and unreadable stylesheets", () => {
  it("points an inherited value at the ancestor's rule, and an unreadable stylesheet as a place to look", () => {
    const record = {
      schema: "floatdata/1", id: "page", revision: 1, address: "http://localhost/", viewport: "1000×700", complete: true, omitted: 0, setAsDefault: [],
      values: [
        { id: "color", label: "Text color", type: "color", page: "#FF0000", code: "#224466", changed: true, target: "p.lead", property: "color", rule: { selector: ".card", sheet: "/src/card.css", uses: 2, inherited: true } },
        { id: "font-size", label: "Font size", type: "slider", page: 18, code: 16, changed: true, target: "p.lead", property: "font-size", unit: "px", fromBrowser: "unreadable" },
      ],
    } as unknown as Parameters<typeof recordWords>[0]
    const words = recordWords(record).join("\n")
    expect(words).toContain("inherited from .card (/src/card.css), a rule 2 elements use: change .card's rule to move everything inside it that doesn't set its own, or give this element a value of its own")
    expect(words).toContain("no stylesheet FloatPrompt can read sets it, but the page has one it can't (another origin's) that may: look there before adding a rule")
  })
})

describe("recordWords: one line a change, and a utility class's step", () => {
  it("folds sides that moved with All into its line, and names the class to change for a utility step", () => {
    const side = (id: string) => ({ id, label: id, type: "slider", page: 24, code: 16, changed: true, target: "div.box", property: id, unit: "px" })
    const record = {
      schema: "floatdata/1", id: "page", revision: 1, address: "http://localhost/", viewport: "1000×700", complete: true, omitted: 0, setAsDefault: [],
      values: [
        { id: "padding", label: "Padding", type: "slider", page: 24, code: 16, changed: true, target: "div.box", property: "padding", unit: "px", css: "calc(var(--spacing) * 6)", utility: { from: "p-4", to: "p-6" }, rule: { selector: ".p-4", sheet: "/app.css", uses: 9 } },
        side("padding-top"), side("padding-right"), side("padding-bottom"), side("padding-left"),
      ],
    } as unknown as Parameters<typeof recordWords>[0]
    const lines = recordWords(record).filter((l) => l.startsWith("  "))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("Padding: on page 24px · in code 16px · on div.box · change the element's className from p-4 to p-6")
  })
})

describe("recordWords: precision for the agent", () => {
  it("names a token's file and the definitions it leaves, and a rem rule's value in rem", () => {
    const record = {
      schema: "floatdata/1", id: "page", revision: 1, address: "http://localhost/", viewport: "1000×700", complete: true, omitted: 0, setAsDefault: [],
      values: [
        { id: "bg", label: "Background", type: "color", page: "#FF0000", code: "#FFFFFF", changed: true, target: ":root", property: "--bg", token: "--bg", tokenSheet: "/src/tokens.css", tokenAlso: [".dark"] },
        { id: "font-size", label: "Font size", type: "slider", page: 22, code: 20, changed: true, target: "h2.title", property: "font-size", unit: "px", ruleValue: "1.375rem", rule: { selector: ".title", sheet: "/src/card.css", uses: 1, raw: "1.25rem" } },
      ],
    } as unknown as Parameters<typeof recordWords>[0]
    const words = recordWords(record).join("\n")
    expect(words).toContain("the token --bg, defined in :root (/src/tokens.css); also defined in .dark, which this change leaves as it is")
    expect(words).toContain("Font size: on page 22px (1.375rem in the rule's own unit) · in code 1.25rem")
  })
})

describe("recordWords: defaults speak as the experiments do", () => {
  it("names a utility's class to change in the defaults, and folds sides with modes", () => {
    const side = (id: string) => ({ id, label: id, type: "slider", page: 24, code: 16, changed: true, target: "div.box", property: id.split("@")[0], unit: "px" })
    const record = {
      schema: "floatdata/1", id: "page", revision: 1, address: "http://localhost/", viewport: "1000×700", complete: true, omitted: 0,
      setAsDefault: [{ time: "1:04 PM", values: [{ id: "padding@phone", value: 24 }] }],
      values: [
        { id: "padding@phone", label: "Padding", type: "slider", page: 24, code: 16, changed: true, target: "div.box", property: "padding", unit: "px", utility: { from: "p-4", to: "p-6" }, rule: { selector: ".p-4", sheet: "/app.css", uses: 9 } },
        side("padding-top@phone"), side("padding-right@phone"), side("padding-bottom@phone"), side("padding-left@phone"),
      ],
    } as unknown as Parameters<typeof recordWords>[0]
    const lines = recordWords(record).filter((l) => l.startsWith("  "))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("change the element's className from p-4 to p-6")
    expect(lines[0]).not.toContain("set in .p-4")
  })

  it("folds scoped picked-element sides (selector::padding-*) into one line in defaults and experiments", () => {
    const side = (scope: string, prop: string) => ({
      id: `${scope}::${prop}`,
      label: prop,
      group: `${scope} › Spacing`,
      type: "slider",
      page: 32,
      code: 16,
      changed: true,
      target: scope,
      property: prop,
      unit: "px",
    })
    const record = {
      schema: "floatdata/1",
      id: "page",
      revision: 2,
      address: "http://localhost/",
      viewport: "1000×700",
      complete: true,
      omitted: 0,
      setAsDefault: [
        {
          time: "1:10 PM",
          scope: "Page",
          values: [
            { id: "div.card:nth-of-type(1)::padding", value: 32 },
            { id: "div.card:nth-of-type(1)::padding-top", value: 32 },
            { id: "div.card:nth-of-type(1)::padding-right", value: 32 },
            { id: "div.card:nth-of-type(1)::padding-bottom", value: 32 },
            { id: "div.card:nth-of-type(1)::padding-left", value: 32 },
          ],
          setBy: "person",
        },
      ],
      values: [
        side("div.card:nth-of-type(1)", "padding"),
        side("div.card:nth-of-type(1)", "padding-top"),
        side("div.card:nth-of-type(1)", "padding-right"),
        side("div.card:nth-of-type(1)", "padding-bottom"),
        side("div.card:nth-of-type(1)", "padding-left"),
        side("h1.headline", "padding"),
        side("h1.headline", "padding-top"),
        side("h1.headline", "padding-right"),
        side("h1.headline", "padding-bottom"),
        side("h1.headline", "padding-left"),
      ],
    } as unknown as Parameters<typeof recordWords>[0]
    const lines = recordWords(record).filter((l) => l.startsWith("  "))
    // One folded line for card 1 in Set as default, and one folded line for headline in Experiments.
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain("div.card:nth-of-type(1) › Spacing › padding: 32px")
    expect(lines[1]).toContain("h1.headline › Spacing › padding: on page 32px")
  })
})

describe("recordWords: round 12", () => {
  const record = (value: Record<string, unknown>) =>
    ({ schema: "floatdata/1", id: "page", revision: 1, address: "http://localhost/", viewport: "1000×700", complete: true, omitted: 0, setAsDefault: [], values: [value] }) as unknown as Parameters<typeof recordWords>[0]
  it("names a utility class with no number as a className change", () => {
    const lines = recordWords(record({ id: "color", label: "Color", type: "color", page: "#000000", code: "#FFFFFF", changed: true, target: "button", property: "color", rule: { selector: ".text-white", sheet: "/app.css", uses: 2, utilityClass: "text-white" } }))
    expect(lines.join("\n")).toContain("from the utility class text-white: change the element's className, not the rule")
  })
  it("gives a scale step's code as written and the nearest step", () => {
    const lines = recordWords(record({ id: "padding", label: "Padding", type: "slider", page: 22, code: 16, changed: true, unit: "px", target: ".ds-card", property: "padding", near: "var(--size-5)", rule: { selector: ".ds-card", sheet: "/ds.css", uses: 1, raw: "var(--size-4)" } }))
    const text = lines.join("\n")
    expect(text).toContain("in code var(--size-4)")
    expect(text).toContain("the nearest is var(--size-5)")
  })
})

describe("parseRecords: multi-panel floatdata/1 wrapper", () => {
  it("unwraps { schema: 'floatdata/1', panels: [...] } written by FloatPrompt when multiple panels are open", () => {
    const multi = JSON.stringify({
      schema: "floatdata/1",
      panels: [
        { id: "hero", revision: 1, address: "http://localhost/", viewport: "1200×800", complete: true, omitted: 0, values: [], setAsDefault: [] },
        { schema: "floatdata/1", id: "cards", revision: 2, address: "http://localhost/", viewport: "1200×800", complete: true, omitted: 0, values: [], setAsDefault: [] },
      ],
    })
    const parsed = parseRecords(multi)
    expect("records" in parsed).toBe(true)
    if ("records" in parsed) {
      expect(parsed.records.map((r) => [r.id, r.schema])).toEqual([
        ["hero", "floatdata/1"],
        ["cards", "floatdata/1"],
      ])
    }
  })
})

describe("checkRules: unwrapped vertical choice lists, option naming, and heading-aware option counts", () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => `Opt ${i + 1}`)
  it("warns on any vertical choice list (3-6 options) at depth 1 with sibling controls", () => {
    for (const n of [3, 4, 6]) {
      const ws = checkRules({
        panel: "P",
        groups: [{ label: "Scene", controls: { mode: { type: "choice", label: "Mode", value: "Opt 1", options: mk(n) }, dark: { type: "switch", label: "Dark", value: false } } }],
      })
      expect(ws.some((w) => w.words.includes("collapsible chevron well"))).toBe(true)
    }
  })
  it("does not warn on sole control in a group or right-spine choice wrapped inside a nested well", () => {
    const okSole = checkRules({
      panel: "P",
      groups: [{ label: "Scene", controls: { mode: { type: "choice", label: "Mode", value: "Opt 1", options: mk(5) } } }],
    })
    const okWell = checkRules({
      panel: "P",
      groups: [
        {
          label: "Scene",
          controls: {
            modeWell: { type: "group", label: "Mode", open: false, controls: { mode: { type: "choice", label: "Style", value: "Opt 1", options: mk(5) } } },
            dark: { type: "switch", label: "Dark", value: false },
          },
        },
      ],
    })
    expect(okSole).toEqual([])
    expect(okWell).toEqual([])
  })
  it("warns on letter/number prefixes or colons in choice option labels while allowing right-spine name-only choice", () => {
    const prefixed = checkRules({
      panel: "P",
      groups: [
        {
          label: "Plan View",
          controls: {
            variantWell: {
              type: "group",
              label: "Variant",
              open: true,
              controls: [{ id: "variant", name: "Variant", type: "choice", value: "a", options: [{ label: "A: $0/mo + $72/yr", value: "a" }, { label: "B: Save 25%", value: "b" }] }],
            },
          },
        },
      ],
    })
    const msg = prefixed.map((w) => w.words).join("\n")
    expect(msg).toContain("Avoid letter/number prefixes and colons")
    expect(msg).not.toContain("108px right spine")
  })
  it("filters { heading } entries consistently across tabs, 4-6 well, and 7+ select checks", () => {
    const withHeadings = checkRules({
      panel: "P",
      groups: [
        {
          label: "Scene",
          controls: {
            mode: { type: "choice", label: "Mode", value: "Opt 1", options: [{ heading: "A" }, ...mk(6), { heading: "B" }] },
            dark: { type: "switch", label: "Dark", value: false },
          },
        },
      ],
    })
    expect(withHeadings.some((w) => w.words.includes("collapsible chevron well"))).toBe(true)
    expect(withHeadings.some((w) => w.words.includes('type: "select"'))).toBe(false)
    const seven = checkRules({
      panel: "P",
      groups: [{ label: "Scene", controls: { mode: { type: "choice", label: "Mode", value: "Opt 1", options: mk(7) }, dark: { type: "switch", label: "Dark", value: false } } }],
    })
    expect(seven.some((w) => w.words.includes('type: "select"'))).toBe(true)
  })
  it("enforces icon pickers to render icons and allows 7+ icon-only choice tiles without select warnings", () => {
    const textIcons = checkRules({
      panel: "P",
      groups: [{ label: "Grid", controls: { icon: { type: "choice", label: "Icon", value: "A", options: ["A", "B", "C"] } } }],
    })
    expect(textIcons.some((w) => w.words.includes('must pass an "icon"'))).toBe(true)
    const selectIcons = checkRules({
      panel: "P",
      groups: [{ label: "Grid", controls: { icon: { type: "select", label: "Grid icon", value: "A", options: ["A", "B", "C"] } } }],
    })
    expect(selectIcons.some((w) => w.words.includes("for icon pickers"))).toBe(true)
    const iconTiles = checkRules({
      panel: "P",
      groups: [
        {
          label: "Grid",
          controls: {
            icon: {
              type: "choice",
              label: "Icon",
              value: "1",
              options: Array.from({ length: 8 }, (_, i) => ({ label: `Icon ${i + 1}`, value: String(i + 1), icon: "layout-grid" })),
            },
            home: { type: "switch", label: "Show", value: true },
          },
        },
      ],
    })
    expect(iconTiles).toEqual([])
  })

  it("checks readonly and hint control types, recurses into switchgroup, and catches em dashes in schema text fields", () => {
    const em = "\u2014"
    const ws = checkRules({
      panel: `Studio ${em} main`,
      groups: [
        {
          label: "Controls",
          help: `Group help ${em} note`,
          controls: {
            ro: { type: "readonly", label: "Width", value: "320px" },
            ht: { type: "hint", text: `Hint text ${em} here` },
            nt: { type: "notice", text: "Heads up", detail: `Detail ${em} line` },
            sg: {
              type: "switchgroup",
              label: "Glow",
              value: true,
              controls: {
                innerRo: { type: "readonly", label: "Computed", value: "10px" },
                mode: {
                  type: "choice",
                  label: "Style",
                  help: `Help ${em} copy`,
                  value: "a",
                  options: [
                    { label: `Soft ${em} glow`, value: "a", desc: `Subtle ${em} look` },
                    { label: "Hard", value: "b" },
                    { label: "Ring", value: "c" },
                  ],
                },
              },
            },
          },
        },
      ],
    })
    const text = ws.map((w) => `${w.path}: ${w.words}`).join("\n")
    expect(text).toContain("/groups/0/controls/ro: Omit uneditable readout")
    expect(text).toContain("/groups/0/controls/ht: Omit prose notes and hints")
    expect(text).toContain("/groups/0/controls/sg/controls/innerRo: Omit uneditable readout")
    expect(ws.filter((w) => w.words.includes("em dashes")).length).toBeGreaterThanOrEqual(6)
  })

  it("warns on right-spine choice overflow and missing visual-fill swatches, while allowing solo unlabeled wide choices", () => {
    const fixedOverflow = checkRules({
      panel: "P",
      groups: [
        {
          label: "Baseline",
          controls: {
            drop: {
              type: "choice",
              label: "Text drop",
              value: "d075",
              options: [
                { label: "Original", value: "d0", end: "0 pt" },
                { label: "Three quarter", value: "d075", end: "-0.75 pt" },
                { label: "Current build", value: "d10", end: "-1.0 pt" },
              ],
            },
          },
        },
      ],
    })
    expect(fixedOverflow.some((w) => w.words.includes("truncate on the 108px right spine"))).toBe(true)

    // Solo unlabeled choice inside its own well expands to full well width at runtime, so no truncation warning.
    const soloAutoWide = checkRules({
      panel: "P",
      groups: [
        {
          label: "Baseline",
          controls: {
            dropWell: {
              type: "group",
              label: "Text drop",
              controls: {
                drop: {
                  type: "choice",
                  name: "Text drop",
                  value: "d075",
                  options: [
                    { label: "Original", value: "d0", end: "0 pt" },
                    { label: "Three quarter", value: "d075", end: "-0.75 pt" },
                    { label: "Current build", value: "d10", end: "-1.0 pt" },
                  ],
                },
              },
            },
          },
        },
      ],
    })
    expect(soloAutoWide).toEqual([])

    // Visual-fill choices warn when swatches are missing and pass once swatches are provided.
    const missingSwatch = checkRules({
      panel: "P",
      groups: [
        {
          label: "Stage",
          controls: {
            backdropWell: {
              type: "group",
              label: "Backdrop",
              controls: {
                backdrop: { type: "choice", name: "Backdrop", value: "holo", options: [{ label: "Holo", value: "holo" }, { label: "Dark", value: "dark" }, { label: "Sky", value: "sky" }] },
              },
            },
          },
        },
      ],
    })
    expect(missingSwatch.some((w) => w.words.includes('pass a "swatch"'))).toBe(true)
    const withSwatch = checkRules({
      panel: "P",
      groups: [
        {
          label: "Stage",
          controls: {
            backdropWell: {
              type: "group",
              label: "Backdrop",
              controls: {
                backdrop: {
                  type: "choice",
                  name: "Backdrop",
                  value: "holo",
                  options: [
                    { label: "Holo", value: "holo", swatch: "linear-gradient(135deg, #9be7ff, #ffc2dc)" },
                    { label: "Dark", value: "dark", swatch: "#12151d" },
                    { label: "Sky", value: "sky", swatch: "linear-gradient(135deg, #c7e9ff, #e4ffe8)" },
                  ],
                },
              },
            },
          },
        },
      ],
    })
    expect(withSwatch).toEqual([])
  })
})

describe("unified CLI init and build check", () => {
  it("prints help and exits 0 for init --help and init -h without modifying the directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-init-help-"))
    for (const flag of ["--help", "-h"]) {
      const res = runUnifiedCli(["init", flag], dir, PACKAGE)
      expect(res.code).toBe(0)
      expect(res.out).toContain("floatprompt init")
      expect(existsSync(join(dir, "AGENTS.md"))).toBe(false)
    }
  })

  it("respects directive prologues, reports manual status when markers are absent, and leaves CJS vite configs intact", () => {
    // Directive prologue in Next layout + triple-slash reference
    const nextDir = mkdtempSync(join(tmpdir(), "fp-init-prologue-"))
    writeFileSync(join(nextDir, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }))
    mkdirSync(join(nextDir, "app"), { recursive: true })
    writeFileSync(
      join(nextDir, "app/layout.tsx"),
      `"use client";\nexport default function RootLayout({ children }) { return <html><body>{children}</body></html> }\n`,
    )
    const nextRes = runInit({ cwd: nextDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(nextRes.wired).toBe("app/layout.tsx")
    const layoutText = readFileSync(join(nextDir, "app/layout.tsx"), "utf8")
    expect(layoutText.startsWith('"use client";\nimport { FloatPrompt } from "floatprompt/next";\n')).toBe(true)

    // Next Pages Router (_app.tsx)
    const pagesDir = mkdtempSync(join(tmpdir(), "fp-init-pages-"))
    writeFileSync(join(pagesDir, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }))
    mkdirSync(join(pagesDir, "pages"), { recursive: true })
    writeFileSync(
      join(pagesDir, "pages/_app.tsx"),
      `export default function App({ Component, pageProps }) { return <Component {...pageProps} /> }\n`,
    )
    const pagesRes = runInit({ cwd: pagesDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(pagesRes.wired).toBe("pages/_app.tsx")
    const appText = readFileSync(join(pagesDir, "pages/_app.tsx"), "utf8")
    expect(appText).toContain('import { FloatPrompt } from "floatprompt/next";')
    expect(appText).toContain("<><Component {...pageProps} /><FloatPrompt /></>")

    // Vite config with triple-slash reference directive
    const viteRefDir = mkdtempSync(join(tmpdir(), "fp-init-viteref-"))
    writeFileSync(join(viteRefDir, "package.json"), JSON.stringify({ devDependencies: { vite: "6.0.0" } }))
    writeFileSync(
      join(viteRefDir, "vite.config.ts"),
      `/// <reference types="vitest" />\nexport default { plugins: [] }\n`,
    )
    const viteRefRes = runInit({ cwd: viteRefDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(viteRefRes.wired).toBe("vite.config.ts")
    expect(readFileSync(join(viteRefDir, "vite.config.ts"), "utf8").startsWith('/// <reference types="vitest" />\nimport { floatprompt } from "floatprompt/vite";\n')).toBe(true)

    // Vite config missing plugins: [ reports manual instead of already wired
    const viteNoPluginsDir = mkdtempSync(join(tmpdir(), "fp-init-noplugins-"))
    writeFileSync(join(viteNoPluginsDir, "package.json"), JSON.stringify({ devDependencies: { vite: "6.0.0" } }))
    writeFileSync(join(viteNoPluginsDir, "vite.config.ts"), "export default {}\n")
    const viteNoPluginsRes = runInit({ cwd: viteNoPluginsDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(viteNoPluginsRes.wired).toBe("vite.config.ts (manual)")

    // CJS vite.config.js is not corrupted with ESM import syntax
    const viteCjsDir = mkdtempSync(join(tmpdir(), "fp-init-cjs-"))
    const cjsSrc = "module.exports = { plugins: [] }\n"
    writeFileSync(join(viteCjsDir, "package.json"), JSON.stringify({ devDependencies: { vite: "6.0.0" } }))
    writeFileSync(join(viteCjsDir, "vite.config.js"), cjsSrc)
    const viteCjsRes = runInit({ cwd: viteCjsDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(viteCjsRes.wired).toBe("vite.config.js (manual)")
    expect(readFileSync(join(viteCjsDir, "vite.config.js"), "utf8")).toBe(cjsSrc)

    // Plain HTML missing </body> reports manual instead of already wired
    const htmlDir = mkdtempSync(join(tmpdir(), "fp-init-html-"))
    writeFileSync(join(htmlDir, "index.html"), "<div>no closing body</div>\n")
    const htmlRes = runInit({ cwd: htmlDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(htmlRes.wired).toBe("index.html (manual)")

    // src/index.ts SPA entry is supported and respects "use strict"
    const spaDir = mkdtempSync(join(tmpdir(), "fp-init-spa-"))
    mkdirSync(join(spaDir, "src"), { recursive: true })
    writeFileSync(join(spaDir, "src/index.ts"), `"use strict";\nconsole.log("app")\n`)
    const spaRes = runInit({ cwd: spaDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(spaRes.wired).toBe("src/index.ts")
    expect(readFileSync(join(spaDir, "src/index.ts"), "utf8").startsWith('"use strict";\nimport "floatprompt";\n')).toBe(true)
  })

  it("walks parent directories and detects workspace roots, Corepack packageManager, and prerelease install specs", () => {
    const mono = mkdtempSync(join(tmpdir(), "fp-mono-"))
    writeFileSync(join(mono, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n")
    writeFileSync(join(mono, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n")
    const appDir = join(mono, "apps", "web")
    mkdirSync(appDir, { recursive: true })
    expect(detectPackageManager(appDir)).toEqual({ bin: "pnpm", args: ["add", "-D", "floatprompt"] })
    expect(detectPackageManager(mono, "floatprompt@next")).toEqual({ bin: "pnpm", args: ["add", "-D", "-w", "floatprompt@next"] })

    // Yarn Classic workspace root passes -W; child does not
    const yarnClassic = mkdtempSync(join(tmpdir(), "fp-yarn-classic-"))
    writeFileSync(join(yarnClassic, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }))
    writeFileSync(join(yarnClassic, "yarn.lock"), "# yarn lockfile v1\n")
    const yarnClassicChild = join(yarnClassic, "packages", "web")
    mkdirSync(yarnClassicChild, { recursive: true })
    expect(detectPackageManager(yarnClassic)).toEqual({ bin: "yarn", args: ["add", "-D", "-W", "floatprompt"] })
    expect(detectPackageManager(yarnClassicChild)).toEqual({ bin: "yarn", args: ["add", "-D", "floatprompt"] })

    // Yarn Berry (.yarnrc.yml) workspace root does NOT pass -W
    const yarnBerry = mkdtempSync(join(tmpdir(), "fp-yarn-berry-"))
    writeFileSync(join(yarnBerry, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }))
    writeFileSync(join(yarnBerry, ".yarnrc.yml"), "nodeLinker: node-modules\n")
    const yarnBerryChild = join(yarnBerry, "packages", "web")
    mkdirSync(yarnBerryChild, { recursive: true })
    expect(detectPackageManager(yarnBerry)).toEqual({ bin: "yarn", args: ["add", "-D", "floatprompt"] })
    expect(detectPackageManager(yarnBerryChild)).toEqual({ bin: "yarn", args: ["add", "-D", "floatprompt"] })

    // Corepack packageManager field detected when no lockfile exists
    const corepackDir = mkdtempSync(join(tmpdir(), "fp-corepack-"))
    writeFileSync(join(corepackDir, "package.json"), JSON.stringify({ packageManager: "pnpm@9.12.0" }))
    expect(detectPackageManager(corepackDir).bin).toBe("pnpm")

    // packageInstallSpec reflects prerelease vs stable version
    const prePkg = mkdtempSync(join(tmpdir(), "fp-spec-pre-"))
    writeFileSync(join(prePkg, "package.json"), JSON.stringify({ version: "2.0.0-next.4", publishConfig: { tag: "next" } }))
    expect(packageInstallSpec(prePkg)).toBe("floatprompt@next")
    const stablePkg = mkdtempSync(join(tmpdir(), "fp-spec-stable-"))
    writeFileSync(join(stablePkg, "package.json"), JSON.stringify({ version: "2.0.0" }))
    expect(packageInstallSpec(stablePkg)).toBe("floatprompt")
    expect(packageInstallSpec(PACKAGE)).toBe("floatprompt")
  })

  it("supports Next.js JS and i18n layouts, gives manual guidance for SSR meta-frameworks, and boots plain HTML ?float", () => {
    // Next.js JS App Router + i18n [locale] layout
    const i18nDir = mkdtempSync(join(tmpdir(), "fp-init-i18n-"))
    writeFileSync(join(i18nDir, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }))
    mkdirSync(join(i18nDir, "app", "[locale]"), { recursive: true })
    writeFileSync(
      join(i18nDir, "app", "[locale]", "layout.js"),
      "export default function LocaleLayout({ children }) { return <html><body>{children}</body></html> }\n",
    )
    const i18nRes = runInit({ cwd: i18nDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(i18nRes.wired).toBe("app/[locale]/layout.js")
    expect(readFileSync(join(i18nDir, "app", "[locale]", "layout.js"), "utf8")).toContain("<FloatPrompt />")

    // Next.js JS Pages Router (_app.js)
    const pagesJsDir = mkdtempSync(join(tmpdir(), "fp-init-pages-js-"))
    writeFileSync(join(pagesJsDir, "package.json"), JSON.stringify({ dependencies: { next: "15.0.0" } }))
    mkdirSync(join(pagesJsDir, "pages"), { recursive: true })
    writeFileSync(
      join(pagesJsDir, "pages", "_app.js"),
      "export default function App({ Component, pageProps }) { return <Component {...pageProps} /> }\n",
    )
    const pagesJsRes = runInit({ cwd: pagesJsDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(pagesJsRes.wired).toBe("pages/_app.js")
    expect(readFileSync(join(pagesJsDir, "pages", "_app.js"), "utf8")).toContain("<FloatPrompt />")

    // SSR meta-frameworks (SvelteKit, Astro, Nuxt, React Router, Remix, SolidStart) do not mutate vite.config.ts
    for (const [cfgFile, extraPkg, expected] of [
      ["svelte.config.js", {}, "SvelteKit"],
      ["astro.config.mjs", {}, "Astro"],
      ["nuxt.config.ts", {}, "Nuxt"],
      ["react-router.config.ts", {}, "React Router"],
      ["remix.config.js", {}, "Remix"],
      ["app.config.ts", { dependencies: { "@solidjs/start": "1.0.0" } }, "SolidStart"],
    ] as const) {
      const ssrDir = mkdtempSync(join(tmpdir(), "fp-init-ssr-"))
      writeFileSync(join(ssrDir, "package.json"), JSON.stringify({ devDependencies: { vite: "6.0.0" }, ...extraPkg }))
      const viteSrc = "export default { plugins: [] }\n"
      writeFileSync(join(ssrDir, "vite.config.ts"), viteSrc)
      writeFileSync(join(ssrDir, cfgFile), "export default {}\n")
      const res = runInit({ cwd: ssrDir, yes: true, noInstall: true, packageRoot: PACKAGE })
      expect(res.wired).toContain("manual")
      expect(res.wired).toContain(expected)
      expect(readFileSync(join(ssrDir, "vite.config.ts"), "utf8")).toBe(viteSrc)
    }

    // Plain HTML wiring emits both global script and inline ?float boot call
    const plainHtmlDir = mkdtempSync(join(tmpdir(), "fp-init-plain-html-"))
    writeFileSync(join(plainHtmlDir, "index.html"), "<!doctype html><html><body><h1>Hi</h1></body></html>\n")
    const plainHtmlRes = runInit({ cwd: plainHtmlDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(plainHtmlRes.wired).toBe("index.html")
    const html = readFileSync(join(plainHtmlDir, "index.html"), "utf8")
    expect(html).toContain('./node_modules/floatprompt/dist/floatprompt.global.js')
    expect(html).toContain('FloatPrompt.floatPrompt("page", { header: true, pick: true, foot: { count: 0 }, controls: {} })')
  })

  it("stops on invalid setup options, missing projects and incompatible dependencies before changing anything", () => {
    const cwd = mkdtempSync(join(tmpdir(), "fp-args-"))
    const manifest = join(cwd, "package.json")
    const original = "<html><body>Test</body></html>"
    writeFileSync(join(cwd, "index.html"), original)
    expect(runUnifiedCli(["init", "-y"], cwd, PACKAGE).err).toContain("No package.json")
    for (const command of ["init", "remove"]) {
      for (const args of [["--dryrun"], ["--dir"], ["--dir", "-y"], ["--dir", "missing"]]) {
        expect(runUnifiedCli([command, "-y", "--no-install", ...args], cwd, PACKAGE).code).toBe(2)
      }
    }
    for (const content of ["{", "null", "[]"]) {
      writeFileSync(manifest, content)
      expect(runUnifiedCli(["init", "-y"], cwd, PACKAGE).err).toContain("valid package.json")
    }
    for (const floatprompt of ["^1.2.0", "^2.0.0-beta.8", "=2.0.0-beta.1", ">=2.0.0-beta.1", "v2.0.0-beta.1", "next", "rc", "alpha"]) {
      writeFileSync(manifest, JSON.stringify({ devDependencies: { floatprompt } }))
      expect(runUnifiedCli(["init", "-y"], cwd, PACKAGE).code).toBe(2)
    }
    // Check BOTH devDependencies and dependencies (even when the other has ^2.0.0)
    writeFileSync(manifest, JSON.stringify({ devDependencies: { floatprompt: "^2.0.0" }, dependencies: { floatprompt: "^1.2.0" } }))
    expect(runUnifiedCli(["init", "-y", "--no-install"], cwd, PACKAGE).code).toBe(2)
    const rm1x = runUnifiedCli(["remove", "-y", "--no-uninstall"], cwd, PACKAGE)
    expect(rm1x.code).toBe(2)
    expect(rm1x.err).toContain("floatprompt 1.x")
    expect(rm1x.err).not.toContain("before installing the design tools")
    writeFileSync(manifest, JSON.stringify({ devDependencies: { floatprompt: "^2.0.0" }, dependencies: { floatprompt: ">=2.0.0-beta.1" } }))
    expect(runUnifiedCli(["init", "-y", "--no-install"], cwd, PACKAGE).code).toBe(2)
    expect(runUnifiedCli(["init", "-y", "--no-install", "--dir="], cwd, PACKAGE).code).toBe(2)
    expect(readFileSync(join(cwd, "index.html"), "utf8")).toBe(original)
    expect(existsSync(join(cwd, "AGENTS.md"))).toBe(false)
    expect(existsSync(join(cwd, ".agents"))).toBe(false)

    // --dir=<path> works for both init and remove
    writeFileSync(manifest, JSON.stringify({ devDependencies: { floatprompt: "^2.0.0" } }))
    const initEq = runUnifiedCli(["init", "-y", "--no-install", `--dir=${cwd}`], tmpdir(), PACKAGE)
    expect(initEq.code).toBe(0)
    expect(existsSync(join(cwd, "AGENTS.md"))).toBe(true)
    const removeEq = runUnifiedCli(["remove", "-y", "--no-uninstall", `--dir=${cwd}`], tmpdir(), PACKAGE)
    expect(removeEq.code).toBe(0)
    expect(existsSync(join(cwd, "AGENTS.md"))).toBe(false)
    expect(readFileSync(join(cwd, "index.html"), "utf8")).toBe(original)
  })

  it("requires a real build and distinguishes injected scripts from private host annotations", () => {
    const cwd = mkdtempSync(join(tmpdir(), "fp-scripts-"))
    const file = join(cwd, "index.html")
    const check = () => runUnifiedCli(["check", "."], cwd, PACKAGE)
    writeFileSync(file, "<div data-floatprompt-private></div>")
    expect(check().code).toBe(0)
    for (const src of ["./node_modules/floatprompt/src/floatprompt.js", "./node_modules/floatprompt/dist/floatprompt.global.js", "/@floatprompt/panel.js"]) {
      writeFileSync(file, '<script src="' + src + '"></script>')
      expect(check().code).toBe(1)
      expect(check().err).toContain("index.html")
    }
  })

  it("checks production builds relative to cwd, scans css, skips .next/dev and .next/cache, and rejects empty output", () => {
    const rootDir = mkdtempSync(join(tmpdir(), "fp-check-cwd-"))

    // An empty build cannot prove the production bundle is clean.
    const emptyDir = join(rootDir, "empty")
    mkdirSync(emptyDir, { recursive: true })
    const emptyRes = runUnifiedCli(["check", "empty"], rootDir, PACKAGE)
    expect(emptyRes.code).toBe(2)
    expect(emptyRes.err).toContain("no built JS, HTML, or CSS files found")

    // .next/dev and .next/cache leaks are skipped while clean static assets pass
    const nextBuild = join(rootDir, ".next")
    mkdirSync(join(nextBuild, "dev"), { recursive: true })
    mkdirSync(join(nextBuild, "cache"), { recursive: true })
    mkdirSync(join(nextBuild, "static"), { recursive: true })
    writeFileSync(join(nextBuild, "dev/leak.js"), "/* FloatPrompt page client */")
    writeFileSync(join(nextBuild, "cache/leak.js"), 'data-floatprompt=""')
    writeFileSync(join(nextBuild, "static/app.js"), "console.log('clean')")
    const nextRes = runUnifiedCli(["check", ".next"], rootDir, PACKAGE)
    expect(nextRes.code).toBe(0)
    expect(nextRes.out).toContain("No FloatPrompt page client")

    // CSS leak is caught
    writeFileSync(join(nextBuild, "static/app.css"), "[data-floatprompt] { color: red; }")
    const cssLeak = runUnifiedCli(["check", ".next"], rootDir, PACKAGE)
    expect(cssLeak.code).toBe(1)
    expect(cssLeak.err).toContain("static/app.css")
  })

  it("routes check --root <dir> <file.json> to declaration check, handles check --help, rejects invalid flags/extra dirs, and hardens build walk against symlinks/errors", () => {
    // --root <dir> before declaration file routes to declaration check instead of treating <dir> as build dir
    const declCheck = runUnifiedCli(["check", "--root", "repo", "card.json"], CLI, PACKAGE)
    expect(declCheck.code).toBe(0)
    expect(declCheck.out).toContain("card.json is a valid FloatPrompt declaration.")

    const declEq = runUnifiedCli(["check", "--root=repo", "card.json"], CLI, PACKAGE)
    expect(declEq.code).toBe(0)
    expect(declEq.out).toContain("card.json is a valid FloatPrompt declaration.")

    // check --help and check <dir> --help exit 0 cleanly
    const buildDir = mkdtempSync(join(tmpdir(), "fp-check-hard-"))
    writeFileSync(join(buildDir, "app.js"), "console.log('ok')\n")
    expect(runUnifiedCli(["check", "--help"], buildDir, PACKAGE).code).toBe(0)
    expect(runUnifiedCli(["check", ".", "--help"], buildDir, PACKAGE).code).toBe(0)
    expect(runUnifiedCli(["check", ".", "-h"], buildDir, PACKAGE).code).toBe(0)

    // Unknown flags and extra positional directories are rejected with exit 2
    expect(runUnifiedCli(["check", ".", "--unknown"], buildDir, PACKAGE).code).toBe(2)
    expect(runUnifiedCli(["check", ".", "--exact"], buildDir, PACKAGE).code).toBe(2)
    expect(runUnifiedCli(["check", ".", "."], buildDir, PACKAGE).code).toBe(2)

    // Symlink cycle does not hang or fail
    symlinkSync(buildDir, join(buildDir, "loop"))
    expect(runUnifiedCli(["check", "."], buildDir, PACKAGE).code).toBe(0)

    // Symlinked directory containing a leak is followed and caught
    const linkedDir = mkdtempSync(join(tmpdir(), "fp-check-linked-"))
    writeFileSync(join(linkedDir, "leaked.js"), "/* FloatPrompt page client */")
    symlinkSync(linkedDir, join(buildDir, "linked"))
    const leakRes = runUnifiedCli(["check", "."], buildDir, PACKAGE)
    expect(leakRes.code).toBe(1)
    expect(leakRes.err).toContain("linked/leaked.js")

    // Broken symlink fails closed with exit 2 instead of throwing uncaught error
    const brokenDir = mkdtempSync(join(tmpdir(), "fp-check-broken-"))
    writeFileSync(join(brokenDir, "app.js"), "console.log('ok')\n")
    symlinkSync(join(brokenDir, "missing-target.js"), join(brokenDir, "dangling.js"))
    const brokenRes = runUnifiedCli(["check", "."], brokenDir, PACKAGE)
    expect(brokenRes.code).toBe(2)
    expect(brokenRes.err).toContain("unreadable build entries")

    // Unreadable file fails closed with exit 2 when non-root
    if (process.getuid && process.getuid() !== 0) {
      const unreadableDir = mkdtempSync(join(tmpdir(), "fp-check-perm-"))
      const secret = join(unreadableDir, "secret.js")
      writeFileSync(secret, "console.log('hi')\n")
      chmodSync(secret, 0o000)
      try {
        const permRes = runUnifiedCli(["check", "."], unreadableDir, PACKAGE)
        expect(permRes.code).toBe(2)
        expect(permRes.err).toContain("unreadable build entries")
      } finally {
        chmodSync(secret, 0o644)
      }
    }
  })

  it("updates an existing CLAUDE.md idempotently without creating one when absent, and prints dev-server restart guidance", () => {
    const withoutClaude = mkdtempSync(join(tmpdir(), "fp-init-noclau-"))
    writeFileSync(join(withoutClaude, "index.html"), "<!doctype html><html><body>Hi</body></html>\n")
    const res1 = runUnifiedCli(["init", "-y", "--no-install"], withoutClaude, PACKAGE)
    expect(res1.code).toBe(0)
    expect(res1.out).toContain("restart your dev server")
    expect(res1.out).not.toContain("CLAUDE.md:")
    expect(existsSync(join(withoutClaude, "CLAUDE.md"))).toBe(false)

    const withClaude = mkdtempSync(join(tmpdir(), "fp-init-claude-"))
    writeFileSync(join(withClaude, "index.html"), "<!doctype html><html><body>Hi</body></html>\n")
    writeFileSync(join(withClaude, "CLAUDE.md"), "# Project Rules\n")
    const res2 = runUnifiedCli(["init", "-y", "--no-install"], withClaude, PACKAGE)
    expect(res2.code).toBe(0)
    expect(res2.out).toContain("CLAUDE.md: updated")
    const claudeText = readFileSync(join(withClaude, "CLAUDE.md"), "utf8")
    expect(claudeText).toContain("# Project Rules")
    expect(claudeText).toContain("<!-- floatprompt:begin -->")
    expect(claudeText).toContain("apply only the latest default for each listed control")
    expect(claudeText).toContain("Otherwise, apply each changed value at its exact `file:line`")

    const res3 = runUnifiedCli(["init", "-y", "--no-install"], withClaude, PACKAGE)
    expect(res3.code).toBe(0)
    expect(res3.out).toContain("CLAUDE.md: unchanged")
  })

  it("handles Mac app commands, interactive confirmation, --dry-run, CLAUDE.md AGENTS.md import skip, skill refresh, and remove", () => {
    // 1. Two CLIs: Mac app commands print the exact guidance and exit non-zero
    for (const cmd of ["event", "at", "view", "find", "app", "pull", "schema"]) {
      const res = runUnifiedCli([cmd], PACKAGE, PACKAGE)
      expect(res.code).not.toBe(0)
      expect(res.err).toBe(`That's a FloatPrompt Mac app command: run ~/.floatprompt/bin/floatprompt ${cmd}\n`)
    }

    // 2. AGENTS_BRIEF carries the exact agent rule without @beta or "no UI without ?float"
    expect(AGENTS_BRIEF).toContain(AGENT_RULE)
    expect(AGENTS_BRIEF).toContain("reuse an existing FloatPrompt primitive")
    expect(AGENTS_BRIEF).not.toContain("Hide tools in Settings")
    expect(AGENTS_BRIEF).toContain("Cmd+Shift+F")
    expect(AGENTS_BRIEF).not.toContain("Hide button")
    expect(AGENTS_BRIEF).not.toContain("@beta")
    expect(AGENTS_BRIEF).not.toContain("no UI without")

    // 3. --dry-run shows planned changes and writes nothing
    const dryDir = mkdtempSync(join(tmpdir(), "fp-init-dry-"))
    writeFileSync(join(dryDir, "package.json"), JSON.stringify({ devDependencies: { vite: "6.0.0" } }))
    const origVite = "export default { plugins: [react()] }\n"
    writeFileSync(join(dryDir, "vite.config.ts"), origVite)
    const dryRes = runUnifiedCli(["init", "--dry-run", "--no-install"], dryDir, PACKAGE)
    expect(dryRes.code).toBe(0)
    expect(dryRes.out).toContain("Planned FloatPrompt changes:")
    expect(dryRes.out).toContain("Dry run: no files were changed.")
    expect(readFileSync(join(dryDir, "vite.config.ts"), "utf8")).toBe(origVite)
    expect(existsSync(join(dryDir, "AGENTS.md"))).toBe(false)

    // 4. Without -y, init asks for confirmation; declining writes nothing, accepting applies changes
    let promptedSummary = ""
    const declined = runUnifiedCli(["init", "--no-install"], dryDir, PACKAGE, (summary) => {
      promptedSummary = summary
      return false
    })
    expect(declined.code).toBe(1)
    expect(promptedSummary).toContain("Planned FloatPrompt changes:")
    expect(readFileSync(join(dryDir, "vite.config.ts"), "utf8")).toBe(origVite)
    expect(existsSync(join(dryDir, "AGENTS.md"))).toBe(false)

    const accepted = runUnifiedCli(["init", "--no-install"], dryDir, PACKAGE, () => true)
    expect(accepted.code).toBe(0)
    expect(readFileSync(join(dryDir, "vite.config.ts"), "utf8")).toContain("floatprompt()")
    expect(existsSync(join(dryDir, "AGENTS.md"))).toBe(true)

    // 5. remove --dry-run writes nothing; remove -y cleanly undoes init
    const rmDry = runUnifiedCli(["remove", "--dry-run", "--no-uninstall"], dryDir, PACKAGE)
    expect(rmDry.code).toBe(0)
    expect(rmDry.out).toContain("Planned FloatPrompt removal:")
    expect(existsSync(join(dryDir, "AGENTS.md"))).toBe(true)

    const rmRes = runRemove({ cwd: dryDir, yes: true, noUninstall: true })
    expect(rmRes.unwired).toBe("vite.config.ts")
    expect(rmRes.agentsMd).toBe("removed")
    expect(readFileSync(join(dryDir, "vite.config.ts"), "utf8")).toBe(origVite)
    expect(existsSync(join(dryDir, "AGENTS.md"))).toBe(false)
    expect(existsSync(join(dryDir, ".agents/skills/floatprompt-ui"))).toBe(false)

    // 6. CLAUDE.md skipped when it already imports/references AGENTS.md
    expect(claudeReferencesAgents("@AGENTS.md\n")).toBe(true)
    expect(claudeReferencesAgents("See AGENTS.md for project instructions.\n")).toBe(true)
    expect(claudeReferencesAgents("# Project Rules\n")).toBe(false)

    const claudeImportDir = mkdtempSync(join(tmpdir(), "fp-init-claude-import-"))
    const origClaude = "@AGENTS.md\n\n# Extra Claude notes\n"
    writeFileSync(join(claudeImportDir, "CLAUDE.md"), origClaude)
    writeFileSync(join(claudeImportDir, "index.html"), "<!doctype html><html><body>Hi</body></html>\n")
    const claudeRes = runInit({ cwd: claudeImportDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(claudeRes.claudeMd).toBe("skipped (references AGENTS.md)")
    expect(readFileSync(join(claudeImportDir, "CLAUDE.md"), "utf8")).toBe(origClaude)

    // 7. A refresh must preserve files added by the user.
    const localSkillFile = join(claudeImportDir, ".agents/skills/floatprompt-ui/local-doc.md")
    writeFileSync(localSkillFile, "local changes")
    expect(existsSync(localSkillFile)).toBe(true)
    runInit({ cwd: claudeImportDir, yes: true, noInstall: true, packageRoot: PACKAGE })
    expect(readFileSync(localSkillFile, "utf8")).toBe("local changes")
    expect(existsSync(join(claudeImportDir, ".agents/skills/floatprompt-ui/SKILL.md"))).toBe(true)
  })

  it("normalizes a sloppy declaration file in place with check --fix", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-check-fix-"))
    const file = join(dir, "panel.json")
    writeFileSync(
      file,
      JSON.stringify({
        panel: "Card",
        header: true,
        pick: true,
        foot: { count: 0 },
        controls: {
          accent: { type: "text", label: "Accent", value: "#3D5AFE" },
          showBadge: { type: "tabs", label: "Badge", value: "On", options: ["On", "Off"] },
          weight: { type: "slider", label: "Weight", value: 600, min: 100, max: 900, step: 100, property: "font-weight" },
          variant: {
            type: "choice",
            label: "Variant",
            value: "a",
            options: [
              { label: "A: Classic", value: "a" },
              { label: "B: Minimal", value: "b" },
              { label: "C: Editorial", value: "c" },
            ],
          },
        },
      }),
    )
    const fixed = runUnifiedCli(["check", file, "--fix"], dir)
    expect(fixed.code).toBe(0)
    expect(fixed.out).toContain("Normalized")
    expect(fixed.out).toContain("is a valid FloatPrompt declaration.")
    expect(fixed.out).not.toContain("design rule")

    const disk = JSON.parse(readFileSync(file, "utf8")) as {
      controls?: unknown
      groups?: Array<{ label: string; controls: Record<string, Record<string, unknown>> }>
    }
    expect(disk.controls).toBeUndefined()
    expect(disk.groups?.[0]?.label).toBe("Card")
    expect(disk.groups?.[0]?.controls.accent?.type).toBe("color")
    expect(disk.groups?.[0]?.controls.showBadge).toMatchObject({ type: "switch", value: true })
    expect(Array.isArray(disk.groups?.[0]?.controls.weight?.snaps)).toBe(true)
    expect(disk.groups?.[0]?.controls.variantWell).toMatchObject({ type: "group", label: "Variant", open: true })
  })

  it("does not warn about unwrapped choice inside a picked Target-mode declaration", () => {
    const warns = checkRules({
      picked: "PricingCard",
      groups: [
        {
          label: "Stroke",
          controls: {
            width: { type: "slider", label: "Width", value: 1, min: 0, max: 12, unit: "px" },
            style: { type: "choice", label: "Style", value: "solid", options: ["Solid", "Dashed", "Dotted"] },
          },
        },
      ],
    })
    expect(warns).toEqual([])
  })

  it("warns on text shadow/border and raw font-weight sliders while not flagging auto-isolated recovery notices", () => {
    const warns = checkRules({
      groups: [
        {
          label: "Card",
          controls: {
            sh: { type: "text", label: "Shadow", value: "0px 4px 16px 0px #00000022", property: "box-shadow" },
            bd: { type: "text", label: "Border", value: "1px solid #333333", property: "border" },
            wt: { type: "slider", label: "Weight", value: 600, min: 100, max: 900, step: 100, property: "font-weight" },
            iso: { type: "notice", text: 'Skipped "Alien"', detail: "type: must be equal to one of the allowed values" },
          },
        },
      ],
    })
    const joined = warns.map((w) => w.words).join("\n")
    expect(joined).toContain('use type: "shadows"')
    expect(joined).toContain('use type: "border"')
    expect(joined).toContain("named weight snaps")
    expect(joined).not.toContain("Omit prose notes")
  })
})


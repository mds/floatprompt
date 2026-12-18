// Page-client indicator seam (src/panel/floatprompt.ts): both load orders, one shared indicator per page across
// multiple panels, and restoring the client's own ghost when the last panel destroys. The fake client below implements
// the page-bridge indicator contract.

import { describe, expect, it } from "vitest"
import { declarationValues } from "../src/panel/code-values.ts"
import {
  claimPanelCommentToken,
  followFloatPrompt,
  identifyFloatPromptElement,
  isFloatPromptState,
  PENDING_INDICATOR_KEY,
  type FloatPromptIndicator,
  type FloatPromptPage,
} from "../src/panel/floatprompt.ts"

/** A page client like page-bridge.js: its own chip until an indicator takes over, and the state it last heard. */
function fakeClient(page: FloatPromptPage & { chip?: boolean }, start = "missing") {
  let delegate: FloatPromptIndicator | null = null
  let state = start
  const client = {
    boot() {
      const pre = page.__floatpromptIndicator
      if (pre && typeof pre.set === "function") delegate = pre
      if (delegate) delegate.set(state)
      else page.chip = true
      page.FloatPromptPageBridge = {
        attachIndicator(next: FloatPromptIndicator) {
          delegate = next
          page.chip = false
          next.set(state)
          let released = false
          return () => {
            if (released) return
            released = true
            if (delegate !== next) return
            delegate = null
            page.chip = true
          }
        },
        get state() {
          return state
        },
      }
    },
    say(next: string) {
      state = next
      if (delegate) delegate.set(next)
    },
    get delegate() {
      return delegate
    },
  }
  return client
}

describe("FloatPrompt's page client", () => {
  it("knows the client's six states and nothing else", () => {
    for (const s of ["missing", "off", "connected", "recording", "update", "hidden"]) expect(isFloatPromptState(s)).toBe(true)
    expect(isFloatPromptState("helper")).toBe(false)
    expect(isFloatPromptState(undefined)).toBe(false)
  })

  it("takes the chip from a client already on the page, hears its state at once, and gives the chip back", () => {
    const page: FloatPromptPage & { chip?: boolean } = {}
    const client = fakeClient(page, "connected")
    client.boot()
    expect(page.chip).toBe(true)
    const heard: string[] = []
    const stop = followFloatPrompt(page, (s) => heard.push(s))
    expect(page.chip).toBe(false)
    expect(heard).toEqual(["connected"])
    client.say("recording")
    expect(heard).toEqual(["connected", "recording"])
    stop()
    expect(page.chip).toBe(true)
    client.say("connected")
    expect(heard).toEqual(["connected", "recording"])
  })

  it("is there before the client starts, so the client never draws its own chip, and gives it back after", () => {
    const page: FloatPromptPage & { chip?: boolean } = {}
    const heard: string[] = []
    const stop = followFloatPrompt(page, (s) => heard.push(s))
    expect(typeof page.__floatpromptIndicator?.set).toBe("function")
    const client = fakeClient(page, "off")
    client.boot()
    expect(page.chip).toBeUndefined()
    expect(heard).toEqual(["off"])
    client.say("connected")
    expect(heard).toEqual(["off", "connected"])
    stop()
    expect(page.__floatpromptIndicator).toBeUndefined()
    expect(page.chip).toBe(true)
    expect(client.delegate).toBeNull()
  })

  it("leaves nothing behind when it stops before the client ever starts", () => {
    const page: FloatPromptPage & { chip?: boolean } = {}
    const stop = followFloatPrompt(page, () => {})
    stop()
    expect(page.__floatpromptIndicator).toBeUndefined()
    const client = fakeClient(page)
    client.boot()
    expect(page.chip).toBe(true)
  })

  it("shares one indicator between panels, replays the state to a late one, and lets go with the last", () => {
    const page: FloatPromptPage & { chip?: boolean } = {}
    const client = fakeClient(page, "connected")
    client.boot()
    const a: string[] = []
    const b: string[] = []
    const stopA = followFloatPrompt(page, (s) => a.push(s))
    const indicator = client.delegate
    const stopB = followFloatPrompt(page, (s) => b.push(s))
    expect(client.delegate).toBe(indicator)
    expect(b).toEqual(["connected"])
    client.say("recording")
    expect(a).toEqual(["connected", "recording"])
    expect(b).toEqual(["connected", "recording"])
    stopA()
    expect(page.chip).toBe(false)
    stopB()
    expect(page.chip).toBe(true)
  })

  it("ignores words the client doesn't send, and a stop called twice", () => {
    const page: FloatPromptPage & { chip?: boolean } = {}
    const client = fakeClient(page, "connected")
    client.boot()
    const heard: string[] = []
    const stop = followFloatPrompt(page, (s) => heard.push(s))
    client.say("helper")
    client.say("hidden")
    expect(heard).toEqual(["connected", "hidden"])
    stop()
    stop()
    expect(page.chip).toBe(true)
  })

  it("keeps an indicator the page left for the client itself", () => {
    const own = { set: () => {} }
    const page: FloatPromptPage = { __floatpromptIndicator: own }
    const stop = followFloatPrompt(page, () => {})
    expect(page.__floatpromptIndicator).toBe(own)
    stop()
    expect(page.__floatpromptIndicator).toBe(own)
  })

  it("replaces a pending boot placeholder so floatprompt.js never flashes its own chip while the panel loads", () => {
    const page: FloatPromptPage & { chip?: boolean } = {
      __floatpromptIndicator: { set: () => {}, [PENDING_INDICATOR_KEY]: true },
    }
    const client = fakeClient(page, "connected")
    client.boot()
    // The client adopted the placeholder, so it never mounted its own chip.
    expect(page.chip).toBeUndefined()
    const heard: string[] = []
    const stop = followFloatPrompt(page, (s) => heard.push(s))
    expect(heard).toEqual(["connected"])
    expect(page.__floatpromptIndicator).toBeUndefined()
    client.say("recording")
    expect(heard).toEqual(["connected", "recording"])
    stop()
    expect(page.chip).toBe(true)
  })

  it("does nothing without a page", () => {
    expect(() => followFloatPrompt(undefined, () => {})()).not.toThrow()
  })

  it("identifies an element dynamically via FloatPromptPageBridge.identify with strict file:line validation", () => {
    const el = {} as Element
    const page: FloatPromptPage = {}
    expect(identifyFloatPromptElement(page, el)).toBeUndefined()

    page.FloatPromptPageBridge = {
      identify: () => ({ component: "  PricingCard  ", source: "src/components/PricingCard.tsx:42" }),
    }
    expect(identifyFloatPromptElement(page, el)).toEqual({
      component: "PricingCard",
      source: "src/components/PricingCard.tsx:42",
    })

    // Invalid source formats are stripped so FloatDataValue.source stays strictly file:line.
    page.FloatPromptPageBridge = {
      identify: () => ({ component: "Hero", source: "PricingCard (no line)" }),
    }
    expect(identifyFloatPromptElement(page, el)).toEqual({ component: "Hero" })

    // A throwing hook never breaks picking.
    page.FloatPromptPageBridge = {
      identify: () => {
        throw new Error("boom")
      },
    }
    expect(identifyFloatPromptElement(page, el)).toBeUndefined()

    // Empty results return undefined.
    page.FloatPromptPageBridge = { identify: () => ({ component: "  ", source: "not-a-source" }) }
    expect(identifyFloatPromptElement(page, el)).toBeUndefined()
  })
})

describe("declarationValues alignment with expandShortForms and chooseControl", () => {
  it("keeps 2D pad short-forms under their own key instead of unwrapping them as folders", () => {
    const values = declarationValues({
      controls: {
        offset: { x: 12, y: -8 },
        folder: { _collapsed: true, scale: 1.5 },
      },
    })
    expect(values).toEqual({
      offset: { x: 12, y: -8 },
      scale: 1.5,
    })
    expect(values).not.toHaveProperty("x")
    expect(values).not.toHaveProperty("y")
  })

  it("resolves easing controls identically to cubic spring controls", () => {
    const values = declarationValues({
      controls: {
        defaultEase: { type: "easing" },
        customEase: { type: "easing", duration: 0.45, curve: [0.2, 0, 0, 1] },
        springCubic: { type: "spring", mode: "cubic", duration: 0.45, curve: [0.2, 0, 0, 1] },
      },
    })
    expect(values.defaultEase).toEqual({ type: "cubic", duration: 0.3, curve: [0.22, 1, 0.36, 1] })
    expect(values.customEase).toEqual(values.springCubic)
  })

  it("parses dimension short-form strings to numbers while keeping non-dimensions as strings", () => {
    const values = declarationValues({
      controls: {
        padding: "24px",
        gap: "1.5rem",
        angle: "-12deg",
        opacity: "50%",
        accent: "#a78bfa",
        title: "Pricing",
      },
    })
    expect(values).toEqual({
      padding: 24,
      gap: 1.5,
      angle: -12,
      opacity: 50,
      accent: "#a78bfa",
      title: "Pricing",
    })
  })

  it("populates each side id for sided sliders alongside the main slider id", () => {
    const values = declarationValues({
      controls: {
        padding: {
          type: "slider",
          value: 16,
          min: 0,
          max: 64,
          unit: "px",
          sides: [
            { type: "slider", id: "padding-top", label: "Top", value: 12, min: 0, max: 64, unit: "px" },
            { type: "slider", id: "padding-right", label: "Right", value: 20, min: 0, max: 64, unit: "px" },
            { type: "slider", id: "padding-bottom", label: "Bottom", value: 12, min: 0, max: 64, unit: "px" },
            { type: "slider", id: "padding-left", label: "Left", value: 20, min: 0, max: 64, unit: "px" },
          ],
        },
      },
    })
    expect(values).toEqual({
      padding: 16,
      "padding-top": 12,
      "padding-right": 20,
      "padding-bottom": 12,
      "padding-left": 20,
    })
  })

  it("claims the one-time comment token once into module closure and never leaks it on globalThis", () => {
    let claimed = false
    const secret = "tok_once_924a1e50"
    const page: FloatPromptPage = {
      FloatPromptPageBridge: {
        claimCommentToken: () => {
          if (claimed) return null
          claimed = true
          return secret
        },
        isValidCommentToken: (v) => v === secret,
      },
    }
    expect(claimPanelCommentToken(page)).toBe(secret)
    // Subsequent calls return the module-cached token without needing a second bridge claim.
    expect(claimPanelCommentToken(page)).toBe(secret)
    // Direct second call to the bridge returns null (preventing page scripts from stealing it).
    expect(page.FloatPromptPageBridge?.claimCommentToken?.()).toBeNull()
    // Token is never placed on globalThis or the page object.
    expect(Object.values(globalThis as Record<string, unknown>)).not.toContain(secret)
    expect(Object.values(page as Record<string, unknown>)).not.toContain(secret)
  })
})

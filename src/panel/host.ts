// Automatic multi-panel aggregation: when multiple floating panels mount on the same page without an explicit `root` (or `standalone: true`), they share one floating FloatPrompt chrome instead of overlapping in the
// corner. A single floating panel runs unchanged; mounting a second upgrades into one shared panel while keeping each
// caller's `values`, `subscribe`, `setValue`, `resetValues`, and `onAction` scoped to its own local control ids.

import { declarationValues, slug } from "./code-values.ts"
import { type FloatValue, type StoreChange, type StoreListener } from "./store.ts"
import type { Control, ControlSet, Declaration, PlainValue, TopGroup } from "./types.ts"
import type { FloatPromptController, FloatPromptOptions } from "./index.ts"

export interface SharedBackingController extends FloatPromptController {
  /** Declared scope records only, preventing picked-element IDs from colliding with declared entries. */
  readonly declaredRecords: FloatValue[]
  /** Updates a declared control directly by host id even when a picked element shares the same id. */
  setDeclaredValue: (id: string, value: PlainValue) => boolean
}

export type SinglePanelFactory = (
  name: string,
  expanded: Declaration,
  problems: string[],
  options: FloatPromptOptions,
  seedValues?: Record<string, PlainValue>,
) => SharedBackingController

interface HostEntry {
  key: string
  name: string
  declaration: Declaration
  options: FloatPromptOptions
  localValueIds: Set<string>
  localActionIds: Set<string>
  localToHost: Map<string, string>
  hostToLocal: Map<string, string>
  actionLocalToHost: Map<string, string>
  actionHostToLocal: Map<string, string>
  listeners: Set<StoreListener>
  liveValues: Map<string, PlainValue>
  destroyed: boolean
}

const VALUE_CONTROL_TYPES = new Set([
  "slider",
  "number",
  "switch",
  "tabs",
  "choice",
  "select",
  "color",
  "text",
  "textarea",
  "image",
  "playback",
  "pad",
  "spring",
  "gradient",
  "shadows",
  "border",
  "token",
  "switchgroup",
])

/** Lists controls from either an array or an id-keyed object, preserving each control's local id. */
function entriesOf(set: ControlSet | undefined): Array<{ key?: string; control: Control }> {
  if (!set) return []
  if (Array.isArray(set)) return set.map((control) => ({ control }))
  return Object.entries(set).map(([key, control]) => ({ key, control }))
}

/** Resolves a control's local id the same way model.ts does. */
function localIdOf(c: Control, key?: string): string | undefined {
  if (c.id) return c.id
  if (key) return key
  if (c.label) return slug(c.label)
  return undefined
}

/** Collects every value control id (including slider sides) and action id in a declaration. */
function collectIds(decl: Declaration): { values: Set<string>; actions: Set<string> } {
  const values = new Set<string>()
  const actions = new Set<string>()
  const walk = (set: ControlSet | undefined) => {
    for (const { key, control } of entriesOf(set)) {
      const id = localIdOf(control, key)
      if (control.type === "action") {
        const aid = control.id ?? key ?? control.label
        if (aid) actions.add(aid)
      } else if (VALUE_CONTROL_TYPES.has(control.type) && id) {
        values.add(id)
      }
      if (control.type === "slider" && control.sides) {
        for (const side of control.sides) {
          const sid = localIdOf(side)
          if (sid) values.add(sid)
        }
      }
      if (control.type === "group" || control.type === "switchgroup") walk(control.controls)
    }
  }
  walk(decl.top)
  walk(decl.controls)
  walk(decl.rows)
  for (const g of decl.groups ?? []) walk(g.controls)
  return { values, actions }
}

/** Clones a control set while rewriting value and action ids through the entry's host maps. */
function rewriteControls(
  set: ControlSet | undefined,
  valueMap: Map<string, string>,
  actionMap: Map<string, string>,
): Control[] {
  const out: Control[] = []
  for (const { key, control } of entriesOf(set)) {
    const id = localIdOf(control, key)
    const copy: Record<string, unknown> = { ...control }
    if (control.type === "action") {
      const aid = control.id ?? key ?? control.label
      if (aid) copy.id = actionMap.get(aid) ?? aid
    } else if (VALUE_CONTROL_TYPES.has(control.type) && id) {
      copy.id = valueMap.get(id) ?? id
      if (copy.label === undefined && !(control.type === "choice" && control.name)) copy.label = key ?? id
    }
    if (control.type === "slider" && control.sides) {
      copy.sides = control.sides.map((side) => {
        const sid = localIdOf(side)
        return sid ? { ...side, id: valueMap.get(sid) ?? sid } : { ...side }
      })
    }
    if (control.type === "group" || control.type === "switchgroup") {
      copy.controls = rewriteControls(control.controls, valueMap, actionMap)
      if (control.type === "group" && control.presets) {
        copy.presets = remapPresets(control.presets, valueMap)
      }
    }
    out.push(copy as unknown as Control)
  }
  return out
}

function remapPresets(
  presets: Record<string, Record<string, PlainValue>> | undefined,
  valueMap: Map<string, string>,
): Record<string, Record<string, PlainValue>> | undefined {
  if (!presets) return undefined
  const out: Record<string, Record<string, PlainValue>> = {}
  for (const [presetName, map] of Object.entries(presets)) {
    const remapped: Record<string, PlainValue> = {}
    for (const [localId, val] of Object.entries(map)) {
      remapped[valueMap.get(localId) ?? localId] = val
    }
    out[presetName] = remapped
  }
  return Object.keys(out).length ? out : undefined
}

/** Converts one entry's declaration into top-level groups for the shared host panel. */
function entryToGroups(entry: HostEntry): TopGroup[] {
  const decl = entry.declaration
  const title = decl.panel ?? entry.name
  const entryPresets = remapPresets(decl.presets, entry.localToHost)
  const entryHasVersions = decl.versions === true || Boolean(entryPresets)
  const groups: TopGroup[] = []
  const loose = [
    ...rewriteControls(decl.top, entry.localToHost, entry.actionLocalToHost),
    ...rewriteControls(decl.controls, entry.localToHost, entry.actionLocalToHost),
    ...rewriteControls(decl.rows, entry.localToHost, entry.actionLocalToHost),
  ]
  if (loose.length) {
    groups.push({ label: title, open: true, controls: loose })
  }
  const declaredGroups: TopGroup[] = []
  for (const g of decl.groups ?? []) {
    const controls = rewriteControls(g.controls, entry.localToHost, entry.actionLocalToHost)
    const groupPresets = remapPresets(g.presets, entry.localToHost)
    declaredGroups.push({
      ...g,
      controls,
      ...(groupPresets ? { presets: groupPresets } : {}),
    })
  }

  // When an entry declares panel-level versions/presets and has multiple sub-groups (e.g. Paper -> Turn, Shape, Rest),
  // wrap them under one parent group so this entry owns one scoped Versions section above its sub-groups.
  if (entryHasVersions && loose.length + declaredGroups.length > 1 && declaredGroups.length > 0) {
    const childControls: Control[] = [
      ...loose,
      ...declaredGroups.map((g): Control => ({ ...g, type: "group" })),
    ]
    return [
      {
        label: title,
        open: true,
        versions: true,
        ...(entryPresets ? { presets: entryPresets } : {}),
        controls: childControls,
      },
    ]
  }

  for (const g of declaredGroups) {
    const sameTitle = g.label.trim().toLowerCase() === title.trim().toLowerCase()
    const label = sameTitle ? g.label : `${title} › ${g.label}`
    groups.push({
      ...g,
      label,
    })
  }

  if (entryHasVersions && groups.length === 1) {
    const only = groups[0]!
    if (only.versions !== false) {
      only.versions = true
      if (entryPresets) {
        only.presets = { ...(only.presets ?? {}), ...entryPresets }
      }
    }
  }
  return groups
}

class SharedHost {
  entries: HostEntry[] = []
  backing: SharedBackingController | undefined
  unsub: (() => void) | undefined
  seq = 0

  constructor(
    private readonly createSingle: SinglePanelFactory,
    private readonly onEmpty: () => void,
  ) {}

  register(name: string, declaration: Declaration, options: FloatPromptOptions): FloatPromptController {
    // If the host's DOM was externally removed (e.g. a page or test cleared document.body without calling destroy()),
    // reset the stale entries so the new panel starts fresh instead of merging with orphaned DOM.
    if (this.backing && (!this.backing.element || !this.backing.element.isConnected)) {
      this.unsub?.()
      this.unsub = undefined
      for (const old of this.entries) {
        old.destroyed = true
        old.listeners.clear()
      }
      this.backing.destroy()
      this.backing = undefined
      this.entries = []
    }

    const base = slug(name) || "panel"
    const used = new Set(this.entries.map((e) => e.key))
    let key = base
    let n = 2
    while (used.has(key)) key = `${base}-${n++}`

    const ids = collectIds(declaration)
    const entry: HostEntry = {
      key,
      name,
      declaration,
      options,
      localValueIds: ids.values,
      localActionIds: ids.actions,
      localToHost: new Map(),
      hostToLocal: new Map(),
      actionLocalToHost: new Map(),
      actionHostToLocal: new Map(),
      listeners: new Set(),
      liveValues: new Map(),
      destroyed: false,
    }

    this.entries.push(entry)
    this.rebuild()
    return this.makeController(entry)
  }

  private snapshotLive(): void {
    if (!this.backing) return
    // Read declared-only stored page values rather than `records` or `values` so active picked elements with colliding
    // ids (padding, color, opacity, etc.) and temporary Compare-eye masking never corrupt declared entries on rebuild.
    const byId = new Map<string, PlainValue>()
    for (const r of this.backing.declaredRecords) {
      if (!byId.has(r.id)) byId.set(r.id, r.page)
    }
    for (const entry of this.entries) {
      if (entry.destroyed) continue
      for (const [localId, hostId] of entry.localToHost) {
        if (byId.has(hostId)) entry.liveValues.set(localId, byId.get(hostId)!)
      }
    }
  }

  private collectLiveSeed(entries: HostEntry[]): Record<string, PlainValue> | undefined {
    let seed: Record<string, PlainValue> | undefined
    for (const entry of entries) {
      for (const [localId, value] of entry.liveValues) {
        const hostId = entry.localToHost.get(localId)
        if (!hostId) continue
        seed ??= {}
        seed[hostId] = value
      }
    }
    return seed
  }

  private rebuild(): void {
    const wasOpen = this.backing ? this.backing.open : undefined
    this.snapshotLive()
    this.unsub?.()
    this.unsub = undefined
    this.backing?.destroy()
    this.backing = undefined

    const active = this.entries.filter((e) => !e.destroyed)
    this.entries = active
    if (!active.length) {
      this.onEmpty()
      return
    }

    if (active.length === 1) {
      const only = active[0]!
      only.localToHost = new Map([...only.localValueIds].map((id) => [id, id]))
      only.hostToLocal = new Map([...only.localValueIds].map((id) => [id, id]))
      only.actionLocalToHost = new Map([...only.localActionIds].map((id) => [id, id]))
      only.actionHostToLocal = new Map([...only.localActionIds].map((id) => [id, id]))
      this.backing = this.createSingle(only.name, only.declaration, [], only.options, this.collectLiveSeed(active))
      this.attachSubscriber()
      if (wasOpen !== undefined) this.backing.setOpen(wasOpen)
      return
    }

    // Count how many mounted entries define each local id so unique ids stay clean in FloatData and collisions get a
    // deterministic per-entry prefix (`key__id`).
    const valueCounts = new Map<string, number>()
    const actionCounts = new Map<string, number>()
    for (const entry of active) {
      for (const id of entry.localValueIds) valueCounts.set(id, (valueCounts.get(id) ?? 0) + 1)
      for (const id of entry.localActionIds) actionCounts.set(id, (actionCounts.get(id) ?? 0) + 1)
    }

    const usedHostIds = new Set<string>()
    const usedActionIds = new Set<string>()
    for (const entry of active) {
      entry.localToHost = new Map()
      entry.hostToLocal = new Map()
      for (const id of entry.localValueIds) {
        let hostId = (valueCounts.get(id) ?? 0) > 1 ? `${entry.key}__${id}` : id
        while (usedHostIds.has(hostId)) hostId = `${entry.key}_${++this.seq}__${id}`
        usedHostIds.add(hostId)
        entry.localToHost.set(id, hostId)
        entry.hostToLocal.set(hostId, id)
      }
      entry.actionLocalToHost = new Map()
      entry.actionHostToLocal = new Map()
      for (const id of entry.localActionIds) {
        let hostId = (actionCounts.get(id) ?? 0) > 1 ? `${entry.key}__${id}` : id
        while (usedActionIds.has(hostId)) hostId = `${entry.key}_${++this.seq}__${id}`
        usedActionIds.add(hostId)
        entry.actionLocalToHost.set(id, hostId)
        entry.actionHostToLocal.set(hostId, id)
      }
    }

    const groups = active.flatMap((entry) => entryToGroups(entry))
    const titles = active.map((e) => e.declaration.panel ?? e.name)
    const panelName = titles.length <= 2 ? titles.join(" · ") : "FloatPrompt"
    const anyHeader = active.some((e) => e.declaration.header === true)
    const allNoHeader = active.every((e) => e.declaration.header === false)
    const header = anyHeader || !allNoHeader
    const anyPick = active.some((e) => e.declaration.pick === true)
    const allNoPick = active.every((e) => e.declaration.pick === false)
    const pick = anyPick || !allNoPick
    const grid = active.some((e) => e.declaration.grid === true) ? true : active.every((e) => e.declaration.grid === false) ? false : undefined
    const motion = active.some((e) => e.declaration.motion === true) ? true : active.every((e) => e.declaration.motion === false) ? false : undefined
    // Per-entry versions/presets are attached directly to each entry's own group(s) in entryToGroups(),
    // so only suppress root Versions when every entry explicitly opts out.
    const versions = active.every((e) => e.declaration.versions === false) ? false : undefined
    const labels = active.find((e) => e.declaration.labels)?.declaration.labels
    let modes: Record<string, string> | undefined
    for (const entry of active) {
      if (entry.declaration.modes) modes = { ...(modes ?? {}), ...entry.declaration.modes }
    }
    const corner = active.find((e) => e.declaration.corner)?.declaration.corner
    const mergedDecl: Declaration = {
      panel: panelName,
      header,
      ...(pick ? { pick: true } : {}),
      ...(grid !== undefined ? { grid } : {}),
      ...(motion !== undefined ? { motion } : {}),
      ...(versions !== undefined ? { versions } : {}),
      ...(modes ? { modes } : {}),
      ...(labels ? { labels } : {}),
      ...(corner ? { corner } : {}),
      groups,
      foot: { count: 0 },
    }

    const theme = active.find((e) => e.options.theme)?.options.theme
    const status = active.find((e) => e.options.status)?.options.status
    const floatprompt = active.every((e) => e.options.floatprompt === false) ? false : undefined
    const mergedOptions: FloatPromptOptions = {
      ...(theme ? { theme } : {}),
      ...(status ? { status } : {}),
      ...(floatprompt !== undefined ? { floatprompt } : {}),
      onAction: (hostActionId) => {
        for (const entry of this.entries) {
          const local = entry.actionHostToLocal.get(hostActionId)
          if (local !== undefined) return entry.options.onAction?.(local)
        }
        return undefined
      },
      onMotion: (state) => {
        for (const entry of this.entries) entry.options.onMotion?.(state)
      },
      onGrips: (on) => {
        for (const entry of this.entries) entry.options.onGrips?.(on)
      },
      onOpenChange: (open) => {
        for (const entry of this.entries) entry.options.onOpenChange?.(open)
      },
      onCornerChange: (c) => {
        for (const entry of this.entries) entry.options.onCornerChange?.(c)
      },
      onSetAsDefault: (record) => {
        for (const entry of this.entries) entry.options.onSetAsDefault?.(record)
      },
      onUndoDefault: (record) => {
        for (const entry of this.entries) entry.options.onUndoDefault?.(record)
      },
    }

    const hostName = active.map((e) => e.key).join("+")
    this.backing = this.createSingle(hostName, mergedDecl, [], mergedOptions, this.collectLiveSeed(active))
    this.attachSubscriber()
    if (wasOpen !== undefined) this.backing.setOpen(wasOpen)
  }

  private attachSubscriber(): void {
    if (!this.backing) return
    this.unsub = this.backing.subscribe((change) => {
      if (!change.scope) {
        for (const entry of this.entries) {
          if (entry.destroyed) continue
          const localId = entry.hostToLocal.get(change.id)
          if (localId !== undefined) {
            // Only committed changes update liveValues; Compare-eye diffs and drag previews emit committed: false.
            if (change.committed) entry.liveValues.set(localId, change.value)
            const mapped: StoreChange = localId === change.id ? change : { ...change, id: localId }
            for (const listener of entry.listeners) listener(mapped)
            return
          }
        }
      }
      // Picked-element changes have no entry mapping: forward to entries that opted into pick mode (or the sole entry).
      for (const entry of this.entries) {
        if (entry.destroyed) continue
        if (this.entries.length === 1 || entry.declaration.pick === true) {
          for (const listener of entry.listeners) listener(change)
        }
      }
    })
  }

  private makeController(entry: HostEntry): FloatPromptController {
    const host = this
    const codeDefaults = declarationValues(entry.declaration)
    const entryValues = (): Record<string, PlainValue> => {
      if (entry.destroyed || !host.backing) return { ...codeDefaults }
      if (host.entries.length === 1) return host.backing.values
      const all = host.backing.values
      const out: Record<string, PlainValue> = {}
      for (const [localId, hostId] of entry.localToHost) {
        if (hostId in all) out[localId] = all[hostId]!
        else if (localId in codeDefaults) out[localId] = codeDefaults[localId]!
      }
      return out
    }
    const entryRecords = (): FloatValue[] => {
      if (entry.destroyed || !host.backing) return []
      if (host.entries.length === 1) return host.backing.records
      const out: FloatValue[] = []
      for (const r of host.backing.declaredRecords) {
        const localId = entry.hostToLocal.get(r.id)
        if (localId !== undefined) out.push(localId === r.id ? r : { ...r, id: localId })
      }
      return out
    }
    const setValue = (localId: string, value: PlainValue): boolean => {
      if (entry.destroyed || !host.backing) return false
      if (host.entries.length === 1) return host.backing.setValue(localId, value)
      const hostId = entry.localToHost.get(localId)
      if (!hostId) return false
      entry.liveValues.set(localId, value)
      return host.backing.setDeclaredValue(hostId, value)
    }
    const resetValues = () => {
      if (entry.destroyed || !host.backing) return
      if (host.entries.length === 1) {
        entry.liveValues.clear()
        host.backing.resetValues()
        return
      }
      for (const r of host.backing.declaredRecords) {
        const localId = entry.hostToLocal.get(r.id)
        if (localId !== undefined) {
          entry.liveValues.delete(localId)
          host.backing.setDeclaredValue(r.id, r.code)
        }
      }
    }

    return {
      name: entry.name,
      drawn: true,
      get values() {
        return entryValues()
      },
      get records() {
        return entryRecords()
      },
      problems: [],
      get element() {
        return entry.destroyed ? undefined : host.backing?.element
      },
      get launcher() {
        return entry.destroyed ? undefined : host.backing?.launcher
      },
      get store() {
        return entry.destroyed ? undefined : host.backing?.store
      },
      subscribe: (listener) => {
        entry.listeners.add(listener)
        return () => {
          entry.listeners.delete(listener)
        }
      },
      setValue,
      setValues: (values) => {
        for (const [id, value] of Object.entries(values)) setValue(id, value)
      },
      resetValues,
      setOpen: (open) => {
        if (!entry.destroyed) host.backing?.setOpen(open)
      },
      get open() {
        return entry.destroyed ? false : (host.backing?.open ?? true)
      },
      get corner() {
        return entry.destroyed ? undefined : host.backing?.corner
      },
      setCorner: (corner) => (entry.destroyed ? false : (host.backing?.setCorner(corner) ?? false)),
      setStatus: (status) => {
        if (!entry.destroyed) host.backing?.setStatus(status)
      },
      floatData: (opts) => {
        if (!host.backing) throw new Error("FloatPrompt has been destroyed.")
        return host.backing.floatData(opts)
      },
      get storageKey() {
        return host.backing?.storageKey ?? ""
      },
      destroy: () => {
        if (entry.destroyed) return
        entry.destroyed = true
        entry.listeners.clear()
        host.rebuild()
      },
    }
  }
}

// Shared on globalThis so Vite zero-config and framework adapters coordinate through one SharedHost per document.
const HOSTS_KEY = "__floatpromptSharedHosts__"
const hosts: WeakMap<Document, SharedHost> =
  ((globalThis as Record<string, unknown>)[HOSTS_KEY] as WeakMap<Document, SharedHost> | undefined) ??
  (((globalThis as Record<string, unknown>)[HOSTS_KEY] = new WeakMap<Document, SharedHost>()) as WeakMap<Document, SharedHost>)

/** Registers a floating page-level panel in the document's shared FloatPrompt host. */
export function mountSharedPanel(
  doc: Document,
  name: string,
  declaration: Declaration,
  options: FloatPromptOptions,
  createSingle: SinglePanelFactory,
): FloatPromptController {
  let host = hosts.get(doc)
  if (!host) {
    host = new SharedHost(createSingle, () => hosts.delete(doc))
    hosts.set(doc, host)
  }
  return host.register(name, declaration, options)
}

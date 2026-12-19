/*! FloatPrompt page client (build c4ce4b1c85d0). MIT License. Copyright (c) Studio MDS LLC.
   Records pointing on local dev pages for the FloatPrompt Mac app over 127.0.0.1. */
(() => {
  const script = document.currentScript;
  const viaPackage = script?.hasAttribute("data-package") || globalThis.__FLOATPROMPT_PACKAGE__ === true;
  if (globalThis.__floatpromptClient && (viaPackage || !globalThis.__FLOATPROMPT_VIA_PACKAGE__)) return;
function floatpromptStarts({ host, protocol, top, viaPackage, optIn, allowIframe, sameOriginTop, topHasClient }) {
  const packaged = viaPackage === true || optIn === true;
  const allowedProtocol = /^https?:$/.test(protocol) || (packaged && /^(file|tauri):$/.test(protocol));
  if (!allowedProtocol) return false;
  const frameAllowed = top === true || allowIframe === true || (viaPackage === true && sameOriginTop === true && topHasClient !== true);
  if (!frameAllowed) return false;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || host.endsWith(".localhost");
  return local || packaged;
}
  const optIn = script?.hasAttribute("data-production") || globalThis.__FLOATPROMPT_PRODUCTION__ === true;
  const allowIframe = script?.hasAttribute("data-allow-iframe") || globalThis.__FLOATPROMPT_ALLOW_IFRAME__ === true;
  const isTop = window === window.top;
  let sameOriginTop = isTop, topHasClient = false;
  if (!isTop) {
    try {
      void window.top.location?.href;
      sameOriginTop = true;
      topHasClient = Boolean(window.top.__floatpromptClient);
    } catch {}
  }
  if (!floatpromptStarts({ host: location.hostname, protocol: location.protocol, top: isTop, viaPackage, optIn, allowIframe, sameOriginTop, topHasClient })) return;
  if (globalThis.__floatpromptClient) {
    try { globalThis.__floatpromptTeardown?.({ handoff: true }); } catch {}
  }
  globalThis.__FLOATPROMPT_VIA_PACKAGE__ = viaPackage;
  globalThis.__floatpromptClient = "c4ce4b1c85d0";
(() => {
  const max = (value, length) => String(value ?? "").slice(0, length * 4).replace(/\s+/g, " ").trim().slice(0, length);
  const pageURL = (value, files = false) => {
    try { const p = new URL(value).protocol; return p === "http:" || p === "https:" || (files && p === "file:"); } catch { return false; }
  };
  function uuid() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const SENSITIVE_PARAMS = new Set(["access_token", "id_token", "refresh_token", "token", "code", "state", "session",
    "sessionid", "sid", "auth", "authorization", "key", "api_key", "apikey", "secret", "password", "pass", "pwd",
    "signature", "sig", "otp", "nonce", "ticket", "jwt", "credential"]);
  const SENSITIVE_SEGMENTS = new Set(["token", "secret", "auth", "session", "sig", "signature", "password", "passwd", "pwd",
    "otp", "nonce", "ticket", "jwt", "credential", "credentials", "bearer", "passcode", "hmac"]);
  const KEY_OWNERS = new Set(["api", "access", "private"]);
  const SENSITIVE_ENDINGS = /(token|secret|password|passwd|apikey|accesskey|privatekey|secretkey|sessid|sessionid|passcode)$/;
  const SECRET_VALUE = /^(sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|ghp_|gho_|github_pat_|xox[abposr]-|AIza[0-9A-Za-z_-]{20})|^eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\./;
  function decodeName(raw) {
    try { return decodeURIComponent(raw.replace(/\+/g, " ")).trim(); } catch { return raw.trim(); }
  }
  function sensitiveParam(raw) {
    const decoded = decodeName(raw), name = decoded.toLowerCase();
    if (SENSITIVE_PARAMS.has(name) || name.startsWith("x-amz-")) return true;
    const segments = decoded.slice(0, 200).replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[\s\-_.]+/);
    return segments.some((segment, i) => SENSITIVE_SEGMENTS.has(segment) || SENSITIVE_ENDINGS.test(segment) ||
      (segment === "key" && i > 0 && KEY_OWNERS.has(segments[i - 1])));
  }
  const decodeValue = (raw) => { try { return decodeURIComponent(raw.slice(0, 400).replace(/\+/g, " ")); } catch { return raw.slice(0, 400); } };
  function secretParamValue(raw) {
    return SECRET_VALUE.test(decodeValue(raw));
  }
  const CONDITIONAL_PARAMS = new Set(["sk", "pw", "csrf"]);
  function credentialLike(raw) {
    const value = decodeValue(raw);
    return SECRET_VALUE.test(value) || value.length >= 20 || (value.length >= 6 && /[A-Za-z]/.test(value) && /[0-9]/.test(value));
  }
  const conditionalParam = (name, value) => CONDITIONAL_PARAMS.has(decodeName(name).toLowerCase()) && credentialLike(value);
  const redactParam = (name, value) => sensitiveParam(name) || secretParamValue(value) || conditionalParam(name, value);
  function redactQuery(query) {
    return query.split(/([&;])/).map((part, i) => {
      if (i % 2) return part;
      const at = part.indexOf("=");
      return at > 0 && redactParam(part.slice(0, at), part.slice(at + 1)) ? `${part.slice(0, at)}=redacted` : part;
    }).join("");
  }
  function safeURL(value) {
    if (typeof value !== "string" || !value) return value;
    const hashAt = value.indexOf("#");
    let base = hashAt < 0 ? value : value.slice(0, hashAt);
    let hash = hashAt < 0 ? "" : value.slice(hashAt);
    base = base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#@]*@/i, "$1redacted@");
    const queryAt = base.indexOf("?");
    if (queryAt >= 0) base = base.slice(0, queryAt + 1) + redactQuery(base.slice(queryAt + 1));
    const pathEnd = queryAt >= 0 ? queryAt : base.length;
    base = base.slice(0, pathEnd).replace(/;([^;/?#=]+)=([^;/?#]*)/g, (all, name, value) =>
      redactParam(name, value) ? `;${name}=redacted` : all) + base.slice(pathEnd);
    if (hash) {
      const pairs = [...hash.slice(1).matchAll(/(?:^|[?&#/;])([^=&?#/;]+)=([^&?#/;]*)/g)];
      if (pairs.some(([, name, value]) => redactParam(name, value))) hash = "#redacted";
    }
    return base + hash;
  }
  function urlEnd(match) {
    let end = match.length;
    for (;;) {
      const last = match[end - 1];
      if (".,!?;".includes(last)) { end--; continue; }
      if (last === ")") {
        const body = match.slice(0, end);
        if ((body.match(/\)/g) || []).length > (body.match(/\(/g) || []).length) { end--; continue; }
      }
      return end;
    }
  }
  function scrubURLs(text) {
    return String(text ?? "").replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, (match) => {
      const end = urlEnd(match), url = match.slice(0, end), tail = match.slice(end);
      const position = /(?::\d+){1,2}$/.exec(url)?.[0] ?? "";
      return safeURL(url.slice(0, url.length - position.length)) + position + tail;
    });
  }
  function selectorCache() {
    let entries = new WeakMap(), generation = 0;
    return {
      bump() { generation++; },
      drop(element) { entries.delete(element); },
      clear() { entries = new WeakMap(); },
      get generation() { return generation; },
      get(element, cached, { compute, matches, unique, volatile = () => false }) {
        const entry = cached ? entries.get(element) : undefined;
        if (entry) {
          try {
            const proven = entry.generation === generation && !volatile(element, entry.selector);
            if (matches(element, entry.selector) && (proven || unique(element, entry.selector))) {
              entry.generation = generation; return entry.selector;
            }
          } catch {   }
        }
        const selector = compute(element);
        entries.set(element, { selector, generation });
        return selector;
      },
    };
  }
  function evidenceWeight(durationMs, scrolling = false, travelPx = 0) {
    const dwell = Math.max(0, Number(durationMs) || 0);
    const saturated = Math.min(1, Math.log1p(dwell / 600) / Math.log1p(5000 / 600));
    const motion = travelPx > 80 ? 0.6 : 1;
    return Math.round(saturated * (scrolling ? 0.25 : 1) * motion * 1000) / 1000;
  }
  function hoverInterval(start, end, scrolling, travelPx = 0) {
    const durationMs = Math.max(0, end - start);
    return { startBrowserTimeMs: start, endBrowserTimeMs: end, durationMs,
      scrolling: Boolean(scrolling), travelPx: Math.round(travelPx),
      weight: evidenceWeight(durationMs, scrolling, travelPx) };
  }
  const SECRET_WORDS = /password|passwd|secret|token|authorization|credential|cookie|csrf|xsrf|session|apikey|privatekey/i;
  const SECRET_SEGMENTS = new Set(["key", "auth", "otp", "ssn", "cvv", "cvc", "pin", "jwt"]);
  const CARD_DETAILS = new Set(["number", "num", "cvv", "cvc", "expiry", "exp"]);
  function secretName(name) {
    if (SECRET_WORDS.test(name)) return true;
    const segments = name.slice(5).toLowerCase().split(/[-_.:]+/);
    return segments.some((segment) => SECRET_SEGMENTS.has(segment))
      || (segments.includes("card") && segments.some((segment) => CARD_DETAILS.has(segment)));
  }
  function looksLikePath(run) {
    if (!run.includes("/")) return false;
    const parts = run.split("/").filter(Boolean);
    if (parts.length < 2) return false;
    return parts.filter((part) => /^[A-Za-z][a-z]+(?:[A-Z][a-z]+)*$/.test(part)).length >= 2;
  }
  function secretValue(raw) {
    const value = String(raw ?? "").slice(0, 2048);
    if (SECRET_VALUE.test(value)) return true;
    if (/eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*/.test(value)) return true;
    if (/sk_live_|sk_test_|pk_live_|ghp_|xox[bp]-/.test(value)) return true;
    if (/[0-9a-f]{32,}/i.test(value)) return true;
    const mixed = (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run);
    if ((value.match(/[A-Za-z0-9_-]{32,}/g) || []).some(mixed)) return true;
    return (value.match(/[A-Za-z0-9+/]{32,}/g) || []).some((run) => mixed(run) && !looksLikePath(run));
  }
  function identifyingData(entries) {
    const result = {};
    let bytes = 0;
    for (const [name, raw] of entries) {
      if (!name.startsWith("data-") || secretName(name) || secretValue(raw)) continue;
      const value = max(raw, 160);
      if (!value || Object.keys(result).length >= 16 || bytes + name.length + value.length > 1600) continue;
      result[name] = value; bytes += name.length + value.length;
    }
    return result;
  }
  function shouldSamplePointer(previous, next, now, lastAt, minimumInterval = 40) {
    if (now - lastAt < minimumInterval) return false;
    return !previous || previous.x !== next.x || previous.y !== next.y ||
      previous.scrollX !== next.scrollX || previous.scrollY !== next.scrollY || previous.targetId !== next.targetId;
  }
  function nextPointerSampleAt(previous, next, now, lastAt, minimumInterval = 40) {
    if (shouldSamplePointer(previous, next, now, lastAt, minimumInterval)) return now;
    return shouldSamplePointer(previous, next, Infinity, lastAt, minimumInterval) ? lastAt + minimumInterval : null;
  }
  const OUTLINE = Object.freeze({ color: "#0a84ff", width: 2.5, fillOpacity: 0, offset: 0,
    tagHeight: 22, tagLineHeight: 18, tagPaddingX: 8, tagPaddingY: 2, tagRadius: 9, tagFontSize: 11, tagClear: 4, tagRoom: 24,
    text: "Captured", reusedText: "Already captured", notCapturedText: "Not captured", tagDuration: 1.2, move: 0.1,
    diskFullText: "Not captured · disk nearly full",
    screenMargin: 2, nativeElementRadius: 6, textMinRadius: 2 });
  function fitRadii(radii, w, h) {
    const [[a, b], [c, e], [g, k], [m, n]] = radii;
    const f = Math.min(1, ...[[w, a + c], [w, m + g], [h, b + n], [h, e + k]].filter(([, s]) => s > 0).map(([l, s]) => l / s));
    return radii.map(([x, y]) => [x * f, y * f]);
  }
  function cornerRadii(values, w, h) {
    const px = (v, length) => (v.endsWith("%") ? parseFloat(v) / 100 * length : parseFloat(v)) || 0;
    return fitRadii(values.map((value) => {
      const [x, y = x] = String(value || "0").trim().split(/\s+/);
      const rx = px(x, w), ry = px(y, h);
      return rx > 0 && ry > 0 ? [rx, ry] : [0, 0];
    }), w, h);
  }
  const grow = (radii, by) => radii.map(([x, y]) => (x > 0 && y > 0 ? [Math.max(0, x + by), Math.max(0, y + by)] : [0, 0]));
  function sideDistances(rect, base, bounds) {
    const hw = OUTLINE.width / 2, d = { l: base, t: base, r: base, b: base };
    if (!bounds) return d;
    const right = bounds.x + bounds.width, bottom = bounds.y + bounds.height, x2 = rect.x + rect.w, y2 = rect.y + rect.h;
    if (rect.x - base - hw < bounds.x && rect.x >= bounds.x - OUTLINE.width) d.l = rect.x - bounds.x - hw;
    if (rect.y - base - hw < bounds.y && rect.y >= bounds.y - OUTLINE.width) d.t = rect.y - bounds.y - hw;
    if (x2 + base + hw > right && x2 <= right + OUTLINE.width) d.r = right - x2 - hw;
    if (y2 + base + hw > bottom && y2 <= bottom + OUTLINE.width) d.b = bottom - y2 - hw;
    return d;
  }
  function outlineGeometry(rect, kind, radii, boxless = false, bounds = null) {
    const O = OUTLINE, win = kind === "window", hw = O.width / 2;
    const d = sideDistances(rect, win ? 0 : O.offset + hw, bounds);
    const c = { x: rect.x - d.l, y: rect.y - d.t, w: rect.w + d.l + d.r, h: rect.h + d.t + d.b };
    const by = [[d.l, d.t], [d.r, d.t], [d.r, d.b], [d.l, d.b]];
    let rc = fitRadii(radii.map(([x, y], i) => (x > 0 && y > 0 ? [Math.max(0, x + by[i][0]), Math.max(0, y + by[i][1])] : [0, 0])), c.w, c.h);
    if (boxless) rc = fitRadii(rc.map(([x, y]) => [Math.max(x, O.textMinRadius), Math.max(y, O.textMinRadius)]), c.w, c.h);
    const outer = { x: c.x - hw, y: c.y - hw, w: c.w + O.width, h: c.h + O.width, r: grow(rc, hw) };
    const inner = { x: c.x + hw, y: c.y + hw, w: c.w - O.width, h: c.h - O.width, r: grow(rc, -hw) };
    return { win, boxless: Boolean(boxless), radii, rc, sides: d, center: c, outer, inner };
  }
  function tagPlacement(G, w, h, viewport) {
    const O = OUTLINE, { outer, inner } = G, m = O.screenMargin, c = O.tagClear;
    const keepY = (y) => Math.max(m, Math.min(viewport.height - h - m, y));
    const onScreen = (y) => y >= m && y + h <= viewport.height - m;
    const result = (at, center, y) => {
      const x = centeredTagX(center, w, 0, viewport.width, m), ideal = center - w / 2;
      return { x, y: keepY(y), w, h, at, align: x > ideal + 0.001 ? "left" : x < ideal - 0.001 ? "right" : "centered" };
    };
    if (inner.w >= w + O.tagRoom && inner.h >= h + c + O.tagRoom) {
      const center = inner.x + inner.w / 2, bottom = inner.y + inner.h - c - h, top = inner.y + c;
      if (onScreen(bottom) || !onScreen(top)) return result("inside bottom", center, bottom);
      return result("inside top", center, top);
    }
    const below = outer.y + outer.h + c, above = outer.y - c - h;
    const at = onScreen(below) || !onScreen(above) ? "outside bottom" : "outside top";
    return result(at, outer.x + outer.w / 2, at === "outside bottom" ? below : above);
  }
  const centeredTagX = (center, w, min, max, margin) => Math.max(min + margin, Math.min(max - margin - w, center - w / 2));
  function outlinePath(x, y, w, h, radii) {
    const f = (v) => +v.toFixed(3);
    const [[a, b], [c, e], [g, k], [m, n]] = fitRadii(radii, w, h).map((p) => p.map(f));
    return `M${f(x + a)} ${f(y)}H${f(x + w - c)}A${c} ${e} 0 0 1 ${f(x + w)} ${f(y + e)}V${f(y + h - k)}A${g} ${k} 0 0 1 ${f(x + w - g)} ${f(y + h)}`
      + `H${f(x + m)}A${m} ${n} 0 0 1 ${f(x)} ${f(y + h - n)}V${f(y + b)}A${a} ${b} 0 0 1 ${f(x + a)} ${f(y)}Z`;
  }
  const STYLE_NAMES = Object.freeze(["display", "position", "font-family", "font-size", "font-weight", "line-height", "letter-spacing",
    "color", "background-color", "padding", "margin", "gap", "border-radius", "width", "height", "pointer-events", "fill", "stroke",
    "stroke-width", "transform", "rotate"]);
  const finiteAll = (...values) => values.every((value) => typeof value === "number" && Number.isFinite(value));
  const boxOK = (box) => Boolean(box) && finiteAll(box.x, box.y, box.w, box.h) && box.w > 0 && box.h > 0;
  function intersectBox(a, b) {
    if (!boxOK(a) || !boxOK(b)) return null;
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }
  const topFrame = (width, height) => ({ x: 0, y: 0, sx: 1, sy: 1, clip: intersectBox({ x: 0, y: 0, w: width, h: height }, { x: 0, y: 0, w: width, h: height }) });
  function childFrame(rect, layout, child) {
    const L = layout || {};
    if (!rect || !finiteAll(rect.x, rect.y, rect.width, rect.height, L.offsetWidth, L.offsetHeight, L.clientLeft, L.clientTop,
      L.clientWidth, L.clientHeight) || L.offsetWidth <= 0 || L.offsetHeight <= 0 || rect.width <= 0 || rect.height <= 0) return null;
    const pad = (value) => (finiteAll(value) && value > 0 ? value : 0);
    const pl = pad(L.paddingLeft), pt = pad(L.paddingTop), pr = pad(L.paddingRight), pb = pad(L.paddingBottom);
    const kx = rect.width / L.offsetWidth, ky = rect.height / L.offsetHeight;
    const box = { x: rect.x + (L.clientLeft + pl) * kx, y: rect.y + (L.clientTop + pt) * ky,
      w: (L.clientWidth - pl - pr) * kx, h: (L.clientHeight - pt - pb) * ky };
    if (!boxOK(box)) return null;
    const calibrated = (extent, inner, fallback) => {
      const s = finiteAll(inner) && inner > 0 ? extent / inner : NaN;
      return Number.isFinite(s) && s > 0.05 && s < 20 ? s : fallback;
    };
    return { x: box.x, y: box.y, sx: calibrated(box.w, child?.width, kx), sy: calibrated(box.h, child?.height, ky), box };
  }
  const mapFramePoint = (m, p) => (p && finiteAll(p.x, p.y) ? { x: m.x + p.x * m.sx, y: m.y + p.y * m.sy } : null);
  const mapFrameBox = (m, b) => (b && finiteAll(b.x, b.y, b.w, b.h) ? { x: m.x + b.x * m.sx, y: m.y + b.y * m.sy, w: b.w * m.sx, h: b.h * m.sy } : null);
  function composeFrame(parent, local, parentViewport, visible = null) {
    if (!parent || !local) return null;
    const view = { x: 0, y: 0, w: parentViewport?.width, h: parentViewport?.height };
    const shown = intersectBox(local.box, visible ? intersectBox(visible, view) : view);
    const clip = shown && parent.clip ? intersectBox(parent.clip, mapFrameBox(parent, shown)) : null;
    return { x: parent.x + local.x * parent.sx, y: parent.y + local.y * parent.sy, sx: parent.sx * local.sx, sy: parent.sy * local.sy, clip };
  }
  const axisAligned = (matrix) => !matrix || (matrix.is2D !== false && Math.abs(matrix.b) < 1e-6 && Math.abs(matrix.c) < 1e-6 && matrix.a > 0 && matrix.d > 0);
  const VIEW_FIELDS = ["scrollX", "scrollY", "width", "height", "dpr", "screenX", "screenY", "outerWidth", "outerHeight", "visible"];
  const sameView = (a, b) => Boolean(a && b) && VIEW_FIELDS.every((k) => a[k] === b[k]) &&
    (a.visualViewport?.scale ?? 1) === (b.visualViewport?.scale ?? 1) && (a.visualViewport?.offsetLeft ?? 0) === (b.visualViewport?.offsetLeft ?? 0) &&
    (a.visualViewport?.offsetTop ?? 0) === (b.visualViewport?.offsetTop ?? 0);
  function pointingGate() {
    let held = false, current = null, pointedSession = null;
    const release = () => { const was = held; held = false; return was; };
    return {
      get held() { return held; },
      start(sessionId, pointed) { current = sessionId; held = pointed === false && pointedSession !== sessionId; },
      pointing(sessionId) { pointedSession = sessionId; return sessionId === current ? release() : false; },
      pressed: release,
      heldAnswer() { held = true; },
    };
  }
  function viewStream({ read, send, requestFrame, cancelFrame }) {
    let on = false, frame = null, last = null, out = false, waiting = false;
    const flush = (force) => {
      if (!on) return;
      if (out) { waiting = true; return; }
      const view = read();
      if (!force && sameView(last, view)) return;
      last = view; out = true;
      let sent;
      try { sent = Promise.resolve(send(view)); } catch { sent = Promise.resolve(); }
      sent.catch(() => {}).finally(() => { out = false; if (waiting) { waiting = false; flush(false); } });
    };
    return Object.freeze({
      start() { if (on) return; on = true; last = null; flush(true); },
      stop() { on = false; waiting = false; last = null; if (frame !== null) cancelFrame(frame); frame = null; },
      poke() { if (!on || frame !== null) return; frame = requestFrame(() => { frame = null; flush(false); }); },
      now() { flush(false); },
      get on() { return on; }
    });
  }
  const INK = Object.freeze({ fadeEasing: "cubic-bezier(0.42, 0, 0.58, 1)", maxPoints: 4000, maxIds: 256, color: "#ff3b30",
    tag: Object.freeze({ text: "Captured", height: 22, paddingX: 8, paddingY: 2, radius: 9, fontSize: 11, lineHeight: 18, rise: 2, appearMs: 150 }) });
  const inkNumber = (v) => String(Math.round(v * 100) / 100);
  function inkPathData(flat, straight = false) {
    const p = [];
    for (let i = 0; i + 1 < flat.length; i += 2) p.push({ x: flat[i], y: flat[i + 1] });
    if (!p.length) return "";
    const pt = (q) => `${inkNumber(q.x)} ${inkNumber(q.y)}`;
    let d = `M${pt(p[0])}`;
    if (straight && p.length > 1) return `${d}L${pt(p.at(-1))}`;
    if (p.length === 1) return `${d}L${pt(p[0])}`;
    if (p.length < 3) { for (const q of p.slice(1)) d += `C${pt(q)} ${pt(q)} ${pt(q)}`; return d; }
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
    }
    return d;
  }
  function inkBounds(flat, pad = 0) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < flat.length; i += 2) {
      x0 = Math.min(x0, flat[i]); x1 = Math.max(x1, flat[i]); y0 = Math.min(y0, flat[i + 1]); y1 = Math.max(y1, flat[i + 1]);
    }
    if (!Number.isFinite(x0)) return null;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  }
  function inkHostBox(boxes, area) {
    const shown = boxes.filter(Boolean);
    if (!shown.length) return null;
    const x0 = Math.max(area.x, Math.floor(Math.min(...shown.map((b) => b.x)))), y0 = Math.max(area.y, Math.floor(Math.min(...shown.map((b) => b.y))));
    const x1 = Math.min(area.x + area.w, Math.ceil(Math.max(...shown.map((b) => b.x + b.w)))), y1 = Math.min(area.y + area.h, Math.ceil(Math.max(...shown.map((b) => b.y + b.h))));
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  const boxArea = (b) => (b ? Math.max(0, b.w) * Math.max(0, b.h) : 0);
  function inkAnchor(candidates, bounds) {
    const area = boxArea(bounds);
    if (!(area > 0)) return -1;
    const shared = (box) => boxArea(intersectBox(box, bounds));
    let best = -1, size = 0;
    candidates.forEach((c, i) => {
      const a = boxArea(c.box);
      if (!c.root && c.under && a >= 0.15 * area && shared(c.box) >= 0.75 * a && a > size) { best = i; size = a; }
    });
    if (best >= 0) return best;
    candidates.forEach((c, i) => {
      const a = boxArea(c.box);
      if (!c.root && !c.scroller && a > 0 && shared(c.box) >= 0.5 * area && (best < 0 || a < size)) { best = i; size = a; }
    });
    return best;
  }
  function inkStartMode(chain) {
    for (const link of chain) {
      if (link.position === "fixed") return "fixed";
      if (link.position !== "sticky" || !link.box || !link.port) continue;
      const { box, port, insets = {} } = link;
      const at = (inset, edge) => Number.isFinite(inset) && Math.abs(edge - inset) < 1;
      if (at(insets.top, box.y - port.y) || at(insets.bottom, port.y + port.h - box.y - box.h) ||
          at(insets.left, box.x - port.x) || at(insets.right, port.x + port.w - box.x - box.w)) return "fixed";
    }
    return "doc";
  }
  function inkNextMode(mode, docDelta, screenDelta) {
    const d = Math.hypot(docDelta.x, docDelta.y), s = Math.hypot(screenDelta.x, screenDelta.y);
    if (Math.abs(d - s) < 0.01) return mode;
    return d < s ? "doc" : "fixed";
  }
  const FRAME_YIELD_MS = 120, FRAME_POINTER = "floatprompt:pointer-in-frame";
  function frameYield({ waitMs = FRAME_YIELD_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
    let pending = null, timer = null;
    const cancel = () => { if (timer !== null) clearTimer(timer); timer = null; pending = null; };
    return {
      entered(point, hold) {
        cancel();
        pending = { x: point.x, y: point.y };
        timer = setTimer(() => { const at = pending; timer = null; pending = null; if (at) hold(at); }, waitMs);
      },
      claimed: cancel, moved: cancel, stop: cancel,
      get waiting() { return pending !== null; }
    };
  }
  const isFrameTag = (tag) => typeof tag === "string" && /^i?frame$/i.test(tag);
  const framePointerClaim = () => ({ type: FRAME_POINTER });
  const isFramePointerClaim = (data) => Boolean(data) && typeof data === "object" && !Array.isArray(data) && data.type === FRAME_POINTER;
  const INK_UNDER = Object.freeze({ samples: 16, grid: Object.freeze([0.25, 0.5, 0.75]), above: 8, elements: 12, bytes: 48 * 1024 });
  function inkProbes(client, view) {
    const n = Math.floor((client?.length || 0) / 2);
    if (!n || !client.every(Number.isFinite) || !(view?.w > 0) || !(view?.h > 0)) return [];
    const at = (i) => ({ x: client[2 * i], y: client[2 * i + 1] });
    const bounds = inkBounds(client);
    const out = [{ ...at(0), role: "start" }];
    if (n > 1) out.push({ ...at(n - 1), role: "end" });
    const step = Math.max(1, Math.ceil((n - 2) / (INK_UNDER.samples - 2)));
    for (let i = step; i < n - 1; i += step) out.push({ ...at(i), role: "path" });
    out.push({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2, role: "centre" });
    if (bounds.w >= 12 && bounds.h >= 12) {
      for (const fx of INK_UNDER.grid) for (const fy of INK_UNDER.grid) {
        if (fx !== 0.5 || fy !== 0.5) out.push({ x: bounds.x + fx * bounds.w, y: bounds.y + fy * bounds.h, role: "inside" });
      }
    }
    if (bounds.w >= 24 && bounds.h <= Math.max(6, 0.15 * bounds.w)) {
      const height = (x) => {
        let best = at(0).y, gap = Infinity;
        for (let i = 0; i + 1 < n; i++) {
          const a = at(i), b = at(i + 1), lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
          if (x >= lo && x <= hi && hi > lo) return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
          const d = Math.min(Math.abs(x - a.x), Math.abs(x - b.x));
          if (d < gap) { gap = d; best = Math.abs(x - a.x) <= Math.abs(x - b.x) ? a.y : b.y; }
        }
        return best;
      };
      for (const f of INK_UNDER.grid) { const x = bounds.x + f * bounds.w; out.push({ x, y: height(x) - INK_UNDER.above, role: "above" }); }
    }
    return out.filter((p) => p.x >= 0 && p.y >= 0 && p.x < view.w && p.y < view.h);
  }
  function inkUnderPick(found, bounds, view, limit = INK_UNDER.elements) {
    const viewArea = Math.max(0, view?.w) * Math.max(0, view?.h);
    const usable = found.map((c, i) => ({ c, i, area: boxArea(c.box) }))
      .filter(({ c, area }) => !c.root && area > 0 && !(viewArea > 0 && area >= 0.9 * viewArea));
    const within = (inner, outer, slack) => inner.x >= outer.x - slack && inner.y >= outer.y - slack &&
      inner.x + inner.w <= outer.x + outer.w + slack && inner.y + inner.h <= outer.y + outer.h + slack;
    const smallest = (a, b) => a.area - b.area || a.i - b.i;
    const tops = usable.filter(({ c }) => c.top).sort(smallest);
    const enclosed = usable.filter(({ c }) => !c.top && bounds && within(c.box, bounds, 2)).sort((a, b) => b.area - a.area || a.i - b.i);
    const holders = usable.filter(({ c }) => !c.top && bounds && within(bounds, c.box, 1) && !within(c.box, bounds, 2)).sort(smallest).slice(0, 2);
    return [...new Set([...tops, ...enclosed, ...holders].map(({ i }) => i))].slice(0, Math.max(0, limit));
  }
  function inkFrameClient(points, mapping, viewport) {
    const m = mapping, v = viewport;
    if (!m || !v || !finiteAll(m.x, m.y, m.sx, m.sy, v.scrollX, v.scrollY) || !(m.sx > 0) || !(m.sy > 0) || !Array.isArray(points)) return null;
    return points.map((value, i) => (i % 2 ? (value - v.scrollY - m.y) / m.sy : (value - v.scrollX - m.x) / m.sx));
  }
  function inkUnderRecord({ inkId, elements, probes, scrollX, scrollY, viewport, frame }, bytes = INK_UNDER.bytes) {
    const kept = Array.isArray(elements) ? elements.slice(0, INK_UNDER.elements) : [];
    const build = () => ({ inkId, scrollX, scrollY, viewport, elements: kept, probes: probes || {}, ...(frame ? { frame } : {}) });
    while (kept.length && JSON.stringify(build()).length > bytes) kept.pop();
    return kept.length ? build() : null;
  }
  function inkCommand(p) {
    if (!p || typeof p !== "object") return null;
    const id = (v) => (typeof v === "string" && v.length > 0 && v.length <= 100 ? v : null);
    const ids = (v) => (Array.isArray(v) ? v.slice(0, INK.maxIds).map(id).filter(Boolean) : []);
    const n = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);
    const color = typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : INK.color;
    switch (p.op) {
      case "draw": {
        const points = Array.isArray(p.points) && p.points.length >= 2 && p.points.length % 2 === 0 && p.points.length <= 2 * INK.maxPoints &&
          p.points.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e7) ? p.points : null;
        const width = n(p.width, 0.01, 200);
        if (!id(p.id) || !id(p.documentId) || !points || width === null) return null;
        return { op: "draw", id: p.id, documentId: p.documentId, points, straight: p.straight === true, width, color };
      }
      case "tag": {
        const centerX = n(p.centreX, -1e7, 1e7), top = n(p.top, -1e7, 1e7), scale = n(p.scale, 0.01, 100);
        if (!id(p.id) || !id(p.documentId) || centerX === null || top === null || scale === null) return null;
        return { op: "tag", id: p.id, documentId: p.documentId, centerX, top, scale, color };
      }
      case "fade": {
        const at = n(p.at, 0, 1e15), duration = n(p.duration, 0, 5000);
        if (at === null || duration === null) return null;
        return { op: "fade", ids: ids(p.ids), tags: ids(p.tags), at, duration };
      }
      case "remove": return { op: "remove", ids: ids(p.ids), tags: ids(p.tags) };
      case "visible": return { op: "visible", on: p.on === true };
      case "clear": return { op: "clear" };
      default: return null;
    }
  }
  const FLOATDATA_TYPES = ["slider", "number", "switch", "choice", "color", "text", "image", "pad", "spring"];
  function floatdataPad(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    if (typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y)) {
      return { x: value.x, y: value.y };
    }
    return null;
  }
  function floatdataSpring(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    if (value.type === "spring") {
      if (typeof value.visualDuration === "number" && Number.isFinite(value.visualDuration) && value.visualDuration > 0
        && typeof value.bounce === "number" && Number.isFinite(value.bounce) && value.bounce >= -1 && value.bounce < 1) {
        return { type: "spring", visualDuration: value.visualDuration, bounce: value.bounce };
      }
      if (typeof value.stiffness === "number" && Number.isFinite(value.stiffness) && value.stiffness > 0
        && typeof value.damping === "number" && Number.isFinite(value.damping) && value.damping >= 0
        && typeof value.mass === "number" && Number.isFinite(value.mass) && value.mass > 0) {
        return { type: "spring", stiffness: value.stiffness, damping: value.damping, mass: value.mass };
      }
      return null;
    }
    if (value.type === "cubic" && typeof value.duration === "number" && Number.isFinite(value.duration) && value.duration > 0
      && Array.isArray(value.curve) && value.curve.length === 4) {
      const [x1, y1, x2, y2] = value.curve;
      if ([x1, y1, x2, y2].every((n) => typeof n === "number" && Number.isFinite(n)) && x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1) {
        return { type: "cubic", duration: value.duration, curve: [x1, y1, x2, y2] };
      }
    }
    return null;
  }
  function floatdataScalar(value, type) {
    if (type === "image") {
      if (typeof value !== "string" || value.length > 1000 || /^\s*data:/i.test(value) || secretValue(value)) return { ok: false };
      return { ok: true, value: scrubURLs(value) };
    }
    if (type === "pad") {
      const pad = floatdataPad(value);
      return pad ? { ok: true, value: pad } : { ok: false };
    }
    if (type === "spring") {
      const spring = floatdataSpring(value);
      return spring ? { ok: true, value: spring } : { ok: false };
    }
    if (typeof value === "boolean") return { ok: true, value };
    if (typeof value === "number") return Number.isFinite(value) ? { ok: true, value } : { ok: false };
    if (typeof value === "string" && value.length <= 4000 && !secretValue(value)) return { ok: true, value: scrubURLs(value) };
    if (!type && value && typeof value === "object") {
      const pad = floatdataPad(value);
      if (pad) return { ok: true, value: pad };
      const spring = floatdataSpring(value);
      if (spring) return { ok: true, value: spring };
    }
    return { ok: false };
  }
  function floatdataMeta(value, depth = 0) {
    if (depth > 4 || value === null || value === undefined) return undefined;
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    if (typeof value === "string") return value.length <= 1000 && !secretValue(value) ? scrubURLs(value) : undefined;
    if (Array.isArray(value)) {
      const out = [];
      for (const item of value.slice(0, 32)) {
        const clean = floatdataMeta(item, depth + 1);
        if (clean !== undefined) out.push(clean);
      }
      return out;
    }
    if (typeof value === "object") {
      const out = {};
      for (const [k, v] of Object.entries(value).slice(0, 24)) {
        if (!k || k.length > 64 || secretName(`data-${k}`)) continue;
        const clean = floatdataMeta(v, depth + 1);
        if (clean !== undefined) out[k] = clean;
      }
      return Object.keys(out).length ? out : undefined;
    }
    return undefined;
  }
  function floatcommentRect(raw) {
    if (!raw || typeof raw !== "object") return undefined;
    const x = raw.x, y = raw.y, width = raw.width, height = raw.height;
    if (![x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
    return { x, y, width, height };
  }
  function floatcommentRecord(detail) {
    if (!detail || typeof detail !== "object") return null;
    const kind = detail.kind === "save" || detail.kind === "clear" ? detail.kind : null;
    const c = detail.comment;
    if (!kind || !c || typeof c !== "object") return null;
    if (typeof c.id !== "string" || !c.id || c.id.length > 120) return null;
    if (typeof c.text !== "string" || c.text.length > 8000 || secretValue(c.text)) return null;
    if (!c.target || typeof c.target !== "object" || typeof c.target.selector !== "string" || typeof c.target.tag !== "string") return null;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return null;
    const target = {
      selector: max(scrubURLs(c.target.selector), 500),
      tag: max(c.target.tag, 64),
    };
    for (const [k, lim] of [["component", 200], ["source", 1000], ["text", 240], ["label", 240]]) {
      if (typeof c.target[k] === "string" && c.target[k] && c.target[k].length <= lim && !secretValue(c.target[k])) {
        target[k] = scrubURLs(c.target[k]);
      }
    }
    const rect = floatcommentRect(c.target.rect);
    if (rect) target.rect = rect;
    const comment = {
      id: c.id,
      text: scrubURLs(c.text),
      page: typeof c.page === "string" ? safeURL(c.page) : "",
      target,
      x: c.x,
      y: c.y,
      attached: c.attached !== false,
      ...(typeof c.updated === "string" && c.updated.length <= 64 ? { updated: c.updated } : {}),
    };
    if (typeof c.selectedText === "string" && c.selectedText && c.selectedText.length <= 2000 && !secretValue(c.selectedText)) {
      comment.selectedText = scrubURLs(c.selectedText);
    }
    const area = floatcommentRect(c.area);
    if (area) comment.area = area;
    if (c.viewport && typeof c.viewport === "object" && Number.isFinite(c.viewport.width) && Number.isFinite(c.viewport.height)) {
      comment.viewport = { width: c.viewport.width, height: c.viewport.height };
    }
    const out = { action: kind, comment };
    if (detail.point && typeof detail.point === "object" && Number.isFinite(detail.point.x) && Number.isFinite(detail.point.y)) {
      out.point = { x: detail.point.x, y: detail.point.y };
    }
    return out;
  }
  function floatdataDefaultEntry(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.values) || raw.values.length > 500) return null;
    const values = [];
    let omitted = 0;
    for (const entry of raw.values) {
      if (!entry || typeof entry.id !== "string" || !entry.id || entry.id.length > 240 || secretName(`data-${entry.id}`)) { omitted++; continue; }
      const type = FLOATDATA_TYPES.includes(entry.type) ? entry.type : undefined;
      const checked = floatdataScalar(entry.value, type);
      if (!checked.ok) { omitted++; continue; }
      values.push({ id: entry.id, value: checked.value });
    }
    if (!values.length && !omitted) return null;
    const out = { values, setBy: "person" };
    if (typeof raw.time === "string" && raw.time.length <= 64 && !secretValue(raw.time)) out.time = raw.time;
    else if (typeof raw.time === "number" && Number.isFinite(raw.time)) out.time = raw.time;
    if (typeof raw.scope === "string" && raw.scope.length <= 240 && !secretValue(raw.scope)) out.scope = scrubURLs(raw.scope);
    if (omitted) out.omitted = omitted;
    return out;
  }
  function floatdataSnapshot(text) {
    const bad = (reason) => ({ schema: "floatdata/1", id: "unknown", revision: 0, values: [], complete: false, error: reason });
    if (typeof text !== "string" || text.length > 2000000) return bad("FloatData exceeds the 2 MB capture limit.");
    let raw; try { raw = JSON.parse(text); } catch { return bad("FloatData is not valid JSON."); }
    if (!raw || raw.schema !== "floatdata/1" || typeof raw.id !== "string" || !raw.id || raw.id.length > 120 || !Array.isArray(raw.values)) {
      return bad("Unsupported FloatData state.");
    }
    const out = { schema: "floatdata/1", id: raw.id, revision: Number.isSafeInteger(raw.revision) && raw.revision >= 0 ? raw.revision : 0, values: [], complete: true };
    if (typeof raw.address === "string" && raw.address.length <= 2048) out.address = safeURL(raw.address);
    if (typeof raw.viewport === "string" && raw.viewport.length <= 64 && !secretValue(raw.viewport)) out.viewport = raw.viewport;
    if (raw.values.length > 5000) return { ...out, complete: false, error: "FloatData exceeds the 5000-value capture limit." };
    const seen = new Set(); let omitted = 0, unavailable = 0;
    for (const p of raw.values) {
      if (!p || typeof p.id !== "string" || !p.id || p.id.length > 240 || secretName(`data-${p.id}`) || seen.has(p.id) || !FLOATDATA_TYPES.includes(p.type)) {
        omitted++; continue;
      }
      const page = floatdataScalar(p.page, p.type), code = floatdataScalar(p.code, p.type);
      if (!page.ok || !code.ok) { omitted++; continue; }
      const item = { id: p.id, type: p.type, page: page.value, code: code.value, changed: JSON.stringify(page.value) !== JSON.stringify(code.value) };
      let valid = true;
      if (p.atStart !== undefined && p.atStart !== null) {
        const atStart = floatdataScalar(p.atStart, p.type);
        if (!atStart.ok) valid = false; else item.atStart = atStart.value;
      }
      for (const [name, limit] of [
        ["label", 1000], ["group", 1000], ["target", 2000], ["property", 1000], ["unit", 120], ["source", 1000], ["media", 1000],
        ["css", 1000], ["token", 240], ["tokenValue", 400], ["tokenCode", 400], ["tokenAlias", 240], ["tokenMedia", 400],
        ["tokenUnthemed", 240], ["tokenSheet", 500], ["element", 500], ["ruleValue", 240], ["inline", 1000], ["near", 400],
      ]) {
        if (p[name] != null) {
          if (typeof p[name] !== "string" || p[name].length > limit || secretValue(p[name])) { valid = false; break; }
          item[name] = scrubURLs(p[name]);
        }
      }
      if (valid) {
        for (const numName of ["tokenUses", "instances", "elements"]) {
          if (p[numName] != null && typeof p[numName] === "number" && Number.isFinite(p[numName])) item[numName] = p[numName];
        }
        if (p.fromBrowser === true || p.fromBrowser === "unreadable") item.fromBrowser = p.fromBrowser;
        if (Array.isArray(p.tokenAlso)) {
          const also = floatdataMeta(p.tokenAlso, 1);
          if (Array.isArray(also) && also.length) item.tokenAlso = also;
        }
        for (const objName of ["rule", "via", "utility"]) {
          if (p[objName] && typeof p[objName] === "object") {
            const clean = floatdataMeta(p[objName], 0);
            if (clean && typeof clean === "object") item[objName] = clean;
          }
        }
      }
      if (valid && p.setBy != null) {
        if (p.setBy === "person" || p.setBy === "agent") item.setBy = p.setBy;
        else valid = false;
      }
      if (valid && p.error != null) {
        if (typeof p.error !== "string" || p.error.length > 1000 || secretValue(p.error)) valid = false;
        else item.error = scrubURLs(p.error);
      }
      if (!valid) { omitted++; continue; }
      if (item.error) unavailable++;
      seen.add(p.id); out.values.push(item);
    }
    if (Array.isArray(raw.setAsDefault)) {
      const defaults = [];
      for (const entry of raw.setAsDefault.slice(0, 200)) {
        const parsed = floatdataDefaultEntry(entry);
        if (parsed) {
          if (parsed.omitted) omitted += parsed.omitted;
          defaults.push(parsed);
        } else {
          omitted++;
        }
      }
      if (raw.setAsDefault.length > 200) omitted += raw.setAsDefault.length - 200;
      if (defaults.length) out.setAsDefault = defaults;
    }
    if (raw.complete === false) out.complete = false;
    const upstreamOmitted = Number.isSafeInteger(raw.omitted) && raw.omitted > 0 ? raw.omitted : 0;
    const totalOmitted = omitted + upstreamOmitted;
    if (totalOmitted) {
      out.complete = false; out.omitted = totalOmitted;
      out.error = `${totalOmitted} FloatData values were invalid or excluded by capture privacy filters.`;
    }
    if (unavailable) {
      out.complete = false;
      out.error = `${out.error || ""} ${unavailable} FloatData values could not be refreshed; these are last-known values.`.trim();
    }
    return out;
  }
  function floatdataChunks(snapshot) {
    const CHUNK_LIMIT = 18000;
    const DEFAULTS_LIMIT = 64000;
    const { setAsDefault, ...base } = snapshot;
    let boundedDefaults = setAsDefault;
    let defaultsSize = 0;
    let defaultsTruncated = false;
    if (Array.isArray(setAsDefault) && setAsDefault.length) {
      const kept = [];
      let total = 2;
      for (let i = setAsDefault.length - 1; i >= 0; i--) {
        const entrySize = JSON.stringify(setAsDefault[i]).length + 1;
        if (total + entrySize > DEFAULTS_LIMIT) {
          defaultsTruncated = true;
          break;
        }
        kept.push(setAsDefault[i]);
        total += entrySize;
      }
      kept.reverse();
      boundedDefaults = kept;
      defaultsSize = total;
    }
    const groups = [[]];
    let size = defaultsSize;
    for (const value of snapshot.values) {
      const length = JSON.stringify(value).length;
      if (size + length > CHUNK_LIMIT && (groups[groups.length - 1].length > 0 || (groups.length === 1 && defaultsSize > 0))) {
        groups.push([]);
        size = 0;
      }
      groups[groups.length - 1].push(value);
      size += length;
    }
    const chunkBase = defaultsTruncated ? { ...base, complete: false } : base;
    return groups.map((values, index) => ({
      ...chunkBase, ...(index === 0 && boundedDefaults?.length ? { setAsDefault: boundedDefaults } : {}),
      values, index, total: groups.length, count: snapshot.values.length,
    }));
  }
  function floatdefaultRecord(detail, owner = null) {
    const parsed = floatdataDefaultEntry(detail);
    if (!parsed || !parsed.values.length) return null;
    const id = typeof detail?.id === "string" && detail.id && detail.id.length <= 120 ? detail.id : null;
    const who = typeof owner === "string" && owner && owner.length <= 120 ? owner
      : typeof detail?.owner === "string" && detail.owner && detail.owner.length <= 120 ? detail.owner : id;
    return { schema: "floatdata/1", ...(who ? { owner: who } : {}), ...(id ? { id } : {}), ...parsed };
  }
  globalThis.FloatPromptCore = Object.freeze({ floatdataSnapshot, floatdataChunks, floatdefaultRecord, floatcommentRecord, sameView, viewStream, pointingGate, max, pageURL, uuid, safeURL, scrubURLs, selectorCache, evidenceWeight, hoverInterval, STYLE_NAMES,
    identifyingData, secretName, secretValue, shouldSamplePointer, nextPointerSampleAt, OUTLINE, fitRadii, cornerRadii, outlineGeometry, tagPlacement, centeredTagX, outlinePath,
    intersectBox, topFrame, childFrame, composeFrame, mapFramePoint, mapFrameBox, axisAligned, INK, inkPathData, inkBounds, inkHostBox, inkAnchor, inkStartMode,
    inkNextMode, inkCommand, FRAME_YIELD_MS, FRAME_POINTER, frameYield, isFrameTag, framePointerClaim, isFramePointerClaim, INK_UNDER, inkProbes, inkUnderPick, inkFrameClient, inkUnderRecord });
})();
(() => {
  if (window.__floatpromptSourceProbe) return;
  window.__floatpromptSourceProbe = true;
  const plausible = (name) => typeof name === "string" && name.length >= 3 && name.length <= 60 && /^[A-Z][A-Za-z0-9_$.]*$/.test(name)
    && !/^(Fragment|Suspense|StrictMode|Profiler|Provider|Consumer|Context|ForwardRef|Memo|Lazy|Anonymous|Component)$/.test(name);
  const nameOf = (type) => {
    if (!type || typeof type === "string") return null;
    return type.displayName || type.name || (type.render && (type.render.displayName || type.render.name))
      || (type.type && (type.type.displayName || type.type.name)) || null;
  };
  const isFiber = (value) => Boolean(value) && typeof value === "object" && typeof value.tag === "number" && "return" in value;
  const fiberOf = (element) => {
    const key = Object.keys(element).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
    return key ? element[key] : null;
  };
  function cleanPath(raw) {
    let path = String(raw || "");
    try { if (/^https?:\/\//.test(path)) { path = new URL(path).pathname; if (!path.startsWith("/@fs/")) path = path.replace(/^\/+/, ""); } } catch {   }
    path = path.replace(/^webpack:\/\/[^/]*\//, "").replace(/^turbopack:\/\/\/?/, "").replace(/^\[project\]\//, "")
      .replace(/^file:\/\//, "").replace(/^\/@fs\//, "/").replace(/[?#].*$/, "").replace(/^\.\//, "");
    try { path = decodeURI(path); } catch {   }
    return path;
  }
  const isLibrary = (path) => /(^|\/)node_modules\/|(^|\/)\.vite\/deps\/|^\(webpack\)|^webpack\/|(^|\/)react-jsx-dev-runtime|(^|\/)react-dom[./]|(^|\/)_next\/static\/chunks\/(?:[^/]*node_modules_|(?:[^/]*_)?next_dist_)/.test(path);
  const looksLikeSource = (path) => /\.(tsx|jsx|ts|js|mjs|vue|svelte)$/.test(path) && !/^\/?(_next|@vite|@react-refresh|@id)\//.test(path);
  const B64 = {};
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((c, i) => { B64[c] = i; });
  function plainMap(json, url) {
    const sources = (json.sources || []).map((s) => {
      const source = (json.sourceRoot ? json.sourceRoot.replace(/\/?$/, "/") : "") + s;
      if (/^[a-z][a-z0-9+.-]*:/i.test(source) || source.startsWith("/")) return source;
      try { return new URL(source, url).href; } catch { return source; }
    });
    const raw = String(json.mappings || "").split(";");
    const lines = [];
    const state = { source: 0, line: 0, column: 0 };
    function decode(text) {
      const segments = [];
      let column = 0;
      for (const piece of text.split(",")) {
        if (!piece) continue;
        const values = [];
        let value = 0, shift = 0;
        for (const char of piece) {
          const digit = B64[char];
          if (digit === undefined) break;
          value += (digit & 31) << shift;
          if (digit & 32) { shift += 5; continue; }
          values.push(value & 1 ? -(value >>> 1) : value >>> 1);
          value = 0; shift = 0;
        }
        if (!values.length) continue;
        column += values[0];
        if (values.length >= 4) {
          state.source += values[1]; state.line += values[2]; state.column += values[3];
          segments.push([column, state.source, state.line, state.column]);
        }
      }
      return segments;
    }
    return {
      url,
      lookup(line, column) {
        if (line < 0 || line >= raw.length) return null;
        while (lines.length <= line) lines.push(decode(raw[lines.length]));
        let best = null;
        for (const segment of lines[line]) { if (segment[0] <= column) best = segment; else break; }
        if (!best) return null;
        const source = sources[best[1]];
        return source === undefined ? null : { file: cleanPath(source), line: best[2] + 1, column: best[3] + 1 };
      },
    };
  }
  function anyMap(json, url) {
    if (!Array.isArray(json.sections)) return plainMap(json, url);
    const sections = json.sections.filter((s) => s && s.offset && s.map)
      .map((s) => ({ line: s.offset.line || 0, column: s.offset.column || 0, map: anyMap(s.map, url) }));
    return {
      url,
      lookup(line, column) {
        let found = null;
        for (const s of sections) { if (s.line < line || (s.line === line && s.column <= column)) found = s; else break; }
        return found ? found.map.lookup(line - found.line, found.line === line ? column - found.column : column) : null;
      },
    };
  }
  const MAX_BYTES = 10e6, MAX_MAPS = 60, FETCH_MS = 3000;
  const sameOrigin = (url) => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
  async function boundedText(response) {
    if (!response.ok) throw new Error(String(response.status));
    if (!sameOrigin(response.url || location.href)) throw new Error("redirected off the page's origin");
    if (Number(response.headers.get("content-length") || 0) > MAX_BYTES) throw new Error("too large");
    if (!response.body || !response.body.getReader) {
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error("too large");
      return text;
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let text = "", bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) { reader.cancel().catch(() => {}); throw new Error("too large"); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }
  const timeout = () => (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(FETCH_MS) } : {});
  async function fetchText(url) {
    const response = await fetch(url, { credentials: "same-origin", cache: "force-cache", redirect: "follow", ...timeout() });
    return { text: await boundedText(response), header: response.headers.get("sourcemap") || response.headers.get("x-sourcemap") };
  }
  function dataURLText(url) {
    const comma = url.indexOf(",");
    const body = url.slice(comma + 1);
    if (!/;base64/.test(url.slice(0, comma))) return decodeURIComponent(body);
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  const maps = new Map();
  const resolvedMaps = new Map();
  function touchMap(scriptURL) {
    if (maps.has(scriptURL)) {
      const pending = maps.get(scriptURL);
      maps.delete(scriptURL);
      maps.set(scriptURL, pending);
    }
    if (resolvedMaps.has(scriptURL)) {
      const resolved = resolvedMaps.get(scriptURL);
      resolvedMaps.delete(scriptURL);
      resolvedMaps.set(scriptURL, resolved);
    }
  }
  function mapFor(scriptURL) {
    if (maps.has(scriptURL)) {
      touchMap(scriptURL);
      return maps.get(scriptURL);
    }
    if (!sameOrigin(scriptURL)) return Promise.resolve(null);
    while (maps.size >= MAX_MAPS) {
      const oldest = maps.keys().next().value;
      maps.delete(oldest);
      resolvedMaps.delete(oldest);
    }
    const pending = (async () => {
      try {
        const { text, header } = await fetchText(scriptURL);
        const comment = [...text.slice(-400000).matchAll(/[#@] sourceMappingURL=([^\s'"*]+)/g)].pop()?.[1];
        const where = header || comment;
        if (!where) return null;
        let json;
        if (where.startsWith("data:")) {
          if (where.length > MAX_BYTES * 1.4) return null;
          json = JSON.parse(dataURLText(where));
        }
        else {
          const mapURL = new URL(where, scriptURL).href;
          if (!sameOrigin(mapURL)) return null;
          json = JSON.parse((await fetchText(mapURL)).text);
        }
        return anyMap(json, where.startsWith("data:") ? scriptURL : new URL(where, scriptURL).href);
      } catch { return null; }
    })();
    maps.set(scriptURL, pending);
    pending.then((map) => {
      if (maps.get(scriptURL) === pending) {
        resolvedMaps.set(scriptURL, map);
      }
    });
    return pending;
  }
  const isServerFrame = (url) => /^(about|rsc):\/\/React\/Server\//.test(url);
  const frameKey = (frame) => `${frame.url}:${frame.line}:${frame.column}`;
  const MAX_SERVER_FRAMES = 200;
  const serverFrames = new Map(), resolvedServerFrames = new Map();
  function touchServerFrame(key) {
    if (serverFrames.has(key)) {
      const pending = serverFrames.get(key);
      serverFrames.delete(key);
      serverFrames.set(key, pending);
    }
    if (resolvedServerFrames.has(key)) {
      const resolved = resolvedServerFrames.get(key);
      resolvedServerFrames.delete(key);
      resolvedServerFrames.set(key, resolved);
    }
  }
  function serverFrameFor(frame) {
    const key = frameKey(frame);
    if (serverFrames.has(key)) {
      touchServerFrame(key);
      return serverFrames.get(key);
    }
    while (serverFrames.size >= MAX_SERVER_FRAMES) {
      const oldest = serverFrames.keys().next().value;
      serverFrames.delete(oldest);
      resolvedServerFrames.delete(oldest);
    }
    const pending = (async () => {
      try {
        const response = await fetch(new URL("/__nextjs_original-stack-frames", location.href).href, { ...timeout(),
          method: "POST", credentials: "same-origin", redirect: "follow", headers: { "content-type": "application/json" },
          body: JSON.stringify({ frames: [{ file: frame.url, methodName: frame.name || "<unknown>", line1: frame.line, column1: frame.column, arguments: [] }],
            isServer: true, isEdgeServer: false, isAppDirectory: true }) });
        const original = JSON.parse(await boundedText(response))?.[0]?.value?.originalStackFrame;
        if (!original || typeof original.file !== "string" || !original.file) return null;
        let file = cleanPath(original.file);
        const root = /^file:\/\/(\/.*?)\/\.next\//.exec(frame.url.replace(/^(about|rsc):\/\/React\/Server\//, ""));
        if (root && !file.startsWith("/")) { try { file = decodeURI(new URL(file, `file://${root[1]}/`).pathname); } catch {   } }
        return { file, line: original.line1 || undefined, column: original.column1 || undefined };
      } catch { return null; }
    })();
    serverFrames.set(key, pending);
    pending.then((value) => {
      if (serverFrames.get(key) === pending) {
        resolvedServerFrames.set(key, value);
      }
    });
    return pending;
  }
  const load = (frame) => isServerFrame(frame.url) ? serverFrameFor(frame) : mapFor(frame.url);
  function frames(stack) {
    const out = [];
    let native = false;
    for (const line of String(stack || "").split("\n")) {
      const match = /((?:https?|file|about|rsc):\/\/[^\s()]+?):(\d+):(\d+)\)?\s*$/.exec(line);
      if (!match) { if (/@\[native code\]\s*$/.test(line)) native = true; continue; }
      const name = (/^\s*at (?:async )?([^\s(]+) \(/.exec(line) || /^([^@\s]+)@/.exec(line) || [])[1];
      if (name && /react[-_]stack[-_]bottom[-_]frame/.test(name)) break;
      out.push({ url: match[1], line: Number(match[2]), column: Number(match[3]), ...(name ? { name } : {}), ...(native ? { inexact: true } : {}) });
      if (out.length >= 6) break;
    }
    return out;
  }
  function writerName(raw) {
    const name = String(raw || "").replace(/^(?:Object|Module|exports|new)\./, "").replace(/\.render$/, "");
    return plausible(name) ? name : null;
  }
  let viteReactPage;
  const viteReact = () => {
    if (viteReactPage === undefined) {
      try {
        viteReactPage = Boolean(window.__vite_plugin_react_preamble_installed__
          || document.querySelector('script[type="module"][src*="/@vite/client"]'));
      } catch { viteReactPage = false; }
    }
    return viteReactPage;
  };
  const stackOf = (fiber) => {
    const debug = fiber && fiber._debugStack;
    if (!debug) return null;
    try { return typeof debug === "string" ? debug : debug.stack || null; } catch { return null; }
  };
  function locate(fiber) {
    const debugSource = fiber && fiber._debugSource;
    if (debugSource && debugSource.fileName) {
      const exact = !viteReact();
      return { state: "known", source: { file: cleanPath(debugSource.fileName),
        line: (exact && debugSource.lineNumber) || undefined, column: (exact && debugSource.columnNumber) || undefined,
        via: "debug-source" } };
    }
    const stack = stackOf(fiber);
    if (!stack) return { state: "none" };
    let sawLibrary = false;
    for (const frame of frames(stack)) {
      let original;
      if (isServerFrame(frame.url)) {
        const key = frameKey(frame);
        if (!resolvedServerFrames.has(key)) return { state: "pending", frames: [frame] };
        touchServerFrame(key);
        original = resolvedServerFrames.get(key);
        if (!original) continue;
      } else {
        if (isLibrary(cleanPath(frame.url)) || !sameOrigin(frame.url)) { sawLibrary = true; continue; }
        if (!resolvedMaps.has(frame.url)) return { state: "pending", frames: [frame] };
        touchMap(frame.url);
        const map = resolvedMaps.get(frame.url);
        original = map && map.lookup(frame.line - 1, frame.column - 1);
        if (!original) {
          const path = cleanPath(frame.url);
          if (looksLikeSource(path)) return { state: "known", source: { file: path, via: "url" }, writer: writerName(frame.name) };
          continue;
        }
      }
      if (isLibrary(original.file)) { sawLibrary = true; continue; }
      return { state: "known", source: { ...(frame.inexact ? { file: original.file } : original), via: "owner-stack" }, writer: writerName(frame.name) };
    }
    if (sawLibrary && returnedByOwner(stack)) {
      const own = ownerFile(fiber._debugOwner);
      if (own.state !== "none") return own;
    }
    return { state: sawLibrary ? "library" : "none" };
  }
  const returnedByOwner = (stack) => /^[^\n@]*@\S+:\d+:\d+\s*\n\s*react[-_]stack[-_]bottom[-_]frame@/.test(String(stack).trimStart());
  function ownerFile(owner) {
    const name = isFiber(owner) ? nameOf(owner.type) : null;
    if (!plausible(name)) return { state: "none" };
    const todo = owner.child ? [owner.child] : [];
    for (let seen = 0; todo.length && seen < 300; seen++) {
      const f = todo.pop();
      if (f.sibling) todo.push(f.sibling);
      if (f.child) todo.push(f.child);
      if (f._debugOwner !== owner && !(owner.alternate && f._debugOwner === owner.alternate)) continue;
      const frame = frames(stackOf(f)).find((x) => !isServerFrame(x.url) && writerName(x.name) === name);
      if (!frame || !sameOrigin(frame.url)) continue;
      if (isLibrary(cleanPath(frame.url))) return { state: "library" };
      if (!resolvedMaps.has(frame.url)) return { state: "pending", frames: [frame] };
      touchMap(frame.url);
      const map = resolvedMaps.get(frame.url);
      const original = map && map.lookup(frame.line - 1, frame.column - 1);
      const file = original ? original.file : looksLikeSource(cleanPath(frame.url)) ? cleanPath(frame.url) : null;
      if (!file) continue;
      if (isLibrary(file)) return { state: "library" };
      return { state: "known", source: { file, via: original ? "owner-stack" : "url" }, writer: name };
    }
    return { state: "none" };
  }
  function serverOwner(fiber) {
    const info = fiber && fiber._debugOwner;
    if (!info || isFiber(info) || !plausible(info.name)) return null;
    const stack = stackOf(fiber);
    return stack && stack.split("\n").some((line) => line.trim() === `${info.name}@`) ? info : null;
  }
  const SECRET_FIELD = (props) => {
    try {
      const type = String(props.type || "").toLowerCase();
      const auto = String(props.autoComplete || props.autocomplete || "").toLowerCase();
      return type === "password" || /password|one-time-code/.test(auto);
    } catch { return true; }
  };
  const holdsPassword = (element) => {
    try { return Boolean(element && (element.matches?.('input[type="password" i]') || element.querySelector?.('input[type="password" i]'))); }
    catch { return true; }
  };
  function rendersPassword(fiber) {
    const stack = fiber && fiber.child ? [fiber.child] : [];
    for (let seen = 0; stack.length && seen < 400; seen++) {
      const f = stack.pop();
      if (f.tag === 5 && f.type === "input" && f.memoizedProps && SECRET_FIELD(f.memoizedProps)) return true;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return false;
  }
  function primitiveProps(props, element) {
    const out = {};
    if (!props || typeof props !== "object" || SECRET_FIELD(props) || holdsPassword(element)) return null;
    let count = 0;
    for (const key of Object.keys(props)) {
      if (count >= 8) break;
      if (/^(children|key|ref|value|defaultValue|defaultvalue)$/.test(key) || key.startsWith("__")) continue;
      let value;
      try { value = props[key]; } catch { continue; }
      if (typeof value === "string") { if (/^This (object|array|value|string) (has been|is) omitted by React/.test(value)) continue; out[key] = value.length > 80 ? value.slice(0, 79) + "…" : value; }
      else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
      else if (typeof value === "boolean") out[key] = value;
      else continue;
      count++;
    }
    return count ? out : null;
  }
  function legacyNames(fiber) {
    const names = [];
    for (let f = fiber, hops = 0; f && hops < 60 && names.length < 3; f = f.return, hops++) {
      const name = nameOf(f.type);
      if (plausible(name) && names[names.length - 1] !== name) names.push(name);
    }
    return names.reverse().join(" › ");
  }
  const fiberNamed = (start, name) => {
    for (let f = start, hops = 0; f && hops < 80; f = f.return, hops++) if (f.tag !== 5 && nameOf(f.type) === name) return f;
    return null;
  };
  function ownerNamedLikeFile(owner, file) {
    const base = String(file).split("/").pop().replace(/\.[^.]+$/, "");
    for (let o = owner, hops = 0; isFiber(o) && hops < 6; o = o._debugOwner, hops++) if (nameOf(o.type) === base) return o;
    return null;
  }
  function react(element) {
    const fiber = fiberOf(element);
    if (!fiber) return null;
    let current = fiber;
    for (let hops = 0; current && hops < 40; hops++) {
      const owner = isFiber(current._debugOwner) ? current._debugOwner : null;
      const where = locate(current);
      if (where.state !== "known" && where.state !== "library") break;
      if (where.state === "known" && !isLibrary(where.source.file)) {
        const named = !where.writer && ownerNamedLikeFile(owner, where.source.file);
        const name = where.writer || (named && nameOf(named.type)) || (owner && nameOf(owner.type));
        if (plausible(name)) {
          const component = where.writer ? fiberNamed(current, name) || owner : named || owner;
          let names = name;
          if (component) {
            const up = locate(component);
            const parent = up.state === "known" && !isLibrary(up.source.file)
              ? up.writer || (isFiber(component._debugOwner) ? nameOf(component._debugOwner.type) : null) : serverOwner(component)?.name;
            if (plausible(parent) && parent !== name) names = `${parent} › ${name}`;
          }
          const info = !component && current._debugOwner && !isFiber(current._debugOwner) && current._debugOwner.name === name ? current._debugOwner : null;
          const props = component ? (rendersPassword(component) ? null : primitiveProps(component.memoizedProps, element))
            : info ? primitiveProps(info.props, element) : null;
          return { framework: "react", names, source: where.source, ...(props ? { props } : {}) };
        }
      }
      if (!owner) break;
      current = owner;
    }
    const server = serverOwner(current);
    if (server) {
      const props = primitiveProps(server.props, element);
      return { framework: "react", names: server.name, ...(props ? { props } : {}) };
    }
    const names = legacyNames(fiber);
    return names ? { framework: "react", names } : null;
  }
  function vue(element) {
    for (let node = element, i = 0; node && i < 6; node = node.parentElement, i++) {
      let instance = node.__vueParentComponent;
      if (!instance || !instance.type) continue;
      for (let hops = 0; instance && instance.type && instance.type.__file && isLibrary(cleanPath(instance.type.__file)) && hops < 20; hops++) instance = instance.parent;
      if (!instance || !instance.type) return null;
      const file = instance.type.__file ? cleanPath(instance.type.__file) : null;
      const name = instance.type.__name || instance.type.name || (file ? file.split("/").pop().replace(/\.vue$/, "") : null);
      if (!name && !file) return null;
      const props = primitiveProps(instance.props, element);
      return { framework: "vue", names: name || "", ...(file ? { source: { file, via: "vue-file" } } : {}), ...(props ? { props } : {}) };
    }
    return null;
  }
  function svelte(element) {
    for (let node = element, i = 0; node && i < 24; node = node.parentElement, i++) {
      const loc = node.__svelte_meta && node.__svelte_meta.loc;
      if (!loc || !loc.file) continue;
      const file = cleanPath(loc.file);
      if (isLibrary(file)) continue;
      return { framework: "svelte", names: file.split("/").pop().replace(/\.svelte$/, ""),
        source: { file, line: loc.line || undefined, column: Number.isFinite(loc.column) ? loc.column + 1 : undefined, via: "svelte-meta" } };
    }
    return null;
  }
  function describe(element) {
    return react(element) || vue(element) || svelte(element);
  }
  const MAX_WARM_HOPS = 12;
  const warming = new WeakSet();
  const lastKnown = new WeakMap();
  async function warm(element) {
    const fiber = fiberOf(element);
    if (!fiber || warming.has(fiber)) return;
    warming.add(fiber);
    const settle = async (target) => {
      let where = locate(target);
      for (let tries = 0; where.state === "pending" && tries < 6; tries++) {
        await Promise.all(where.frames.map(load));
        where = locate(target);
      }
      return where;
    };
    for (let current = fiber, hops = 0; current && hops < MAX_WARM_HOPS; hops++) {
      const where = await settle(current);
      const owner = isFiber(current._debugOwner) ? current._debugOwner : null;
      if (where.state === "known" && !isLibrary(where.source.file)) {
        const component = where.writer ? fiberNamed(current, where.writer) || owner : owner;
        if (component) await settle(component);
        break;
      }
      current = owner;
    }
    try { const found = describe(element); if (found) lastKnown.set(element, found); } catch {   }
  }
  document.addEventListener("floatprompt:react-probe", (event) => {
    const element = event.target;
    let detail = "";
    try {
      if (element instanceof Element) {
        const found = describe(element) || (!fiberOf(element) && lastKnown.get(element)) || null;
        if (found && (found.names || found.source)) detail = JSON.stringify(found);
      }
    } catch { detail = ""; }
    element.dispatchEvent(new CustomEvent("floatprompt:react-name", { detail }));
  }, true);
  document.addEventListener("floatprompt:source-warm", (event) => {
    const element = event.target;
    if (!(element instanceof Element)) return;
    setTimeout(() => { warm(element).catch(() => {}); }, 0);
  }, true);
  window.__floatpromptSourceHelpers = Object.freeze({ cleanPath, isLibrary, frames, primitiveProps, anyMap });
})();
function floatpromptPageErrors(id, tokens) {
  const unused = Array.isArray(tokens) ? tokens.slice(0, 256) : [];
  let recording = false;
  const SLOT = Symbol.for("floatprompt.pageErrors.uninstall");
  try { if (typeof window[SLOT] === "function") window[SLOT](); } catch {   }
  const onSwitch = (event) => { recording = event.detail === `on:${id}`; };
  document.addEventListener("floatprompt:page-errors", onSwitch);
  const clip = (value, length) => {
    const text = String(value ?? "").slice(0, length * 4).replace(/\s+/g, " ").trim();
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
  };
  const firstFrame = (stack) => {
    const line = String(stack || "").slice(0, 4000).split("\n").map((l) => l.trim()).find((l) => /^at\s/.test(l) || /@\S+:\d+/.test(l));
    return line ? clip(line, 200) : "";
  };
  const boundedJSON = (value) => {
    let budget = 64;
    try {
      return JSON.stringify(value, (key, item) => (--budget < 0 ? undefined : typeof item === "string" ? item.slice(0, 300) : item)) ?? String(value);
    } catch { return String(value); }
  };
  const describe = (value) => {
    try {
      if (value instanceof Error) return `${String(value.name).slice(0, 100)}: ${String(value.message).slice(0, 1200)}`;
      if (typeof value === "string") return value.slice(0, 1200);
      return boundedJSON(value);
    } catch { return "(unreadable value)"; }
  };
  const lastSent = new Map();
  const report = (level, message, frame) => {
    try {
      const text = clip(message, 300), t = Date.now();
      if (!unused.length || t - (lastSent.get(text) ?? -Infinity) < 2000) return;
      if (lastSent.size >= 64) lastSent.clear();
      lastSent.set(text, t);
      document.dispatchEvent(new CustomEvent("floatprompt:page-error", { detail: JSON.stringify({ level, message: text, frame, token: unused.shift() }) }));
    } catch {   }
  };
  const onError = (event) => {
    if (!recording || !(event instanceof ErrorEvent)) return;
    const error = event.error;
    report("uncaught", error instanceof Error ? describe(error) : event.message,
      error?.stack ? firstFrame(error.stack) : event.filename ? clip(`at ${event.filename}:${event.lineno}:${event.colno}`, 200) : "");
  };
  const onRejection = (event) => {
    if (!recording) return;
    const reason = event.reason;
    report("rejection", `Unhandled rejection: ${describe(reason)}`, reason?.stack ? firstFrame(reason.stack) : "");
  };
  window.addEventListener("error", onError, true);
  window.addEventListener("unhandledrejection", onRejection);
  const uninstall = () => {
    document.removeEventListener("floatprompt:page-errors", onSwitch);
    window.removeEventListener("error", onError, true);
    window.removeEventListener("unhandledrejection", onRejection);
    recording = false;
  };
  try { Object.defineProperty(window, SLOT, { value: uninstall, configurable: true, writable: true, enumerable: false }); } catch {   }
}
globalThis.FloatPromptPageErrors = floatpromptPageErrors;
"use strict";
(() => {
  if (globalThis.FloatPromptPageInk) return;
  const C = globalThis.FloatPromptCore;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const HOST = "floatprompt-ink";
  const FRAME_WAIT_MS = 100;
  const ANCHOR_SAMPLES = 16, ANCHOR_VISUALS = 400;
  const SCROLLS = new Set(["auto", "scroll", "overlay"]);
  function create({ doc = document, win = window, now }) {
    let host = null, shadow = null, probe = null, hidden = false;
    const strokes = new Map(), tags = new Map();
    let correction = { doc: null, fixed: null };
    const important = (element, styles) => { for (const [name, value] of Object.entries(styles)) element.style.setProperty(name, value, "important"); };
    const RESET = { margin: "0", padding: "0", border: "0", outline: "none", transform: "none", filter: "none", opacity: "1", "clip-path": "none",
      mask: "none", "box-shadow": "none", "pointer-events": "none", "max-width": "none", "max-height": "none", "min-width": "0", "min-height": "0" };
    const scroll = () => ({ x: win.scrollX, y: win.scrollY });
    function painted() {
      return new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        try { win.requestAnimationFrame(() => win.setTimeout(finish, 0)); } catch {   }
        win.setTimeout(finish, FRAME_WAIT_MS);
      });
    }
    function ensure() {
      if (host?.isConnected) return true;
      if (host) { clearFadeTimers(); strokes.clear(); tags.clear(); stopFollowing(); }
      host = null; shadow = null; probe = null;
      const parent = doc.documentElement;
      if (!parent || !(parent instanceof win.HTMLElement)) return false;
      try {
        const element = doc.createElement(HOST);
        element.setAttribute("data-floatprompt-overlay", "");
        element.setAttribute("aria-hidden", "true");
        element.style.setProperty("all", "initial", "important");
        important(element, { ...RESET, display: "block", position: "absolute", left: "0px", top: "0px", width: "0px", height: "0px",
          overflow: "visible", "z-index": "2147483647", visibility: hidden ? "hidden" : "visible" });
        const root = element.attachShadow({ mode: "closed" });
        const dot = doc.createElement("div");
        important(dot, { ...RESET, position: "absolute", left: "0px", top: "0px", width: "1px", height: "1px", visibility: "hidden" });
        root.append(dot);
        parent.append(element);
        host = element; shadow = root; probe = dot; correction = { doc: null, fixed: null };
        return true;
      } catch {
        host = null; shadow = null; probe = null;
        return false;
      }
    }
    function visual(element) {
      let e = element;
      while (e?.ownerSVGElement) e = e.ownerSVGElement;
      if (!e || e.nodeType !== 1 || e === host || e.closest?.("[data-floatprompt-overlay]")) return null;
      return e;
    }
    const parentOf = (e) => e.parentElement || (e.parentNode?.host ?? null);
    const rectOf = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const viewport = () => ({ x: 0, y: 0, w: doc.documentElement.clientWidth || win.innerWidth, h: doc.documentElement.clientHeight || win.innerHeight });
    function chooseAnchor(points, width, at) {
      if (typeof doc.elementsFromPoint !== "function") return null;
      try {
        const client = points.map((v, i) => v - (i % 2 ? at.y : at.x));
        const bounds = C.inkBounds(client, Math.max(4, width / 2 + 1));
        if (!bounds) return null;
        const view = viewport();
        const center = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
        const found = new Map();
        const under = new Set();
        const add = (element, below) => {
          for (let e = visual(element); e && e.nodeType === 1; e = parentOf(e)) {
            if (below) under.add(e);
            if (found.has(e)) { if (!below) break; continue; }
            const root = e === doc.documentElement || e === doc.body;
            let scroller = false;
            if (!root) {
              const style = win.getComputedStyle(e);
              scroller = (SCROLLS.has(style.overflowY) && e.scrollHeight > e.clientHeight + 1) || (SCROLLS.has(style.overflowX) && e.scrollWidth > e.clientWidth + 1);
            }
            found.set(e, { element: e, box: rectOf(e), root, scroller });
          }
        };
        const inside = (p) => p.x >= 0 && p.y >= 0 && p.x < view.w && p.y < view.h;
        if (inside(center)) for (const e of doc.elementsFromPoint(center.x, center.y)) add(e, true);
        const n = client.length / 2, step = Math.max(1, Math.floor(n / ANCHOR_SAMPLES));
        for (let i = 0; i < n; i += step) {
          const p = { x: client[2 * i], y: client[2 * i + 1] };
          if (inside(p)) for (const e of doc.elementsFromPoint(p.x, p.y)) add(e, false);
        }
        let seen = 0;
        for (const e of doc.querySelectorAll("canvas, svg, img, video")) {
          if (++seen > ANCHOR_VISUALS) break;
          if (e.ownerSVGElement) continue;
          const box = rectOf(e);
          if (!C.intersectBox(box, bounds)) continue;
          const below = center.x >= box.x && center.x <= box.x + box.w && center.y >= box.y && center.y <= box.y + box.h;
          add(e, below);
        }
        const candidates = [...found.values()].map((c) => ({ ...c, under: under.has(c.element) }));
        const pick = C.inkAnchor(candidates, bounds);
        if (pick < 0) return null;
        const element = candidates[pick].element;
        return { element, mode: C.inkStartMode(chainOf(element, view)), r0: candidates[pick].box, s0: at, r: candidates[pick].box, s: scroll() };
      } catch { return null; }
    }
    function chainOf(element, view) {
      const chain = [];
      for (let e = element; e && e !== doc.documentElement; e = parentOf(e)) {
        const style = win.getComputedStyle(e);
        const link = { position: style.position };
        if (style.position === "sticky") {
          const px = (v) => (v === "auto" ? null : Number.parseFloat(v));
          link.box = rectOf(e);
          link.insets = { top: px(style.top), right: px(style.right), bottom: px(style.bottom), left: px(style.left) };
          link.port = view;
          for (let a = parentOf(e); a && a !== doc.body && a !== doc.documentElement; a = parentOf(a)) {
            const s = win.getComputedStyle(a);
            if (![s.overflowX, s.overflowY].every((v) => v === "visible" || v === "clip")) { link.port = rectOf(a); break; }
          }
        }
        chain.push(link);
      }
      return chain;
    }
    function shiftOf(item) {
      const a = item.anchor;
      if (!a) return { mode: "doc", x: 0, y: 0 };
      const dx = a.r.x + item.f.x * a.r.w - (a.r0.x + item.f.x * a.r0.w), dy = a.r.y + item.f.y * a.r.h - (a.r0.y + item.f.y * a.r0.h);
      return a.mode === "doc" ? { mode: "doc", x: dx + a.s.x - a.s0.x, y: dy + a.s.y - a.s0.y } : { mode: "fixed", x: dx - a.s0.x, y: dy - a.s0.y };
    }
    function fraction(item) {
      const a = item.anchor;
      if (!a || !item.box) return { x: 0, y: 0 };
      const cx = item.box.x + item.box.w / 2 - a.s0.x, cy = item.box.y + item.box.h / 2 - a.s0.y;
      return { x: a.r0.w > 0 ? (cx - a.r0.x) / a.r0.w : 0, y: a.r0.h > 0 ? (cy - a.r0.y) / a.r0.h : 0 };
    }
    function makeItem() {
      const wrap = doc.createElement("div");
      important(wrap, { ...RESET, display: "block", position: "absolute", left: "0px", top: "0px", width: "0px", height: "0px",
        overflow: "clip", contain: "strict", "z-index": "2147483647" });
      const plane = doc.createElement("div");
      important(plane, { ...RESET, position: "absolute", left: "0px", top: "0px", width: "0px", height: "0px", overflow: "visible" });
      wrap.append(plane);
      shadow.append(wrap);
      return { wrap, plane, node: null, box: null, fading: false, anchor: null, f: { x: 0, y: 0 }, shifted: "" };
    }
    function readAreas() {
      const scroller = doc.scrollingElement || doc.documentElement;
      return {
        fixed: viewport(),
        doc: {
          x: 0,
          y: 0,
          w: Math.max(scroller.scrollWidth, scroller.clientWidth),
          h: Math.max(scroller.scrollHeight, scroller.clientHeight),
        },
      };
    }
    function place(item, areas = null) {
      if (!item.box) return;
      const shift = shiftOf(item);
      const shifted = `${shift.mode} ${shift.x.toFixed(2)} ${shift.y.toFixed(2)}`;
      if (shifted === item.shifted) return;
      item.shifted = shifted;
      const fixed = shift.mode === "fixed";
      let area;
      if (areas) area = fixed ? areas.fixed : areas.doc;
      else if (fixed) area = viewport();
      else {
        const scroller = doc.scrollingElement || doc.documentElement;
        area = { x: 0, y: 0, w: Math.max(scroller.scrollWidth, scroller.clientWidth), h: Math.max(scroller.scrollHeight, scroller.clientHeight) };
      }
      const box = C.inkHostBox([{ x: item.box.x + shift.x, y: item.box.y + shift.y, w: item.box.w, h: item.box.h }], area) || { x: 0, y: 0, w: 0, h: 0 };
      const set = (c) => important(item.wrap, { position: fixed ? "fixed" : "absolute", left: `${box.x - c.x}px`, top: `${box.y - c.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      let c = correction[shift.mode];
      set(c || { x: 0, y: 0 });
      if (!c && box.w > 0 && box.h > 0) {
        const r = item.wrap.getBoundingClientRect(), s = fixed ? { x: 0, y: 0 } : scroll();
        c = { x: r.left + s.x - box.x, y: r.top + s.y - box.y };
        if (Math.abs(c.x) < 0.01 && Math.abs(c.y) < 0.01) c = { x: 0, y: 0 };
        correction[shift.mode] = c;
        if (c.x || c.y) set(c);
      }
      important(item.plane, { left: `${shift.x - box.x}px`, top: `${shift.y - box.y}px` });
    }
    function placeAll() {
      if (!strokes.size && !tags.size) {
        stopFollowing();
        host?.remove(); host = null; shadow = null; probe = null;
        return;
      }
      if (!host?.isConnected) return;
      const areas = readAreas();
      for (const item of strokes.values()) { item.shifted = ""; place(item, areas); }
      for (const item of tags.values()) { item.shifted = ""; place(item, areas); }
    }
    let frame = null, observer = null, observerAnswered = true, observerWorks = true;
    function anchored() {
      for (const item of strokes.values()) if (item.anchor) return true;
      for (const item of tags.values()) if (item.anchor) return true;
      return false;
    }
    function kick() {
      if (frame !== null || !anchored()) return;
      try { frame = win.requestAnimationFrame(tick); } catch { frame = null; }
    }
    function tick() {
      frame = null;
      if (!anchored() || !host?.isConnected) return;
      if (!observerAnswered && !doc.hidden) observerWorks = false;
      if (observerWorks && typeof win.ResizeObserver === "function" && probe) {
        try {
          observer ??= new win.ResizeObserver(() => { observerAnswered = true; follow(); });
          observerAnswered = false;
          observer.unobserve(probe); observer.observe(probe);
        } catch { observerWorks = false; follow(); }
      } else follow();
      kick();
    }
    function follow() {
      const anchors = new Set();
      for (const item of strokes.values()) if (item.anchor) anchors.add(item.anchor);
      for (const item of tags.values()) if (item.anchor) anchors.add(item.anchor);
      if (!anchors.size) return;
      const s = scroll();
      const moved = new Set();
      for (const a of anchors) {
        const element = a.element;
        if (!element.isConnected || !element.getClientRects().length) continue;
        const r = rectOf(element);
        const doc0 = { x: a.r.x + a.r.w / 2 + a.s.x, y: a.r.y + a.r.h / 2 + a.s.y }, doc1 = { x: r.x + r.w / 2 + s.x, y: r.y + r.h / 2 + s.y };
        const screen = { x: r.x + r.w / 2 - (a.r.x + a.r.w / 2), y: r.y + r.h / 2 - (a.r.y + a.r.h / 2) };
        const mode = C.inkNextMode(a.mode, { x: doc1.x - doc0.x, y: doc1.y - doc0.y }, screen);
        if (mode === a.mode && r.x === a.r.x && r.y === a.r.y && r.w === a.r.w && r.h === a.r.h && s.x === a.s.x && s.y === a.s.y) continue;
        a.mode = mode; a.r = r; a.s = s;
        moved.add(a);
      }
      if (!moved.size) return;
      const areas = readAreas();
      for (const item of strokes.values()) if (moved.has(item.anchor)) place(item, areas);
      for (const item of tags.values()) if (moved.has(item.anchor)) place(item, areas);
    }
    function stopFollowing() {
      if (frame !== null) { try { win.cancelAnimationFrame(frame); } catch {   } }
      frame = null;
      try { observer?.disconnect(); } catch {   }
      observer = null;
      observerAnswered = true;
      observerWorks = true;
    }
    function draw(command) {
      if (!ensure()) return false;
      correction = { doc: null, fixed: null };
      let item = strokes.get(command.id);
      const fresh = !item;
      if (fresh) {
        item = makeItem();
        const svg = doc.createElementNS(SVG_NS, "svg");
        svg.setAttribute("width", "1"); svg.setAttribute("height", "1");
        important(svg, { ...RESET, position: "absolute", left: "0px", top: "0px", overflow: "visible" });
        const node = doc.createElementNS(SVG_NS, "path");
        for (const [name, value] of [["fill", "none"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"]]) node.setAttribute(name, value);
        svg.append(node);
        item.plane.append(svg);
        item.node = node;
        strokes.set(command.id, item);
      }
      item.node.setAttribute("d", C.inkPathData(command.points, command.straight));
      item.node.setAttribute("stroke", command.color);
      item.node.setAttribute("stroke-width", String(command.width));
      item.box = C.inkBounds(command.points, command.width / 2 + 1);
      if (fresh) item.anchor = chooseAnchor(command.points, command.width, scroll());
      item.f = fraction(item);
      item.shifted = "";
      place(item);
      kick();
      return true;
    }
    function nearestAnchor(box) {
      let best = null, gap = Infinity;
      for (const stroke of strokes.values()) {
        if (!stroke.box) continue;
        const dx = Math.max(0, stroke.box.x - (box.x + box.w), box.x - (stroke.box.x + stroke.box.w));
        const dy = Math.max(0, stroke.box.y - (box.y + box.h), box.y - (stroke.box.y + stroke.box.h));
        const d = Math.hypot(dx, dy);
        if (d <= gap) { gap = d; best = stroke; }
      }
      return best?.anchor ?? null;
    }
    function tag(command) {
      if (!ensure()) return false;
      correction = { doc: null, fixed: null };
      const T = C.INK.tag, s = command.scale;
      let item = tags.get(command.id);
      const fresh = !item;
      if (fresh) {
        item = makeItem();
        const node = doc.createElement("div");
        node.textContent = T.text;
        important(node, { ...RESET, position: "absolute", display: "block", "box-sizing": "border-box", "white-space": "nowrap", color: "#fff",
          "letter-spacing": "normal", "text-transform": "none", "text-align": "center", "-webkit-font-smoothing": "antialiased",
          font: `500 ${T.fontSize * s}px/${T.lineHeight * s}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif` });
        item.plane.append(node);
        item.node = node;
        tags.set(command.id, item);
      }
      const node = item.node;
      important(node, { height: `${T.height * s}px`, padding: `${T.paddingY * s}px ${T.paddingX * s}px`, "border-radius": `${T.radius * s}px`,
        background: command.color, top: `${command.top}px` });
      const width = node.offsetWidth;
      important(node, { left: `${command.centerX - width / 2}px` });
      item.box = { x: command.centerX - width / 2 - 1, y: command.top - 1, w: width + 2, h: (T.height + T.rise) * s + 2 };
      item.anchor = nearestAnchor(item.box);
      item.f = fraction(item);
      item.shifted = "";
      place(item);
      kick();
      if (fresh) {
        try { node.animate([{ opacity: 0, transform: `translateY(${T.rise * s}px)` }, { opacity: 1, transform: "translateY(0px)" }], { duration: T.appearMs, easing: "ease-out" }); }
        catch {   }
      }
      return true;
    }
    const fadeTimers = new Set();
    function clearFadeTimers() {
      for (const id of fadeTimers) {
        try { win.clearTimeout(id); } catch {   }
      }
      fadeTimers.clear();
    }
    function fadeOut(map, id, at, duration) {
      const entry = map.get(id);
      if (!entry || entry.fading) return;
      entry.fading = true;
      let timerId = null;
      const gone = () => {
        if (timerId !== null) {
          try { win.clearTimeout(timerId); } catch {   }
          fadeTimers.delete(timerId);
          timerId = null;
        }
        entry.fadeTimer = null;
        if (map.get(id) !== entry) return;
        entry.wrap.remove(); map.delete(id); placeAll();
      };
      const delay = Math.max(-duration, Math.min(1000, at - now()));
      try {
        const animation = entry.node.animate([{ opacity: 1 }, { opacity: 0 }], { duration, delay, easing: C.INK.fadeEasing, fill: "forwards" });
        animation.onfinish = gone; animation.oncancel = gone;
      } catch { gone(); return; }
      timerId = win.setTimeout(gone, Math.max(0, delay) + duration + FRAME_WAIT_MS);
      entry.fadeTimer = timerId;
      fadeTimers.add(timerId);
    }
    function remove(map, id) {
      const entry = map.get(id);
      if (!entry) return;
      if (entry.fadeTimer != null) {
        try { win.clearTimeout(entry.fadeTimer); } catch {   }
        fadeTimers.delete(entry.fadeTimer);
        entry.fadeTimer = null;
      }
      entry.wrap.remove(); map.delete(id);
    }
    function clear() {
      clearFadeTimers();
      strokes.clear(); tags.clear(); hidden = false;
      stopFollowing();
      host?.remove(); host = null; shadow = null; probe = null;
    }
    return Object.freeze({
      async command(command) {
        switch (command?.op) {
          case "draw": { const ok = draw(command); if (ok) await painted(); return { ok }; }
          case "tag": { const ok = tag(command); if (ok) await painted(); return { ok }; }
          case "fade":
            for (const id of command.ids) fadeOut(strokes, id, command.at, command.duration);
            for (const id of command.tags) fadeOut(tags, id, command.at, command.duration);
            return { ok: true };
          case "remove":
            for (const id of command.ids) remove(strokes, id);
            for (const id of command.tags) remove(tags, id);
            placeAll();
            return { ok: true };
          case "visible":
            hidden = !command.on;
            if (host) important(host, { visibility: hidden ? "hidden" : "visible" });
            await painted();
            return { ok: true };
          case "clear": clear(); return { ok: true };
          default: return { ok: false };
        }
      },
      clear,
      get strokes() { return strokes.size; },
      get tags() { return tags.size; }
    });
  }
  globalThis.FloatPromptPageInk = Object.freeze({ create, HOST });
})();
(() => {
  if (globalThis.FloatPromptForms) return;
  const MAX_FIELDS = 48;
  const MAX_FORMS = 8;
  const refToEl = new Map();
  const elToRef = new WeakMap();
  let refCounter = 0;
  function pruneDisconnectedRefs() {
    for (const [ref, el] of refToEl.entries()) {
      if (el && el.isConnected === false) refToEl.delete(ref);
    }
  }
  function isProtectedInput(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || "").toUpperCase();
    const inputType = tag === "INPUT" ? (el.type || "text").toLowerCase() : "";
    if (inputType === "password") return true;
    const ac = (el.getAttribute?.("autocomplete") || "").toLowerCase();
    if (/\b(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp)\b/.test(ac)) return true;
    try {
      const sec = globalThis.getComputedStyle?.(el)?.webkitTextSecurity;
      if (sec && sec !== "none") return true;
    } catch {   }
    const ident = `${el.name || ""} ${el.id || ""} ${el.getAttribute?.("aria-label") || ""}`.toLowerCase();
    if (/\b(password|passcode|otp|pin|verification code|security code|card number|cvv|cvc|ssn|social security|secret key|api key)\b/.test(ident)) return true;
    return false;
  }
  function cssEscape(value) {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(String(value));
    return String(value).replace(/([^\w-])/g, "\\$1");
  }
  function isHiddenForAT(el, { ignoreOwnHidden = false } = {}) {
    if (!el || el.nodeType !== 1) return false;
    if (!ignoreOwnHidden) {
      if (el.hasAttribute?.("hidden") || el.getAttribute?.("aria-hidden") === "true") return true;
      try {
        const st = globalThis.getComputedStyle?.(el);
        if (st && (st.display === "none" || st.visibility === "hidden" || st.visibility === "collapse")) return true;
      } catch {   }
    }
    return false;
  }
  function pseudoText(el, pseudo) {
    try {
      const raw = globalThis.getComputedStyle?.(el, pseudo)?.content;
      if (!raw || raw === "none" || raw === "normal" || raw.startsWith("url(")) return "";
      const m = /^(['"])([\s\S]*)\1$/.exec(raw.trim());
      return m ? m[2].replace(/\\"/g, '"').replace(/\\'/g, "'") : "";
    } catch { return ""; }
  }
  function resolveIdRefs(rootEl, attrName) {
    const raw = rootEl?.getAttribute?.(attrName);
    if (!raw) return [];
    const docRoot = typeof rootEl.getRootNode === "function" ? rootEl.getRootNode() : document;
    const out = [];
    for (const id of raw.trim().split(/\s+/)) {
      if (!id) continue;
      let found = null;
      try {
        found = (typeof docRoot?.getElementById === "function"
          ? docRoot.getElementById(id)
          : docRoot?.querySelector?.(`#${cssEscape(id)}`)) || document.getElementById?.(id);
      } catch {   }
      if (found) out.push(found);
    }
    return out;
  }
  function embeddedControlValue(el) {
    const tag = (el.tagName || "").toUpperCase();
    const role = el.getAttribute?.("role") || "";
    if (tag === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      if (["checkbox", "radio", "button", "submit", "reset", "image", "hidden", "password"].includes(t)) return "";
      return el.value || "";
    }
    if (tag === "TEXTAREA") return el.value || "";
    if (tag === "SELECT") {
      return Array.from(el.selectedOptions || []).map((o) => (o.textContent || "").trim()).join(" ");
    }
    if (role === "textbox" || role === "spinbutton" || role === "slider") {
      return el.getAttribute?.("aria-valuetext") || el.getAttribute?.("aria-valuenow") || el.textContent || "";
    }
    if (role === "combobox" || role === "listbox") {
      return el.getAttribute?.("aria-valuetext") || el.textContent || "";
    }
    return null;
  }
  function computeTextAlt(node, ctx) {
    if (!node) return "";
    if (node.nodeType === 3) return node.textContent || "";
    if (node.nodeType !== 1) return "";
    const { visited, rootControl, isIdRefRoot = false, allowAriaLabelledBy = true } = ctx;
    if (visited.has(node)) return "";
    if (isHiddenForAT(node, { ignoreOwnHidden: isIdRefRoot })) return "";
    if (allowAriaLabelledBy && node.hasAttribute?.("aria-labelledby")) {
      const refs = resolveIdRefs(node, "aria-labelledby");
      if (refs.length) {
        visited.add(node);
        const joined = refs
          .map((ref) => computeTextAlt(ref, { visited, rootControl, isIdRefRoot: true, allowAriaLabelledBy: false }))
          .join(" ").replace(/\s+/g, " ").trim();
        if (joined) return joined;
      }
    }
    const ariaLabel = node.getAttribute?.("aria-label")?.trim();
    if (ariaLabel) return ariaLabel;
    if (node !== rootControl && ctx.insideLabelOrRef) {
      const val = embeddedControlValue(node);
      if (val !== null) return String(val).trim();
    }
    const tag = (node.tagName || "").toUpperCase();
    if (tag === "IMG" || tag === "AREA") {
      return (node.getAttribute?.("alt") || node.getAttribute?.("title") || "").trim();
    }
    if (tag === "SVG") {
      const titleEl = node.querySelector?.(":scope > title");
      if (titleEl) return (titleEl.textContent || "").trim();
      return (node.getAttribute?.("aria-label") || "").trim();
    }
    visited.add(node);
    const before = pseudoText(node, "::before");
    const after = pseudoText(node, "::after");
    let childText = "";
    for (const child of node.childNodes || []) {
      if (child === rootControl) continue;
      const part = computeTextAlt(child, {
        visited,
        rootControl,
        isIdRefRoot: false,
        allowAriaLabelledBy: true,
        insideLabelOrRef: ctx.insideLabelOrRef || isIdRefRoot || tag === "LABEL",
      });
      if (part) childText += (childText ? " " : "") + part;
    }
    return [before, childText, after].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  function computeAccessibleNameAndMeta(el) {
    if (!el || el.nodeType !== 1) return { name: "", source: "none", description: "", groupLabel: "", tableContext: null };
    const visited = new Set();
    let name = "";
    let source = "none";
    const labelledEls = el.ariaLabelledByElements?.length
      ? Array.from(el.ariaLabelledByElements)
      : resolveIdRefs(el, "aria-labelledby");
    if (labelledEls.length) {
      visited.add(el);
      name = labelledEls
        .map((ref) => computeTextAlt(ref, { visited, rootControl: el, isIdRefRoot: true, allowAriaLabelledBy: false }))
        .join(" ").replace(/\s+/g, " ").trim();
      if (name) source = "aria-labelledby";
    }
    if (!name) {
      const al = el.getAttribute?.("aria-label")?.trim();
      if (al) { name = al; source = "aria-label"; }
    }
    const tag = (el.tagName || "").toUpperCase();
    if (!name) {
      const labelList = el.labels?.length
        ? Array.from(el.labels)
        : (el.closest?.("label") ? [el.closest("label")] : []);
      if (labelList.length) {
        name = labelList
          .map((lbl) => computeTextAlt(lbl, { visited: new Set([el]), rootControl: el, isIdRefRoot: false, allowAriaLabelledBy: true, insideLabelOrRef: true }))
          .join(" ").replace(/\s+/g, " ").trim();
        if (name) source = "label";
      }
    }
    const role = (el.getAttribute?.("role") || "").toLowerCase();
    if (!name) {
      if (tag === "INPUT") {
        const t = (el.type || "text").toLowerCase();
        if (["submit", "reset", "button"].includes(t)) {
          name = (el.value || (t === "submit" ? "Submit" : t === "reset" ? "Reset" : "")).trim();
          if (name) source = "input-value";
        } else if (t === "image") {
          name = (el.getAttribute?.("alt") || el.getAttribute?.("title") || "Submit").trim();
          source = "alt";
        }
      } else if (["BUTTON", "A", "SUMMARY"].includes(tag) || ["button", "link", "menuitem", "option", "tab", "checkbox", "radio", "switch"].includes(role)) {
        name = computeTextAlt(el, { visited: new Set(), rootControl: el, allowAriaLabelledBy: false }).trim();
        if (name) source = "contents";
      }
    }
    let usedTitle = false;
    let usedPlaceholder = false;
    const titleAttr = el.getAttribute?.("title")?.trim() || "";
    const placeholderAttr = el.getAttribute?.("placeholder")?.trim() || el.getAttribute?.("aria-placeholder")?.trim() || "";
    if (!name && titleAttr) { name = titleAttr; source = "title"; usedTitle = true; }
    if (!name && placeholderAttr) { name = placeholderAttr; source = "placeholder"; usedPlaceholder = true; }
    const descEls = el.ariaDescribedByElements?.length
      ? Array.from(el.ariaDescribedByElements)
      : resolveIdRefs(el, "aria-describedby");
    let description = descEls
      .map((ref) => computeTextAlt(ref, { visited: new Set([el]), rootControl: el, isIdRefRoot: true, allowAriaLabelledBy: false }))
      .join(" ").replace(/\s+/g, " ").trim();
    if (!description && !usedPlaceholder && placeholderAttr) description = placeholderAttr;
    else if (!description && !usedTitle && titleAttr) description = titleAttr;
    const groups = [];
    for (let cur = el.parentElement; cur; cur = cur.parentElement) {
      const cTag = (cur.tagName || "").toUpperCase();
      const cRole = (cur.getAttribute?.("role") || "").toLowerCase();
      if (cTag === "FIELDSET") {
        const legend = cur.querySelector?.(":scope > legend");
        const lt = legend ? computeTextAlt(legend, { visited: new Set(), rootControl: el }) : "";
        if (lt) groups.unshift(lt);
      } else if (["group", "radiogroup", "region", "dialog"].includes(cRole)) {
        const gn = cur.getAttribute?.("aria-label")?.trim()
          || resolveIdRefs(cur, "aria-labelledby")
            .map((r) => computeTextAlt(r, { visited: new Set(), rootControl: cur, isIdRefRoot: true, allowAriaLabelledBy: false }))
            .join(" ").trim();
        if (gn) groups.unshift(gn);
      }
    }
    let tableContext = null;
    const cell = el.closest?.("td, th");
    const table = cell?.closest?.("table");
    if (cell && table) {
      const caption = table.querySelector?.(":scope > caption")?.textContent?.trim() || "";
      const row = cell.parentElement;
      const rowHeader = row?.querySelector?.('th[scope="row"], th:first-child')?.textContent?.trim() || "";
      const colIndex = cell.cellIndex;
      const headerRow = table.querySelector?.("thead tr:last-child") || table.querySelector?.("tr");
      let colHeader = "";
      if (headerRow && Number.isInteger(colIndex)) {
        let spanCursor = 0;
        for (const th of headerRow.children || []) {
          const span = Number(th.getAttribute?.("colspan") || 1);
          if (colIndex >= spanCursor && colIndex < spanCursor + span) {
            colHeader = (th.textContent || "").trim();
            break;
          }
          spanCursor += span;
        }
      }
      if (caption || rowHeader || colHeader) tableContext = { caption, rowHeader, colHeader };
    }
    return { name: name.slice(0, 80), source, description: description.slice(0, 100), groupLabel: groups.join(" / ").slice(0, 64), tableContext };
  }
  function* walkComposedDOM(root = document, depth = 0, maxDepth = 10) {
    if (!root || depth > maxDepth) return;
    const doc = root.ownerDocument || (root.nodeType === 9 ? root : document);
    if (!doc?.createTreeWalker) return;
    const startNode = root.nodeType === 9 ? (root.body || root.documentElement) : root;
    if (!startNode) return;
    const walker = doc.createTreeWalker(startNode, 1);
    let el = startNode;
    while (el) {
      yield el;
      if (el.shadowRoot) yield* walkComposedDOM(el.shadowRoot, depth + 1, maxDepth);
      if ((el.tagName || "").toUpperCase() === "IFRAME") {
        try {
          const inner = el.contentDocument;
          if (inner?.documentElement) yield* walkComposedDOM(inner, depth + 1, maxDepth);
        } catch {   }
      }
      el = walker.nextNode();
    }
  }
  function deepActiveElement(doc = document) {
    let active = doc?.activeElement || null;
    while (active) {
      if (active.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      } else if ((active.tagName || "").toUpperCase() === "IFRAME") {
        try {
          const inner = active.contentDocument?.activeElement;
          if (!inner || inner === active) break;
          active = inner;
        } catch { break; }
      } else {
        break;
      }
    }
    return active;
  }
  function classifyRiskTier(label, formMethod = "", isPaymentFrame = false, isDestructive = false) {
    if (isPaymentFrame || isDestructive) return "tier2";
    const low = String(label || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (/^(pay|pay now|purchase|checkout|place order|complete order|submit order|confirm order|send payment|subscribe|charge|transfer|send money|buy now|book appointment|schedule appointment|confirm appointment|complete appointment|book now|schedule now|reserve now|confirm booking|complete booking|submit booking|finalize booking|confirm reservation|complete reservation|book service|send|send now|send reply|send email|send message|publish|post now|post comment|delete|delete forever|delete account|remove account|remove member|revoke|cancel subscription|close account|terminate|wipe)$/.test(low)
      || /\b(pay now|place order|submit order|confirm order|send payment|book appointment|schedule appointment|confirm appointment|complete appointment|book now|schedule now|reserve now|confirm booking|complete booking|submit booking|finalize booking|confirm reservation|complete reservation|book service|send email|send broadcast|send now|send reply|post comment|cancel subscription|delete account|delete forever|permanently delete|remove member)\b/.test(low)) {
      return "tier2";
    }
    if (String(formMethod || "").toLowerCase() === "get" || /\b(search|filter|find|sort)\b/.test(low)) {
      return "tier0";
    }
    return "tier1";
  }
  function boxOf(el) {
    if (!el?.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    if (!Number.isFinite(r.width) || !Number.isFinite(r.height) || r.width < 4 || r.height < 4) return null;
    let dx = 0, dy = 0;
    try {
      let win = el.ownerDocument?.defaultView;
      let hops = 0;
      while (win && win !== globalThis && win.frameElement && hops < 6) {
        const fr = win.frameElement.getBoundingClientRect();
        dx += fr.left;
        dy += fr.top;
        win = win.parent;
        hops += 1;
      }
    } catch {   }
    return { x: Math.round(r.left + dx), y: Math.round(r.top + dy), w: Math.round(r.width), h: Math.round(r.height) };
  }
  const FORM_CONTROL_ROLES = new Set([
    "textbox", "searchbox", "combobox", "listbox", "checkbox", "radio", "switch",
    "slider", "spinbutton", "button", "link", "tab", "menuitem", "option",
  ]);
  function isConnectedElement(el) {
    return Boolean(el && el.nodeType === 1 && el.isConnected !== false);
  }
  function isInteractiveControl(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || "").toUpperCase();
    let interactive = false;
    if (tag === "INPUT") {
      if ((el.type || "").toLowerCase() === "hidden") return false;
      interactive = true;
    } else if (tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "SUMMARY") {
      interactive = true;
    } else if (tag === "A") {
      interactive = Boolean(el.hasAttribute?.("href"));
    }
    if (!interactive) {
      if (el.isContentEditable || el.getAttribute?.("contenteditable") === "true" || el.getAttribute?.("contenteditable") === "") {
        interactive = true;
      } else {
        const role = (el.getAttribute?.("role") || "").toLowerCase();
        if (FORM_CONTROL_ROLES.has(role)) interactive = true;
      }
    }
    if (!interactive) return false;
    if (el.disabled === true || el.getAttribute?.("aria-disabled") === "true") return false;
    if (isHiddenForAT(el)) return false;
    return true;
  }
  function assignRef(el) {
    const existing = elToRef.get(el);
    if (existing) {
      refToEl.set(existing, el);
      return existing;
    }
    refCounter += 1;
    const ref = `f${refCounter}`;
    elToRef.set(el, ref);
    refToEl.set(ref, el);
    return ref;
  }
  function collectValidationAndLiveSignals(root = document) {
    const errors = [];
    const seenErr = new Set();
    const liveMessages = [];
    const seenLive = new Set();
    let busy = false;
    const sameRoot = root === document;
    const collectLive = (el) => {
      if (!busy && el.getAttribute?.("aria-busy") === "true") busy = true;
      if (liveMessages.length >= 6) return;
      const role = (el.getAttribute?.("role") || "").toLowerCase();
      const live = (el.getAttribute?.("aria-live") || "").toLowerCase();
      if (role === "alert" || role === "status" || live === "assertive" || live === "polite") {
        if (isHiddenForAT(el)) return;
        const text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (text && !seenLive.has(text)) {
          seenLive.add(text);
          liveMessages.push({ role: role || live, text: text.slice(0, 160) });
        }
      }
    };
    for (const el of walkComposedDOM(root)) {
      if (sameRoot) collectLive(el);
      if (!isInteractiveControl(el)) continue;
      const ariaInvalid = el.getAttribute?.("aria-invalid");
      const hasAriaError = Boolean(ariaInvalid && ariaInvalid !== "false");
      const nativeInvalid = typeof el.checkValidity === "function" ? !el.checkValidity() : false;
      if (!hasAriaError && !nativeInvalid) continue;
      const meta = computeAccessibleNameAndMeta(el);
      let msg = "";
      if (hasAriaError && el.hasAttribute?.("aria-errormessage")) {
        msg = resolveIdRefs(el, "aria-errormessage").map((n) => (n.textContent || "").trim()).join(" ").trim();
      }
      if (!msg && el.hasAttribute?.("aria-describedby")) {
        msg = resolveIdRefs(el, "aria-describedby").map((n) => (n.textContent || "").trim()).join(" ").trim();
      }
      if (!msg && typeof el.validationMessage === "string") msg = el.validationMessage;
      const label = meta.name || el.name || el.id || (el.tagName || "field").toLowerCase();
      const key = `${label}::${msg}`;
      if (!seenErr.has(key)) {
        seenErr.add(key);
        errors.push({ label: label.slice(0, 64), message: (msg || "Invalid value").slice(0, 140) });
      }
    }
    if (!sameRoot) {
      for (const el of walkComposedDOM(document)) {
        collectLive(el);
      }
    }
    if (!busy) busy = Boolean(document.querySelector?.('[aria-busy="true"]'));
    return { valid: errors.length === 0, errors: errors.slice(0, 8), liveMessages: liveMessages.slice(0, 6), busy };
  }
  function scan() {
    pruneDisconnectedRefs();
    const forms = [];
    const formEls = Array.from(document.querySelectorAll?.("form") || []).slice(0, MAX_FORMS);
    for (let i = 0; i < formEls.length; i++) {
      const form = formEls[i];
      if (isHiddenForAT(form)) continue;
      const meta = computeAccessibleNameAndMeta(form);
      const submitBtn = form.querySelector?.('button[type="submit"], input[type="submit"], button:not([type])');
      const submitLabel = submitBtn ? computeAccessibleNameAndMeta(submitBtn).name : "";
      const method = (form.getAttribute?.("method") || "get").toLowerCase();
      const hasPaymentIframe = Boolean(form.querySelector?.('iframe[src*="stripe"], iframe[title*="card" i], iframe[title*="payment" i]'));
      forms.push({
        id: form.id || `form-${i + 1}`,
        name: meta.name || form.getAttribute?.("name") || `Form ${i + 1}`,
        method,
        submitLabel: submitLabel || null,
        riskTier: classifyRiskTier(submitLabel || meta.name, method, hasPaymentIframe, false),
      });
    }
    const active = deepActiveElement(document);
    let activeRef = null;
    const priorityCandidates = [];
    const secondaryCandidates = [];
    const liveMessages = [];
    const seenLive = new Set();
    for (const el of walkComposedDOM(document)) {
      const tag = (el.tagName || "").toUpperCase();
      if (liveMessages.length < 6) {
        const role = (el.getAttribute?.("role") || "").toLowerCase();
        const live = (el.getAttribute?.("aria-live") || "").toLowerCase();
        if (role === "alert" || role === "status" || live === "assertive" || live === "polite") {
          if (!isHiddenForAT(el)) {
            const text = (el.textContent || "").replace(/\s+/g, " ").trim();
            if (text && !seenLive.has(text)) {
              seenLive.add(text);
              liveMessages.push({ role: role || live, text: text.slice(0, 160) });
            }
          }
        }
      }
      if (tag === "IFRAME") {
        let crossOrigin = false;
        try { void el.contentDocument?.documentElement; } catch { crossOrigin = true; }
        if (crossOrigin) priorityCandidates.push({ el, crossOriginIframe: true });
        continue;
      }
      if (!isInteractiveControl(el)) continue;
      if (tag === "A") secondaryCandidates.push({ el, crossOriginIframe: false });
      else priorityCandidates.push({ el, crossOriginIframe: false });
    }
    const fields = [];
    const seenBoxes = [];
    for (const cand of [...priorityCandidates, ...secondaryCandidates]) {
      if (fields.length >= MAX_FIELDS) break;
      const el = cand.el;
      const tag = (el.tagName || "").toUpperCase();
      if (cand.crossOriginIframe) {
        const box = boxOf(el);
        if (box) {
          const ref = assignRef(el);
          const title = (el.getAttribute?.("title") || el.getAttribute?.("aria-label") || "Embedded frame").trim();
          const isPay = /stripe|card|payment|paypal|checkout/i.test(`${title} ${el.src || ""}`);
          fields.push({
            ref, tag: "iframe", role: "iframe", inputType: null,
            accName: title.slice(0, 80), accNameSource: "title",
            description: "", groupLabel: "", value: null,
            checked: null, expanded: null, invalid: false, required: false,
            errorMessage: null, crossOriginIframe: true,
            riskTier: isPay ? "tier2" : "tier1", box,
          });
        }
        continue;
      }
      const box = boxOf(el);
      if (!box) continue;
      if (seenBoxes.some((b) => Math.abs(b.x - box.x) < 4 && Math.abs(b.y - box.y) < 4 && Math.abs(b.w - box.w) < 6 && Math.abs(b.h - box.h) < 6)) {
        continue;
      }
      seenBoxes.push(box);
      const inputType = tag === "INPUT" ? (el.type || "text").toLowerCase() : null;
      const isProtected = isProtectedInput(el);
      const meta = computeAccessibleNameAndMeta(el);
      const role = (el.getAttribute?.("role") || (
        tag === "INPUT" ? (inputType === "checkbox" ? "checkbox" : inputType === "radio" ? "radio" : inputType === "submit" || inputType === "button" ? "button" : inputType === "range" ? "slider" : "textbox")
          : tag === "TEXTAREA" ? "textbox"
            : tag === "SELECT" ? "combobox"
              : tag === "A" ? "link"
                : tag === "BUTTON" ? "button"
                  : el.isContentEditable ? "textbox" : tag.toLowerCase()
      )).toLowerCase();
      const ref = assignRef(el);
      if (el === active) activeRef = ref;
      const ariaInvalid = el.getAttribute?.("aria-invalid");
      const hasAriaError = Boolean(ariaInvalid && ariaInvalid !== "false");
      const nativeInvalid = typeof el.checkValidity === "function" ? !el.checkValidity() : false;
      let errorMessage = null;
      if (hasAriaError && el.hasAttribute?.("aria-errormessage")) {
        errorMessage = resolveIdRefs(el, "aria-errormessage").map((n) => (n.textContent || "").trim()).join(" ").trim() || null;
      }
      if (!errorMessage && nativeInvalid && el.validationMessage) {
        errorMessage = el.validationMessage;
      }
      const checked = (role === "checkbox" || role === "radio" || role === "switch")
        ? (typeof el.checked === "boolean" ? el.checked : el.getAttribute?.("aria-checked") === "true")
        : null;
      const expandedAttr = el.getAttribute?.("aria-expanded");
      const expanded = expandedAttr === "true" ? true : expandedAttr === "false" ? false : null;
      let value = null;
      if (!isProtected) {
        if (tag === "INPUT" && !["checkbox", "radio", "button", "submit", "reset", "file", "image"].includes(inputType || "")) {
          value = String(el.value || "").slice(0, 120);
        } else if (tag === "TEXTAREA") {
          value = String(el.value || "").slice(0, 120);
        } else if (tag === "SELECT") {
          value = Array.from(el.selectedOptions || []).map((o) => (o.textContent || "").trim()).join(", ").slice(0, 120);
        } else if (el.isContentEditable) {
          value = String(el.textContent || "").trim().slice(0, 120);
        }
      }
      const isSubmit = (tag === "INPUT" && inputType === "submit")
        || (tag === "BUTTON" && ((el.type || "submit").toLowerCase() === "submit"))
        || role === "button";
      const isDestructive = el.getAttribute?.("data-variant") === "destructive";
      const formHasPaymentIframe = Boolean(el.form?.querySelector?.('iframe[src*="stripe"], iframe[title*="card" i], iframe[title*="payment" i]'));
      const riskTier = isSubmit ? classifyRiskTier(meta.name, el.form?.method || "", formHasPaymentIframe, isDestructive) : "tier0";
      fields.push({
        ref,
        tag: tag.toLowerCase(),
        role,
        inputType,
        accName: meta.name || el.getAttribute?.("name") || el.id || role,
        accNameSource: meta.source,
        description: meta.description,
        groupLabel: meta.groupLabel || (meta.tableContext ? [meta.tableContext.rowHeader, meta.tableContext.colHeader].filter(Boolean).join(" / ") : ""),
        value,
        checked,
        expanded,
        invalid: hasAriaError || nativeInvalid,
        required: Boolean(el.required || el.getAttribute?.("aria-required") === "true"),
        errorMessage: errorMessage ? String(errorMessage).slice(0, 120) : null,
        crossOriginIframe: false,
        riskTier,
        box,
      });
    }
    return {
      url: globalThis.location?.href || "",
      activeRef,
      forms,
      fields,
      liveMessages,
    };
  }
  function setControlledTextValue(el, nextValue, { blurAfter = true } = {}) {
    const str = String(nextValue ?? "");
    el.focus?.({ preventScroll: false });
    const ownerWin = el.ownerDocument?.defaultView || globalThis;
    const tag = (el.tagName || "").toUpperCase();
    const proto = tag === "TEXTAREA"
      ? ownerWin.HTMLTextAreaElement?.prototype
      : tag === "SELECT"
        ? ownerWin.HTMLSelectElement?.prototype
        : ownerWin.HTMLInputElement?.prototype;
    const nativeSetter = proto ? Object.getOwnPropertyDescriptor(proto, "value")?.set : null;
    const previous = String(el.value ?? "");
    const tracker = el._valueTracker;
    if (tracker && typeof tracker.setValue === "function") {
      tracker.setValue(previous === str ? `${str}\u0000` : previous);
    }
    const InputEv = ownerWin.InputEvent || globalThis.InputEvent || Event;
    const Ev = ownerWin.Event || globalThis.Event;
    const FocusEv = ownerWin.FocusEvent || globalThis.FocusEvent || Ev;
    try {
      el.dispatchEvent(new InputEv("beforeinput", {
        bubbles: true, cancelable: true, composed: true, inputType: "insertReplacementText", data: str,
      }));
    } catch {   }
    if (nativeSetter) nativeSetter.call(el, str);
    else el.value = str;
    if (tracker && typeof tracker.setValue === "function") {
      tracker.setValue(previous === str ? "" : previous);
    }
    try {
      el.dispatchEvent(new InputEv("input", {
        bubbles: true, cancelable: false, composed: true, inputType: "insertReplacementText", data: str,
      }));
    } catch {
      el.dispatchEvent(new Ev("input", { bubbles: true, composed: true }));
    }
    el.dispatchEvent(new Ev("change", { bubbles: true, composed: true }));
    if (blurAfter) {
      try {
        el.dispatchEvent(new FocusEv("blur", { bubbles: false, composed: true }));
        el.dispatchEvent(new FocusEv("focusout", { bubbles: true, composed: true }));
      } catch {   }
    }
    return { before: previous, after: String(el.value ?? "") };
  }
  function insertIntoRichEditor(el, text, clearFirst = true) {
    el.focus?.();
    const before = (el.textContent || "").trim();
    const pmView = el.pmViewDesc?.view || el.closest?.(".ProseMirror")?.pmViewDesc?.view;
    if (pmView?.state?.tr && typeof pmView.dispatch === "function") {
      let tr;
      if (text.length === 0) {
        tr = pmView.state.tr.delete(0, pmView.state.doc.content.size);
      } else if (clearFirst) {
        tr = pmView.state.tr.replaceWith(0, pmView.state.doc.content.size, pmView.state.schema.text(text));
      } else {
        tr = pmView.state.tr.insertText(text);
      }
      pmView.dispatch(tr);
      return { ok: true, before, after: (el.textContent || "").trim(), needsNativePaste: false };
    }
    if (el.__lexicalEditor && typeof el.__lexicalEditor.update === "function") {
      try {
        el.__lexicalEditor.update(() => {
          document.execCommand?.("insertText", false, text);
        });
        const after = (el.textContent || "").trim();
        if (text.length === 0 ? after.length === 0 : after.includes(text.trim().slice(0, 12))) {
          return { ok: true, before, after, needsNativePaste: false };
        }
      } catch {   }
    }
    try {
      const sel = globalThis.getSelection?.();
      if (sel) {
        if (clearFirst) sel.selectAllChildren(el);
        else sel.collapse(el, el.childNodes.length);
      }
      if (typeof document.execCommand === "function" && document.execCommand("insertText", false, text)) {
        const after = (el.textContent || "").trim();
        if (after.includes(text.trim().slice(0, 12))) {
          return { ok: true, before, after, needsNativePaste: false };
        }
      }
    } catch {   }
    try {
      if (typeof DataTransfer !== "undefined" && typeof ClipboardEvent !== "undefined") {
        const dt = new DataTransfer();
        dt.setData("text/plain", text);
        el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
        const after = (el.textContent || "").trim();
        if (after.includes(text.trim().slice(0, 12))) {
          return { ok: true, before, after, needsNativePaste: false };
        }
      }
    } catch {   }
    return { ok: false, before, after: (el.textContent || "").trim(), needsNativePaste: true };
  }
  function pointerClick(el) {
    try {
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerType: "mouse" }));
      }
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      if (typeof PointerEvent !== "undefined") {
        el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" }));
      }
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    } catch {
      el.click?.();
    }
  }
  async function selectOption(el, desired) {
    const target = String(desired || "").trim().toLowerCase();
    const tag = (el.tagName || "").toUpperCase();
    if (tag === "SELECT") {
      const before = Array.from(el.selectedOptions || []).map((o) => o.textContent.trim()).join(", ");
      const options = Array.from(el.options || []);
      const match = options.find((o) => o.value.toLowerCase() === target || (o.textContent || "").trim().toLowerCase() === target)
        || options.find((o) => (o.textContent || "").trim().toLowerCase().includes(target));
      if (!match) return { ok: false, before, after: before };
      match.selected = true;
      setControlledTextValue(el, match.value, { blurAfter: true });
      return { ok: true, before, after: (match.textContent || match.value).trim() };
    }
    const before = (el.textContent || el.value || "").trim();
    el.focus?.();
    if (tag === "INPUT" || el.isContentEditable) {
      setControlledTextValue(el, desired, { blurAfter: false });
    } else {
      pointerClick(el);
      await new Promise((r) => setTimeout(r, 45));
      if (el.getAttribute?.("aria-expanded") !== "true") {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
      }
    }
    await new Promise((r) => setTimeout(r, 120));
    const popup = resolveIdRefs(el, "aria-controls")[0]
      || resolveIdRefs(el, "aria-owns")[0]
      || document.querySelector?.('[role="listbox"]:not([hidden]), [data-radix-popper-content-wrapper]');
    if (!popup) return { ok: false, before, after: before };
    const items = Array.from(popup.querySelectorAll?.('[role="option"], [cmdk-item], [data-radix-collection-item]') || []);
    let chosen = null;
    let chosenName = "";
    for (const item of items) {
      const name = computeAccessibleNameAndMeta(item).name;
      const low = name.toLowerCase();
      if (low === target) {
        chosen = item;
        chosenName = name;
        break;
      }
      if (!chosen && low.includes(target)) {
        chosen = item;
        chosenName = name;
      }
    }
    if (!chosen) return { ok: false, before, after: before };
    chosen.scrollIntoView?.({ block: "nearest" });
    pointerClick(chosen);
    await new Promise((r) => setTimeout(r, 60));
    return { ok: true, before, after: chosenName };
  }
  function findByLabel(needle) {
    let partial = null;
    for (const el of refToEl.values()) {
      if (!isConnectedElement(el)) continue;
      const meta = computeAccessibleNameAndMeta(el);
      const name = meta.name.toLowerCase();
      const full = [meta.groupLabel.toLowerCase(), name].filter(Boolean).join(" ");
      if (name === needle || full === needle) return el;
      if (!partial && (full.includes(needle) || name.includes(needle))) partial = el;
    }
    return partial;
  }
  function resolveElement(cmd) {
    pruneDisconnectedRefs();
    if (cmd.ref) {
      const direct = refToEl.get(cmd.ref);
      if (isConnectedElement(direct)) return direct;
      refToEl.delete(cmd.ref);
    }
    const needle = String(cmd.fieldLabel || "").trim().toLowerCase();
    if (!cmd.ref && !needle) {
      const active = deepActiveElement(document);
      return isConnectedElement(active) ? active : null;
    }
    if (refToEl.size > 0 && needle) {
      const existing = findByLabel(needle);
      if (existing) return existing;
    }
    scan();
    if (cmd.ref) {
      const rescanned = refToEl.get(cmd.ref);
      if (isConnectedElement(rescanned)) return rescanned;
    }
    if (!needle) {
      if (cmd.ref) return null;
      const active = deepActiveElement(document);
      return isConnectedElement(active) ? active : null;
    }
    return findByLabel(needle);
  }
  async function act(cmd = {}) {
    const op = String(cmd.op || "");
    const requestId = String(cmd.requestId || "");
    const urlBefore = globalThis.location?.href || "";
    if (op === "read_errors") {
      return {
        requestId, ok: true, op, ref: null, beforeValue: null, afterValue: null,
        validation: collectValidationAndLiveSignals(document), urlChanged: false, needsNativePaste: false,
      };
    }
    const el = resolveElement(cmd);
    if (!el || el.nodeType !== 1) {
      return {
        requestId, ok: false, op, ref: cmd.ref || null, beforeValue: null, afterValue: null,
        validation: collectValidationAndLiveSignals(document), urlChanged: false, needsNativePaste: false,
      };
    }
    const ref = assignRef(el);
    const tag = (el.tagName || "").toUpperCase();
    const inputType = tag === "INPUT" ? (el.type || "text").toLowerCase() : null;
    if (isProtectedInput(el)) {
      return {
        requestId, ok: false, op, ref, beforeValue: null, afterValue: null,
        validation: { valid: false, errors: [{ label: "Protected", message: "Protected sensitive field." }], liveMessages: [], busy: false },
        urlChanged: false, needsNativePaste: false,
      };
    }
    let ok = false, beforeValue = null, afterValue = null, needsNativePaste = false;
    if (op === "focus") {
      el.scrollIntoView?.({ block: "nearest" });
      el.focus?.();
      ok = true;
    } else if (op === "clear_field") {
      if (el.isContentEditable) {
        const res = insertIntoRichEditor(el, "", true);
        ok = res.ok; beforeValue = res.before; afterValue = res.after; needsNativePaste = res.needsNativePaste;
      } else {
        const res = setControlledTextValue(el, "", { blurAfter: false });
        ok = true; beforeValue = res.before; afterValue = res.after;
      }
    } else if (op === "fill") {
      const val = String(cmd.value ?? "");
      const isSelectTrigger = tag === "SELECT"
        || el.getAttribute?.("role") === "combobox"
        || el.getAttribute?.("aria-haspopup") === "listbox";
      if (isSelectTrigger) {
        const res = await selectOption(el, val);
        ok = res.ok; beforeValue = res.before; afterValue = res.after;
      } else if (el.isContentEditable) {
        const res = insertIntoRichEditor(el, val, cmd.clearFirst !== false);
        ok = res.ok; beforeValue = res.before; afterValue = res.after; needsNativePaste = res.needsNativePaste;
      } else {
        const res = setControlledTextValue(el, val, { blurAfter: true });
        ok = true; beforeValue = res.before; afterValue = res.after;
      }
    } else if (op === "select") {
      const res = await selectOption(el, cmd.value ?? "");
      ok = res.ok; beforeValue = res.before; afterValue = res.after;
    } else if (op === "toggle") {
      const role = (el.getAttribute?.("role") || "").toLowerCase();
      const current = typeof el.checked === "boolean" ? el.checked : el.getAttribute?.("aria-checked") === "true";
      beforeValue = String(current);
      const want = cmd.value === "on" || cmd.value === "true" ? true : (cmd.value === "off" || cmd.value === "false" ? false : !current);
      if (current !== want) {
        if (role === "switch" || role === "checkbox" || role === "radio") pointerClick(el);
        else el.click?.();
        await new Promise((r) => setTimeout(r, 30));
      }
      const next = typeof el.checked === "boolean" ? el.checked : el.getAttribute?.("aria-checked") === "true";
      afterValue = String(next);
      ok = next === want;
    } else if (op === "submit") {
      const allForms = Array.from(document.querySelectorAll?.("form") || []).filter((f) => !isHiddenForAT(f));
      const fallbackForm = allForms.find((f) => (f.getAttribute?.("method") || "get").toLowerCase() !== "get") || allForms[0] || null;
      const form = tag === "FORM" ? el : (el.closest?.("form") || fallbackForm);
      if (tag === "BUTTON" || (tag === "INPUT" && inputType === "submit")) {
        pointerClick(el);
        ok = true;
      } else if (form) {
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.submit?.();
        ok = true;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    const validation = collectValidationAndLiveSignals(el.closest?.("form") || document);
    return {
      requestId,
      ok,
      op,
      ref,
      beforeValue,
      afterValue,
      validation,
      urlChanged: (globalThis.location?.href || "") !== urlBefore,
      needsNativePaste,
      focusBox: boxOf(el),
    };
  }
  let liveObserver = null;
  let lastEmittedAlert = "";
  let lastAlertEl = null;
  let alertTimer = null;
  function extractAssertiveAlertInfo(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return null;
    const alertRoot = el.closest?.('[role="alert"], [aria-live="assertive"]');
    if (alertRoot) {
      if (isHiddenForAT(alertRoot) || (alertRoot !== el && isHiddenForAT(el))) return null;
      const text = (alertRoot.textContent || "").replace(/\s+/g, " ").trim().slice(0, 160);
      return text ? { text, el: alertRoot } : null;
    }
    if (el.getAttribute?.("aria-invalid") === "true") {
      if (isHiddenForAT(el)) return null;
      const meta = computeAccessibleNameAndMeta(el);
      const errMsg = resolveIdRefs(el, "aria-errormessage").map((n) => (n.textContent || "").trim()).join(" ").trim()
        || resolveIdRefs(el, "aria-describedby").map((n) => (n.textContent || "").trim()).join(" ").trim();
      if (errMsg) return { text: `${meta.name || "Field"}: ${errMsg}`.slice(0, 160), el };
    }
    return null;
  }
  function mutationTouchesAlertEl(mutations, alertEl) {
    if (!alertEl || alertEl.isConnected === false) return true;
    for (const m of mutations) {
      const target = m.target;
      if (!target) continue;
      if (m.type === "attributes" && (target === alertEl || alertEl.contains?.(target))) return true;
      if (m.type === "characterData" && (target === alertEl || alertEl.contains?.(target) || target.parentElement === alertEl)) return true;
      if (m.type === "childList" && (target === alertEl || alertEl.contains?.(target) || (m.removedNodes?.length > 0 && target.contains?.(alertEl)))) return true;
    }
    return false;
  }
  function watchLiveValidation(onMessage) {
    stopLiveValidation();
    if (typeof MutationObserver === "undefined" || typeof onMessage !== "function" || !document.body) return;
    liveObserver = new MutationObserver((mutations) => {
      let candidate = null;
      for (const m of mutations) {
        if (m.type === "attributes" && m.target?.getAttribute?.("aria-invalid") === "true") {
          candidate = extractAssertiveAlertInfo(m.target);
        } else if (m.type === "characterData") {
          candidate = extractAssertiveAlertInfo(m.target);
        } else if (m.type === "childList") {
          candidate = extractAssertiveAlertInfo(m.target);
          if (!candidate && m.addedNodes?.length) {
            for (const n of m.addedNodes) {
              candidate = extractAssertiveAlertInfo(n);
              if (!candidate && n?.querySelector) {
                const nested = n.querySelector('[role="alert"], [aria-live="assertive"]');
                if (nested) candidate = extractAssertiveAlertInfo(nested);
              }
              if (candidate) break;
            }
          }
        }
        if (candidate) break;
      }
      if (!candidate) {
        if (lastEmittedAlert && mutationTouchesAlertEl(mutations, lastAlertEl)) {
          const current = lastAlertEl && lastAlertEl.isConnected !== false ? extractAssertiveAlertInfo(lastAlertEl) : null;
          if (!current || current.text !== lastEmittedAlert) {
            lastEmittedAlert = "";
            lastAlertEl = null;
            if (alertTimer) { clearTimeout(alertTimer); alertTimer = null; }
          }
        }
        return;
      }
      if (candidate.text === lastEmittedAlert) {
        lastAlertEl = candidate.el;
        return;
      }
      if (alertTimer) clearTimeout(alertTimer);
      const next = candidate;
      alertTimer = setTimeout(() => {
        alertTimer = null;
        if (next.text && next.text !== lastEmittedAlert) {
          lastEmittedAlert = next.text;
          lastAlertEl = next.el;
          try { onMessage(next.text); } catch {   }
        }
      }, 120);
    });
    try {
      liveObserver.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-invalid", "aria-errormessage"] });
    } catch {   }
  }
  function stopLiveValidation() {
    if (alertTimer) { clearTimeout(alertTimer); alertTimer = null; }
    if (liveObserver) { try { liveObserver.disconnect(); } catch {   } liveObserver = null; }
    lastEmittedAlert = "";
    lastAlertEl = null;
  }
  globalThis.FloatPromptForms = Object.freeze({
    computeAccessibleNameAndMeta,
    walkComposedDOM,
    deepActiveElement,
    collectValidationAndLiveSignals,
    setControlledTextValue,
    classifyRiskTier,
    isProtectedInput,
    scan,
    act,
    watchLiveValidation,
    stopLiveValidation,
  });
})();
(() => {
  if (globalThis.FloatPromptLiveDial) return;
  const MAX_UNDO = 64;
  const PILL_FADE_MS = 1400;
  const MAX_SELECTOR_CHARS = 240;
  const MAX_VALUE_CHARS = 48;
  const MAX_FILE_CHARS = 240;
  const DANGEROUS_CSS_RE = /(?:url|expression|calc|var|env|attr|min|max|clamp)\s*\(|[;{}<>"'`\\/!]|[\u0000-\u001f\u007f]/i;
  const NUMERIC_VALUE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|rem|em|%)?$/i;
  const NON_VISUAL_TAGS = new Set([
    "HTML", "BODY", "HEAD", "SCRIPT", "STYLE", "META", "LINK", "TITLE", "NOSCRIPT", "TEMPLATE",
  ]);
  const OUR_SELECTOR = "[data-floatprompt-dial], [data-floatprompt-overlay], [data-floatprompt], [data-floatprompt-private], .floatprompt-comment-editor";
  const PROPERTY_SPECS = Object.freeze({
    fontSize: {
      kind: "length",
      cssProp: "font-size",
      camelProp: "fontSize",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [6, 200], rem: [0.375, 12.5], em: [0.375, 12.5] },
    },
    padding: {
      kind: "multiLength",
      cssProp: "padding",
      targets: [
        { cssProp: "padding-top", camelProp: "paddingTop" },
        { cssProp: "padding-right", camelProp: "paddingRight" },
        { cssProp: "padding-bottom", camelProp: "paddingBottom" },
        { cssProp: "padding-left", camelProp: "paddingLeft" },
      ],
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [0, 240], rem: [0, 15], em: [0, 15] },
    },
    paddingX: {
      kind: "multiLength",
      cssProp: "padding-inline",
      targets: [
        { cssProp: "padding-left", camelProp: "paddingLeft" },
        { cssProp: "padding-right", camelProp: "paddingRight" },
      ],
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [0, 240], rem: [0, 15], em: [0, 15] },
    },
    paddingY: {
      kind: "multiLength",
      cssProp: "padding-block",
      targets: [
        { cssProp: "padding-top", camelProp: "paddingTop" },
        { cssProp: "padding-bottom", camelProp: "paddingBottom" },
      ],
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [0, 240], rem: [0, 15], em: [0, 15] },
    },
    margin: {
      kind: "multiLength",
      cssProp: "margin",
      targets: [
        { cssProp: "margin-top", camelProp: "marginTop" },
        { cssProp: "margin-right", camelProp: "marginRight" },
        { cssProp: "margin-bottom", camelProp: "marginBottom" },
        { cssProp: "margin-left", camelProp: "marginLeft" },
      ],
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [-240, 240], rem: [-15, 15], em: [-15, 15] },
    },
    marginTop: {
      kind: "length",
      cssProp: "margin-top",
      camelProp: "marginTop",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [-240, 240], rem: [-15, 15], em: [-15, 15] },
    },
    marginBottom: {
      kind: "length",
      cssProp: "margin-bottom",
      camelProp: "marginBottom",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [-240, 240], rem: [-15, 15], em: [-15, 15] },
    },
    marginLeft: {
      kind: "length",
      cssProp: "margin-left",
      camelProp: "marginLeft",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [-240, 240], rem: [-15, 15], em: [-15, 15] },
    },
    marginRight: {
      kind: "length",
      cssProp: "margin-right",
      camelProp: "marginRight",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [-240, 240], rem: [-15, 15], em: [-15, 15] },
    },
    gap: {
      kind: "length",
      cssProp: "gap",
      camelProp: "gap",
      defaultUnit: "px",
      units: ["px", "rem", "em"],
      bounds: { px: [0, 200], rem: [0, 12.5], em: [0, 12.5] },
    },
    width: {
      kind: "length",
      cssProp: "width",
      camelProp: "width",
      defaultUnit: "px",
      units: ["px", "rem", "em", "%"],
      bounds: { px: [0, 4000], rem: [0, 250], em: [0, 250], "%": [0, 100] },
    },
    translateX: {
      kind: "translate",
      axis: "x",
      cssProp: "transform",
      camelProp: "transform",
      defaultUnit: "px",
      units: ["px", "rem", "em", "%"],
      bounds: { px: [-2000, 2000], rem: [-125, 125], em: [-125, 125], "%": [-200, 200] },
    },
    translateY: {
      kind: "translate",
      axis: "y",
      cssProp: "transform",
      camelProp: "transform",
      defaultUnit: "px",
      units: ["px", "rem", "em", "%"],
      bounds: { px: [-2000, 2000], rem: [-125, 125], em: [-125, 125], "%": [-200, 200] },
    },
    borderRadius: {
      kind: "length",
      cssProp: "border-radius",
      camelProp: "borderRadius",
      defaultUnit: "px",
      units: ["px", "rem", "em", "%"],
      bounds: { px: [0, 9999], rem: [0, 625], em: [0, 625], "%": [0, 100] },
    },
    fontWeight: {
      kind: "number",
      cssProp: "font-weight",
      camelProp: "fontWeight",
      defaultUnit: "",
      units: [""],
      bounds: { "": [100, 900] },
      integer: true,
    },
    letterSpacing: {
      kind: "length",
      cssProp: "letter-spacing",
      camelProp: "letterSpacing",
      defaultUnit: "px",
      units: ["px", "em", "rem"],
      bounds: { px: [-10, 40], em: [-0.5, 2], rem: [-0.5, 2] },
    },
    lineHeight: {
      kind: "lineHeight",
      cssProp: "line-height",
      camelProp: "lineHeight",
      defaultUnit: "",
      units: ["", "px", "em", "rem"],
      bounds: { "": [0.6, 4], px: [6, 240], em: [0.6, 4], rem: [0.6, 4] },
    },
    opacity: {
      kind: "number",
      cssProp: "opacity",
      camelProp: "opacity",
      defaultUnit: "",
      units: [""],
      bounds: { "": [0, 1] },
    },
    textAlign: {
      kind: "enum",
      cssProp: "text-align",
      camelProp: "textAlign",
      values: ["left", "center", "right", "justify", "start", "end"],
    },
    justifyContent: {
      kind: "enum",
      cssProp: "justify-content",
      camelProp: "justifyContent",
      values: ["flex-start", "flex-end", "center", "space-between", "space-around", "space-evenly", "start", "end", "stretch"],
    },
    alignItems: {
      kind: "enum",
      cssProp: "align-items",
      camelProp: "alignItems",
      values: ["flex-start", "flex-end", "center", "baseline", "stretch", "start", "end"],
    },
  });
  let refCounter = 0;
  const elToRef = new WeakMap();
  let lastPoint = null;
  let lastHoverEl = null;
  let lastContentSelector = null;
  let session = null;
  let ringEl = null;
  let pillEl = null;
  let pillTimer = null;
  let viewportRaf = null;
  let trackingInstalled = false;
  let usedPointerEvents = false;
  let pointerSourceCallback = null;
  let hoverEmitTimer = null;
  let hoverWarmRetryTimer = null;
  let lastEmittedSourceKey = null;
  const HOVER_DWELL_MS = 110;
  const HOVER_WARM_RETRY_MS = 180;
  const MAX_COMPONENT_CHARS = 120;
  const MAX_CLASSES_CHARS = 160;
  const MAX_TEXT_CHARS = 100;
  function isElement(node) {
    return Boolean(node && node.nodeType === 1);
  }
  function isOurs(el) {
    if (!isElement(el)) return false;
    if (el === ringEl || el === pillEl) return true;
    if (
      el.hasAttribute?.("data-floatprompt-dial") ||
      el.hasAttribute?.("data-floatprompt-overlay") ||
      el.hasAttribute?.("data-floatprompt") ||
      el.hasAttribute?.("data-floatprompt-private")
    ) {
      return true;
    }
    if (el.classList?.contains?.("floatprompt-comment-editor")) return true;
    if (el.closest?.(OUR_SELECTOR)) return true;
    return false;
  }
  function isNonVisual(el) {
    return isElement(el) && NON_VISUAL_TAGS.has(String(el.tagName || "").toUpperCase());
  }
  function isLockable(el) {
    return isElement(el) && !isOurs(el) && !isNonVisual(el);
  }
  function isConnectedNode(el) {
    return isElement(el) && el.isConnected !== false;
  }
  function clearDetachedSession() {
    if (session && !isConnectedNode(session.el)) {
      if (hasOriginalInlineEdits()) restoreOriginalStyles();
      session = null;
      removeOverlays();
      return true;
    }
    return false;
  }
  function currentURL() {
    try {
      return String(globalThis.location?.href || "");
    } catch {
      return "";
    }
  }
  function escapeCSS(value) {
    const str = String(value);
    if (typeof globalThis.CSS?.escape === "function") return globalThis.CSS.escape(str);
    return str.replace(/([^\w-])/g, "\\$1");
  }
  function roundNum(n) {
    if (!Number.isFinite(n)) return 0;
    const rounded = Math.round(n * 1000) / 1000;
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function formatNumber(n, integer = false) {
    const val = integer ? Math.round(n) : roundNum(n);
    return String(val);
  }
  function getInlineStyle(el, cssProp, camelProp) {
    const style = el?.style;
    if (!style) return { value: "", priority: "" };
    const value = typeof style.getPropertyValue === "function"
      ? String(style.getPropertyValue(cssProp) || "")
      : String(style[camelProp] ?? "");
    const priority = typeof style.getPropertyPriority === "function"
      ? String(style.getPropertyPriority(cssProp) || "")
      : "";
    return { value, priority };
  }
  function setInlineStyle(el, cssProp, camelProp, value, priority = "") {
    const style = el?.style;
    if (!style) return;
    if (value === "" || value === null || value === undefined) {
      if (typeof style.removeProperty === "function") {
        style.removeProperty(cssProp);
      } else {
        style[camelProp] = "";
      }
      return;
    }
    if (typeof style.setProperty === "function") {
      style.setProperty(cssProp, String(value), priority || "");
    } else {
      style[camelProp] = String(value);
    }
  }
  function readComputedFrom(cs, cssProp, camelProp) {
    if (!cs) return "";
    try {
      const val = typeof cs.getPropertyValue === "function"
        ? cs.getPropertyValue(cssProp)
        : cs[camelProp];
      return val !== undefined && val !== null ? String(val).trim() : "";
    } catch {
      return "";
    }
  }
  function readComputed(el, cssProp, camelProp) {
    try {
      return readComputedFrom(globalThis.getComputedStyle?.(el), cssProp, camelProp);
    } catch {
      return "";
    }
  }
  function readFontSizePx(el, root = false) {
    const target = root ? (globalThis.document?.documentElement || el) : el;
    const raw = readComputed(target, "font-size", "fontSize");
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 16;
  }
  function refFor(el) {
    if (!elToRef.has(el)) {
      refCounter += 1;
      elToRef.set(el, `d${refCounter}`);
    }
    return elToRef.get(el);
  }
  function computeSelector(el) {
    if (!isElement(el)) return null;
    const doc = globalThis.document;
    const root = typeof el.getRootNode === "function" ? el.getRootNode() : doc;
    const isUnique = (selector) => {
      if (!root?.querySelectorAll) return false;
      try {
        if (typeof el.matches === "function" && !el.matches(selector)) return false;
        const all = root.querySelectorAll(selector);
        return all.length === 1 && all[0] === el;
      } catch {
        return false;
      }
    };
    if (el.id) {
      const sel = `#${escapeCSS(el.id)}`;
      if (isUnique(sel) || !root?.querySelectorAll) return sel.slice(0, MAX_SELECTOR_CHARS);
    }
    for (const attr of ["data-testid", "data-test", "data-qa", "data-cy"]) {
      const val = el.getAttribute?.(attr);
      if (val && val.length < 120) {
        const sel = `[${attr}="${String(val).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`;
        if (isUnique(sel)) return sel.slice(0, MAX_SELECTOR_CHARS);
      }
    }
    const parts = [];
    let cur = el;
    while (isElement(cur) && parts.length < 6) {
      const tag = (cur.tagName || "div").toLowerCase();
      let part = tag;
      if (cur.id) {
        part = `#${escapeCSS(cur.id)}`;
        parts.unshift(part);
        const sel = parts.join(" > ");
        if (isUnique(sel)) return sel.slice(0, MAX_SELECTOR_CHARS);
        break;
      }
      const classes = cur.classList ? Array.from(cur.classList).filter((c) => c && c.length < 64).slice(0, 2) : [];
      if (classes.length) part += classes.map((c) => `.${escapeCSS(c)}`).join("");
      const parent = cur.parentElement;
      if (parent?.children) {
        const same = Array.from(parent.children).filter((ch) => ch.tagName === cur.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      const sel = parts.join(" > ");
      if (isUnique(sel)) return sel.slice(0, MAX_SELECTOR_CHARS);
      if (tag === "body" || tag === "html") break;
      cur = parent;
    }
    return parts.join(" > ").slice(0, MAX_SELECTOR_CHARS) || (el.tagName || "div").toLowerCase();
  }
  function probeSource(el) {
    if (!isElement(el) || typeof el.addEventListener !== "function" || typeof el.dispatchEvent !== "function") {
      return { file: null, line: null, component: null };
    }
    let raw = "";
    const onReply = (event) => {
      if (typeof event?.detail === "string") raw = event.detail;
    };
    const CustomEv = globalThis.CustomEvent;
    try {
      el.addEventListener("floatprompt:react-name", onReply, { once: true });
      if (typeof CustomEv === "function") {
        el.dispatchEvent(new CustomEv("floatprompt:react-probe", { bubbles: true, composed: true }));
      }
    } catch {
    } finally {
      try { el.removeEventListener?.("floatprompt:react-name", onReply); } catch {   }
    }
    if (!raw) {
      try {
        if (typeof CustomEv === "function") {
          el.dispatchEvent(new CustomEv("floatprompt:source-warm", { bubbles: true, composed: true }));
        }
      } catch {   }
      return { file: null, line: null, component: null };
    }
    try {
      const parsed = JSON.parse(raw);
      const src = parsed?.source;
      const file = typeof src?.file === "string" && src.file.trim()
        ? src.file.trim().slice(0, MAX_FILE_CHARS)
        : null;
      const line = Number.isInteger(src?.line) && src.line > 0 && src.line < 1e7 ? src.line : null;
      const component = typeof parsed?.names === "string" && parsed.names.trim()
        ? parsed.names.trim().slice(0, MAX_COMPONENT_CHARS)
        : null;
      if (!file) {
        try {
          if (typeof CustomEv === "function") {
            el.dispatchEvent(new CustomEv("floatprompt:source-warm", { bubbles: true, composed: true }));
          }
        } catch {   }
      }
      return { file, line, component };
    } catch {
      return { file: null, line: null, component: null };
    }
  }
  function safeStaticText(el) {
    if (!isElement(el)) return null;
    const tag = String(el.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) return null;
    if (el.querySelector?.("input[type='password'], input[autocomplete*='password']")) return null;
    const raw = typeof el.textContent === "string" ? el.textContent : "";
    const compact = raw.replace(/\s+/g, " ").trim();
    return compact ? compact.slice(0, MAX_TEXT_CHARS) : null;
  }
  function describePointerSource(el) {
    if (!isConnectedNode(el) || !isLockable(el)) return null;
    const src = probeSource(el);
    const selector = computeSelector(el);
    const tag = (el.tagName || "div").toLowerCase();
    const classes = el.classList
      ? Array.from(el.classList)
          .filter((c) => c && !c.startsWith("floatprompt-") && c.length < 64)
          .slice(0, 8)
          .join(" ")
          .slice(0, MAX_CLASSES_CHARS) || null
      : null;
    return {
      url: globalThis.location?.href ?? null,
      tag,
      selector,
      classes,
      text: safeStaticText(el),
      file: src.file,
      line: src.line,
      component: src.component,
      locked: Boolean(session && session.el === el),
    };
  }
  function clearHoverSourceTimers() {
    if (hoverEmitTimer !== null) {
      clearTimeout(hoverEmitTimer);
      hoverEmitTimer = null;
    }
    if (hoverWarmRetryTimer !== null) {
      clearTimeout(hoverWarmRetryTimer);
      hoverWarmRetryTimer = null;
    }
  }
  function emitPointerSource(el, allowWarmRetry = true) {
    if (typeof pointerSourceCallback !== "function") return null;
    const info = describePointerSource(el);
    if (!info) return null;
    const key = `${info.selector || ""}|${info.file || ""}|${info.line ?? ""}|${info.component || ""}|${info.locked ? "1" : "0"}`;
    if (key !== lastEmittedSourceKey) {
      lastEmittedSourceKey = key;
      try { pointerSourceCallback(info); } catch {   }
    }
    if (allowWarmRetry && !info.file && typeof setTimeout === "function") {
      if (hoverWarmRetryTimer !== null) clearTimeout(hoverWarmRetryTimer);
      hoverWarmRetryTimer = setTimeout(() => {
        hoverWarmRetryTimer = null;
        if (lastHoverEl === el || (session && session.el === el)) {
          emitPointerSource(el, false);
        }
      }, HOVER_WARM_RETRY_MS);
    }
    return info;
  }
  function scheduleHoverSourceEmit(el) {
    if (typeof pointerSourceCallback !== "function" || !isLockable(el)) return;
    clearHoverSourceTimers();
    if (typeof setTimeout !== "function") {
      emitPointerSource(el, false);
      return;
    }
    hoverEmitTimer = setTimeout(() => {
      hoverEmitTimer = null;
      const target = lastPoint ? (elementAtPoint(lastPoint.x, lastPoint.y) || lastHoverEl) : lastHoverEl;
      if (target && isConnectedNode(target) && isLockable(target)) {
        emitPointerSource(target, true);
      }
    }, HOVER_DWELL_MS);
  }
  function elementAtPoint(x, y) {
    const doc = globalThis.document;
    if (!doc || typeof doc.elementFromPoint !== "function") return null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    let el = null;
    try { el = doc.elementFromPoint(x, y); } catch { return null; }
    const visited = new Set();
    while (el && !visited.has(el)) {
      visited.add(el);
      const deep = el.shadowRoot?.elementFromPoint?.(x, y);
      if (!deep || deep === el) break;
      el = deep;
    }
    return isLockable(el) ? el : null;
  }
  function onPointerMove(event) {
    if (!event) return;
    if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      lastPoint = { x: event.clientX, y: event.clientY };
    }
    const target = event.target;
    if (target === lastHoverEl) return;
    if (isLockable(target)) {
      lastHoverEl = target;
      scheduleHoverSourceEmit(target);
    }
  }
  function flushViewportChange() {
    viewportRaf = null;
    if (clearDetachedSession()) return;
    if (!session) return;
    const rect = session.el.getBoundingClientRect?.();
    if (!rect) return;
    const pillVisible = Boolean(pillEl && pillEl.style.display !== "none");
    const pillSize = pillVisible ? measurePill(pillEl) : null;
    positionRing(session.el, rect);
    if (pillVisible) positionPill(session.el, rect, pillSize);
  }
  function onViewportChange() {
    if (!session) return;
    if (!isConnectedNode(session.el)) {
      clearDetachedSession();
      return;
    }
    if (typeof globalThis.requestAnimationFrame === "function") {
      if (viewportRaf !== null) return;
      viewportRaf = globalThis.requestAnimationFrame(flushViewportChange);
    } else {
      flushViewportChange();
    }
  }
  function cancelViewportRaf() {
    if (viewportRaf !== null) {
      try { globalThis.cancelAnimationFrame?.(viewportRaf); } catch {   }
      viewportRaf = null;
    }
  }
  function installTracking(onPointerSource) {
    if (typeof onPointerSource === "function") {
      pointerSourceCallback = onPointerSource;
    }
    if (trackingInstalled) return;
    const doc = globalThis.document;
    if (!doc?.addEventListener) return;
    trackingInstalled = true;
    usedPointerEvents = typeof globalThis.PointerEvent === "function";
    try {
      if (usedPointerEvents) {
        doc.addEventListener("pointermove", onPointerMove, { passive: true, capture: true });
      } else {
        doc.addEventListener("mousemove", onPointerMove, { passive: true, capture: true });
        doc.addEventListener("mouseover", onPointerMove, { passive: true, capture: true });
      }
    } catch {   }
    try {
      globalThis.addEventListener?.("scroll", onViewportChange, { passive: true, capture: true });
      globalThis.addEventListener?.("resize", onViewportChange, { passive: true });
    } catch {   }
  }
  function uninstallTracking() {
    clearHoverSourceTimers();
    pointerSourceCallback = null;
    lastEmittedSourceKey = null;
    if (!trackingInstalled) return;
    trackingInstalled = false;
    cancelViewportRaf();
    const doc = globalThis.document;
    try {
      if (usedPointerEvents) {
        doc?.removeEventListener?.("pointermove", onPointerMove, { capture: true });
      } else {
        doc?.removeEventListener?.("mousemove", onPointerMove, { capture: true });
        doc?.removeEventListener?.("mouseover", onPointerMove, { capture: true });
      }
    } catch {   }
    try {
      globalThis.removeEventListener?.("scroll", onViewportChange, { capture: true });
      globalThis.removeEventListener?.("resize", onViewportChange);
    } catch {   }
  }
  function notePointer(x, y, selector = null) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      lastPoint = { x, y };
      if (trackingInstalled) {
        const el = elementAtPoint(x, y);
        if (el) lastHoverEl = el;
      }
    }
    if (typeof selector === "string" && selector.trim()) {
      lastContentSelector = selector.trim();
    }
  }
  function clearPointer() {
    lastPoint = null;
    lastHoverEl = null;
    lastContentSelector = null;
  }
  function resolveTargetElement(selector) {
    const doc = globalThis.document;
    if (!doc) return { el: null, error: "Document unavailable." };
    if (typeof selector === "string" && selector.trim()) {
      const sel = selector.trim();
      if (sel.length > MAX_SELECTOR_CHARS * 2) return { el: null, error: "Selector is too long." };
      try {
        const found = doc.querySelector?.(sel) || null;
        if (!isElement(found)) return { el: null, error: `No element matched selector "${sel}".` };
        if (isOurs(found)) return { el: null, error: "Cannot lock a FloatPrompt overlay or private element." };
        if (isNonVisual(found)) return { el: null, error: "Cannot lock a root or non-visual element." };
        return { el: found, error: null };
      } catch {
        return { el: null, error: `Invalid selector "${sel}".` };
      }
    }
    if (lastPoint) {
      const under = elementAtPoint(lastPoint.x, lastPoint.y);
      if (under) return { el: under, error: null };
    }
    if (isConnectedNode(lastHoverEl) && isLockable(lastHoverEl)) {
      return { el: lastHoverEl, error: null };
    }
    if (lastContentSelector && doc.querySelector) {
      try {
        const found = doc.querySelector(lastContentSelector);
        if (isLockable(found)) return { el: found, error: null };
      } catch {   }
    }
    if (typeof doc.querySelectorAll === "function") {
      try {
        const hovered = doc.querySelectorAll(":hover");
        for (let i = hovered.length - 1; i >= 0; i--) {
          if (isLockable(hovered[i])) return { el: hovered[i], error: null };
        }
      } catch {   }
    }
    return { el: null, error: "No hovered element found. Point at an element or pass a selector." };
  }
  function overlayHost() {
    const doc = globalThis.document;
    return doc?.documentElement || doc?.body || null;
  }
  function ensureRing() {
    if (ringEl && ringEl.isConnected !== false) return ringEl;
    const doc = globalThis.document;
    const host = overlayHost();
    if (!doc?.createElement || !host?.appendChild && !host?.append) return null;
    const el = doc.createElement("div");
    el.setAttribute?.("data-floatprompt-overlay", "");
    el.setAttribute?.("data-floatprompt-dial", "ring");
    el.setAttribute?.("aria-hidden", "true");
    if (el.style) {
      Object.assign(el.style, {
        all: "initial",
        position: "fixed",
        left: "0px",
        top: "0px",
        width: "0px",
        height: "0px",
        margin: "0",
        padding: "0",
        boxSizing: "border-box",
        border: "1.5px solid rgba(10, 132, 255, 0.92)",
        boxShadow: "0 0 0 3px rgba(10, 132, 255, 0.16)",
        borderRadius: "4px",
        background: "transparent",
        pointerEvents: "none",
        zIndex: "2147483646",
        display: "none",
        transition: "none",
      });
    }
    if (typeof host.append === "function") host.append(el);
    else host.appendChild(el);
    ringEl = el;
    return el;
  }
  function positionRing(target, cachedRect = null) {
    const el = ensureRing();
    if (!el || (!cachedRect && !target?.getBoundingClientRect)) return null;
    const rect = cachedRect || target.getBoundingClientRect();
    if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
      if (el.style) el.style.display = "none";
      return null;
    }
    const radius = (session && session.el === target && session.borderRadius)
      ? session.borderRadius
      : (readComputed(target, "border-radius", "borderRadius") || "0px");
    if (el.style) {
      el.style.display = "block";
      el.style.left = `${Math.round(rect.left)}px`;
      el.style.top = `${Math.round(rect.top)}px`;
      el.style.width = `${Math.max(0, Math.round(rect.width))}px`;
      el.style.height = `${Math.max(0, Math.round(rect.height))}px`;
      el.style.borderRadius = radius;
    }
    return rect;
  }
  function ensurePill() {
    if (pillEl && pillEl.isConnected !== false) return pillEl;
    const doc = globalThis.document;
    const host = overlayHost();
    if (!doc?.createElement || !host?.appendChild && !host?.append) return null;
    const el = doc.createElement("div");
    el.setAttribute?.("data-floatprompt-overlay", "");
    el.setAttribute?.("data-floatprompt-dial", "pill");
    el.setAttribute?.("aria-hidden", "true");
    if (el.style) {
      Object.assign(el.style, {
        all: "initial",
        position: "fixed",
        left: "0px",
        top: "0px",
        margin: "0",
        padding: "4px 8px",
        boxSizing: "border-box",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        borderRadius: "6px",
        background: "rgba(18, 18, 22, 0.92)",
        color: "#ffffff",
        font: '500 11px/1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, monospace',
        letterSpacing: "0.01em",
        whiteSpace: "nowrap",
        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
        pointerEvents: "none",
        zIndex: "2147483647",
        opacity: "0",
        transition: "opacity 160ms ease",
        display: "none",
      });
    }
    if (typeof host.append === "function") host.append(el);
    else host.appendChild(el);
    pillEl = el;
    return el;
  }
  function measurePill(el) {
    if (!el) return { w: 180, h: 24 };
    const measuredW = Number(el.offsetWidth) || Number(el.getBoundingClientRect?.().width) || 0;
    const measuredH = Number(el.offsetHeight) || Number(el.getBoundingClientRect?.().height) || 0;
    return {
      w: measuredW > 0 ? measuredW : 180,
      h: measuredH > 0 ? measuredH : 24,
    };
  }
  function positionPill(target, cachedRect = null, cachedPillSize = null) {
    if (!pillEl || (!cachedRect && !target?.getBoundingClientRect)) return;
    const rect = cachedRect || target.getBoundingClientRect();
    const vw = Number(globalThis.innerWidth) || 1280;
    const vh = Number(globalThis.innerHeight) || 800;
    const gap = 8;
    const size = cachedPillSize || measurePill(pillEl);
    const top = rect.bottom + gap + size.h <= vh ? rect.bottom + gap : Math.max(8, rect.top - gap - size.h);
    const left = clamp(rect.left, 8, Math.max(8, vw - size.w - 8));
    if (pillEl.style) {
      pillEl.style.left = `${Math.round(left)}px`;
      pillEl.style.top = `${Math.round(top)}px`;
    }
  }
  function clearPillTimer() {
    if (pillTimer !== null) {
      clearTimeout(pillTimer);
      pillTimer = null;
    }
  }
  function showPill(target, text, cachedRect = null, cachedPillSize = null) {
    const el = ensurePill();
    if (!el) return;
    clearPillTimer();
    const rect = cachedRect || target?.getBoundingClientRect?.() || null;
    el.textContent = text;
    if (el.style) {
      el.style.display = "block";
      el.style.opacity = "1";
    }
    const pillSize = cachedPillSize || measurePill(el);
    positionPill(target, rect, pillSize);
    pillTimer = setTimeout(() => {
      pillTimer = null;
      if (pillEl?.style) {
        pillEl.style.opacity = "0";
        pillEl.style.display = "none";
      }
    }, PILL_FADE_MS);
    if (typeof pillTimer?.unref === "function") pillTimer.unref();
  }
  function updateOverlaysWithPill(target, text, showRing) {
    const el = ensurePill();
    if (el) {
      clearPillTimer();
      el.textContent = text;
      if (el.style) {
        el.style.display = "block";
        el.style.opacity = "1";
      }
    }
    const rect = target?.getBoundingClientRect?.() || null;
    const pillSize = el ? measurePill(el) : null;
    if (showRing) positionRing(target, rect);
    if (el && rect) {
      positionPill(target, rect, pillSize);
      pillTimer = setTimeout(() => {
        pillTimer = null;
        if (pillEl?.style) {
          pillEl.style.opacity = "0";
          pillEl.style.display = "none";
        }
      }, PILL_FADE_MS);
      if (typeof pillTimer?.unref === "function") pillTimer.unref();
    }
  }
  function removeOverlays() {
    clearPillTimer();
    cancelViewportRaf();
    if (ringEl) {
      try { ringEl.remove?.(); } catch {   }
      ringEl = null;
    }
    if (pillEl) {
      try { pillEl.remove?.(); } catch {   }
      pillEl = null;
    }
  }
  function parsePart(token) {
    if (!token) return { num: 0, unit: "px" };
    const m = NUMERIC_VALUE_RE.exec(String(token).trim());
    if (!m) return { num: 0, unit: "px" };
    return { num: Number(m[1]), unit: (m[2] || "px").toLowerCase() };
  }
  function parseTranslateFromTransform(raw) {
    const empty = {
      x: 0, xUnit: "px", y: 0, yUnit: "px",
      z: null, prefix: "", suffix: "",
      matrix2d: null, matrixLocked: false, rawMatrix: "",
      separate: false,
    };
    if (!raw || raw === "none") return empty;
    const text = String(raw).trim();
    if (/matrix3d\s*\(/i.test(text)) {
      return { ...empty, matrixLocked: true, rawMatrix: text };
    }
    const fnRe = /([a-z0-9]+)\s*\(([^)]*)\)/gi;
    const tokens = [];
    let match;
    while ((match = fnRe.exec(text)) !== null) {
      tokens.push({
        name: match[1].toLowerCase(),
        raw: match[0],
        args: match[2],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    if (tokens.length === 0) return empty;
    const splitAround = (idx) => ({
      prefix: text.slice(0, tokens[idx].start).replace(/\s+/g, " ").trim(),
      suffix: text.slice(tokens[idx].end).replace(/\s+/g, " ").trim(),
    });
    const t3dIdx = tokens.findIndex((t) => t.name === "translate3d");
    if (t3dIdx !== -1) {
      const parts = tokens[t3dIdx].args.split(",").map((s) => s.trim());
      const px = parsePart(parts[0]);
      const py = parsePart(parts[1]);
      const zToken = parts[2] || "0px";
      const zPart = parsePart(zToken);
      const keepZ = zPart.num !== 0 ? zToken : null;
      const { prefix, suffix } = splitAround(t3dIdx);
      return { ...empty, x: px.num, xUnit: px.unit, y: py.num, yUnit: py.unit, z: keepZ, prefix, suffix };
    }
    const t2dIdx = tokens.findIndex((t) => t.name === "translate");
    if (t2dIdx !== -1) {
      const parts = tokens[t2dIdx].args.split(",").map((s) => s.trim());
      const px = parsePart(parts[0]);
      const py = parsePart(parts[1] || "0px");
      const { prefix, suffix } = splitAround(t2dIdx);
      return { ...empty, x: px.num, xUnit: px.unit, y: py.num, yUnit: py.unit, prefix, suffix };
    }
    const txIdx = tokens.findIndex((t) => t.name === "translatex");
    const tyIdx = tokens.findIndex((t) => t.name === "translatey");
    if (txIdx !== -1 || tyIdx !== -1) {
      const px = txIdx !== -1 ? parsePart(tokens[txIdx].args) : { num: 0, unit: "px" };
      const py = tyIdx !== -1 ? parsePart(tokens[tyIdx].args) : { num: 0, unit: "px" };
      if (txIdx !== -1 && tyIdx !== -1 && Math.abs(txIdx - tyIdx) !== 1) {
        const firstIdx = Math.min(txIdx, tyIdx);
        const secondIdx = Math.max(txIdx, tyIdx);
        const firstAxis = txIdx < tyIdx ? "x" : "y";
        return {
          ...empty,
          x: px.num, xUnit: px.unit, y: py.num, yUnit: py.unit,
          prefix: text.slice(0, tokens[firstIdx].start).replace(/\s+/g, " ").trim(),
          mid: text.slice(tokens[firstIdx].end, tokens[secondIdx].start).replace(/\s+/g, " ").trim(),
          suffix: text.slice(tokens[secondIdx].end).replace(/\s+/g, " ").trim(),
          separate: firstAxis,
        };
      }
      if (txIdx !== -1 && tyIdx !== -1) {
        const firstIdx = Math.min(txIdx, tyIdx);
        const secondIdx = Math.max(txIdx, tyIdx);
        return {
          ...empty,
          x: px.num, xUnit: px.unit, y: py.num, yUnit: py.unit,
          prefix: text.slice(0, tokens[firstIdx].start).replace(/\s+/g, " ").trim(),
          suffix: text.slice(tokens[secondIdx].end).replace(/\s+/g, " ").trim(),
        };
      }
      const soloIdx = txIdx !== -1 ? txIdx : tyIdx;
      const { prefix, suffix } = splitAround(soloIdx);
      return { ...empty, x: px.num, xUnit: px.unit, y: py.num, yUnit: py.unit, prefix, suffix };
    }
    const matIdx = tokens.findIndex((t) => t.name === "matrix");
    if (matIdx !== -1) {
      const nums = tokens[matIdx].args.split(",").map((s) => Number.parseFloat(s.trim()));
      if (nums.length === 6 && nums.every((n) => Number.isFinite(n))) {
        const [a, b, c, d, e, f] = nums;
        const { prefix, suffix } = splitAround(matIdx);
        const isIdentity = Math.abs(a - 1) < 1e-6 && Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && Math.abs(d - 1) < 1e-6;
        return {
          ...empty,
          x: roundNum(e), xUnit: "px",
          y: roundNum(f), yUnit: "px",
          prefix, suffix,
          matrix2d: isIdentity ? null : [a, b, c, d],
        };
      }
    }
    return { ...empty, prefix: text };
  }
  function composeTransform(translateState) {
    if (translateState.matrixLocked) return translateState.rawMatrix;
    const xStr = `${formatNumber(translateState.x)}${translateState.xUnit}`;
    const yStr = `${formatNumber(translateState.y)}${translateState.yUnit}`;
    if (translateState.matrix2d) {
      const [a, b, c, d] = translateState.matrix2d;
      const fn = `matrix(${a}, ${b}, ${c}, ${d}, ${formatNumber(translateState.x)}, ${formatNumber(translateState.y)})`;
      return [translateState.prefix, fn, translateState.suffix].filter(Boolean).join(" ");
    }
    if (translateState.separate) {
      const first = translateState.separate === "x" ? `translateX(${xStr})` : `translateY(${yStr})`;
      const second = translateState.separate === "x" ? `translateY(${yStr})` : `translateX(${xStr})`;
      return [translateState.prefix, first, translateState.mid, second, translateState.suffix].filter(Boolean).join(" ");
    }
    const fn = translateState.z ? `translate3d(${xStr}, ${yStr}, ${translateState.z})` : `translate(${xStr}, ${yStr})`;
    return [translateState.prefix, fn, translateState.suffix].filter(Boolean).join(" ");
  }
  function checkSafeString(raw) {
    if (typeof raw !== "string") return { ok: false, error: "Invalid value type." };
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: "Empty CSS value." };
    if (trimmed.length > MAX_VALUE_CHARS) return { ok: false, error: "CSS value exceeds maximum length." };
    if (DANGEROUS_CSS_RE.test(trimmed)) return { ok: false, error: "Unsafe CSS value rejected." };
    return { ok: true, value: trimmed };
  }
  function parseNumericInput(raw, spec) {
    if (typeof raw === "number") {
      if (!Number.isFinite(raw)) return { ok: false, error: "Numeric value must be finite." };
      return { ok: true, num: raw, unit: null };
    }
    if (typeof raw === "string") {
      const safe = checkSafeString(raw);
      if (!safe.ok) return safe;
      const m = NUMERIC_VALUE_RE.exec(safe.value);
      if (!m) return { ok: false, error: `Invalid numeric value "${safe.value}".` };
      const num = Number(m[1]);
      if (!Number.isFinite(num)) return { ok: false, error: "Numeric value must be finite." };
      const unit = (m[2] || "").toLowerCase() || null;
      if (unit !== null && !spec.units.includes(unit)) {
        return { ok: false, error: `Unit "${unit}" is not allowed.` };
      }
      return { ok: true, num, unit };
    }
    return { ok: false, error: "Expected a numeric value or string." };
  }
  function convertUnit(el, prop, spec, value, fromUnit, toUnit) {
    if (fromUnit === toUnit) return { ok: true, value };
    if (fromUnit === "px" && toUnit === "rem") return { ok: true, value: value / readFontSizePx(el, true) };
    if (fromUnit === "px" && toUnit === "em") return { ok: true, value: value / readFontSizePx(el, false) };
    if (fromUnit === "rem" && toUnit === "px") return { ok: true, value: value * readFontSizePx(el, true) };
    if (fromUnit === "em" && toUnit === "px") return { ok: true, value: value * readFontSizePx(el, false) };
    if (fromUnit === "rem" && toUnit === "em") {
      return { ok: true, value: (value * readFontSizePx(el, true)) / readFontSizePx(el, false) };
    }
    if (fromUnit === "em" && toUnit === "rem") {
      return { ok: true, value: (value * readFontSizePx(el, false)) / readFontSizePx(el, true) };
    }
    if (prop === "lineHeight") {
      const fs = readFontSizePx(el, false);
      if (fromUnit === "px" && toUnit === "") return { ok: true, value: roundNum(value / fs) };
      if (fromUnit === "" && toUnit === "px") return { ok: true, value: roundNum(value * fs) };
      if (fromUnit === "em" && toUnit === "") return { ok: true, value };
      if (fromUnit === "" && toUnit === "em") return { ok: true, value };
    }
    if (fromUnit === "%" || toUnit === "%") {
      let basisPx = 0;
      if (spec.kind === "translate") {
        const rect = el.getBoundingClientRect?.();
        basisPx = spec.axis === "x" ? Number(rect?.width) : Number(rect?.height);
      } else {
        const parentRect = el.parentElement?.getBoundingClientRect?.();
        basisPx = Number(parentRect?.width);
      }
      if (Number.isFinite(basisPx) && basisPx > 0) {
        if (fromUnit === "%") {
          const px = (value / 100) * basisPx;
          return convertUnit(el, prop, spec, px, "px", toUnit);
        }
        const pxRes = convertUnit(el, prop, spec, value, fromUnit, "px");
        if (!pxRes.ok) return pxRes;
        return { ok: true, value: (pxRes.value / basisPx) * 100 };
      }
    }
    return {
      ok: false,
      error: `Cannot convert between "${fromUnit || "unitless"}" and "${toUnit || "unitless"}" for "${prop}".`,
    };
  }
  function getTranslateState(el) {
    if (session && el === session.el) return session.translate;
    if (session?.extraTranslates?.has(el)) return session.extraTranslates.get(el);
    const inlineTransform = getInlineStyle(el, "transform", "transform").value;
    const baseTransform = inlineTransform || readComputed(el, "transform", "transform");
    const parsed = parseTranslateFromTransform(baseTransform);
    if (session?.extraTranslates) session.extraTranslates.set(el, parsed);
    return parsed;
  }
  function readBaseNumeric(el, prop, spec, targetUnit) {
    if (spec.kind === "translate") {
      const t = getTranslateState(el);
      const cur = spec.axis === "x" ? t.x : t.y;
      const curUnit = spec.axis === "x" ? t.xUnit : t.yUnit;
      return convertUnit(el, prop, spec, cur, curUnit, targetUnit);
    }
    const cssProp = spec.kind === "multiLength" ? spec.targets[0].cssProp : spec.cssProp;
    const camelProp = spec.kind === "multiLength" ? spec.targets[0].camelProp : spec.camelProp;
    const inlineVal = getInlineStyle(el, cssProp, camelProp).value.trim();
    const raw = inlineVal || readComputed(el, cssProp, camelProp);
    if (prop === "fontWeight") {
      const low = raw.toLowerCase();
      if (low === "normal") return { ok: true, value: 400 };
      if (low === "bold") return { ok: true, value: 700 };
      const parsed = Number.parseFloat(raw);
      return { ok: true, value: Number.isFinite(parsed) ? parsed : 400 };
    }
    if (prop === "opacity") {
      const parsed = Number.parseFloat(raw);
      return { ok: true, value: Number.isFinite(parsed) ? parsed : 1 };
    }
    if (prop === "lineHeight") {
      if (!raw || raw.toLowerCase() === "normal") {
        return {
          ok: true,
          value: targetUnit === "px" ? roundNum(readFontSizePx(el, false) * 1.2) : 1.2,
        };
      }
      const m = NUMERIC_VALUE_RE.exec(raw);
      if (m) {
        const val = Number(m[1]);
        const u = (m[2] || "").toLowerCase();
        return convertUnit(el, prop, spec, val, u, targetUnit);
      }
      const parsed = Number.parseFloat(raw);
      return { ok: true, value: Number.isFinite(parsed) ? parsed : 1.2 };
    }
    if (prop === "letterSpacing" && (!raw || raw.toLowerCase() === "normal")) return { ok: true, value: 0 };
    if (prop === "gap" && (!raw || raw.toLowerCase() === "normal")) return { ok: true, value: 0 };
    if (prop === "width" && (!raw || raw.toLowerCase() === "auto")) {
      const rectW = el.getBoundingClientRect?.()?.width;
      const px = Number.isFinite(rectW) && rectW > 0 ? roundNum(rectW) : 0;
      return convertUnit(el, prop, spec, px, "px", targetUnit);
    }
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|rem|em|%)?/i.exec(raw);
    if (!m) return { ok: true, value: 0 };
    const val = Number(m[1]);
    const u = (m[2] || "px").toLowerCase();
    if (!Number.isFinite(val)) return { ok: true, value: 0 };
    return convertUnit(el, prop, spec, val, u, targetUnit);
  }
  function resolveValue(el, prop, spec, cmd) {
    const hasValue = cmd.value !== undefined && cmd.value !== null;
    const hasDelta = cmd.delta !== undefined && cmd.delta !== null;
    const elTranslate = spec.kind === "translate" ? getTranslateState(el) : null;
    if (elTranslate?.matrixLocked) {
      return { ok: false, error: "Cannot nudge element with a matrix3d() transform." };
    }
    if (spec.kind === "enum") {
      if (!hasValue) return { ok: false, error: `Property "${prop}" requires an enum value.` };
      const safe = checkSafeString(String(cmd.value));
      if (!safe.ok) return safe;
      const lower = safe.value.toLowerCase();
      if (!spec.values.includes(lower)) {
        return { ok: false, error: `Value "${safe.value}" is not allowed for "${prop}".` };
      }
      return { ok: true, formatted: lower };
    }
    let unitOverride = null;
    if (cmd.unit !== undefined && cmd.unit !== null && cmd.unit !== "") {
      if (typeof cmd.unit !== "string") return { ok: false, error: "Invalid unit." };
      const u = cmd.unit.trim().toLowerCase();
      if (DANGEROUS_CSS_RE.test(u) || !spec.units.includes(u)) {
        return { ok: false, error: `Unit "${cmd.unit}" is not allowed for "${prop}".` };
      }
      unitOverride = u;
    } else if (cmd.unit === "" && spec.units.includes("")) {
      unitOverride = "";
    }
    if (hasValue) {
      const parsed = parseNumericInput(cmd.value, spec);
      if (!parsed.ok) return parsed;
      const unit = parsed.unit !== null ? parsed.unit : (unitOverride !== null ? unitOverride : spec.defaultUnit);
      if (!spec.units.includes(unit)) return { ok: false, error: `Unit "${unit}" is not allowed for "${prop}".` };
      if (elTranslate?.matrix2d && unit === "%") {
        return { ok: false, error: `Cannot apply "%" unit to a matrix() transform for "${prop}".` };
      }
      const [min, max] = spec.bounds[unit];
      const clamped = clamp(spec.integer ? Math.round(parsed.num) : roundNum(parsed.num), min, max);
      return { ok: true, num: clamped, unit, formatted: `${formatNumber(clamped, spec.integer)}${unit}` };
    }
    if (hasDelta) {
      const parsed = parseNumericInput(cmd.delta, spec);
      if (!parsed.ok) return parsed;
      const unit = unitOverride !== null ? unitOverride : (parsed.unit !== null ? parsed.unit : spec.defaultUnit);
      if (!spec.units.includes(unit)) return { ok: false, error: `Unit "${unit}" is not allowed for "${prop}".` };
      if (elTranslate?.matrix2d && unit === "%") {
        return { ok: false, error: `Cannot apply "%" delta to a matrix() transform for "${prop}".` };
      }
      const baseRes = readBaseNumeric(el, prop, spec, unit);
      if (!baseRes.ok) return baseRes;
      const [min, max] = spec.bounds[unit];
      const rawNext = baseRes.value + parsed.num;
      const clamped = clamp(spec.integer ? Math.round(rawNext) : roundNum(rawNext), min, max);
      return { ok: true, num: clamped, unit, formatted: `${formatNumber(clamped, spec.integer)}${unit}` };
    }
    return { ok: false, error: `Missing value or delta for "${prop}".` };
  }
  function ensureOriginalCSSFor(el, cssProp, camelProp) {
    if (!session || !el) return;
    if (el === session.el) {
      if (!session.originalCSS.has(cssProp)) {
        session.originalCSS.set(cssProp, {
          cssProp,
          camelProp,
          ...getInlineStyle(el, cssProp, camelProp),
        });
      }
      return;
    }
    let map = session.extraOriginalCSS.get(el);
    if (!map) {
      map = new Map();
      session.extraOriginalCSS.set(el, map);
    }
    if (!map.has(cssProp)) {
      map.set(cssProp, {
        cssProp,
        camelProp,
        ...getInlineStyle(el, cssProp, camelProp),
      });
    }
  }
  function ensureOriginalCSS(cssProp, camelProp) {
    ensureOriginalCSSFor(session.el, cssProp, camelProp);
  }
  function snapshotCSSFor(el, targets) {
    return targets.map(({ cssProp, camelProp }) => ({
      cssProp,
      camelProp,
      ...getInlineStyle(el, cssProp, camelProp),
    }));
  }
  function snapshotCSS(targets) {
    return snapshotCSSFor(session.el, targets);
  }
  function hasOriginalInlineEdits() {
    return Boolean(session && (session.originalCSS.size > 0 || session.extraOriginalCSS.size > 0));
  }
  function readBeforeForDiff(prop, spec) {
    if (session.beforeLogical.has(prop)) return session.beforeLogical.get(prop);
    if (spec.kind === "translate") {
      const orig = session.originalTranslate;
      const val = spec.axis === "x" ? orig.x : orig.y;
      const unit = spec.axis === "x" ? orig.xUnit : orig.yUnit;
      return `${formatNumber(val)}${unit}`;
    }
    const target = spec.kind === "multiLength" ? spec.targets[0] : spec;
    const origInline = session.originalCSS.get(target.cssProp)?.value?.trim();
    if (origInline) return origInline;
    return session.initialComputed.get(prop) || "";
  }
  function getPanelBridge() {
    const b = globalThis.__floatpromptPanelBridge;
    return b && typeof b.pick === "function" && typeof b.nudge === "function" ? b : null;
  }
  function computeChanges() {
    if (!session) return [];
    const changes = [];
    const seen = new Set();
    if (session.panelDriven) {
      try {
        const panelChanges = getPanelBridge()?.diff?.()?.changes;
        if (Array.isArray(panelChanges)) {
          for (const ch of panelChanges) {
            if (!ch || typeof ch.prop !== "string" || !PROPERTY_SPECS[ch.prop]) continue;
            if (typeof ch.after !== "string" || !ch.after) continue;
            seen.add(ch.prop);
            changes.push({
              prop: ch.prop,
              cssProp: typeof ch.cssProp === "string" && ch.cssProp ? ch.cssProp : PROPERTY_SPECS[ch.prop].cssProp,
              before: typeof ch.before === "string" ? ch.before : "",
              after: ch.after,
            });
          }
        }
      } catch {   }
    }
    for (const [prop, after] of session.afterLogical.entries()) {
      if (seen.has(prop)) continue;
      const spec = PROPERTY_SPECS[prop];
      if (!spec) continue;
      const before = readBeforeForDiff(prop, spec);
      if (before !== after) {
        changes.push({ prop, cssProp: spec.cssProp, before, after });
      }
    }
    return changes;
  }
  function readComputedForProp(el, prop) {
    if (!isElement(el) || !prop) return null;
    const spec = PROPERTY_SPECS[prop];
    if (!spec) return null;
    let cs = null;
    try { cs = globalThis.getComputedStyle?.(el) || null; } catch { cs = null; }
    if (!cs) return null;
    if (spec.kind === "translate") {
      return readComputedFrom(cs, "transform", "transform") || null;
    }
    if (spec.kind === "multiLength") {
      return readComputedFrom(cs, spec.targets[0].cssProp, spec.targets[0].camelProp) || null;
    }
    return readComputedFrom(cs, spec.cssProp, spec.camelProp) || null;
  }
  function buildState(requestId, ok, error = null) {
    const changes = computeChanges();
    const computedValue = session && session.lastProp ? readComputedForProp(session.el, session.lastProp) : null;
    return {
      requestId: requestId ?? null,
      ok: Boolean(ok),
      locked: Boolean(session),
      panelDriven: session ? Boolean(session.panelDriven) : false,
      ref: session ? session.ref : null,
      selector: session ? session.selector : null,
      tag: session ? session.tag : null,
      file: session ? session.file : null,
      line: session ? session.line : null,
      url: currentURL(),
      lastProp: session ? session.lastProp : null,
      lastValue: session ? session.lastValue : null,
      computedValue,
      undoDepth: session ? session.undoStack.length : 0,
      changesCount: changes.length,
      error: error ? String(error) : null,
    };
  }
  function buildDiff(requestId, ok, error = null) {
    return {
      requestId: requestId ?? null,
      ok: Boolean(ok),
      ref: session ? session.ref : null,
      selector: session ? session.selector : null,
      tag: session ? session.tag : null,
      file: session ? session.file : null,
      line: session ? session.line : null,
      url: currentURL(),
      changes: session ? computeChanges() : [],
      error: error ? String(error) : null,
    };
  }
  function restoreOriginalStyles() {
    if (!session) return;
    if (session.el && isConnectedNode(session.el)) {
      for (const entry of session.originalCSS.values()) {
        setInlineStyle(session.el, entry.cssProp, entry.camelProp, entry.value, entry.priority);
      }
    }
    if (session.extraOriginalCSS) {
      for (const [el, map] of session.extraOriginalCSS.entries()) {
        if (!isConnectedNode(el)) continue;
        for (const entry of map.values()) {
          setInlineStyle(el, entry.cssProp, entry.camelProp, entry.value, entry.priority);
        }
      }
    }
  }
  function lockElement(el, opts = {}) {
    clearDetachedSession();
    const openPanel = opts.openPanel !== false;
    const panelBridge = getPanelBridge();
    if (session && session.el === el) {
      if (session.panelDriven && panelBridge) {
        try { panelBridge.pick(el, { openPanel }); } catch {   }
      } else {
        positionRing(el);
      }
      return session;
    }
    if (session) {
      if (hasOriginalInlineEdits()) restoreOriginalStyles();
      removeOverlays();
    }
    let panelPick = null;
    if (panelBridge) {
      try {
        const res = panelBridge.pick(el, { openPanel });
        if (res && res.ok) panelPick = res;
      } catch {   }
    }
    const source = probeSource(el);
    let cs = null;
    try { cs = globalThis.getComputedStyle?.(el) || null; } catch { cs = null; }
    const initialComputed = new Map();
    for (const [prop, spec] of Object.entries(PROPERTY_SPECS)) {
      if (spec.kind === "translate") {
        initialComputed.set(prop, readComputedFrom(cs, "transform", "transform"));
      } else if (spec.kind === "multiLength") {
        initialComputed.set(prop, readComputedFrom(cs, spec.targets[0].cssProp, spec.targets[0].camelProp));
      } else {
        initialComputed.set(prop, readComputedFrom(cs, spec.cssProp, spec.camelProp));
      }
    }
    const inlineTransform = getInlineStyle(el, "transform", "transform").value;
    const baseTransform = inlineTransform || readComputedFrom(cs, "transform", "transform");
    const parsedTranslate = parseTranslateFromTransform(baseTransform);
    const borderRadius = readComputedFrom(cs, "border-radius", "borderRadius") || "0px";
    session = {
      el,
      panelDriven: Boolean(panelPick),
      ref: refFor(el),
      selector: (panelPick && typeof panelPick.selector === "string" && panelPick.selector) ? panelPick.selector : computeSelector(el),
      tag: (el.tagName || "div").toLowerCase(),
      file: (panelPick && typeof panelPick.file === "string" && panelPick.file) ? panelPick.file : source.file,
      line: (panelPick && Number.isInteger(panelPick.line)) ? panelPick.line : source.line,
      borderRadius,
      originalCSS: new Map(),
      extraOriginalCSS: new Map(),
      extraTranslates: new Map(),
      initialComputed,
      originalTranslate: { ...parsedTranslate },
      translate: { ...parsedTranslate },
      beforeLogical: new Map(),
      afterLogical: new Map(),
      undoStack: [],
      lastProp: null,
      lastValue: null,
    };
    if (!session.panelDriven) {
      positionRing(el);
    }
    emitPointerSource(el, true);
    return session;
  }
  function lock(cmd = {}) {
    installTracking();
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    const { el, error } = resolveTargetElement(cmd.selector);
    if (!el) return buildState(requestId, false, error);
    lockElement(el);
    return buildState(requestId, true, null);
  }
  function splitTopLevelSelectors(raw) {
    const parts = [];
    let start = 0;
    let paren = 0;
    let bracket = 0;
    let quote = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (quote) {
        if (ch === "\\" && i + 1 < raw.length) { i += 1; continue; }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === "'" || ch === '"') { quote = ch; continue; }
      if (ch === "(") paren += 1;
      else if (ch === ")" && paren > 0) paren -= 1;
      else if (ch === "[") bracket += 1;
      else if (ch === "]" && bracket > 0) bracket -= 1;
      else if (ch === "," && paren === 0 && bracket === 0) {
        const piece = raw.slice(start, i).trim();
        if (piece) parts.push(piece);
        start = i + 1;
      }
    }
    const tail = raw.slice(start).trim();
    if (tail) parts.push(tail);
    return parts;
  }
  function resolveMultiTargets(cmd) {
    const doc = globalThis.document;
    if (!doc?.querySelectorAll) return [];
    const rawList = [];
    const hasSelectorsArray = Array.isArray(cmd.selectors) && cmd.selectors.length > 0;
    if (hasSelectorsArray) {
      for (const s of cmd.selectors) {
        if (typeof s === "string" && s.trim()) rawList.push(s.trim());
      }
    }
    if (typeof cmd.selector === "string" && cmd.selector.includes(",")) {
      const parts = splitTopLevelSelectors(cmd.selector);
      if (parts.length > 1) {
        for (const part of parts) rawList.push(part);
      }
    }
    if (rawList.length === 0) return [];
    if (!hasSelectorsArray && rawList.length <= 1) return [];
    const seen = new Set();
    const out = [];
    for (const sel of rawList.slice(0, 12)) {
      if (sel.length > MAX_SELECTOR_CHARS * 2) continue;
      try {
        for (const el of doc.querySelectorAll(sel)) {
          if (isLockable(el) && !seen.has(el)) {
            seen.add(el);
            out.push({ el, selector: sel });
          }
        }
      } catch {   }
    }
    return out;
  }
  function buildPanelNudgeSpec(prop, spec, resolved, cmd) {
    const hasExplicitValue = cmd.value !== undefined && cmd.value !== null && cmd.value !== "";
    const hasDelta = !hasExplicitValue && cmd.delta !== undefined && cmd.delta !== null && cmd.delta !== "";
    const panelSpec = { property: prop, unit: resolved.unit };
    if (hasExplicitValue) {
      panelSpec.value = spec.kind === "enum" ? resolved.formatted : resolved.num;
    } else if (hasDelta) {
      const parsedDelta = parseNumericInput(cmd.delta, spec);
      if (parsedDelta.ok) panelSpec.delta = parsedDelta.num;
    }
    return panelSpec;
  }
  function applyStandaloneBatchNudge(multiTargets, prop, spec, cmd, requestId) {
    if (!session || !multiTargets.some((t) => t.el === session.el)) {
      lockElement(multiTargets[0].el, { openPanel: false });
    }
    const targets = spec.kind === "multiLength"
      ? spec.targets
      : [{ cssProp: spec.cssProp, camelProp: spec.camelProp }];
    const prevBorderRadius = session.borderRadius;
    const prevAfter = session.afterLogical.has(prop) ? { had: true, value: session.afterLogical.get(prop) } : { had: false };
    const prevLastProp = session.lastProp;
    const prevLastValue = session.lastValue;
    const batchItems = [];
    let primaryFormatted = null;
    let lastFormatted = null;
    for (const item of multiTargets) {
      const el = item.el;
      const resolved = resolveValue(el, prop, spec, cmd);
      if (!resolved.ok) continue;
      for (const t of targets) {
        ensureOriginalCSSFor(el, t.cssProp, t.camelProp);
      }
      const prevCSS = snapshotCSSFor(el, targets);
      const prevTranslate = spec.kind === "translate" ? { ...getTranslateState(el) } : null;
      if (el === session.el && !session.beforeLogical.has(prop)) {
        session.beforeLogical.set(prop, readBeforeForDiff(prop, spec));
      }
      if (spec.kind === "translate") {
        const curT = getTranslateState(el);
        if (spec.axis === "x") {
          curT.x = resolved.num;
          curT.xUnit = resolved.unit;
        } else {
          curT.y = resolved.num;
          curT.yUnit = resolved.unit;
        }
        setInlineStyle(el, "transform", "transform", composeTransform(curT));
      } else {
        for (const t of targets) {
          setInlineStyle(el, t.cssProp, t.camelProp, resolved.formatted);
        }
      }
      if (el === session.el) {
        if (prop === "borderRadius") session.borderRadius = resolved.formatted;
        primaryFormatted = resolved.formatted;
      }
      lastFormatted = resolved.formatted;
      batchItems.push({ el, cssSnapshots: prevCSS, prevTranslate });
    }
    if (batchItems.length === 0) {
      return buildState(requestId, false, "Could not apply adjustment to any matched elements.");
    }
    const displayFormatted = primaryFormatted ?? lastFormatted;
    session.afterLogical.set(prop, displayFormatted);
    session.lastProp = prop;
    session.lastValue = displayFormatted;
    session.undoStack.push({
      kind: "batch",
      prop,
      items: batchItems,
      prevBorderRadius,
      prevAfter,
      prevLastProp,
      prevLastValue,
    });
    if (session.undoStack.length > MAX_UNDO) {
      session.undoStack.shift();
    }
    updateOverlaysWithPill(session.el, `${prop}: ${displayFormatted}`, !session.panelDriven);
    return {
      ...buildState(requestId, true, null),
      selector: multiTargets.map((t) => t.selector).join(", "),
      appliedCount: batchItems.length,
    };
  }
  function applyNudgeToElement(el, prop, spec, cmd, requestId) {
    if (!session || session.el !== el) {
      lockElement(el, { openPanel: false });
    }
    const resolved = resolveValue(session.el, prop, spec, cmd);
    if (!resolved.ok) {
      return buildState(requestId, false, resolved.error);
    }
    if (session.panelDriven) {
      const panelBridge = getPanelBridge();
      if (panelBridge) {
        try {
          if (typeof panelBridge.currentElement === "function" && panelBridge.currentElement() !== session.el) {
            panelBridge.pick(session.el, { openPanel: false });
          }
          const panelRes = panelBridge.nudge(buildPanelNudgeSpec(prop, spec, resolved, cmd));
          if (panelRes && panelRes.handled) {
            if (!panelRes.ok) {
              return buildState(requestId, false, panelRes.error || "Panel could not apply value.");
            }
            const prevLastProp = session.lastProp;
            const prevLastValue = session.lastValue;
            session.lastProp = prop;
            session.lastValue = typeof panelRes.value === "string" && panelRes.value ? panelRes.value : resolved.formatted;
            session.undoStack.push({
              kind: "panel",
              prop,
              prevLastProp,
              prevLastValue,
            });
            if (session.undoStack.length > MAX_UNDO) {
              session.undoStack.shift();
            }
            return buildState(requestId, true, null);
          }
        } catch {   }
      }
    }
    const targets = spec.kind === "multiLength"
      ? spec.targets
      : [{ cssProp: spec.cssProp, camelProp: spec.camelProp }];
    for (const t of targets) {
      ensureOriginalCSS(t.cssProp, t.camelProp);
    }
    const prevCSS = snapshotCSS(targets);
    const prevTranslate = { ...session.translate };
    const prevBorderRadius = session.borderRadius;
    const prevAfter = session.afterLogical.has(prop) ? { had: true, value: session.afterLogical.get(prop) } : { had: false };
    const prevLastProp = session.lastProp;
    const prevLastValue = session.lastValue;
    if (!session.beforeLogical.has(prop)) {
      session.beforeLogical.set(prop, readBeforeForDiff(prop, spec));
    }
    if (spec.kind === "translate") {
      if (spec.axis === "x") {
        session.translate.x = resolved.num;
        session.translate.xUnit = resolved.unit;
      } else {
        session.translate.y = resolved.num;
        session.translate.yUnit = resolved.unit;
      }
      setInlineStyle(session.el, "transform", "transform", composeTransform(session.translate));
    } else {
      for (const t of targets) {
        setInlineStyle(session.el, t.cssProp, t.camelProp, resolved.formatted);
      }
    }
    if (prop === "borderRadius") {
      session.borderRadius = resolved.formatted;
    }
    session.afterLogical.set(prop, resolved.formatted);
    session.lastProp = prop;
    session.lastValue = resolved.formatted;
    session.undoStack.push({
      kind: "inline",
      prop,
      cssSnapshots: prevCSS,
      prevTranslate,
      prevBorderRadius,
      prevAfter,
      prevLastProp,
      prevLastValue,
    });
    if (session.undoStack.length > MAX_UNDO) {
      session.undoStack.shift();
    }
    updateOverlaysWithPill(session.el, `${prop}: ${resolved.formatted}`, !session.panelDriven);
    return buildState(requestId, true, null);
  }
  function nudge(cmd = {}) {
    installTracking();
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    const prop = typeof cmd.property === "string" ? cmd.property.trim() : "";
    if (!Object.prototype.hasOwnProperty.call(PROPERTY_SPECS, prop)) {
      return buildState(requestId, false, `Property "${prop}" is not allowed.`);
    }
    const spec = PROPERTY_SPECS[prop];
    const multiTargets = resolveMultiTargets(cmd);
    if (multiTargets.length >= 2) {
      const panelBridge = getPanelBridge();
      if (panelBridge) {
        if (!session || !session.panelDriven) {
          lockElement(multiTargets[0].el, { openPanel: false });
        }
        const targets = spec.kind === "multiLength"
          ? spec.targets
          : [{ cssProp: spec.cssProp, camelProp: spec.camelProp }];
        const prevBorderRadius = session.borderRadius;
        const prevAfter = session.afterLogical.has(prop) ? { had: true, value: session.afterLogical.get(prop) } : { had: false };
        const prevLastProp = session.lastProp;
        const prevLastValue = session.lastValue;
        let panelApplied = 0;
        const inlineBatchItems = [];
        let primaryFormatted = null;
        let lastFormatted = null;
        for (const item of multiTargets) {
          const el = item.el;
          const resolved = resolveValue(el, prop, spec, cmd);
          if (!resolved.ok) continue;
          let handledByPanel = false;
          if (session.panelDriven) {
            try {
              const alreadyPicked = typeof panelBridge.currentElement === "function" && panelBridge.currentElement() === el;
              const pickRes = alreadyPicked ? { ok: true } : panelBridge.pick(el, { openPanel: false });
              if (pickRes && pickRes.ok) {
                const panelRes = panelBridge.nudge(buildPanelNudgeSpec(prop, spec, resolved, cmd));
                if (panelRes && panelRes.handled) {
                  handledByPanel = true;
                  if (panelRes.ok) {
                    panelApplied += 1;
                    lastFormatted = typeof panelRes.value === "string" && panelRes.value ? panelRes.value : resolved.formatted;
                    if (el === session.el) primaryFormatted = lastFormatted;
                  }
                }
              }
            } catch {   }
          }
          if (!handledByPanel) {
            for (const t of targets) {
              ensureOriginalCSSFor(el, t.cssProp, t.camelProp);
            }
            const prevCSS = snapshotCSSFor(el, targets);
            const prevTranslate = spec.kind === "translate" ? { ...getTranslateState(el) } : null;
            if (el === session.el && !session.beforeLogical.has(prop)) {
              session.beforeLogical.set(prop, readBeforeForDiff(prop, spec));
            }
            if (spec.kind === "translate") {
              const curT = getTranslateState(el);
              if (spec.axis === "x") {
                curT.x = resolved.num;
                curT.xUnit = resolved.unit;
              } else {
                curT.y = resolved.num;
                curT.yUnit = resolved.unit;
              }
              setInlineStyle(el, "transform", "transform", composeTransform(curT));
            } else {
              for (const t of targets) {
                setInlineStyle(el, t.cssProp, t.camelProp, resolved.formatted);
              }
            }
            if (el === session.el) {
              if (prop === "borderRadius") session.borderRadius = resolved.formatted;
              primaryFormatted = resolved.formatted;
            }
            lastFormatted = resolved.formatted;
            inlineBatchItems.push({ el, cssSnapshots: prevCSS, prevTranslate });
          }
        }
        const totalApplied = panelApplied + inlineBatchItems.length;
        if (totalApplied === 0) {
          return buildState(requestId, false, "Could not apply adjustment to any matched elements.");
        }
        const displayFormatted = primaryFormatted ?? lastFormatted;
        if (inlineBatchItems.length > 0) {
          session.afterLogical.set(prop, displayFormatted);
        }
        session.lastProp = prop;
        session.lastValue = displayFormatted;
        if (panelApplied > 0 && inlineBatchItems.length > 0) {
          session.undoStack.push({
            kind: "mixed-batch",
            count: panelApplied,
            prop,
            items: inlineBatchItems,
            prevBorderRadius,
            prevAfter,
            prevLastProp,
            prevLastValue,
          });
        } else if (panelApplied > 0) {
          session.undoStack.push({
            kind: "panel-batch",
            count: panelApplied,
            prop,
            prevLastProp,
            prevLastValue,
          });
        } else {
          session.undoStack.push({
            kind: "batch",
            prop,
            items: inlineBatchItems,
            prevBorderRadius,
            prevAfter,
            prevLastProp,
            prevLastValue,
          });
        }
        if (session.undoStack.length > MAX_UNDO) session.undoStack.shift();
        if (inlineBatchItems.length > 0) {
          updateOverlaysWithPill(session.el, `${prop}: ${displayFormatted}`, !session.panelDriven);
        }
        return {
          ...buildState(requestId, true, null),
          selector: multiTargets.map((t) => t.selector).join(", "),
          appliedCount: totalApplied,
        };
      }
      return applyStandaloneBatchNudge(multiTargets, prop, spec, cmd, requestId);
    }
    if (multiTargets.length === 1) {
      return applyNudgeToElement(multiTargets[0].el, prop, spec, cmd, requestId);
    }
    const explicitSelector = typeof cmd.selector === "string" && cmd.selector.trim() ? cmd.selector.trim() : null;
    if (!session || explicitSelector) {
      const { el, error } = resolveTargetElement(explicitSelector);
      if (!el) return buildState(requestId, false, error);
      return applyNudgeToElement(el, prop, spec, cmd, requestId);
    }
    return applyNudgeToElement(session.el, prop, spec, cmd, requestId);
  }
  function undo(cmd = {}) {
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    if (!session) return buildState(requestId, false, "No element is locked.");
    if (session.undoStack.length === 0) return buildState(requestId, false, "Nothing to undo.");
    const entry = session.undoStack.pop();
    if (entry.kind === "panel") {
      try { getPanelBridge()?.undo?.(); } catch {   }
      session.lastProp = entry.prevLastProp;
      session.lastValue = entry.prevLastValue;
      return buildState(requestId, true, null);
    }
    if (entry.kind === "panel-batch") {
      const bridge = getPanelBridge();
      const count = Number.isInteger(entry.count) && entry.count > 0 ? entry.count : 1;
      for (let i = 0; i < count; i++) {
        try { bridge?.undo?.(); } catch {   }
      }
      session.lastProp = entry.prevLastProp;
      session.lastValue = entry.prevLastValue;
      return buildState(requestId, true, null);
    }
    if (entry.kind === "batch" || entry.kind === "mixed-batch") {
      if (entry.kind === "mixed-batch") {
        const bridge = getPanelBridge();
        const count = Number.isInteger(entry.count) && entry.count > 0 ? entry.count : 1;
        for (let i = 0; i < count; i++) {
          try { bridge?.undo?.(); } catch {   }
        }
      }
      for (const item of entry.items) {
        if (isConnectedNode(item.el)) {
          for (const snap of item.cssSnapshots) {
            setInlineStyle(item.el, snap.cssProp, snap.camelProp, snap.value, snap.priority);
          }
        }
        if (item.prevTranslate) {
          if (item.el === session.el) session.translate = { ...item.prevTranslate };
          else session.extraTranslates.set(item.el, { ...item.prevTranslate });
        }
      }
      session.borderRadius = entry.prevBorderRadius;
      if (entry.prevAfter.had) {
        session.afterLogical.set(entry.prop, entry.prevAfter.value);
      } else {
        session.afterLogical.delete(entry.prop);
      }
      session.lastProp = entry.prevLastProp;
      session.lastValue = entry.prevLastValue;
    } else {
      for (const snap of entry.cssSnapshots) {
        setInlineStyle(session.el, snap.cssProp, snap.camelProp, snap.value, snap.priority);
      }
      session.translate = { ...entry.prevTranslate };
      session.borderRadius = entry.prevBorderRadius;
      if (entry.prevAfter.had) {
        session.afterLogical.set(entry.prop, entry.prevAfter.value);
      } else {
        session.afterLogical.delete(entry.prop);
      }
      session.lastProp = entry.prevLastProp;
      session.lastValue = entry.prevLastValue;
    }
    if (session.lastProp && session.lastValue) {
      updateOverlaysWithPill(session.el, `${session.lastProp}: ${session.lastValue}`, !session.panelDriven);
    } else {
      if (!session.panelDriven) positionRing(session.el);
      clearPillTimer();
      if (pillEl?.style) {
        pillEl.style.opacity = "0";
        pillEl.style.display = "none";
      }
    }
    return buildState(requestId, true, null);
  }
  function reset(cmd = {}) {
    const requestId = cmd.requestId ?? null;
    if (session) {
      restoreOriginalStyles();
      if (session.panelDriven) {
        try { getPanelBridge()?.reset?.(); } catch {   }
      }
      session = null;
    }
    removeOverlays();
    return buildState(requestId, true, null);
  }
  function diff(cmd = {}) {
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    if (!session) return buildDiff(requestId, false, "No element is locked.");
    return buildDiff(requestId, true, null);
  }
  function cleanup() {
    if (session) {
      if (hasOriginalInlineEdits()) {
        restoreOriginalStyles();
      }
      session = null;
    }
    removeOverlays();
    uninstallTracking();
    lastPoint = null;
    lastHoverEl = null;
    lastContentSelector = null;
  }
  function probePointer() {
    clearDetachedSession();
    const el = session?.el || (lastPoint ? elementAtPoint(lastPoint.x, lastPoint.y) : null) || lastHoverEl;
    if (!el || !isConnectedNode(el) || !isLockable(el)) return null;
    return emitPointerSource(el, true) || describePointerSource(el);
  }
  function applySetControlToElement(el, panelBridge, id, cmd, requestId, { recordUndo = true } = {}) {
    if (el && (!session || session.el !== el)) {
      lockElement(el, { openPanel: false });
    } else if (el && session?.panelDriven && typeof panelBridge.currentElement === "function" && panelBridge.currentElement() !== el) {
      try { panelBridge.pick(el, { openPanel: false }); } catch {   }
    }
    let res;
    try {
      res = panelBridge.setControl(id, cmd.value);
    } catch (err) {
      return buildState(requestId, false, err?.message || "Panel setControl failed.");
    }
    if (!res || !res.handled || !res.ok) {
      return buildState(requestId, false, res?.error || `Control "${id}" could not be updated.`);
    }
    const valStr = typeof res.value === "string" ? res.value : String(cmd.value);
    if (session) {
      const prevLastProp = session.lastProp;
      const prevLastValue = session.lastValue;
      session.lastProp = id;
      session.lastValue = valStr;
      if (recordUndo) {
        session.undoStack.push({
          kind: "panel",
          prop: id,
          prevLastProp,
          prevLastValue,
        });
        if (session.undoStack.length > MAX_UNDO) {
          session.undoStack.shift();
        }
      }
    }
    const state = buildState(requestId, true, null);
    return {
      ...state,
      panelDriven: true,
      lastProp: id,
      lastValue: valStr,
      computedValue: state.computedValue || valStr,
      changesCount: typeof res.changesCount === "number" ? res.changesCount : state.changesCount,
    };
  }
  function setControl(cmd = {}) {
    installTracking();
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    const panelBridge = getPanelBridge();
    if (!panelBridge || typeof panelBridge.setControl !== "function") {
      return buildState(requestId, false, "FloatPrompt panel is not mounted on this page.");
    }
    const id = typeof cmd.id === "string" ? cmd.id.trim() : (typeof cmd.property === "string" ? cmd.property.trim() : "");
    if (!id || id.length > 64) {
      return buildState(requestId, false, "Missing control id.");
    }
    if (cmd.value === undefined || cmd.value === null) {
      return buildState(requestId, false, `Missing value for control "${id}".`);
    }
    const multiTargets = resolveMultiTargets(cmd);
    if (multiTargets.length >= 2) {
      if (!session || !session.panelDriven) {
        lockElement(multiTargets[0].el, { openPanel: false });
      }
      let lastRes = null;
      let applied = 0;
      const prevLastProp = session?.lastProp ?? null;
      const prevLastValue = session?.lastValue ?? null;
      for (const item of multiTargets) {
        try {
          const alreadyPicked = typeof panelBridge.currentElement === "function" && panelBridge.currentElement() === item.el;
          if (!alreadyPicked) {
            const pickRes = panelBridge.pick(item.el, { openPanel: false });
            if (!pickRes || !pickRes.ok) continue;
          }
        } catch { continue; }
        const single = applySetControlToElement(null, panelBridge, id, cmd, requestId, { recordUndo: false });
        if (single.ok) {
          applied += 1;
          lastRes = single;
        }
      }
      if (applied === 0 || !lastRes) {
        return buildState(requestId, false, `Could not apply "${id}" to any matched elements.`);
      }
      if (session) {
        session.undoStack.push({
          kind: "panel-batch",
          count: applied,
          prop: id,
          prevLastProp,
          prevLastValue,
        });
        if (session.undoStack.length > MAX_UNDO) session.undoStack.shift();
      }
      return {
        ...lastRes,
        undoDepth: session ? session.undoStack.length : lastRes.undoDepth,
        selector: multiTargets.map((t) => t.selector).join(", "),
        appliedCount: applied,
      };
    }
    if (multiTargets.length === 1) {
      return applySetControlToElement(multiTargets[0].el, panelBridge, id, cmd, requestId);
    }
    const explicitSelector = typeof cmd.selector === "string" && cmd.selector.trim() ? cmd.selector.trim() : null;
    if (explicitSelector) {
      const { el, error } = resolveTargetElement(explicitSelector);
      if (!el) return buildState(requestId, false, error);
      return applySetControlToElement(el, panelBridge, id, cmd, requestId);
    }
    return applySetControlToElement(null, panelBridge, id, cmd, requestId);
  }
  function addControl(cmd = {}) {
    installTracking();
    clearDetachedSession();
    const requestId = cmd.requestId ?? null;
    const panelBridge = getPanelBridge();
    if (!panelBridge || typeof panelBridge.addControl !== "function") {
      return buildState(requestId, false, "FloatPrompt panel is not mounted on this page.");
    }
    const controlType = typeof cmd.controlType === "string"
      ? cmd.controlType.trim()
      : (typeof cmd.type === "string" ? cmd.type.trim() : "");
    if (!controlType) {
      return buildState(requestId, false, "Missing control type.");
    }
    const spec = {
      type: controlType,
      ...(typeof cmd.id === "string" && cmd.id.trim() ? { id: cmd.id.trim() } : {}),
      ...(typeof cmd.label === "string" && cmd.label.trim() ? { label: cmd.label.trim() } : {}),
      ...(typeof cmd.selector === "string" && cmd.selector.trim() ? { selector: cmd.selector.trim() } : {}),
      ...(typeof cmd.property === "string" && cmd.property.trim() ? { property: cmd.property.trim() } : {}),
      ...(typeof cmd.group === "string" && cmd.group.trim() ? { group: cmd.group.trim() } : {}),
      ...(cmd.value !== undefined && cmd.value !== null ? { value: cmd.value } : {}),
      ...(typeof cmd.min === "number" && Number.isFinite(cmd.min) ? { min: cmd.min } : {}),
      ...(typeof cmd.max === "number" && Number.isFinite(cmd.max) ? { max: cmd.max } : {}),
      ...(typeof cmd.step === "number" && Number.isFinite(cmd.step) ? { step: cmd.step } : {}),
      ...(typeof cmd.unit === "string" ? { unit: cmd.unit.trim() } : {}),
      ...(Array.isArray(cmd.options) ? { options: cmd.options } : {}),
    };
    let res;
    try {
      res = panelBridge.addControl(spec);
    } catch (err) {
      return buildState(requestId, false, err?.message || "Panel addControl failed.");
    }
    if (!res || !res.handled || !res.ok) {
      return buildState(requestId, false, res?.error || "Could not add control to FloatPrompt panel.");
    }
    const id = typeof res.id === "string" && res.id ? res.id : (spec.id || spec.property || controlType);
    const valStr = typeof res.value === "string" ? res.value : (spec.value !== undefined ? String(spec.value) : "");
    const state = buildState(requestId, true, null);
    return {
      ...state,
      panelDriven: true,
      selector: spec.selector || state.selector,
      lastProp: id,
      lastValue: valStr,
      computedValue: valStr || state.computedValue,
      changesCount: typeof res.changesCount === "number" ? res.changesCount : state.changesCount,
    };
  }
  function panelControl(cmd = {}) {
    const requestId = cmd.requestId ?? null;
    const panelBridge = getPanelBridge();
    if (!panelBridge) return buildState(requestId, false, "FloatPrompt panel is not mounted on this page.");
    const mode = typeof cmd.mode === "string" ? cmd.mode.trim() : "";
    let ok = false;
    try {
      if (mode === "collapse") ok = Boolean(panelBridge.setOpen?.(false));
      else if (mode === "expand") ok = Boolean(panelBridge.setOpen?.(true));
      else if (mode === "exitTarget") {
        ok = Boolean(panelBridge.setPicking?.(false));
        if (session) {
          if (hasOriginalInlineEdits()) restoreOriginalStyles();
          session = null;
        }
        removeOverlays();
      }
      else if (mode === "enterTarget") ok = Boolean(panelBridge.setPicking?.(true));
      else return buildState(requestId, false, `Unknown panel control mode "${mode}".`);
    } catch (err) {
      return buildState(requestId, false, err?.message || "Panel control failed.");
    }
    return buildState(requestId, ok, ok ? null : "Panel control unavailable.");
  }
  globalThis.FloatPromptLiveDial = Object.freeze({
    lock,
    nudge,
    undo,
    reset,
    diff,
    setControl,
    addControl,
    panelControl,
    notePointer,
    clearPointer,
    probePointer,
    startTracking: installTracking,
    cleanup,
    ALLOWED_PROPERTIES: Object.freeze(Object.keys(PROPERTY_SPECS)),
    MAX_UNDO,
  });
})();
(() => {
  if (globalThis.FloatPromptIndicator) return;
  const MARK = "M12 3.5c-4.1 0-7 3.1-7 7.1v5.4c0 1.7-.5 3.1-1.5 4.5 2.4 0 4.2-1.3 6.4-1.3 2.5 0 3.4 1.3 5.6 1.3 2.1 0 3.5-1.3 3.5-3.6v-6.3c0-4-2.9-7.1-7-7.1Z";
  const GM = { loop: 1.05, scallops: 1, travel: 4, waveHeight: 1.2, bob: 0.5, bobsPerLoop: 2, tailWeight: 0.15 };
  const HEM = [[[5,16],[5,17.7],[4.5,19.1],[3.5,20.5]],[[3.5,20.5],[5.9,20.5],[7.7,19.2],[9.9,19.2]],[[9.9,19.2],[12.4,19.2],[13.3,20.5],[15.5,20.5]],[[15.5,20.5],[17.6,20.5],[19,19.2],[19,16.9]]];
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const env = (s) => ss(0, .2, s) * ss(1, .8, s), tailEnv = (s) => (s < .25 ? ss(.02, .25, s) : 1 - ss(.25, .5, s));
  const bez = (c, u) => { const v = 1 - u, a = v*v*v, b = 3*v*v*u, d = 3*v*u*u, e = u*u*u; return [a*c[0][0]+b*c[1][0]+d*c[2][0]+e*c[3][0], a*c[0][1]+b*c[1][1]+d*c[2][1]+e*c[3][1]]; };
  const f3 = (v) => (Math.round(v * 1000) / 1000).toString();
  function frame(t, amp) {
    const k = (((t % GM.loop) + GM.loop) % GM.loop) / GM.loop, ph = 2 * Math.PI * GM.travel * k;
    const pt = (seg, u) => { const r = bez(HEM[seg], u), s = Math.min(1, Math.max(0, (seg + u) / 4));
      const w = .5 * (1 - Math.cos(2 * Math.PI * (r[0] - 3.5) * GM.scallops / 15.5 + ph)); return [r[0], r[1] - amp * GM.waveHeight * env(s) * (1 + GM.tailWeight * tailEnv(s)) * w]; };
    let d = "M12 3.5C7.9 3.5 5 6.6 5 10.6L5 16"; const h = 1e-4;
    for (let s = 0; s < 4; s++) for (let j = 0; j < 8; j++) {
      const u0 = j / 8, u1 = (j + 1) / 8, du = u1 - u0;
      const tan = (u) => { const a = pt(s, u - h), b = pt(s, u + h); return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h)]; };
      const p0 = pt(s, u0), p3 = pt(s, u1), t0 = tan(u0), t3 = tan(u1);
      d += `C${f3(p0[0]+t0[0]*du/3)} ${f3(p0[1]+t0[1]*du/3)} ${f3(p3[0]-t3[0]*du/3)} ${f3(p3[1]-t3[1]*du/3)} ${f3(p3[0])} ${f3(p3[1])}`;
    }
    d += "L19 10.6C19 6.6 16.1 3.5 12 3.5Z";
    return { d, bob: -amp * GM.bob * .5 * (1 - Math.cos(2 * Math.PI * GM.bobsPerLoop * k)) };
  }
  const ghostSVG = `<svg viewBox="0 0 128 128" aria-hidden="true"><mask id="fpgm" maskUnits="userSpaceOnUse" x="-1000" y="-1000" width="2000" height="2000"><rect x="-1000" y="-1000" width="2000" height="2000" fill="#fff"/><g transform="translate(60.644 58.714) scale(6) translate(-11.5 -12)"><ellipse cx="10.119" cy="11.825" rx="1.646" ry="2.94" transform="translate(10.119 11.825) skewX(-1.333) translate(-10.119 -11.825)" fill="#000"/><ellipse cx="15.419" cy="11.825" rx="1.646" ry="2.94" transform="translate(15.419 11.825) skewX(-1.333) translate(-15.419 -11.825)" fill="#000"/></g></mask><g class="g-bob"><g mask="url(#fpgm)"><path class="g-body" transform="translate(60.644 58.714) scale(6) translate(-11.5 -12) translate(0 20.5) skewX(-4) translate(0 -20.5)" d="${MARK}" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></g></g></svg>`;
  const DOWNLOAD = "https://floatprompt.com/download";
  const STATES = {
    missing:   { dot: "",    label: "Not connected", hint: `<a href="${DOWNLOAD}" target="_blank" rel="noopener noreferrer">Get the FloatPrompt app.</a>` },
    off:       { dot: "",    label: "Not connected", hint: "Open the FloatPrompt app." },
    connected: { dot: "ok",  label: "Connected", hint: "Record with the FloatPrompt app." },
    recording: { dot: "rec", label: "Recording" },
    update:    { dot: "",    label: "Can’t connect", hint: "Update the FloatPrompt app." },
  };
  const CSS = `
  :host { all: initial; }
  .fp { --ink: #f2f2f2; --mut: rgb(255 255 255 / .6); --chip: #232325; --chip-line: rgb(255 255 255 / .12);
    --chip-drop: drop-shadow(0 1px 2px rgb(0 0 0 / .16)) drop-shadow(0 4px 12px rgb(0 0 0 / .14));
    --well: #2e2e30; --ghost: #8d8d8d; --dot-grey: #7b7b7c; --grn: #30d158; --rd: #ff453a;
    --t: 160ms; --ease: cubic-bezier(.23, 1, .32, 1);
    position: fixed; left: 0; top: 0; z-index: 2147483647; width: 28px; height: 28px; touch-action: none; user-select: none; -webkit-user-select: none;
    color: var(--ink); font: 400 12px/16px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; -webkit-font-smoothing: antialiased;
    transition: transform .3s cubic-bezier(.2, 1.05, .3, 1); will-change: transform; }
  * { box-sizing: border-box; }
  .fp.open { --t: 220ms; }
  .fp.dragging { transition: none; }
  .fp.hidden { display: none; }
  .box { position: absolute; pointer-events: none; filter: var(--chip-drop); }
  .box:focus-visible { outline: none; }
  .box:focus-visible .edge { background: rgb(10 132 255); }
  .edge { position: absolute; inset: -1px; background: var(--chip-line); transition: clip-path var(--t) var(--ease); }
  .face { position: absolute; inset: 0; background: var(--chip); cursor: pointer; pointer-events: auto; transition: clip-path var(--t) var(--ease); }
  .fp.dragging .face { cursor: grabbing; }
  .fp.instant, .fp.instant .box, .fp.instant .box * { transition: none !important; }
  .g { position: absolute; left: 0; top: 0; display: block; width: 14px; height: 14px; color: var(--ghost); transition: transform var(--t) var(--ease); }
  .g svg { display: block; width: 100%; height: 100%; }
  .cdot { position: absolute; left: 0; top: 0; z-index: 2; width: 7px; height: 7px; border-radius: 50%; background: var(--dot-grey);
    box-shadow: 0 0 0 var(--ring, 1.75px) var(--chip); transform-origin: 0 0;
    transition: transform var(--t) var(--ease), box-shadow var(--t) var(--ease), background-color .5s ease; }
  .cdot.ok { background: var(--grn); } .cdot.rec { background: var(--rd); }
  .open .cdot { box-shadow: 0 0 0 0 var(--chip); }
  .reveal { position: absolute; top: 0; bottom: 0; overflow: hidden; pointer-events: none; transition: clip-path var(--t) var(--ease); }
  .open .reveal { pointer-events: auto; }
  .slide { position: absolute; top: 0; transition: translate var(--t) var(--ease); }
  .tag { position: absolute; top: 0; display: inline-flex; align-items: center; height: 22px; border-radius: 999px; background: var(--well);
    font-size: 12px; font-weight: 500; white-space: nowrap; color: var(--ink); opacity: 0; transition: opacity calc(var(--t) * .5) var(--ease); }
  .open .tag { opacity: 1; transition: opacity var(--t) var(--ease); }
  .hint { position: absolute; width: max-content; max-width: 196px; color: var(--mut); font-size: 12px; line-height: 16px;
    opacity: 0; transition: translate var(--t) var(--ease), opacity calc(var(--t) * .5) var(--ease); }
  .open .hint { opacity: 1; transition: translate var(--t) var(--ease), opacity var(--t) var(--ease); }
  .hint a { color: var(--ink); text-decoration: underline; text-underline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .fp, .box, .edge, .face, .g, .cdot, .reveal, .slide, .tag, .hint { transition: none !important; } }`;
  const G = 14, RR = 26, SIDE = 4, INSET = 16, CIN = (28 - G) / 2, DOT = { s: 36 / 49, out: 2 };
  function create({ storageKey = "floatprompt:indicator-corner" } = {}) {
    const host = document.createElement("floatprompt-indicator");
    host.setAttribute("data-floatprompt-overlay", "");
    const root = host.attachShadow({ mode: "closed" });
    let adopted = false;
    if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in root) {
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [sheet];
        adopted = true;
      } catch {   }
    }
    root.innerHTML = `${adopted ? "" : `<style>${CSS}</style>`}<div class="fp hidden"><div class="box" role="button" tabindex="0">
      <i class="edge"></i><div class="face"><span class="g">${ghostSVG}</span><i class="cdot"></i>
      <div class="reveal"><div class="slide"><span class="tag"></span><div class="hint"></div></div></div></div></div></div>`;
    const fp = root.querySelector(".fp"), box = root.querySelector(".box");
    const $ = (sel) => root.querySelector(sel);
    let corner = "bottom-left", open = false, state = null, pos = { x: 0, y: 0 };
    try { const saved = localStorage.getItem(storageKey); if (/^(top|bottom)-(left|right)$/.test(saved || "")) corner = saved; } catch {   }
    const instantly = (fn) => { fp.classList.add("instant"); fn(); fp.getBoundingClientRect(); fp.classList.remove("instant"); };
    const cornerPoint = () => ({ x: corner.endsWith("left") ? INSET : innerWidth - INSET - 28, y: corner.startsWith("top") ? INSET : innerHeight - INSET - 28 });
    const place = (p) => { pos = p; fp.style.transform = `translate(${p.x}px, ${p.y}px)`; };
    function clip(vis, oW, oH) {
      const top = corner.startsWith("top"), left = corner.endsWith("left");
      const dx = Math.max(0, oW - vis.w), dy = Math.max(0, oH - vis.h);
      const t = top ? 0 : dy, b = top ? dy : 0, l = left ? 0 : dx, r = left ? dx : 0;
      $(".face").style.clipPath = `inset(${t}px ${r}px ${b}px ${l}px round ${vis.r}px)`;
      $(".edge").style.clipPath = `inset(${t}px ${r}px ${b}px ${l}px round ${vis.r + 1}px)`;
    }
    function layout() {
      const s = STATES[state] || STATES.off;
      const top = corner.startsWith("top"), left = corner.endsWith("left");
      const V = top ? "top" : "bottom", Vx = top ? "bottom" : "top", Hs = left ? "left" : "right", Hx = left ? "right" : "left";
      const tag = $(".tag"), hint = $(".hint"), slide = $(".slide"), reveal = $(".reveal"), hasHint = Boolean(s.hint);
      hint.style.display = hasHint ? "" : "none";
      Object.assign(tag.style, { paddingLeft: `${left ? 20 : 9}px`, paddingRight: `${left ? 9 : 20}px`, flexDirection: left ? "row" : "row-reverse" });
      const space = 10, tagTop = hasHint ? space : 6, hintTop = tagTop + 22 + 8, endPad = hasHint ? space + 5 : 6;
      const widthOf = (el) => parseFloat(getComputedStyle(el).width) || 0;
      const tagW = widthOf(tag), hintW = hasHint ? widthOf(hint) : 0;
      const oW = RR + SIDE + Math.max(tagW, hintW) + endPad, oH = hasHint ? hintTop + hint.offsetHeight + space : 34;
      Object.assign(box.style, { width: `${oW}px`, height: `${oH}px`, [V]: "0", [Vx]: "auto", [Hs]: "0", [Hx]: "auto" });
      clip(open ? { w: oW, h: oH, r: hasHint ? 12 : oH / 2 } : { w: 28, h: 28, r: 14 }, oW, oH);
      const cy0 = top ? 0 : oH - 28;
      const gIn = open ? 9 : CIN, gx = left ? gIn : oW - gIn - G, gy = open ? tagTop + 11 - G / 2 : cy0 + CIN;
      $(".g").style.transform = `translate(${gx}px, ${gy}px)`;
      const crop = open ? 0 : Math.max(0, 28 - RR);
      Object.assign(reveal.style, { [Hs]: `${RR}px`, [Hx]: "0", clipPath: left ? `inset(0 0 0 ${crop}px)` : `inset(0 ${crop}px 0 0)` });
      Object.assign(slide.style, { [Hs]: `${SIDE}px`, [Hx]: "auto", translate: open ? "0 0" : `${left ? -22 : 22}px ${cy0}px`, textAlign: left ? "left" : "right" });
      Object.assign(tag.style, { top: `${tagTop}px`, [Hs]: "0", [Hx]: "auto" });
      if (hasHint) Object.assign(hint.style, { top: `${hintTop}px`, [Hs]: "0", [Hx]: "auto", translate: open ? "0 0" : `${left ? 18 : -18}px ${4 - cy0}px` });
      const tagLeft = left ? RR + SIDE : oW - RR - SIDE - tagW;
      const dLeft = open ? (left ? tagLeft + 7 : tagLeft + tagW - 14) : gx + G - 6 + DOT.out;
      const dTop = open ? tagTop + 11 - 3.5 : gy + G - 6 + DOT.out;
      const dot = $(".cdot");
      dot.style.transform = `translate(${dLeft}px, ${dTop}px) scale(${open ? 1 : DOT.s})`;
      dot.style.setProperty("--ring", `${1.5 / DOT.s}px`);
      fp.classList.toggle("open", open);
    }
    const m = { phase: 0, speed: 0, amp: 0, target: 0 }, reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const gBob = $(".g-bob"), gBody = $(".g-body");
    let raf = 0, last = 0;
    function tick(now) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
      const target = reduce.matches ? 0 : m.target, blend = 1 - Math.exp(-(3 / (target > m.amp ? 0.45 : 0.9)) * dt);
      m.speed += (target - m.speed) * blend; m.amp += (target - m.amp) * blend;
      if (target === 0 && m.amp < 0.002) { m.amp = 0; m.speed = 0; gBob?.removeAttribute("transform"); gBody?.setAttribute("d", MARK); raf = 0; last = 0; return; }
      m.phase += m.speed * dt;
      const f = frame(m.phase, m.amp);
      gBob?.setAttribute("transform", `translate(0 ${f3(f.bob * 6)})`); gBody?.setAttribute("d", f.d);
      raf = requestAnimationFrame(tick);
    }
    const setMoving = (on) => { m.target = on ? 1 : 0; if (!raf && (on || m.amp > 0)) raf = requestAnimationFrame(tick); };
    function set(next) {
      if (next === "hidden") { fp.classList.add("hidden"); setMoving(false); state = next; return; }
      if (!STATES[next] || next === state) return;
      const firstShow = fp.classList.contains("hidden");
      state = next;
      const s = STATES[next];
      $(".tag").textContent = s.label;
      $(".hint").innerHTML = s.hint || "";
      box.setAttribute("aria-label", `FloatPrompt: ${s.label}`);
      $(".cdot").className = `cdot ${s.dot}`;
      fp.classList.remove("hidden");
      if (firstShow) instantly(() => { layout(); place(cornerPoint()); }); else layout();
      setMoving(next === "recording");
    }
    let drag = null;
    fp.addEventListener("pointerdown", (event) => {
      if (event.target.closest("a")) return;
      drag = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, from: { ...pos }, moved: false, samples: [] };
      try { fp.setPointerCapture(event.pointerId); } catch {   }
    });
    fp.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.start.x, dy = event.clientY - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      if (!drag.moved) { drag.moved = true; fp.classList.add("dragging"); }
      place({ x: drag.from.x + dx, y: drag.from.y + dy });
      drag.samples.push({ t: performance.now(), x: event.clientX, y: event.clientY });
      if (drag.samples.length > 6) drag.samples.shift();
    });
    const finish = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const wasDrag = drag.moved, samples = drag.samples;
      drag = null;
      fp.classList.remove("dragging");
      if (!wasDrag) {
        open = !open;
        layout();
        if (!globalThis.FloatPromptPageBridge?.linked) globalThis.FloatPromptPageBridge?.reconnect?.();
        return;
      }
      let vx = 0, vy = 0;
      if (samples.length >= 2) { const a = samples[0], b = samples[samples.length - 1], dt = Math.max(16, b.t - a.t); vx = (b.x - a.x) / dt; vy = (b.y - a.y) / dt; }
      const p = { x: pos.x + 14 + vx * 180, y: pos.y + 14 + vy * 180 };
      corner = `${p.y < innerHeight / 2 ? "top" : "bottom"}-${p.x < innerWidth / 2 ? "left" : "right"}`;
      try { localStorage.setItem(storageKey, corner); } catch {   }
      instantly(layout);
      place(cornerPoint());
    };
    fp.addEventListener("pointerup", finish);
    fp.addEventListener("pointercancel", finish);
    box.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open = !open; layout(); } });
    const onKey = (event) => { if (event.key === "Escape" && open) { open = false; layout(); } };
    let resizeRaf = 0;
    const onResize = () => {
      if (!state || state === "hidden" || resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (state && state !== "hidden") instantly(() => place(cornerPoint()));
      });
    };
    document.addEventListener("keydown", onKey);
    addEventListener("resize", onResize);
    (document.body || document.documentElement).appendChild(host);
    return {
      set,
      get state() { return state; },
      destroy() { cancelAnimationFrame(raf); if (resizeRaf) cancelAnimationFrame(resizeRaf); document.removeEventListener("keydown", onKey); removeEventListener("resize", onResize); host.remove(); },
    };
  }
  globalThis.FloatPromptIndicator = Object.freeze({ create, STATES: Object.keys(STATES) });
})();
(() => {
  if (globalThis.FloatPromptPageBridge) return;
  const C = globalThis.FloatPromptCore;
  const PORT = Number(globalThis.__FLOATPROMPT_PORT__) || 47653, URL_ = `ws://127.0.0.1:${PORT}/page`;
  const BUILD = typeof globalThis.__floatpromptClient === "string" && globalThis.__floatpromptClient ? globalThis.__floatpromptClient : "dev";
  const EVENT_LIMIT_BYTES = 96 * 1024, SESSION_ID_CHARS = 100, PAGE_ERROR_TOKENS = 128;
  const listeners = [];
  const toContent = (message) => new Promise((resolve) => {
    let answered = false;
    const reply = (value) => { if (!answered) { answered = true; resolve(value); } };
    for (const fn of listeners) {
      try { if (fn({ to: "content", ...message }, { id: "floatprompt-page" }, reply) === true) return; } catch {   }
    }
    reply(undefined);
  });
  const shim = Object.freeze({
    runtime: Object.freeze({
      sendMessage: (message) => Promise.resolve(fromContent(message)),
      onMessage: Object.freeze({ addListener: (fn) => { if (typeof fn === "function") listeners.push(fn); } }),
    }),
    dom: undefined,
  });
  function redactURLs(value, depth = 0) {
    if (!value || typeof value !== "object") return value;
    if (depth > 16) return null;
    let copy = null;
    for (const key of Object.keys(value)) {
      const item = value[key];
      const safe = key === "url" && typeof item === "string" ? C.safeURL(item) : redactURLs(item, depth + 1);
      if (safe !== item) (copy ||= Array.isArray(value) ? value.slice() : { ...value })[key] = safe;
    }
    return copy || value;
  }
  const encoder = new TextEncoder();
  const oversized = (json) => json.length > EVENT_LIMIT_BYTES || (json.length * 3 > EVENT_LIMIT_BYTES && encoder.encode(json).byteLength > EVENT_LIMIT_BYTES);
  const isMacOS = (() => {
    const nav = globalThis.navigator;
    if (!nav) return true;
    const plat = String(nav.userAgentData?.platform || nav.platform || "");
    if (plat) return /mac/i.test(plat) && !/iphone|ipad|ipod/i.test(plat);
    const ua = String(nav.userAgent || "");
    return !ua || (/mac/i.test(ua) && !/iphone|ipad|ipod|android/i.test(ua));
  })();
  const viaPackage = globalThis.__FLOATPROMPT_VIA_PACKAGE__ === true || globalThis.__FLOATPROMPT_PACKAGE__ === true;
  const viaExtension = globalThis.__FLOATPROMPT_EXTENSION__ === true;
  const httpOrigin = !globalThis.location?.protocol || /^https?:$/.test(globalThis.location.protocol);
  const MAX_UNSEEN_ATTEMPTS = 1;
  let ws = null, linked = false, everConnected = false, appQuitting = false, currentPhase = null;
  let blockedBySecurity = false, unseenAttempts = 0, agentSessionActive = false;
  const pageId = C.uuid();
  if (!viaExtension) {
    try { everConnected = localStorage.getItem("floatprompt:app-seen") === "1"; } catch {   }
  }
  function notifyExtensionStatus(phase = currentPhase) {
    if (!viaExtension) return;
    const sendMsg = globalThis.chrome?.runtime?.sendMessage;
    if (typeof sendMsg !== "function") return;
    try {
      const result = sendMsg({
        type: "floatprompt:bridge-status",
        linked,
        state: indicatorState,
        phase: typeof phase === "string" ? phase : null,
      });
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {   }
  }
  const canConnect = () => isMacOS && httpOrigin && !blockedBySecurity;
  function send(type, payload = {}, sessionId = capture?.sessionId, redacted = false) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify({ v: 1, type, ...(sessionId ? { sessionId } : {}), payload: redacted ? payload : redactURLs(payload) })); return true; }
    catch { return false; }
  }
  function sendBounded(type, payload = {}, sessionId = capture?.sessionId, { alreadyRedacted = false } = {}) {
    if (!ws || ws.readyState !== 1) return { sent: false, oversized: false };
    try {
      const clean = alreadyRedacted ? payload : redactURLs(payload);
      const raw = JSON.stringify({ v: 1, type, ...(sessionId ? { sessionId } : {}), payload: clean });
      if (oversized(raw)) return { sent: false, oversized: true };
      ws.send(raw);
      return { sent: true, oversized: false };
    } catch {
      return { sent: false, oversized: false };
    }
  }
  function startLiveValidationBridge() {
    globalThis.FloatPromptForms?.watchLiveValidation?.((msg) => {
      if (linked && msg) send("agent.form.validation", { message: C.max(msg, 160) }, null, true);
    });
  }
  function hello() {
    send("hello", { capabilities: [], version: BUILD, build: BUILD, page: true, pageId, url: location.href, origin: location.origin,
      title: C.max(document.title || location.host, 200), focused: document.hasFocus?.() === true, visible: !document.hidden }, null);
  }
  function connect({ manual = false } = {}) {
    if (!canConnect() || ws) return;
    if (!manual && !everConnected && unseenAttempts >= MAX_UNSEEN_ATTEMPTS) return;
    if (!everConnected) unseenAttempts++;
    appQuitting = false;
    let socket;
    try { socket = new WebSocket(URL_); } catch (error) {
      if (error?.name === "SecurityError") { blockedBySecurity = true; return; }
      ws = null;
      return;
    }
    ws = socket;
    socket.addEventListener("open", () => { if (ws !== socket) return; linked = true; unseenAttempts = 0; appQuitting = false; hello(); });
    socket.addEventListener("message", (event) => { if (ws !== socket) return; let message; try { message = JSON.parse(event.data); } catch { return; } void handle(message); });
    socket.addEventListener("close", () => {
      if (ws !== socket) return;
      linked = false; ws = null; currentPhase = null;
      agentSessionActive = false;
      stopPanelStateBridge();
      globalThis.FloatPromptForms?.stopLiveValidation?.();
      globalThis.FloatPromptLiveDial?.cleanup?.();
      if (capture) void enqueueLifecycle(() => stopCapture("disconnected", false));
      setIndicatorState(everConnected ? "off" : "missing");
      notifyExtensionStatus("disconnected");
    });
    socket.addEventListener("error", () => {});
  }
  function reconnect() {
    blockedBySecurity = false;
    appQuitting = false;
    unseenAttempts = 0;
    if (linked && ws && ws.readyState === 1) {
      hello();
      notifyExtensionStatus();
      return;
    }
    connect({ manual: true });
  }
  const onVisibility = () => {
    if (document.hidden) {
      globalThis.FloatPromptForms?.stopLiveValidation?.();
      if (linked) hello();
      return;
    }
    if (!ws) {
      if (everConnected && canConnect()) connect();
      return;
    }
    if (linked) {
      hello();
      if (agentSessionActive) startLiveValidationBridge();
    }
  };
  const onFocus = () => {
    if (!ws) {
      if (everConnected && canConnect()) connect();
      return;
    }
    if (linked) hello();
  };
  const onBlur = () => {
    if (linked) hello();
  };
  document.addEventListener("visibilitychange", onVisibility);
  globalThis.addEventListener?.("focus", onFocus);
  globalThis.addEventListener?.("blur", onBlur);
  let capture = null, token = 0, inkView = false;
  let lifecycleTail = Promise.resolve();
  const pendingShots = new Map();
  const lifecycle = () => ++token;
  function enqueueLifecycle(fn) {
    const run = lifecycleTail.then(fn, fn);
    lifecycleTail = run.catch(() => {});
    return run;
  }
  async function contentClock(sessionId) { const r = await toContent({ action: "clock", sessionId }); return Number.isFinite(r?.browserTimeMs) ? r.browserTimeMs : performance.timeOrigin + performance.now(); }
  async function prepare(message) {
    const sessionId = message.sessionId;
    if (typeof sessionId !== "string" || !sessionId || sessionId.length > SESSION_ID_CHARS) throw new Error("Missing capture session ID.");
    if (capture) await stopCapture("replace", capture.started);
    const pageErrors = { id: C.uuid(), tokens: Array.from({ length: PAGE_ERROR_TOKENS }, () => C.uuid()) };
    try { globalThis.FloatPromptPageErrors?.(pageErrors.id, pageErrors.tokens); } catch {   }
    const hidden = document.hidden === true;
    const session = { sessionId, started: false, hidden, stopping: false, stopPromise: null };
    capture = session;
    if (hidden) {
      send("capture.ready", { tabId: null, windowId: null, pageAvailable: false, url: "", title: "",
        browserTimeMs: performance.timeOrigin + performance.now(), nativeSentAtMs: message.payload?.nativeSentAtMs }, sessionId);
      return;
    }
    const reply = await toContent({ action: "prepare", sessionId, lifecycleToken: lifecycle(), pageErrors });
    if (capture !== session) return;
    if (!Number.isFinite(reply?.browserTimeMs)) throw new Error(C.max(reply?.error || "The page did not provide its prepared capture clock.", 300));
    send("capture.ready", { tabId: null, windowId: null, url: location.href, title: C.max(document.title || location.host, 200),
      browserTimeMs: reply.browserTimeMs, nativeSentAtMs: message.payload?.nativeSentAtMs }, sessionId);
  }
  async function start(message) {
    const session = capture;
    if (!session || session.sessionId !== message.sessionId) throw new Error("Browser capture was not prepared for this session.");
    if (session.started) return;
    if (session.hidden || document.hidden === true) { session.hidden = true; session.started = true; return; }
    const p = message.payload || {}, late = Number.isFinite(p.sessionClockOffsetMs) ? p.sessionClockOffsetMs : null;
    const reply = await toContent({ action: "start", sessionId: session.sessionId, audioStartEpochMs: p.audioStartEpochMs,
      clockUncertaintyMs: p.clockUncertaintyMs, includeImages: p.includeImages === true, lifecycleToken: lifecycle(), ...(late !== null ? { clockOffsetMs: late } : {}),
      ...(p.pointed === false ? { pointed: false } : {}),
      ...(p.quiet === true ? { quiet: true } : {}) });
    if (capture !== session) return;
    if (reply?.started !== true) throw new Error(C.max(reply?.error || "The page did not start browser capture.", 300));
    session.started = true;
  }
  async function clock(message) {
    const session = capture;
    if (!session || (message.sessionId && session.sessionId !== message.sessionId)) return;
    const browserTimeMs = await contentClock(session.sessionId);
    if (capture !== session) return;
    send("capture.clock", { browserTimeMs, nativeSentAtMs: message.payload?.nativeSentAtMs }, session.sessionId);
  }
  async function stopCapture(reason = "stop", acknowledge = true) {
    const session = capture;
    if (!session) return;
    if (session.stopPromise) return session.stopPromise;
    session.stopping = true; inkView = false; pendingShots.clear();
    const promise = (async () => {
      const at = await contentClock(session.sessionId);
      await toContent({ action: "stop", sessionId: session.sessionId, lifecycleToken: lifecycle(), terminal: true });
      if (capture === session) capture = null;
      if (!agentSessionActive) {
        globalThis.FloatPromptLiveDial?.clearPointer?.();
      }
      if (acknowledge) send("capture.stopped", { reason, browserTimeMs: at }, session.sessionId);
    })();
    session.stopPromise = promise;
    return promise;
  }
  function captureError(error, sessionId, code = "capture") {
    send("capture.error", { code, message: C.max(error?.message || error, 500) }, sessionId);
  }
  let unsubPanelState = null;
  let onPanelBridgeReady = null;
  function stopPanelStateBridge() {
    try { unsubPanelState?.(); } catch {   }
    unsubPanelState = null;
    if (onPanelBridgeReady) {
      try { globalThis.removeEventListener?.("floatprompt:panel-bridge-ready", onPanelBridgeReady); } catch {   }
      onPanelBridgeReady = null;
    }
  }
  function pushPanelSnapshot(snap) {
    if (!linked || !snap) return;
    try {
      sendBounded("agent.panel.state", snap, null);
    } catch {   }
  }
  function startPanelStateBridge() {
    stopPanelStateBridge();
    const attach = () => {
      try { unsubPanelState?.(); } catch {   }
      unsubPanelState = null;
      const pb = globalThis.__floatpromptPanelBridge;
      if (!pb || typeof pb.snapshot !== "function") return;
      pushPanelSnapshot(pb.snapshot());
      if (typeof pb.subscribe === "function") {
        unsubPanelState = pb.subscribe(pushPanelSnapshot);
      }
    };
    attach();
    onPanelBridgeReady = () => attach();
    try { globalThis.addEventListener?.("floatprompt:panel-bridge-ready", onPanelBridgeReady); } catch {   }
  }
  let lastHint = -Infinity;
  async function handle(message) {
    if (!message || message.v !== 1 || typeof message.type !== "string") return;
    if (message.type === "capture.error" && message.payload?.code === "protocol") { setIndicatorState("update"); return; }
    if (message.type === "state") {
      const phase = message.payload?.phase;
      if (phase === "quitting") {
        appQuitting = true;
        currentPhase = "quitting";
        agentSessionActive = false;
        stopPanelStateBridge();
        globalThis.FloatPromptForms?.stopLiveValidation?.();
        globalThis.FloatPromptLiveDial?.cleanup?.();
        if (capture) await enqueueLifecycle(() => stopCapture("disconnected", false));
        setIndicatorState("off");
        notifyExtensionStatus("quitting");
        return;
      }
      if (typeof phase === "string") {
        currentPhase = phase;
        if (!everConnected) {
          everConnected = true;
          if (!viaExtension) {
            try { localStorage.setItem("floatprompt:app-seen", "1"); } catch {   }
          }
          if (booted && document.body && !delegate && !ownIndicator && shouldMountOwnIndicator()) mountOwnIndicator();
        }
        setIndicatorState(phase === "helper" ? "hidden" : phase === "recording" || phase === "starting" ? "recording" : "connected");
        notifyExtensionStatus(phase);
      }
      if (capture?.started && phase === "recording" && message.payload?.speech === true && performance.now() - lastHint >= 400) {
        lastHint = performance.now(); void toContent({ action: "speech", sessionId: capture.sessionId });
      }
      if (["error", "disconnected"].includes(phase) && capture) await enqueueLifecycle(() => stopCapture(phase));
      return;
    }
    if (message.type !== "command") return;
    const action = message.payload?.action;
    const isLifecycleAction = action === "prepare" || action === "start" || action === "clock" || action === "stop" || action === "cancel";
    if (!isLifecycleAction && message.sessionId && capture && message.sessionId !== capture.sessionId) return;
    try {
      switch (action) {
        case "prepare": await enqueueLifecycle(() => prepare(message)); break;
        case "clock": await enqueueLifecycle(() => clock(message)); break;
        case "start": await enqueueLifecycle(() => start(message)); break;
        case "stop": await enqueueLifecycle(() => {
          if (message.sessionId && capture && message.sessionId !== capture.sessionId) return;
          return stopCapture("stop");
        }); break;
        case "cancel": await enqueueLifecycle(() => {
          if (message.sessionId && capture && message.sessionId !== capture.sessionId) return;
          return stopCapture("cancel");
        }); break;
        case "getState": hello(); break;
        case "ink-view": {
          inkView = message.payload?.on === true && Boolean(capture?.started);
          if (capture) void toContent({ action: "view-stream", sessionId: capture.sessionId, on: inkView });
          break;
        }
        case "pointing": if (capture) void toContent({ action: "pointing", sessionId: capture.sessionId }); break;
        case "ink-option": if (capture?.started) void toContent({ action: "ink-option", sessionId: capture.sessionId, held: message.payload?.held === true }); break;
        case "ink-page": {
          const command = C.inkCommand(message.payload), seq = Number.isInteger(message.payload?.seq) ? message.payload.seq : null;
          const answer = (ok) => { if (seq !== null) send("page.ink", { seq, op: command?.op ?? null, ok }, message.sessionId, true); };
          if (!command) { answer(false); break; }
          const reply = await toContent({ action: "ink", sessionId: message.sessionId, ...command });
          answer(command.op === "visible" ? reply !== undefined : reply?.ok === true);
          break;
        }
        case "shot-saved": {
          const p = message.payload || {}, pending = pendingShots.get(p.requestId);
          if (!pending || !capture?.started) break;
          pendingShots.delete(p.requestId);
          const status = ["captured", "reused", "skipped", "held"].includes(p.status) ? p.status : p.held === true ? "held" : p.saved === true ? "captured" : "skipped";
          void toContent({ action: "imageResult", sessionId: capture.sessionId, targetId: pending.targetId, intervalId: pending.intervalId, status,
            diskFull: p.diskFull === true });
          break;
        }
        case "agent.session.start": {
          agentSessionActive = true;
          globalThis.FloatPromptLiveDial?.startTracking?.((info) => {
            if (!linked || !info) return;
            try {
              sendBounded("agent.pointer.source", info, null);
            } catch {   }
          });
          globalThis.FloatPromptLiveDial?.probePointer?.();
          startPanelStateBridge();
          startLiveValidationBridge();
          break;
        }
        case "agent.session.stop": {
          agentSessionActive = false;
          stopPanelStateBridge();
          globalThis.FloatPromptForms?.stopLiveValidation?.();
          globalThis.FloatPromptLiveDial?.cleanup?.();
          break;
        }
        case "agent.dial.lock":
        case "agent.dial.nudge":
        case "agent.dial.undo":
        case "agent.dial.reset":
        case "agent.dial.setControl":
        case "agent.dial.addControl":
        case "agent.dial.panelControl":
        case "agent.dial.diff": {
          const dial = globalThis.FloatPromptLiveDial;
          const method = action.slice("agent.dial.".length);
          const replyType = action === "agent.dial.diff" ? "agent.dial.diff" : "agent.dial.state";
          const fn = dial?.[method];
          if (typeof fn !== "function") break;
          const payload = message.payload || {};
          const fallbackReqId = payload.requestId ?? null;
          try {
            const rawResult = fn(payload);
            const outcome = sendBounded(replyType, rawResult, message.sessionId || null);
            if (outcome.oversized) {
              const compact = action === "agent.dial.diff"
                ? { requestId: rawResult?.requestId ?? fallbackReqId, ok: false, changes: [], error: "response-too-large" }
                : { requestId: rawResult?.requestId ?? fallbackReqId, ok: false, error: "response-too-large" };
              send(replyType, compact, message.sessionId || null, true);
            }
          } catch (err) {
            const errMsg = C.max(err?.message || err || "Live dial error.", 300);
            const compact = action === "agent.dial.diff"
              ? { requestId: fallbackReqId, ok: false, changes: [], error: errMsg }
              : { requestId: fallbackReqId, ok: false, error: errMsg };
            send(replyType, compact, message.sessionId || null, true);
          }
          break;
        }
        case "agent.form.scan": {
          const forms = globalThis.FloatPromptForms;
          if (!forms?.scan) break;
          const reqId = message.payload?.requestId ?? null;
          try {
            const outcome = sendBounded("agent.form.inventory", forms.scan(), message.sessionId || null);
            if (outcome.oversized) {
              send("agent.form.inventory", { requestId: reqId, ok: false, error: "response-too-large" }, message.sessionId || null, true);
            }
          } catch (err) {
            send("agent.form.inventory", { requestId: reqId, ok: false, error: C.max(err?.message || err || "Form scan failed.", 300) }, message.sessionId || null, true);
          }
          break;
        }
        case "agent.form.act": {
          const forms = globalThis.FloatPromptForms;
          if (!forms?.act) break;
          const reqId = message.payload?.requestId ?? null;
          try {
            const outcome = sendBounded("agent.form.receipt", await forms.act(message.payload || {}), message.sessionId || null);
            if (outcome.oversized) {
              send("agent.form.receipt", { requestId: reqId, ok: false, error: "response-too-large" }, message.sessionId || null, true);
            }
          } catch (err) {
            send("agent.form.receipt", { requestId: reqId, ok: false, error: C.max(err?.message || err || "Form action failed.", 300) }, message.sessionId || null, true);
          }
          break;
        }
        default: break;
      }
    } catch (error) {
      captureError(error, message.sessionId);
      await enqueueLifecycle(() => stopCapture("error"));
    }
  }
  const placement = () => ({ devicePixelRatio, visualScale: globalThis.visualViewport?.scale ?? 1 });
  function fromContent(message) {
    if (!message || message.to !== "background" || !capture || message.sessionId !== capture.sessionId) return { received: false };
    if (message.type === "capture.error") {
      captureError(new Error(C.max(message.payload?.message || "Browser capture became unavailable.", 500)), capture.sessionId, C.max(message.payload?.code || "browser-channel", 80));
      void enqueueLifecycle(() => stopCapture("error"));
      return { received: true };
    }
    if (message.type === "page.view") {
      if (!inkView) return { received: false };
      return { received: send("page.view", { ...message.payload, innerWidth, innerHeight, ...placement() }, capture.sessionId) };
    }
    if (message.type === "capture.requestShot" && message.payload && typeof message.payload === "object") {
      const requestId = C.uuid(), p = message.payload;
      pendingShots.set(requestId, { targetId: p.targetId ?? null, intervalId: p.intervalId ?? null });
      while (pendingShots.size > 32) pendingShots.delete(pendingShots.keys().next().value);
      return { received: send("capture.requestShot", { ...p, requestId, frameId: 0, ...placement() }, capture.sessionId) };
    }
    if (message.type === "capture.event" && message.payload && typeof message.payload.kind === "string") {
      let payload = { ...message.payload, frameId: 0, tabId: null };
      if (Number.isFinite(payload.x) && Number.isFinite(payload.y)) {
        payload = { ...payload, clientX: payload.x, clientY: payload.y, ...placement() };
        if (payload.kind === "hover" || payload.kind === "pin") {
          try { globalThis.FloatPromptLiveDial?.notePointer?.(payload.x, payload.y, payload.target?.selector); } catch {   }
        }
      }
      const safe = redactURLs(payload);
      const first = sendBounded("capture.event", safe, capture.sessionId, { alreadyRedacted: true });
      if (!first.oversized) return { received: first.sent };
      const { visualCandidates, ...rest } = safe;
      const trimmed = rest.target && typeof rest.target === "object"
        ? { ...rest, target: { ...rest.target, ancestors: [] } }
        : rest;
      const second = sendBounded("capture.event", trimmed, capture.sessionId, { alreadyRedacted: true });
      if (second.oversized) {
        captureError(new Error("Browser capture stopped because an event exceeded its size limit. Some browser evidence may be incomplete."), capture.sessionId, "browser-event-too-large");
        void enqueueLifecycle(() => stopCapture("error"));
        return { received: false, error: "event-too-large" };
      }
      return { received: second.sent };
    }
    return { received: false };
  }
  let ownIndicator = null, delegate = null, booted = false;
  let indicatorState = everConnected ? "off" : "missing";
  const shouldMountOwnIndicator = () => isMacOS && (!viaPackage || everConnected);
  function setIndicatorState(next) {
    indicatorState = next;
    try { (delegate || ownIndicator)?.set(next); } catch {   }
  }
  function mountOwnIndicator() {
    if (ownIndicator || delegate || !shouldMountOwnIndicator()) return;
    try { ownIndicator = globalThis.FloatPromptIndicator?.create() ?? null; } catch { ownIndicator = null; }
    try { ownIndicator?.set(indicatorState); } catch {   }
  }
  function unmountOwnIndicator() {
    if (!ownIndicator) return;
    try { ownIndicator.destroy?.(); } catch {   }
    ownIndicator = null;
  }
  function attachIndicator(next) {
    if (!next || typeof next.set !== "function") return () => {};
    delegate = next;
    unmountOwnIndicator();
    try { delegate.set(indicatorState); } catch {   }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (delegate !== next) return;
      delegate = null;
      if (booted && document.body && shouldMountOwnIndicator()) mountOwnIndicator();
    };
  }
  const HANDOFF_SLOT = Symbol.for("floatprompt.handoff");
  const handoff = (() => {
    const slot = globalThis[HANDOFF_SLOT];
    if (!slot || typeof slot !== "object") return null;
    try { delete globalThis[HANDOFF_SLOT]; } catch {   }
    return slot;
  })();
  function boot() {
    booted = true;
    const pre = globalThis.__floatpromptIndicator;
    if (!delegate && pre && typeof pre.set === "function") {
      delegate = pre;
      if (handoff?.restoredIndicator) {
        try { delete globalThis.__floatpromptIndicator; } catch {   }
      }
    }
    if (delegate) {
      try { delegate.set(indicatorState); } catch {   }
    } else if (shouldMountOwnIndicator()) {
      mountOwnIndicator();
    }
    connect();
  }
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot, { once: true });
  function identify(element) {
    if (!(element instanceof Element)) return null;
    let raw = "";
    const onReply = (event) => { if (typeof event?.detail === "string") raw = event.detail; };
    element.addEventListener("floatprompt:react-name", onReply, { once: true });
    element.dispatchEvent(new CustomEvent("floatprompt:react-probe"));
    element.removeEventListener("floatprompt:react-name", onReply);
    if (!raw) {
      element.dispatchEvent(new CustomEvent("floatprompt:source-warm"));
      return null;
    }
    try {
      const parsed = JSON.parse(raw);
      const component = typeof parsed.names === "string" && parsed.names.trim() ? parsed.names.trim() : undefined;
      const src = parsed.source;
      const source = src && typeof src.file === "string" && src.file && Number.isFinite(src.line)
        ? `${src.file}:${src.line}${Number.isFinite(src.column) ? `:${src.column}` : ""}`
        : undefined;
      if (!source) element.dispatchEvent(new CustomEvent("floatprompt:source-warm"));
      if (!component && !source) return null;
      return { ...(component ? { component } : {}), ...(source ? { source } : {}) };
    } catch {
      return null;
    }
  }
  const commentToken = (() => {
    if (typeof handoff?.commentToken === "string" && handoff.commentToken.length > 0) {
      return handoff.commentToken;
    }
    try {
      if (globalThis.crypto?.getRandomValues) {
        const bytes = new Uint8Array(16);
        globalThis.crypto.getRandomValues(bytes);
        return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch {   }
    return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  })();
  let commentTokenClaimed = typeof handoff?.commentToken === "string" && handoff.commentToken.length > 0
    ? Boolean(handoff.commentTokenClaimed)
    : false;
  function claimCommentToken() {
    if (commentTokenClaimed) return null;
    commentTokenClaimed = true;
    return commentToken;
  }
  function isValidCommentToken(candidate) {
    return typeof candidate === "string" && candidate.length > 0 && candidate === commentToken;
  }
  globalThis.__floatpromptTeardown = (opts = {}) => {
    const isHandoff = Boolean(opts && opts.handoff === true);
    const preservedDelegate = isHandoff && delegate && typeof delegate.set === "function" ? delegate : null;
    delegate = null;
    booted = false;
    document.removeEventListener?.("DOMContentLoaded", boot);
    document.removeEventListener?.("visibilitychange", onVisibility);
    globalThis.removeEventListener?.("focus", onFocus);
    globalThis.removeEventListener?.("blur", onBlur);
    const activeSocket = ws;
    ws = null; linked = false; agentSessionActive = false;
    try { activeSocket?.close?.(); } catch {   }
    capture = null; inkView = false; pendingShots.clear();
    listeners.length = 0;
    try { globalThis.__floatpromptContentTeardown?.(); } catch {   }
    try { (globalThis.window || globalThis)?.[Symbol.for("floatprompt.pageErrors.uninstall")]?.(); } catch {   }
    unmountOwnIndicator();
    stopPanelStateBridge();
    globalThis.FloatPromptForms?.stopLiveValidation?.();
    globalThis.FloatPromptLiveDial?.cleanup?.();
    if (isHandoff) {
      if (preservedDelegate) {
        globalThis.__floatpromptIndicator = preservedDelegate;
      }
      try {
        Object.defineProperty(globalThis, HANDOFF_SLOT, {
          value: {
            commentToken,
            commentTokenClaimed,
            restoredIndicator: Boolean(preservedDelegate),
          },
          configurable: true,
          writable: true,
          enumerable: false,
        });
      } catch {   }
    } else {
      try { delete globalThis[HANDOFF_SLOT]; } catch {   }
    }
    delete globalThis.FloatPromptPageBridge;
    delete globalThis.FloatPromptPageInk;
    delete globalThis.FloatPromptPageErrors;
    delete globalThis.FloatPromptForms;
    delete globalThis.FloatPromptLiveDial;
    delete globalThis.FloatPromptIndicator;
    delete globalThis.FloatPromptCore;
    delete globalThis.__floatpromptClient;
    delete globalThis.__floatPromptCaptureV1;
    delete globalThis.__floatpromptContentTeardown;
    delete globalThis.__FLOATPROMPT_VIA_PACKAGE__;
    delete globalThis.__FLOATPROMPT_EXTENSION__;
  };
  globalThis.FloatPromptPageBridge = Object.freeze({
    chrome: shim, version: BUILD, build: BUILD, attachIndicator, identify, reconnect,
    claimCommentToken, isValidCommentToken,
    get linked() { return linked; },
    get state() { return indicatorState; },
  });
})();
(function (chrome) {
(() => {
  if (globalThis.__floatPromptCaptureV1) return;
  globalThis.__floatPromptCaptureV1 = true;
  const C = globalThis.FloatPromptCore;
  const documentId = C.uuid();
  const ids = new WeakMap();
  let nextId = 1;
  let sessionId = null;
  let clockOffsetMs = 0;
  let lifecycleOperation = 0;
  let operationSessionId = null;
  const lifecycles = new Map();
  let active = false;
  let point = null;
  let startPoint = null;
  let hover = null;
  let outline = null;
  let captureTag = null;
  const tagSizes = new Map();
  const SVG_NS = "http://www.w3.org/2000/svg";
  const OVERLAY_RESET = { margin: "0", padding: "0", border: "0", outline: "none", maxWidth: "none", maxHeight: "none", minWidth: "0",
    minHeight: "0", transform: "none", filter: "none", opacity: "1", visibility: "visible", boxShadow: "none", pointerEvents: "none" };
  const REPLACED = new Set(["IMG", "VIDEO", "CANVAS", "IFRAME", "EMBED", "OBJECT", "PICTURE", "INPUT", "SELECT", "TEXTAREA"]);
  let outlineFill = null;
  let outlineLine = null;
  let outlineShown = null;
  let reducedMotion = null;
  let imageFeedback = null;
  let bluePause = null;
  const pointerGate = C.pointingGate();
  let speechUntil = -Infinity;
  let raf = null;
  let timer = null;
  let scheduledAt = Infinity;
  let contentDirty = true;
  let lastFingerprintAt = 0;
  let lastPaint = null;
  let includeImages = false;
  let quietCapture = false;
  let contextSessionId = null;
  let scrollGeneration = 0;
  let previousPointer = null;
  let lastPointerAt = 0;
  let lastScrollAt = -Infinity;
  let lastFrame = 0;
  let currentURL = location.href;
  const pendingMessages = new Set();
  const pendingClicks = new Map();
  const MAX_PENDING_MESSAGES = 256;
  let channelFailed = false;
  let releaseChannelFailure = () => {};
  let channelFailure = Promise.resolve();
  let forgetOwed = () => {};
  let owedForgotten = new Promise((resolve) => { forgetOwed = resolve; });
  const onPageShow = (event) => {
    if (!event.isTrusted || !event.persisted) return;
    pendingMessages.clear(); forgetOwed();
    owedForgotten = new Promise((resolve) => { forgetOwed = resolve; });
  };
  addEventListener("pageshow", onPageShow);
  const now = () => performance.timeOrigin + performance.now() + clockOffsetMs;
  const MIN_TICK_MS = 32;
  const IDLE_TICK_MS = 200;
  const FINGERPRINT_MS = 1000;
  const DWELL_MS = 600;
  const LIVE_TEXT_CHANGES = 2;
  const MOTION_TICK_MS = 33, MOTION_HOLD_MS = 1500, MOTION_SAMPLES = 90;
  const SCROLL_EMIT_MS = 100;
  const INTERACTIVE = "button, select, input, textarea, a, [role=button], [role=combobox], [role=checkbox]";
  const TEXT_WALK_NODES = 200;
  const ANCHOR_DEPTH = 10;
  const CANDIDATE_NODES = 80;
  const TOP_PROBE_STEP = 16, TOP_PROBE_MIN = 160;
  const SCROLLING_MS = 350;
  const VISUAL_PROBE_MS = 200;
  const SPEECH_WINDOW_MS = 2000;
  const PENDING_STILL_MS = 5000;
  const VALUE_QUIET_MS = 250;
  const RESIZE_QUIET_MS = 250;
  const DRAG_CLICK_MS = 400;
  const DRAG_START_PX = 6;
  const PAGE_ERROR_REPEAT_MS = 2000, PAGE_ERROR_DETAIL_CHARS = 4000;
  const VISUAL_KEY_CHARS = 8192;
  const SIBLING_SCAN = 32;
  const SCOPE_DEPTH = 12;
  const BIG_CONTAINER = 12;
  const TAG_SIZES = 64;
  const CSS_PATH = globalThis.CSS?.supports?.("d", 'path("M0 0")') === true;
  const UNREAD_TEXT = new Set(["SCRIPT", "STYLE", "NOSCRIPT"]);
  const OBSERVED_ATTRIBUTES = ["id", "class", "style", "hidden", "disabled", "role", "name", "type", "alt", "title", "placeholder",
    "open", "checked", "selected", "value", "src", "width", "height", "aria-label", "aria-expanded", "aria-selected",
    "aria-pressed", "aria-checked", "aria-current", "aria-hidden", "aria-disabled", "data-state", "data-word-id",
    "data-event-id", "data-keyframe", "data-camera", "data-testid", "data-test", "data-qa", "data-cy"];
  const selectorStore = C.selectorCache();
  const selectorAttribute = (name) => name === "id" || name === "class" || name?.startsWith("data-");
  let scrollEmitTimer = null;
  const idFor = (element) => { if (!ids.has(element)) ids.set(element, `${documentId}:n${nextId++}`); return ids.get(element); };
  const parentOf = (element) => element.parentElement || (element.getRootNode() instanceof ShadowRoot ? element.getRootNode().host : null);
  function resetChannel() {
    if (channelFailed && pendingMessages.size) throw new Error("Browser capture is still recovering. Reload this page before starting again.");
    channelFailed = false;
    channelFailure = new Promise((resolve) => { releaseChannelFailure = resolve; });
  }
  function failChannel(code, message) {
    if (channelFailed) return;
    channelFailed = true;
    haltObservation();
    releaseChannelFailure();
    try {
      void chrome.runtime.sendMessage({ to: "background", type: "capture.error", sessionId,
        payload: { documentId, url: location.href, code, message } }).catch(() => {});
    } catch {   }
  }
  function send(type, payload) {
    if (!sessionId || channelFailed) return Promise.resolve();
    if (pendingMessages.size >= MAX_PENDING_MESSAGES) {
      failChannel("browser-backpressure", "Browser capture stopped because its message channel stalled. Some browser evidence may be incomplete.");
      return Promise.resolve();
    }
    let task;
    try {
      task = chrome.runtime.sendMessage({ to: "background", type, sessionId,
        payload: { documentId, url: location.href, ...payload } }).catch(() => {
          failChannel("browser-channel-unavailable", "Browser capture stopped because its message channel became unavailable. Some browser evidence may be incomplete.");
        });
    } catch {
      failChannel("browser-channel-unavailable", "Browser capture stopped because its extension context became unavailable. Reload the page before starting again.");
      return Promise.resolve();
    }
    pendingMessages.add(task); void task.finally(() => pendingMessages.delete(task)); return task;
  }
  const emit = (kind, payload = {}) => send("capture.event", { kind, browserTimeMs: now(), ...payload });
  function isOurs(element) { return Boolean(element && (element === outline || element.closest?.("[data-floatprompt-overlay]"))); }
  function isPanelControl(element) { return Boolean(element && !isOurs(element) && element.closest?.("[data-floatprompt]")); }
  function isPrivate(element) { return Boolean(element && element.closest?.("[data-floatprompt-private]")); }
  function privateRegions() {
    const out = [];
    let nodes;
    try { nodes = document.querySelectorAll("[data-floatprompt-private]"); } catch { return out; }
    for (const node of nodes) {
      if (out.length >= 64) break;
      if (!(node instanceof Element) || isOurs(node)) continue;
      const r = node.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
      out.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
    return out;
  }
  const isOverlayNode = (node) => node instanceof Element && isOurs(node);
  function atPoint(x, y) {
    let el = document.elementFromPoint(x, y);
    const visited = new Set();
    while (el && !visited.has(el)) {
      visited.add(el);
      let root;
      try { root = chrome.dom?.openOrClosedShadowRoot(el) || el.shadowRoot; } catch { root = el.shadowRoot; }
      const deep = root?.elementFromPoint?.(x, y);
      if (!deep || deep === el) break;
      el = deep;
    }
    return el && !isOurs(el) ? el : null;
  }
  function label(element) {
    const tag = element.tagName.toLowerCase();
    if (isPrivate(element)) return `${tag} [private]`;
    const name = element.getAttribute("aria-label") || element.getAttribute("alt") ||
      element.getAttribute("placeholder") || (element.childElementCount > BIG_CONTAINER ? element.id : boundedText(element, 75));
    const prefix = isPanelControl(element) ? "FloatPrompt panel " : "";
    return C.max(`${prefix}${tag}${name ? ` “${name}”` : ""}`, 110);
  }
  function boundedText(element, length) {
    if (isPrivate(element)) return "";
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (node) =>
      node.nodeType === Node.ELEMENT_NODE && (UNREAD_TEXT.has(node.tagName) || node === outline || node.hasAttribute("data-floatprompt-overlay") || node.hasAttribute("data-floatprompt-private"))
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let text = "", steps = 0, node;
    while (steps++ < TEXT_WALK_NODES && text.length < length && (node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) text += ` ${node.textContent.slice(0, length - text.length)}`;
    }
    return C.max(text, length);
  }
  const fingerprintAttributes = (element) => ["id", "class", "role", "data-word-id", "data-event-id", "data-keyframe", "data-camera", "aria-label"]
    .map((key) => C.max(element.getAttribute(key), 220)).join("|");
  const fingerprint = (element) => `${label(element)}|${fingerprintAttributes(element)}`;
  const escapeCSS = (s) => CSS.escape(String(s));
  const SELECTOR_CHECKS = { compute: (element) => computeSelector(element), matches: (element, selector) => element.matches(selector),
    unique: (element, selector) => { const all = element.getRootNode().querySelectorAll(selector); return all.length === 1 && all[0] === element; },
    volatile: (element, selector) => selector.includes("[") || element.getRootNode() !== document };
  const uniqueSelector = (element, cached = false) => selectorStore.get(element, cached, SELECTOR_CHECKS);
  function computeSelector(element) {
    const root = element.getRootNode();
    const matches = (selector) => {
      try { if (!element.matches(selector)) return false; const all = root.querySelectorAll(selector); return all.length === 1 && all[0] === element; }
      catch { return false; }
    };
    if (element.id && matches(`#${escapeCSS(element.id)}`)) return `#${escapeCSS(element.id)}`;
    for (const name of ["data-testid", "data-test", "data-qa", "data-cy", "data-word-id", "data-event-id", "data-keyframe"]) {
      const value = element.getAttribute(name);
      if (value && value.length < 180) {
        const selector = `[${name}="${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\a ")}"]`;
        if (matches(selector)) return selector;
      }
    }
    const own = dataHook(element);
    if (own && matches(own)) return own;
    const step = (node) => {
      const tag = node.tagName.toLowerCase();
      const parent = node.parentElement || (node.parentNode instanceof ShadowRoot ? node.parentNode : null);
      const same = parent ? Array.from(parent.children).filter((x) => x.tagName === node.tagName) : [];
      return same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag;
    };
    for (let anchor = element.parentElement, depth = 0; anchor && anchor !== document.body && anchor !== document.documentElement && depth < ANCHOR_DEPTH;
      anchor = anchor.parentElement, depth++) {
      const key = anchor.id && !looksGenerated(anchor.id) ? `#${escapeCSS(anchor.id)}` : dataHook(anchor);
      if (!key) continue;
      const chain = [];
      for (let node = element; node && node !== anchor; node = node.parentElement) chain.unshift(step(node));
      const scoped = `${key} > ${chain.join(" > ")}`;
      if (chain.length <= 5 && matches(scoped)) return scoped;
    }
    const parts = [];
    let current = element;
    while (current && parts.length < 7) {
      let part = current.tagName.toLowerCase();
      const classes = Array.from(current.classList || []).filter((x) => x.length < 80).slice(0, 2);
      if (classes.length) part += classes.map((c) => `.${escapeCSS(c)}`).join("");
      const parent = current.parentElement || (current.parentNode instanceof ShadowRoot ? current.parentNode : null);
      const siblings = parent ? Array.from(parent.children).filter((x) => x.tagName === current.tagName) : [];
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      parts.unshift(part);
      const selector = parts.join(" > ");
      if (matches(selector)) return selector;
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  const ROLE_OF = { A: "link", BUTTON: "button", INPUT: "input", SELECT: "select", TEXTAREA: "textbox", IMG: "image",
    H1: "heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading", NAV: "navigation",
    HEADER: "banner", FOOTER: "contentinfo", MAIN: "main", FORM: "form", LABEL: "label", SUMMARY: "summary" };
  const STABLE_ATTRIBUTES = ["data-testid", "data-test", "data-qa", "data-cy", "data-component", "data-section", "data-block"];
  const looksGenerated = (value) => /\d{4,}|^[a-f0-9-]{10,}$|^:r[0-9a-z]+:$|__|^(css|sc|jsx|emotion)-/i.test(value);
  const NOT_HOOKS = /^data-(state|open|active|disabled|highlighted|selected|checked|orientation|side|align|placement|motion|swipe|focus|hover|pressed|expanded|value|index|theme|mode|loaded|visible|testid-auto|reactroot|reactid|v-|radix|headlessui|floating|aria|floatprompt|word-id|event-id|keyframe|camera|n-|turbo|sentry|gtm|ga|analytics|track)/i;
  function dataHook(element) {
    const attributes = Array.from(element.attributes || []);
    const ordered = [...STABLE_ATTRIBUTES.map((name) => attributes.find((a) => a.name === name)).filter(Boolean),
      ...attributes.filter((a) => a.name.startsWith("data-") && !STABLE_ATTRIBUTES.includes(a.name))];
    for (const attribute of ordered) {
      const { name, value } = attribute;
      if (NOT_HOOKS.test(name) || name.length > 40 || looksGenerated(name)) continue;
      if (!value) return `[${name}]`;
      if (value.length < 80 && !looksGenerated(value) && !/[\s{}]/.test(value)) return `[${name}="${value.replace(/"/g, '\\"')}"]`;
      return `[${name}]`;
    }
    return null;
  }
  function stableAnchor(element) {
    if (element.id && !looksGenerated(element.id)) return `#${escapeCSS(element.id)}`;
    return dataHook(element);
  }
  function accessibleName(element) {
    const own = element.getAttribute("aria-label") || element.getAttribute("alt") || element.getAttribute("title")
      || element.getAttribute("placeholder") || (element.labels?.[0] ? boundedText(element.labels[0], 40) : "");
    return C.max((own || boundedText(element, 40)).replace(/\s+/g, " ").trim(), 40);
  }
  function stableLocator(element) {
    if (element === document.body || element === document.documentElement) return null;
    const anchor = stableAnchor(element);
    if (anchor) return anchor;
    const role = element.getAttribute("role") || ROLE_OF[element.tagName];
    const name = accessibleName(element);
    const own = role && name ? `${role} “${name}”` : name && element.childElementCount <= 3 ? `${element.tagName.toLowerCase()} “${name}”` : null;
    let parent = parentOf(element), scope = null;
    for (let i = 0; parent && parent !== document.body && parent !== document.documentElement && i < SCOPE_DEPTH && !scope; i++, parent = parentOf(parent)) {
      scope = stableAnchor(parent);
    }
    if (own) return scope ? `${scope} › ${own}` : own;
    return scope ? `${scope} › ${element.tagName.toLowerCase()}` : null;
  }
  function attributes(element) {
    const names = ["id", "class", "role", "aria-label", "name", "type", "alt", "title"];
    const own = {};
    for (const name of names) { const value = element.getAttribute(name); if (value) own[name] = C.max(value, 220); }
    return own;
  }
  function pageSource(element) {
    let reply = "";
    const listen = (event) => { if (typeof event.detail === "string") reply = event.detail; };
    try {
      element.addEventListener("floatprompt:react-name", listen, { once: true });
      element.dispatchEvent(new CustomEvent("floatprompt:react-probe", { bubbles: true, composed: true }));
    } catch {   }
    element.removeEventListener("floatprompt:react-name", listen);
    if (!reply) return {};
    let found;
    try { found = JSON.parse(C.max(reply, 4000)); } catch { found = { names: reply }; }
    if (!found || typeof found !== "object") return {};
    const out = {};
    if (typeof found.names === "string" && found.names) out.react = C.max(found.names, 120);
    if (["vue", "svelte"].includes(found.framework)) out.framework = found.framework;
    const source = found.source;
    if (source && typeof source.file === "string" && source.file && !C.secretValue(source.file)) {
      const whole = (n) => Number.isInteger(n) && n > 0 && n < 1e7 ? n : undefined;
      const line = whole(source.line), column = whole(source.column);
      out.source = { file: C.max(source.file, 240), ...(line ? { line } : {}), ...(line && column ? { column } : {}),
        via: ["debug-source", "owner-stack", "url", "vue-file", "svelte-meta"].includes(source.via) ? source.via : "unknown" };
    }
    const secretField = (props) => String(props.type || "").toLowerCase() === "password"
      || /password|one-time-code/i.test(String(props.autoComplete || props.autocomplete || ""));
    let holdsPassword = true;
    try { holdsPassword = element.matches('input[type="password" i]') || Boolean(element.querySelector('input[type="password" i]')); } catch {   }
    if (found.props && typeof found.props === "object" && !secretField(found.props) && !holdsPassword) {
      const props = {};
      for (const [name, value] of Object.entries(found.props).slice(0, 8)) {
        if (!/^[A-Za-z_$][\w$]{0,40}$/.test(name) || /^(value|defaultValue|defaultvalue)$/.test(name)
          || C.secretName(`data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`)) continue;
        if (typeof value === "string") { if (!C.secretValue(value)) props[name] = C.max(value, 80); }
        else if ((typeof value === "number" && Number.isFinite(value)) || typeof value === "boolean") props[name] = value;
      }
      if (Object.keys(props).length) out.props = props;
    }
    return out;
  }
  function warmSource(element) {
    try { element.dispatchEvent(new CustomEvent("floatprompt:source-warm", { bubbles: true, composed: true })); } catch {   }
  }
  function selectorFields(element, cached = false) {
    const shadowHosts = [];
    let root = element.getRootNode();
    while (root instanceof ShadowRoot && shadowHosts.length < 8) {
      shadowHosts.unshift({ selector: uniqueSelector(root.host, cached), mode: root.mode, tag: root.host.tagName.toLowerCase() });
      root = root.host.getRootNode();
    }
    const locator = stableLocator(element);
    return { selector: uniqueSelector(element, cached), ...(locator ? { locator } : {}), ...pageSource(element),
      selectorScope: element.getRootNode() instanceof ShadowRoot ? "shadow-root" : "document", shadowHosts };
  }
  const withSelectors = (target, element) => target.selector === undefined ? { ...target, ...selectorFields(element, true) } : target;
  function liveState(element) {
    const out = {};
    let node = element, opacity = 1;
    for (let i = 0; node && node !== document.documentElement && i < 8; i++, node = parentOf(node)) {
      const computed = getComputedStyle(node);
      const value = Number(computed.opacity);
      if (Number.isFinite(value)) opacity *= value;
      if (!out.position && (computed.position === "fixed" || computed.position === "sticky")) out.position = i === 0 ? computed.position : `inside ${computed.position}`;
      if (i === 0) {
        if (computed.transform && computed.transform !== "none") out.transform = C.max(computed.transform, 90);
        if (computed.visibility === "hidden") out.hidden = true;
      }
    }
    if (opacity < 0.995) out.opacity = Math.round(opacity * 100) / 100;
    const moving = [];
    node = element;
    for (let i = 0; node && i < 3; i++, node = parentOf(node)) {
      let running = [];
      try { running = node.getAnimations ? node.getAnimations() : []; } catch { running = []; }
      for (const animation of running) {
        if (animation.playState !== "running") continue;
        const what = animation.transitionProperty ? `transitioning ${animation.transitionProperty}`
          : animation.animationName ? `animating ${animation.animationName}` : "animating";
        const entry = i === 0 ? what : `${what} (ancestor)`;
        if (!moving.includes(entry) && moving.length < 4) moving.push(C.max(entry, 60));
      }
    }
    if (moving.length) out.motion = moving;
    const media = element.closest?.("video, audio");
    if (media && Number.isFinite(media.currentTime)) {
      out.media = { currentTime: Math.round(media.currentTime * 100) / 100, paused: media.paused,
        ...(Number.isFinite(media.duration) ? { duration: Math.round(media.duration * 100) / 100 } : {}) };
    }
    return out;
  }
  function linkTarget(element) {
    const link = element.closest?.("a[href]");
    if (!link || (link !== element && !link.contains(element))) return null;
    try {
      const url = new URL(link.getAttribute("href"), location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search && url.hash) return C.max(url.hash, 120);
      if (url.origin === location.origin) return C.max(C.safeURL(url.pathname + url.search + url.hash), 160);
      return C.max(C.safeURL(url.href), 200);
    } catch { return null; }
  }
  function snapshot(element, full = true, selectors = true) {
    const rect = element.getBoundingClientRect();
    const ancestry = [];
    let p = element;
    for (let i = 0; p && i < 5; i++, p = parentOf(p)) {
      ancestry.push({ tag: p.tagName.toLowerCase(), label: label(p), attributes: attributes(p),
        data: C.identifyingData(Array.from(p.attributes, (a) => [a.name, a.value])) });
    }
    const style = {};
    if (full) {
      const computed = getComputedStyle(element);
      for (const name of C.STYLE_NAMES) style[name] = C.max(computed.getPropertyValue(name), 140);
    }
    const priv = isPrivate(element);
    const panelCtrl = isPanelControl(element);
    return { id: idFor(element), snapshotId: C.uuid(), capturedAtMs: now(),
      documentId, url: location.href, tag: element.tagName.toLowerCase(), label: label(element),
      ...(panelCtrl ? { panelControl: true } : {}),
      ...(priv ? { private: true } : {}),
      ...(selectors && !priv ? selectorFields(element) : {}),
      path: [...ancestry].reverse().map((a) => a.attributes.id ? `#${a.attributes.id}` : a.tag).join(" > "),
      text: priv ? "" : boundedText(element, 700), attributes: priv ? {} : attributes(element), data: priv ? {} : (ancestry[0]?.data || {}),
      ancestors: ancestry.slice(1), style, state: liveState(element), ...(() => { const href = priv ? null : linkTarget(element); return href ? { href } : {}; })(),
      box: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scrollX, scrollY },
      frame: { isTop: window === window.top, coordinates: "frame-viewport-css-pixels" } };
  }
  function visualCandidates(element, t, at = point) {
    if (!element || !at) return [];
    const control = element.closest(INTERACTIVE) || element;
    const root = control.getRootNode();
    const parent = control.parentElement || (root instanceof ShadowRoot ? root : null);
    const container = parent && !["BODY", "HTML"].includes(parent.tagName) ? parent : control;
    if (["BODY", "HTML"].includes(container.tagName)) return [];
    const queue = Array.prototype.slice.call(container.children, 0, SIBLING_SCAN);
    const candidates = [];
    let visited = 0;
    while (queue.length && visited++ < CANDIDATE_NODES && candidates.length < 3) {
      const node = queue.shift();
      if (isOurs(node)) continue;
      const interactive = node.matches(INTERACTIVE);
      const decorative = node.matches("svg, img, canvas, video, span, i, [role=img], [aria-hidden=true]");
      if (node !== element && decorative) {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && at.x >= rect.left && at.x <= rect.right && at.y >= rect.top && at.y <= rect.bottom) {
          const style = getComputedStyle(node);
          if (style.pointerEvents === "none" && style.visibility !== "hidden" && style.display !== "none") {
            candidates.push({ ...snapshot(node), provenance: "geometry", reason: "pointer-events-none",
              actualHitTargetId: idFor(element), observedAtMs: t, point: { ...at } });
            continue;
          }
        }
      }
      if (!interactive) {
        queue.push(...Array.prototype.slice.call(node.children, 0, Math.max(0, CANDIDATE_NODES - visited - queue.length)));
      }
    }
    return candidates;
  }
  function captureVisualCandidates(t) {
    if (!hover?.captured) return;
    if (hover.visualCandidates.length >= 3) { hover.visualDirty = false; return; }
    if (t - hover.lastVisualProbe < VISUAL_PROBE_MS) return;
    hover.visualDirty = false;
    hover.lastVisualProbe = t;
    const found = visualCandidates(hover.element, t).filter((candidate) => !hover.visualCandidates.some((old) => old.id === candidate.id));
    hover.visualCandidates.push(...found.slice(0, 3 - hover.visualCandidates.length));
    if (found.length) void emit("hover", { intervalId: hover.intervalId, stage: "visual", x: point.x, y: point.y,
      ...C.hoverInterval(hover.start, t, hover.scrolling, hover.travel), target: hoverTarget(hover),
      visualCandidates: [...hover.visualCandidates], scrollX, scrollY });
  }
  function makeOutline() {
    if (outline?.isConnected) return;
    outline = document.createElementNS(SVG_NS, "svg");
    outline.setAttribute("data-floatprompt-overlay", "");
    outline.setAttribute("aria-hidden", "true");
    Object.assign(outline.style, OVERLAY_RESET, { position: "fixed", zIndex: "2147483647", overflow: "visible", display: "none",
      left: "0px", top: "0px", width: "0px", height: "0px", contain: "strict" });
    outlineFill = document.createElementNS(SVG_NS, "path");
    outlineLine = document.createElementNS(SVG_NS, "path");
    for (const part of [outlineFill, outlineLine]) Object.assign(part.style, { pointerEvents: "none", stroke: "none", opacity: "1" });
    Object.assign(outlineFill.style, { fill: `rgba(10, 132, 255, ${C.OUTLINE.fillOpacity})` });
    Object.assign(outlineLine.style, { fill: C.OUTLINE.color, fillRule: "evenodd" });
    outline.append(outlineFill, outlineLine);
    outlineShown = null;
    (document.documentElement || document.body).append(outline);
  }
  function makeCaptureTag() {
    if (captureTag?.isConnected) return;
    const O = C.OUTLINE;
    captureTag = document.createElement("div");
    captureTag.setAttribute("data-floatprompt-overlay", "");
    Object.assign(captureTag.style, OVERLAY_RESET, { position: "fixed", zIndex: "2147483647", boxSizing: "border-box", display: "none",
      height: `${O.tagHeight}px`, padding: `${O.tagPaddingY}px ${O.tagPaddingX}px`, borderRadius: `${O.tagRadius}px`, background: O.color, color: "#fff", whiteSpace: "nowrap",
      font: `500 ${O.tagFontSize}px/${O.tagLineHeight}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`,
      letterSpacing: "normal", textTransform: "none", textAlign: "left", webkitFontSmoothing: "antialiased", contain: "layout style paint" });
    (document.documentElement || document.body).append(captureTag);
  }
  function prefersReducedMotion() {
    reducedMotion ??= globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") || null;
    return Boolean(reducedMotion?.matches);
  }
  function isBoxless(element, style) {
    if (REPLACED.has(element.tagName)) return false;
    const clear = (c) => c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
    return clear(style.backgroundColor) && style.backgroundImage === "none" && style.boxShadow === "none" &&
      ["Top", "Right", "Bottom", "Left"].every((k) => parseFloat(style[`border${k}Width`]) === 0 || style[`border${k}Style`] === "none");
  }
  function visibleRadii(element, rect, boxless, own) {
    const radii = own.map((r) => [...r]);
    let node = element.parentElement;
    for (let depth = 0; node && depth < 8 && node !== document.body && node !== document.documentElement; depth++, node = node.parentElement) {
      const r = node.getBoundingClientRect();
      const touching = [[rect.left - r.left, rect.top - r.top], [r.right - rect.right, rect.top - r.top],
        [r.right - rect.right, r.bottom - rect.bottom], [rect.left - r.left, r.bottom - rect.bottom]].map(([dx, dy]) => Math.abs(dx) <= 1 && Math.abs(dy) <= 1);
      if (!touching.some(Boolean)) break;
      const cs = getComputedStyle(node);
      const clips = [cs.overflowX, cs.overflowY].some((v) => v !== "visible") || cs.clipPath !== "none";
      if (!clips && !(boxless && !isBoxless(node, cs))) continue;
      const theirs = C.cornerRadii([cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius], r.width, r.height);
      theirs.forEach(([x, y], k) => { if (touching[k] && x > 0 && y > 0) radii[k] = [Math.max(radii[k][0], x), Math.max(radii[k][1], y)]; });
    }
    return C.fitRadii(radii, rect.width, rect.height);
  }
  let glideFrame = null, drawnShape = null;
  function drawShape(shape) {
    if (!outline || !outlineLine || !outlineFill) return;
    const { outer, inner } = shape;
    Object.assign(outline.style, { display: "block", left: `${outer.x}px`, top: `${outer.y}px`, width: `${outer.w}px`, height: `${outer.h}px` });
    const innerPath = C.outlinePath(inner.x - outer.x, inner.y - outer.y, inner.w, inner.h, inner.r);
    outlineLine.setAttribute("d", `${C.outlinePath(0, 0, outer.w, outer.h, outer.r)}${innerPath}`);
    outlineFill.setAttribute("d", innerPath);
    drawnShape = shape;
  }
  function stopGlide() { if (glideFrame !== null) cancelAnimationFrame(glideFrame); glideFrame = null; }
  function easeInOut(p) {
    let u = p;
    for (let i = 0; i < 8; i++) {
      const x = 3 * (1 - u) * (1 - u) * u * 0.42 + 3 * (1 - u) * u * u * 0.58 + u * u * u - p;
      const dx = 3 * (1 - u) * (1 - u) * 0.42 + 6 * (1 - u) * u * 0.16 + 3 * u * u * 0.42;
      if (Math.abs(x) < 1e-5 || dx === 0) break;
      u = Math.min(1, Math.max(0, u - x / dx));
    }
    return 3 * (1 - u) * u * u + u * u * u;
  }
  function glide(to, moving) {
    stopGlide();
    const from = drawnShape;
    if (!moving || !from) { drawShape(to); return; }
    const start = performance.now(), ms = C.OUTLINE.move * 1000;
    const mix = (a, b, t) => a + (b - a) * t;
    const box = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t),
      r: a.r.map((corner, i) => corner.map((v, k) => mix(v, b.r[i][k], t))) });
    const step = (time) => {
      const p = Math.min(1, Math.max(0, (time - start) / ms)), t = easeInOut(p);
      drawShape(p >= 1 ? to : { outer: box(from.outer, to.outer, t), inner: box(from.inner, to.inner, t) });
      glideFrame = p < 1 ? requestAnimationFrame(step) : null;
    };
    glideFrame = requestAnimationFrame(step);
  }
  function hideOverlay() {
    stopGlide();
    if (outline) outline.style.display = "none";
    if (captureTag) captureTag.style.display = "none";
    outlineShown = null;
  }
  function paint(element, deliberate) {
    if (!active) return;
    if (imageFeedback && now() >= imageFeedback.until) {
      imageFeedback = imageFeedback.status === "pending" ? { ...imageFeedback, status: null, until: Infinity } : null;
    }
    makeOutline();
    if (quietCapture || bluePause || pointerGate.held) { if (lastPaint !== null) hideOverlay(); lastPaint = null; return; }
    if (!element) {
      if (lastPaint !== null) hideOverlay();
      lastPaint = null; return;
    }
    const feedback = imageFeedback && (imageFeedback.targetId === idFor(element) || imageFeedback.overId === idFor(element)) &&
      (!imageFeedback.intervalId || imageFeedback.intervalId === hover?.intervalId) ? imageFeedback.status : null;
    const rect = element.getBoundingClientRect();
    const root = document.documentElement;
    const view = { x: 0, y: 0, width: Math.min(innerWidth, root?.clientWidth || innerWidth), height: Math.min(innerHeight, root?.clientHeight || innerHeight) };
    const next = { element, x: rect.left, y: rect.top, width: rect.width, height: rect.height, vw: view.width, vh: view.height, deliberate, feedback,
      diskFull: feedback ? imageFeedback?.diskFull === true : false };
    if (lastPaint && Object.keys(next).every((key) => lastPaint[key] === next[key])) return;
    lastPaint = next;
    const O = C.OUTLINE, style = getComputedStyle(element);
    const boxless = isBoxless(element, style);
    const radii = visibleRadii(element, rect, boxless, C.cornerRadii([style.borderTopLeftRadius, style.borderTopRightRadius,
      style.borderBottomRightRadius, style.borderBottomLeftRadius], rect.width, rect.height));
    const G = C.outlineGeometry({ x: rect.left, y: rect.top, w: rect.width, h: rect.height }, "element", radii, boxless, view);
    const { outer, inner } = G;
    const moving = outlineShown !== null && outlineShown !== element && O.move > 0 && !prefersReducedMotion();
    outline.setAttribute("data-stage", feedback || (deliberate ? "dwell" : "hover"));
    if (CSS_PATH) {
      const ease = `${O.move}s ease-in-out`;
      outline.style.transition = moving ? ["left", "top", "width", "height"].map((p) => `${p} ${ease}`).join(", ") : "none";
      outlineLine.style.transition = outlineFill.style.transition = moving ? `d ${ease}` : "none";
      const innerPath = C.outlinePath(inner.x - outer.x, inner.y - outer.y, inner.w, inner.h, inner.r);
      Object.assign(outline.style, { display: "block", left: `${outer.x}px`, top: `${outer.y}px`, width: `${outer.w}px`, height: `${outer.h}px` });
      outlineLine.style.d = `path("${C.outlinePath(0, 0, outer.w, outer.h, outer.r)}${innerPath}")`;
      outlineFill.style.d = `path("${innerPath}")`;
    } else glide({ outer, inner }, moving);
    outlineShown = element;
    const TAG = { captured: O.text, reused: O.reusedText, skipped: imageFeedback?.diskFull ? O.diskFullText : O.notCapturedText };
    if (TAG[feedback]) {
      makeCaptureTag();
      const text = TAG[feedback];
      captureTag.textContent = text;
      let size = tagSizes.get(text);
      if (!size) {
        Object.assign(captureTag.style, { display: "block", visibility: "hidden", left: "0px", top: "0px" });
        size = { w: captureTag.offsetWidth, h: captureTag.offsetHeight || O.tagHeight };
        if (size.w > 0 && tagSizes.size < TAG_SIZES) tagSizes.set(text, size);
      }
      const at = C.tagPlacement(G, size.w, size.h, view);
      Object.assign(captureTag.style, { display: "block", left: `${at.x}px`, top: `${at.y}px`, visibility: "visible" });
      captureTag.setAttribute("data-at", at.at); captureTag.setAttribute("data-align", at.align);
    } else if (captureTag) captureTag.style.display = "none";
  }
  function hoverTarget(h) {
    if (h.targetStale) { h.target = snapshot(h.element, h.captured, h.captured); h.targetStale = false; }
    return h.target;
  }
  function closeHover(t) {
    if (!hover) return;
    const old = hover; hover = null;
    if (imageFeedback?.targetId === old.target.id && !imageFeedback.drag) imageFeedback = null;
    void emit("hover", { browserTimeMs: t, intervalId: old.intervalId, stage: "end", x: old.lastPoint.x, y: old.lastPoint.y,
      ...C.hoverInterval(old.start, t, old.scrolling, old.travel), target: withSelectors(hoverTarget(old), old.element),
      ...(old.visualCandidates.length ? { visualCandidates: old.visualCandidates } : {}),
      ...(old.motion?.length > 1 ? { motion: old.motion } : {}),
      scrollX, scrollY });
  }
  function sampleMotion(h, t, scrolling) {
    if (scrolling) return;
    const r = h.element.getBoundingClientRect();
    const round = (v) => Math.round(v * 10) / 10;
    const box = { t: Math.round(t), x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
    const last = h.motion?.[h.motion.length - 1];
    if (!last) { h.motion = [box]; return; }
    if (["x", "y", "w", "h"].every((k) => Math.abs(box[k] - last[k]) < 0.5)) return;
    if (h.motion.length < MOTION_SAMPLES) h.motion.push(box);
    h.motionUntil = t + MOTION_HOLD_MS;
  }
  function visualKey(target, element) {
    const ordered = (object, limit) => Object.fromEntries(Object.entries(object || {})
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, C.max(value, limit)]));
    const state = { focused: element.matches(":focus") };
    if (element.matches("input:not([type=password]), textarea, select")) state.value = C.max(element.value, 240);
    if (element.matches("input[type=checkbox], input[type=radio]")) state.checked = Boolean(element.checked);
    if (element.matches("select")) state.selectedIndex = element.selectedIndex;
    if (element.hasAttribute("aria-expanded")) state.ariaExpanded = C.max(element.getAttribute("aria-expanded"), 20);
    const encode = (compact) => JSON.stringify({ text: C.max(target.text, compact ? 160 : 700), label: C.max(target.label, compact ? 80 : 110),
      attributes: ordered(target.attributes, compact ? 24 : 220), style: ordered(target.style, compact ? 24 : 140),
      state: { ...state, ...(state.value !== undefined ? { value: C.max(state.value, compact ? 120 : 240) } : {}) } });
    const key = encode(false);
    return key.length <= VISUAL_KEY_CHARS ? key : encode(true);
  }
  function reuseAllowed(element) {
    if (element.matches("canvas, video, iframe") || element.querySelector("canvas, video, iframe") ||
      (hover?.element === element && hover.visualCandidates.some((candidate) => ["canvas", "video", "iframe"].includes(candidate.tag)))) return false;
    const moving = (animation) => animation.playState === "running" || animation.pending;
    try {
      if (element.getAnimations({ subtree: true }).some(moving)) return false;
      for (let parent = parentOf(element), i = 0; parent && i < 5; parent = parentOf(parent), i++) {
        if (parent.getAnimations().some(moving)) return false;
      }
      return true;
    } catch { return false; }
  }
  function isMoving(element) {
    return Boolean(element && hover?.element === element && hover.motionUntil > now());
  }
  const FRAME_GEOMETRY_MS = 800, FRAME_HOP_MS = 60, FRAME_ANSWERS_PER_S = 30, FRAME_PENDING = 16, FRAME_ANCESTORS = 128;
  const FRAME_ASK = "floatprompt:frame-geometry?", FRAME_ANSWER = "floatprompt:frame-geometry";
  const pendingGeometry = new Map();
  let frameAnswers = { second: 0, count: 0 };
  const zoomNow = () => {
    const v = window === window.top ? globalThis.visualViewport : null;
    return v && [v.scale, v.offsetLeft, v.offsetTop].every(Number.isFinite) && v.scale > 0
      ? { visualViewport: { scale: v.scale, offsetLeft: v.offsetLeft, offsetTop: v.offsetTop } } : {};
  };
  const topViewport = () => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, scrollX, scrollY, ...zoomNow() });
  function frameGeometry(budgetMs = FRAME_GEOMETRY_MS) {
    if (window === window.top) return Promise.resolve({ mapping: C.topFrame(innerWidth, innerHeight), viewport: topViewport() });
    if (budgetMs < FRAME_HOP_MS) return Promise.reject(Object.assign(new Error("timeout"), { code: "timeout" }));
    if (pendingGeometry.size >= FRAME_PENDING) return Promise.reject(Object.assign(new Error("busy"), { code: "timeout" }));
    return new Promise((resolve, reject) => {
      const id = C.uuid();
      const timer = setTimeout(() => { pendingGeometry.delete(id); reject(Object.assign(new Error("timeout"), { code: "timeout" })); }, budgetMs);
      pendingGeometry.set(id, { resolve, reject, timer });
      try { window.parent.postMessage({ type: FRAME_ASK, id, budgetMs: budgetMs - FRAME_HOP_MS, width: innerWidth, height: innerHeight }, "*"); }
      catch { clearTimeout(timer); pendingGeometry.delete(id); reject(Object.assign(new Error("detached"), { code: "detached" })); }
    });
  }
  function rejectFrameGeometry() {
    for (const { reject, timer } of pendingGeometry.values()) { clearTimeout(timer); reject(Object.assign(new Error("stopped"), { code: "detached" })); }
    pendingGeometry.clear();
  }
  function frameElementFor(source) {
    try { const element = source?.frameElement; if (element && element.ownerDocument === document) return element; } catch {   }
    for (const tag of ["iframe", "frame"]) for (const element of document.getElementsByTagName(tag)) if (element.contentWindow === source) return element;
    const shadowOf = (element) => { try { return chrome.dom?.openOrClosedShadowRoot(element) || element.shadowRoot; } catch { return element.shadowRoot; } };
    const roots = [document];
    let visited = 0;
    for (let r = 0; r < roots.length && r < 64; r++) {
      if (r > 0) for (const element of roots[r].querySelectorAll("iframe, frame")) if (element.contentWindow === source) return element;
      for (const host of roots[r].querySelectorAll("*")) {
        if (++visited > 5000) return null;
        const inner = shadowOf(host);
        if (inner) roots.push(inner);
      }
    }
    return null;
  }
  function childFrameHere(source, child) {
    const frame = frameElementFor(source);
    if (!frame || !frame.isConnected) return { code: "detached" };
    let visible = { x: 0, y: 0, w: innerWidth, h: innerHeight };
    for (let element = frame, i = 0; element && i < FRAME_ANCESTORS; element = parentOf(element), i++) {
      const style = getComputedStyle(element);
      let matrix = null;
      try { matrix = style.transform && style.transform !== "none" ? new DOMMatrixReadOnly(style.transform) : null; } catch { return { code: "transform" }; }
      if (!C.axisAligned(matrix) || (style.rotate && style.rotate !== "none" && !/^0(deg|rad|turn)?$/.test(style.rotate))) return { code: "transform" };
      if (element === frame || element === document.documentElement || element === document.body) continue;
      const clips = style.overflowX !== "visible" || style.overflowY !== "visible" || /paint|strict|content/.test(style.contain || "");
      if (!clips) continue;
      const r = element.getBoundingClientRect(), kx = element.offsetWidth ? r.width / element.offsetWidth : 1, ky = element.offsetHeight ? r.height / element.offsetHeight : 1;
      visible = C.intersectBox(visible, { x: r.x + element.clientLeft * kx, y: r.y + element.clientTop * ky, w: element.clientWidth * kx, h: element.clientHeight * ky });
      if (!visible) return { code: "hidden" };
    }
    const style = getComputedStyle(frame), px = (value) => parseFloat(value) || 0;
    const local = C.childFrame(frame.getBoundingClientRect(), { offsetWidth: frame.offsetWidth, offsetHeight: frame.offsetHeight,
      clientLeft: frame.clientLeft, clientTop: frame.clientTop, clientWidth: frame.clientWidth, clientHeight: frame.clientHeight,
      paddingLeft: px(style.paddingLeft), paddingTop: px(style.paddingTop), paddingRight: px(style.paddingRight), paddingBottom: px(style.paddingBottom) }, child);
    return local ? { local, visible } : { code: "hidden" };
  }
  function onFrameMessage(event) {
    const data = event.data;
    if (C.isFramePointerClaim(data)) { onPointerClaim(event); return; }
    if (!data || typeof data !== "object" || typeof data.id !== "string" || data.id.length > 64) return;
    if (data.type === FRAME_ANSWER) {
      const pending = pendingGeometry.get(data.id);
      if (!pending || event.source !== window.parent) return;
      clearTimeout(pending.timer); pendingGeometry.delete(data.id);
      const m = data.mapping, v = data.viewport;
      if (data.ok === true && m && C.intersectBox(m.clip, m.clip) && [m.x, m.y, m.sx, m.sy].every(Number.isFinite) && m.sx > 0 && m.sy > 0 &&
        v && [v.width, v.height, v.dpr, v.scrollX, v.scrollY].every(Number.isFinite)) {
        pending.resolve({ mapping: { x: m.x, y: m.y, sx: m.sx, sy: m.sy, clip: { x: m.clip.x, y: m.clip.y, w: m.clip.w, h: m.clip.h } },
          viewport: { width: v.width, height: v.height, dpr: v.dpr, scrollX: v.scrollX, scrollY: v.scrollY,
            ...(v.visualViewport && [v.visualViewport.scale, v.visualViewport.offsetLeft, v.visualViewport.offsetTop].every(Number.isFinite)
              ? { visualViewport: { scale: v.visualViewport.scale, offsetLeft: v.visualViewport.offsetLeft, offsetTop: v.visualViewport.offsetTop } } : {}) } });
      } else pending.reject(Object.assign(new Error(String(data.code)), { code: ["timeout", "transform", "hidden", "detached"].includes(data.code) ? data.code : "detached" }));
      return;
    }
    if (data.type !== FRAME_ASK || !active || !includeImages || !event.source || event.source === window) return;
    const second = Math.floor(performance.now() / 1000);
    if (frameAnswers.second !== second) frameAnswers = { second, count: 0 };
    if (++frameAnswers.count > FRAME_ANSWERS_PER_S) return;
    const source = event.source, answer = (reply) => { try { source.postMessage({ type: FRAME_ANSWER, id: data.id, ...reply }, "*"); } catch {   } };
    const here = childFrameHere(source, { width: Number(data.width), height: Number(data.height) });
    if (here.code) { answer({ ok: false, code: here.code }); return; }
    const budget = Number.isFinite(data.budgetMs) ? Math.min(FRAME_GEOMETRY_MS, data.budgetMs) : FRAME_GEOMETRY_MS;
    frameGeometry(budget).then(({ mapping, viewport }) => {
      const composed = C.composeFrame(mapping, here.local, { width: innerWidth, height: innerHeight }, here.visible);
      answer(composed?.clip ? { ok: true, mapping: composed, viewport } : { ok: false, code: "hidden" });
    }, (error) => answer({ ok: false, code: error.code || "timeout" }));
  }
  function toTopViewport(payload, { mapping, viewport }) {
    const mappedPrivate = Array.isArray(payload.privateRegions)
      ? payload.privateRegions.map((r) => C.mapFrameBox(mapping, r)).filter(Boolean)
      : null;
    return { ...payload, targetBox: C.mapFrameBox(mapping, payload.targetBox), point: C.mapFramePoint(mapping, payload.point),
      ...(mappedPrivate?.length ? { privateRegions: mappedPrivate } : {}),
      viewport, clip: mapping.clip, frame: { targetBox: payload.targetBox, viewport: payload.viewport } };
  }
  function requestShot(reason, target, element, at = null) {
    if (!active || !includeImages || quietCapture || pointerGate.held || !(at?.point || point)) return;
    const intervalId = hover?.element === element && reason !== "drag" ? hover.intervalId : null;
    if (hover?.element === element) hover.imageRequested = true;
    imageFeedback = { targetId: target.id, intervalId, status: "pending", until: now() + PENDING_STILL_MS,
      ...(reason === "drag" ? { drag: true, overId: at?.overId ?? null } : {}) };
    const moving = isMoving(element), live = moving ? element.getBoundingClientRect() : null;
    const liveText = reason === "hover" && hover?.element === element && hover.liveText === true;
    const atStart = reason === "hover" && !at && startPoint !== null && point?.x === startPoint.x && point?.y === startPoint.y;
    const privRects = privateRegions();
    const payload = { browserTimeMs: at?.browserTimeMs ?? now(), reason, targetId: target.id, targetSnapshotId: target.snapshotId,
      ...(atStart ? { atStart: true } : {}), intervalId, visualKey: visualKey(target, element), reuseAllowed: reason !== "drag" && reuseAllowed(element), ...(moving ? { moving: true } : {}), ...(liveText ? { liveText: true } : {}),
      ...(at?.overId ? { overTargetId: at.overId } : {}),
      ...(privRects.length ? { privateRegions: privRects } : {}),
      targetBox: live ? { x: live.x, y: live.y, w: live.width, h: live.height } : target.box, point: { ...(at?.point || point) },
      scrollGeneration: at?.scrollGeneration ?? scrollGeneration,
      viewport: at?.viewport || topViewport() };
    if (window === window.top) void send("capture.requestShot", payload);
    else {
      const asked = sessionId;
      frameGeometry().then((geometry) => { if (active && sessionId === asked) void send("capture.requestShot", toTopViewport(payload, geometry)); },
        (error) => { if (active && sessionId === asked) void send("capture.requestShot", { reason, targetId: target.id, intervalId, skip: "subframe", why: error.code || "timeout" }); });
    }
    schedule();
  }
  function requestSpokenHover(t) {
    if (bluePause) return;
    if (press?.moved) { if (hover?.captured && t <= speechUntil) press.deferred = true; return; }
    if (hover?.captured && !hover.imageRequested && !hover.scrolling && t <= speechUntil && t - hover.changedAt >= DWELL_MS) {
      requestShot("hover", hoverTarget(hover), hover.element);
    }
  }
  function samplePointer(t, el, force = false) {
    if (!point) return null;
    const value = { x: point.x, y: point.y, scrollX, scrollY, targetId: el ? idFor(el) : null };
    if (!force) {
      const due = C.nextPointerSampleAt(previousPointer, value, t, lastPointerAt);
      if (due === null || due > t) return due;
    }
    previousPointer = value; lastPointerAt = t;
    void emit("pointer", { browserTimeMs: t, ...value, label: hover?.element === el && !hover.targetStale ? hover.target.label : (el ? label(el) : null),
      scrolling: t - lastScrollAt < SCROLLING_MS, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio } });
    return null;
  }
  function schedule(delay = 0) {
    if (!active || raf !== null) return;
    const due = Math.max(now() + delay, lastFrame + MIN_TICK_MS);
    if (timer !== null && scheduledAt <= due) return;
    clearTimeout(timer); scheduledAt = due;
    timer = setTimeout(() => {
      timer = null; scheduledAt = Infinity;
      if (active) raf = requestAnimationFrame(frame);
    }, Math.max(0, due - now()));
  }
  function frame() {
    raf = null;
    if (!active) return;
    const t = now();
    lastFrame = t;
    checkURL();
    if (!point) return;
    const el = atPoint(point.x, point.y);
    const scrolling = t - lastScrollAt < SCROLLING_MS;
    const moved = !hover || point.x !== hover.lastPoint.x || point.y !== hover.lastPoint.y;
    let signature = hover?.fingerprint;
    if (el && (hover?.element !== el || contentDirty || t - lastFingerprintAt >= FINGERPRINT_MS)) {
      signature = fingerprint(el); lastFingerprintAt = t;
    }
    contentDirty = false;
    if (hover?.element !== el || (hover && hover.scrolling !== scrolling)) {
      closeHover(t);
      if (el) hover = { element: el, intervalId: C.uuid(), start: t, changedAt: t, targetStale: false,
        scrolling, travel: 0, lastPoint: { ...point }, fingerprint: signature, attributes: fingerprintAttributes(el), textChanges: 0, liveText: false,
        target: snapshot(el, false, false), captured: false, imageRequested: false, visualCandidates: [], lastVisualProbe: -Infinity, visualDirty: true };
      if (el) warmSource(el);
    } else if (hover && hover.fingerprint !== signature) {
      const attributes = fingerprintAttributes(el);
      if (attributes === hover.attributes && !(hover.motionUntil > t) && ++hover.textChanges >= LIVE_TEXT_CHANGES) hover.liveText = true;
      hover.attributes = attributes;
      hover.fingerprint = signature; hover.targetStale = true; hover.visualDirty = true;
      if (!hover.liveText) { hover.changedAt = t; hover.imageRequested = false; }
    }
    if (hover) {
      sampleMotion(hover, t, scrolling);
      if (moved) hover.visualDirty = true;
      hover.travel += Math.hypot(point.x - hover.lastPoint.x, point.y - hover.lastPoint.y);
      hover.lastPoint = { ...point };
      if (!hover.captured && t - hover.start >= DWELL_MS) {
        hover.captured = true; hover.target = snapshot(el, true); hover.targetStale = false;
        void emit("hover", { intervalId: hover.intervalId, stage: "dwell", x: point.x, y: point.y,
          ...C.hoverInterval(hover.start, t, hover.scrolling, hover.travel), target: hover.target, scrollX, scrollY });
        captureVisualCandidates(t);
      } else if (hover.visualDirty) captureVisualCandidates(t);
      requestSpokenHover(t);
    }
    paint(el, Boolean(hover?.captured));
    const pointerDue = samplePointer(t, el);
    let delay = IDLE_TICK_MS;
    if (pointerDue !== null) delay = Math.min(delay, Math.max(0, pointerDue - t));
    if (hover && !hover.captured) delay = Math.min(delay, Math.max(0, hover.start + DWELL_MS - t));
    const settledAt = hover ? hover.changedAt + DWELL_MS : -Infinity;
    if (includeImages && hover?.captured && !hover.imageRequested && t <= speechUntil && settledAt > t) delay = Math.min(delay, settledAt - t);
    if (hover?.captured && hover.visualDirty) delay = Math.min(delay, Math.max(0, hover.lastVisualProbe + VISUAL_PROBE_MS - t));
    if (scrolling) delay = Math.min(delay, Math.max(0, lastScrollAt + SCROLLING_MS - t));
    if (hover?.motionUntil > t) delay = Math.min(delay, MOTION_TICK_MS);
    if (imageFeedback) delay = Math.min(delay, Math.max(0, imageFeedback.until - t));
    schedule(delay);
  }
  function switchPageErrors(on) {
    if (on && !pageErrorAuth) return;
    try { document.dispatchEvent(new CustomEvent("floatprompt:page-errors", { detail: on ? `on:${pageErrorAuth.id}` : "off" })); } catch {   }
  }
  function pageView() {
    const v = globalThis.visualViewport;
    return { browserTimeMs: now(), scrollX, scrollY, width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      screenX, screenY, outerWidth, outerHeight, visible: document.visibilityState === "visible",
      ...(v ? { visualViewport: { scale: v.scale, offsetLeft: v.offsetLeft, offsetTop: v.offsetTop } } : {}) };
  }
  const viewStream = C.viewStream({ read: pageView, send: (view) => send("page.view", view),
    requestFrame: (fn) => requestAnimationFrame(fn), cancelFrame: (id) => cancelAnimationFrame(id) });
  const pokeView = () => viewStream.poke(), viewNow = () => viewStream.now();
  function streamView(on) {
    if (window !== window.top || on === viewStream.on) return;
    const how = on ? "addEventListener" : "removeEventListener";
    for (const [target, type, handler] of [[window, "scroll", pokeView], [window, "resize", pokeView], [globalThis.visualViewport, "scroll", pokeView],
      [globalThis.visualViewport, "resize", pokeView], [document, "visibilitychange", viewNow]]) target?.[how](type, handler, { passive: true });
    if (on) viewStream.start(); else viewStream.stop();
  }
  let pageInk = null, inkSessionId = null, inkLinger = null;
  const INK_LINGER_MS = 3000;
  function clearInk() { clearTimeout(inkLinger); inkLinger = null; pageInk?.clear(); inkSessionId = null; }
  async function inkCommand(message) {
    if (window !== window.top) return { ok: false };
    if (message.op === "draw" || message.op === "tag") {
      if (!active || message.sessionId !== sessionId || message.documentId !== documentId) return { ok: false };
      if (inkSessionId !== sessionId) { clearInk(); inkSessionId = sessionId; }
    } else if (!inkSessionId || message.sessionId !== inkSessionId) return { ok: false };
    pageInk ??= globalThis.FloatPromptPageInk?.create({ doc: document, win: window, now }) ?? null;
    if (!pageInk) return { ok: false };
    const answer = await pageInk.command(message);
    if (message.op === "clear") clearInk();
    return answer;
  }
  const INK_UNDER_MS = 300, INK_UNDER_VISUALS = 400;
  async function inkUnder(message) {
    if (!active || message.sessionId !== sessionId || typeof message.id !== "string" || !Array.isArray(message.points)) return { ok: false };
    const asked = sessionId;
    let client, frame = null;
    if (window === window.top) {
      if (message.documentId !== documentId) return { ok: false };
      client = message.points.map((value, i) => value - (i % 2 ? scrollY : scrollX));
    } else {
      let sameOrigin = false;
      try { sameOrigin = window.top.location.origin === location.origin; } catch {   }
      if (!sameOrigin) return { ok: false };
      let geometry;
      try { geometry = await frameGeometry(INK_UNDER_MS); } catch { return { ok: false }; }
      if (!active || sessionId !== asked) return { ok: false };
      client = C.inkFrameClient(message.points, geometry.mapping, geometry.viewport);
      if (!client) return { ok: false };
      const m = geometry.mapping;
      frame = { x: m.x, y: m.y, sx: m.sx, sy: m.sy, scrollX: geometry.viewport.scrollX, scrollY: geometry.viewport.scrollY };
    }
    try {
      const view = { w: innerWidth, h: innerHeight };
      const bounds = C.inkBounds(client, Math.max(4, (Number(message.width) || 0) / 2 + 1));
      if (!bounds || !C.intersectBox(bounds, { x: 0, y: 0, ...view })) return { ok: false };
      const found = new Map(), probes = { above: [] };
      const note = (element) => { if (!found.has(element)) found.set(element, { element, top: false }); return found.get(element); };
      for (const look of C.inkProbes(client, view)) {
        let top = null;
        for (const node of document.elementsFromPoint(look.x, look.y)) {
          if (!(node instanceof Element) || isOurs(node)) continue;
          note(node);
          top ??= node;
        }
        if (!top || top === document.documentElement || top === document.body) continue;
        note(top).top = true;
        if (look.role === "above") { if (!probes.above.includes(idFor(top))) probes.above.push(idFor(top)); }
        else if (look.role === "centre" || look.role === "start" || look.role === "end") probes[look.role] = idFor(top);
      }
      let seen = 0;
      for (const node of document.querySelectorAll("canvas, svg, img, video")) {
        if (++seen > INK_UNDER_VISUALS) break;
        if (node.ownerSVGElement || isOurs(node) || found.has(node)) continue;
        const r = node.getBoundingClientRect();
        if (C.intersectBox({ x: r.x, y: r.y, w: r.width, h: r.height }, bounds)) note(node);
      }
      const candidates = [...found.values()].map((entry) => {
        const r = entry.element.getBoundingClientRect();
        return { ...entry, box: { x: r.x, y: r.y, w: r.width, h: r.height }, root: entry.element === document.documentElement || entry.element === document.body };
      });
      const elements = C.inkUnderPick(candidates, bounds, view).map((i) => {
        const target = snapshot(candidates[i].element, false);
        return { ...target, text: C.max(target.text, 200), ancestors: [] };
      });
      const kept = new Set(elements.map((target) => target.id));
      for (const role of ["centre", "start", "end"]) if (!kept.has(probes[role])) delete probes[role];
      probes.above = probes.above.filter((id) => kept.has(id));
      const record = C.inkUnderRecord({ inkId: message.id, elements, probes, scrollX, scrollY, viewport: { width: innerWidth, height: innerHeight }, frame });
      if (!record) return { ok: false };
      void emit("ink-under", record);
      return { ok: true, elements: record.elements.length };
    } catch { return { ok: false }; }
  }
  function haltObservation() {
    for (const id of pendingClicks.keys()) clearTimeout(id);
    pendingClicks.clear();
    clearTimeout(floatdataTimer); floatdataTimer = null;
    commentEditorOpen = false; lastCommentActivityAt = -Infinity;
    streamView(false);
    if (active) switchPageErrors(false);
    active = false; stopGlide(); drawnShape = null; cancelAnimationFrame(raf); raf = null; clearTimeout(timer); timer = null; scheduledAt = Infinity;
    clearTimeout(scrollEmitTimer); scrollEmitTimer = null; clearTimeout(resizeEmitTimer); resizeEmitTimer = null;
    mutations.disconnect(); outline?.remove(); captureTag?.remove(); outline = null; captureTag = null; lastPaint = null;
    outlineFill = outlineLine = outlineShown = null;
    hover = null; press = null; lastDragEnd = null; imageFeedback = null; speechUntil = -Infinity; selectorStore.clear();
    rejectFrameGeometry();
    frameWait.stop();
    listen(false);
  }
  async function stop() {
    if (active) {
      for (const [id, finish] of pendingClicks) {
        clearTimeout(id);
        try { finish(true); } catch {   }
      }
      try { document.dispatchEvent(new CustomEvent("floatcommentflush")); } catch {   }
      if (commentEditorOpen) setCommentEditorOpen(false);
      captureFloatData("stop");
      const t = now();
      if (scrollEmitTimer !== null) emitScroll();
      closeHover(t); samplePointer(t, point ? atPoint(point.x, point.y) : null, true);
    }
    for (const [el, burst] of [...valueBursts]) settleValue(el, burst, active && burst.session === sessionId);
    haltObservation();
    if (pendingMessages.size) await Promise.race([Promise.allSettled([...pendingMessages]), channelFailure, owedForgotten]);
    sessionId = null;
    return { stopped: true, browserTimeMs: now() };
  }
  function checkURL() {
    if (!active || location.href === currentURL) return;
    currentURL = location.href; void emit("navigation", { reason: "same-document", url: currentURL });
  }
  function redOnly(held) {
    if (held) {
      if (bluePause?.held) return;
      bluePause = { held: true };
      imageFeedback = null; hideOverlay(); lastPaint = null;
    } else if (bluePause?.held) bluePause = { held: false, at: point ? { ...point } : null };
  }
  function pointerReleased() {
    if (hover) { hover.imageRequested = false; hover.changedAt = now(); }
    schedule();
  }
  function resumeBlue() {
    bluePause = null;
    if (hover) hover.changedAt = now();
  }
  const frameWait = C.frameYield();
  let claimsForwarded = { second: 0, count: 0 };
  function letGoOfPointer() {
    if (active) { closeHover(now()); paint(null, false); }
    point = null; startPoint = null;
  }
  function claimPointer() {
    if (window === window.top) return;
    try { window.parent.postMessage(C.framePointerClaim(), "*"); } catch {   }
  }
  function onMouseOver(event) {
    const element = event.target;
    if (!active || !event.isTrusted) return;
    if (event.relatedTarget === null) claimPointer();
    if (!(element instanceof Element) || !C.isFrameTag(element.tagName) || isOurs(element)) return;
    letGoOfPointer();
    frameWait.entered({ x: event.clientX, y: event.clientY }, (at) => { if (active && !point) { point = at; schedule(); } });
  }
  function onPointerClaim(event) {
    if (!active || !event.source || event.source === window || event.source === window.parent) return;
    frameWait.claimed();
    letGoOfPointer();
    const second = Math.floor(performance.now() / 1000);
    if (claimsForwarded.second !== second) claimsForwarded = { second, count: 0 };
    if (++claimsForwarded.count <= FRAME_ANSWERS_PER_S) claimPointer();
  }
  const onMouseMove = (event) => {
    if (!point) { frameWait.moved(); if (active) claimPointer(); }
    point = { x: event.clientX, y: event.clientY };
    if (bluePause && !bluePause.held && (point.x !== bluePause.at?.x || point.y !== bluePause.at?.y)) resumeBlue();
    if (startPoint && (point.x !== startPoint.x || point.y !== startPoint.y)) startPoint = null;
    schedule();
  };
  function onMouseOut(event) {
    if (event.relatedTarget) return;
    if (active) { closeHover(now()); paint(null, false); }
    point = null; startPoint = null;
  }
  function topOfViewport() {
    for (let y = 4; y <= Math.max(TOP_PROBE_MIN, innerHeight / 4); y += TOP_PROBE_STEP) {
      let element = atPoint(innerWidth / 2, y);
      for (let i = 0; element && i < 6 && element !== document.body && element !== document.documentElement; i++, element = parentOf(element)) {
        if (stableAnchor(element) || /^(SECTION|ARTICLE|HEADER|NAV|MAIN|FOOTER|H[1-6])$/.test(element.tagName)) {
          return { tag: element.tagName.toLowerCase(), label: label(element), locator: stableLocator(element) || element.tagName.toLowerCase(),
            selector: uniqueSelector(element, true), top: Math.round(element.getBoundingClientRect().top) };
        }
      }
    }
    return null;
  }
  function buildInfo() {
    const out = {};
    const meta = (names) => {
      for (const name of names) {
        const value = document.querySelector(`meta[name="${name}" i], meta[property="${name}" i]`)?.getAttribute("content");
        if (value && value.length < 120) return [name, value.trim()];
      }
      return null;
    };
    const tagged = meta(["build", "build-id", "commit", "git-commit", "git-sha", "revision", "release", "deployment", "version", "app-version"]);
    if (tagged) { out.id = C.max(tagged[1], 80); out.source = `meta ${tagged[0]}`; }
    if (!out.id) {
      for (const element of [document.documentElement, document.body]) {
        for (const name of ["data-build", "data-commit", "data-version", "data-release"]) {
          const value = element?.getAttribute(name);
          if (value && value.length < 120) { out.id = C.max(value.trim(), 80); out.source = name; break; }
        }
        if (out.id) break;
      }
    }
    if (!out.id) {
      try {
        const next = document.getElementById("__NEXT_DATA__")?.textContent;
        const id = next && JSON.parse(next).buildId;
        if (typeof id === "string" && id) { out.id = C.max(id, 80); out.source = "next buildId"; }
      } catch {   }
    }
    if (!out.id) {
      for (const script of Array.from(document.scripts).slice(0, 60)) {
        if (script.src) continue;
        const match = /(?:\\?"P\\?":null,|0:\{)\\?"b\\?":\\?"([A-Za-z0-9_-]{8,40})\\?"/.exec(script.textContent.slice(0, 20000));
        if (match && /__next_f/.test(script.textContent.slice(0, 200))) { out.id = match[1]; out.source = "next buildId"; break; }
      }
    }
    const sources = Array.from(document.scripts).slice(0, 80).map((script) => script.src || "").join(" ");
    if (/\/@vite\/client|\/_next\/static\/development|webpack-hmr|\/__webpack_hmr|turbopack-hmr/.test(sources)
        || out.id === "development") out.dev = true;
    out.host = location.host || location.protocol.replace(":", "");
    return out;
  }
  function viewState() {
    const top = topOfViewport();
    return { scrollX, scrollY, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, ...zoomNow() }, ...(top ? { top } : {}) };
  }
  function emitScroll() {
    clearTimeout(scrollEmitTimer); scrollEmitTimer = null;
    if (active) void emit("scroll", { x: point?.x, y: point?.y, ...viewState() });
  }
  function onScroll() {
    if (!active) return;
    lastScrollAt = now();
    scrollGeneration++;
    if (scrollEmitTimer === null) scrollEmitTimer = setTimeout(emitScroll, SCROLL_EMIT_MS);
    schedule();
  }
  let resizeEmitTimer = null;
  const onResize = () => {
    contentDirty = true; schedule();
    clearTimeout(resizeEmitTimer);
    resizeEmitTimer = setTimeout(() => { resizeEmitTimer = null; if (active) void emit("viewport", viewState()); }, RESIZE_QUIET_MS);
  };
  let zoomEmitTimer = null, zoomSeen = 1;
  const onZoom = () => {
    clearTimeout(zoomEmitTimer);
    zoomEmitTimer = setTimeout(() => {
      zoomEmitTimer = null;
      const scale = globalThis.visualViewport?.scale;
      if (!active || !Number.isFinite(scale) || Math.abs(scale - zoomSeen) < 0.001) return;
      zoomSeen = scale;
      void emit("viewport", { reason: "zoom", ...viewState() });
    }, RESIZE_QUIET_MS);
  };
  const onHistory = () => { checkURL(); schedule(); };
  const listeners = [["mousemove", onMouseMove, { passive: true, capture: true }], ["mouseout", onMouseOut, { passive: true, capture: true }],
    ["mouseover", onMouseOver, { passive: true, capture: true }],
    ["scroll", onScroll, { passive: true, capture: true }], ["resize", onResize, { passive: true }],
    ["click", (event) => onClick(event), true], ["popstate", onHistory, { passive: true }], ["hashchange", onHistory, { passive: true }],
    ["pointerdown", (event) => { startPoint = null; if (pointerGate.pressed()) pointerReleased(); rememberValue(event); onPointerDown(event); },
      { passive: true, capture: true }],
    ["wheel", () => { startPoint = null; if (pointerGate.pressed()) pointerReleased(); }, { passive: true, capture: true }],
    ["pointermove", onPointerMove, { passive: true, capture: true }], ["pointerup", onPointerUp, { passive: true, capture: true }],
    ["pointercancel", onPointerCancel, { passive: true, capture: true }],
    ["dragend", onDragEnd, { passive: true, capture: true }], ["focusin", rememberValue, { passive: true, capture: true }],
    ["input", onValue, { passive: true, capture: true }], ["change", onValue, { passive: true, capture: true }],
    ["copy", onCopy, { passive: true, capture: true }], ["message", (event) => onFrameMessage(event), false]];
  let listening = false;
  const PAGE_ERROR_LIMIT = 40;
  let pageErrors = { sessionId: null, count: 0, last: new Map() };
  let pageErrorAuth = null;
  function onPageError(event) {
    if (!active || window !== window.top || typeof event.detail !== "string" || event.detail.length > PAGE_ERROR_DETAIL_CHARS) return;
    let report;
    try { report = JSON.parse(event.detail); } catch { return; }
    if (!report || typeof report.message !== "string" || !["uncaught", "rejection"].includes(report.level)) return;
    if (typeof report.token !== "string" || !pageErrorAuth?.tokens.delete(report.token)) return;
    if (pageErrors.sessionId !== sessionId) pageErrors = { sessionId, count: 0, last: new Map() };
    const t = now(), message = C.max(C.scrubURLs(report.message), 300);
    if (pageErrors.count >= PAGE_ERROR_LIMIT || t - (pageErrors.last.get(message) ?? -Infinity) < PAGE_ERROR_REPEAT_MS) return;
    pageErrors.last.set(message, t); pageErrors.count += 1;
    emit("page-error", { level: report.level, message, ...(typeof report.frame === "string" && report.frame ? { frame: C.max(C.scrubURLs(report.frame), 200) } : {}) });
  }
  function listen(on) {
    if (on === listening) return;
    listening = on;
    for (const [type, handler, options] of listeners) (on ? addEventListener : removeEventListener)(type, handler, options);
    document[on ? "addEventListener" : "removeEventListener"]("floatprompt:page-error", onPageError);
    document[on ? "addEventListener" : "removeEventListener"]("floatchange", onFloatChange);
    document[on ? "addEventListener" : "removeEventListener"]("floatdefault", onFloatDefault);
    document[on ? "addEventListener" : "removeEventListener"]("floatdefaultundo", onFloatDefaultUndo);
    document[on ? "addEventListener" : "removeEventListener"]("floatcomment", onFloatComment);
    document[on ? "addEventListener" : "removeEventListener"]("floatcommentactivity", onFloatCommentActivity);
    document[on ? "addEventListener" : "removeEventListener"]("focusin", onCommentFocusIn, true);
    document[on ? "addEventListener" : "removeEventListener"]("focusout", onCommentFocusOut, true);
    document[on ? "addEventListener" : "removeEventListener"]("visibilitychange", onCommentVisibility);
    globalThis[on ? "addEventListener" : "removeEventListener"]?.("blur", onCommentBlur);
    if (on) zoomSeen = globalThis.visualViewport?.scale ?? 1;
    if (window === window.top) globalThis.visualViewport?.[on ? "addEventListener" : "removeEventListener"]("resize", onZoom, { passive: true });
    if (!on) { clearTimeout(zoomEmitTimer); zoomEmitTimer = null; }
    try { globalThis.navigation?.[on ? "addEventListener" : "removeEventListener"]("currententrychange", onHistory); } catch {   }
  }
  const MUTATION_RECORDS = 64;
  const pageElement = (node) => node.nodeType === Node.ELEMENT_NODE && !isOverlayNode(node);
  const changesStructure = (record) => record.type === "childList" &&
    (Array.prototype.some.call(record.addedNodes, pageElement) || Array.prototype.some.call(record.removedNodes, pageElement));
  const mutations = new MutationObserver((records) => {
    if (!active) return;
    if (commentEditorOpen) syncCommentEditorOpen();
    let relevant = false, stale = false, examined = 0;
    for (const record of records) {
      if (++examined > MUTATION_RECORDS) {
        contentDirty = true; relevant = true; stale = true; break;
      }
      const element = record.target instanceof Element ? record.target : record.target.parentElement;
      if (isOurs(element)) continue;
      if (record.type === "childList" && Array.prototype.every.call(record.addedNodes, isOverlayNode) &&
        Array.prototype.every.call(record.removedNodes, isOverlayNode)) continue;
      if (record.type === "attributes" && element) {
        selectorStore.drop(element);
        if (selectorAttribute(record.attributeName)) stale = true;
      }
      if (!stale && changesStructure(record)) stale = true;
      if (hover && element && (element === hover.element || element.contains(hover.element) || hover.element.contains(element) ||
        !hover.element.isConnected)) { relevant = true; contentDirty = true; }
    }
    if (stale) selectorStore.bump();
    if (relevant) schedule();
  });
  let press = null;
  function onPointerDown(event) {
    if (!active || !event.isTrusted || event.button !== 0) return;
    const el = atPoint(event.clientX, event.clientY);
    if (!el || isOurs(el)) { press = null; return; }
    press = { t: now(), x: event.clientX, y: event.clientY, element: el, moved: false, last: { x: event.clientX, y: event.clientY },
      before: readout(el) };
  }
  function onPointerMove(event) {
    if (!press || !(event.buttons & 1)) return;
    press.last = { x: event.clientX, y: event.clientY };
    if (Math.hypot(press.last.x - press.x, press.last.y - press.y) > DRAG_START_PX) press.moved = true;
  }
  function readout(element) {
    const control = element.closest?.("[role=slider], [aria-valuenow]") || element;
    const value = control.getAttribute?.("aria-valuetext") || control.getAttribute?.("aria-valuenow");
    if (value) return C.max(value, 40);
    const text = (control.parentElement && control.textContent.length < 20 ? control.parentElement : control).textContent.replace(/\s+/g, " ").trim();
    return text.length <= 60 ? text : null;
  }
  let lastDragEnd = null;
  let floatdataTimer = null;
  const floatdataSeen = new Map();
  function endFloatData(phase, owner, removed) {
    const old = JSON.parse(floatdataSeen.get(owner));
    floatdataSeen.delete(owner);
    void emit("floatdata", { phase, owner, snapshot: { schema: "floatdata/1", id: old.id, revision: old.revision + 1,
      values: [], index: 0, total: 1, count: 0, complete: true, removed } });
  }
  function captureFloatData(phase) {
    if (!active) return;
    document.dispatchEvent(new CustomEvent("floatread"));
    const nodes = [...document.querySelectorAll('script[type="application/json"][data-floatdata="1"]')];
    const parsed = nodes.slice(0, 16).map((node) => {
      const state = C.floatdataSnapshot(node.textContent);
      return { state, signature: JSON.stringify(state), owner: node.getAttribute("data-floatowner") || state.id };
    });
    const present = new Set(parsed.map((item) => item.owner));
    let mountedOwners = null;
    for (const owner of floatdataSeen.keys()) if (!present.has(owner)) {
      if (!mountedOwners) {
        mountedOwners = new Set([...document.querySelectorAll("[data-floatprompt][data-floatowner]")].map((root) => root.dataset.floatowner));
      }
      endFloatData(phase, owner, !mountedOwners.has(owner));
    }
    for (const { state, signature, owner } of parsed) {
      if (floatdataSeen.get(owner) === signature) continue;
      floatdataSeen.set(owner, signature);
      for (const snapshot of C.floatdataChunks(state)) void emit("floatdata", { phase, owner, snapshot });
    }
    if (nodes.length > 16) void emit("floatdata", { phase, owner: "overflow", snapshot: { schema: "floatdata/1", id: "overflow", revision: 0, values: [], index: 0, total: 1, count: 0, complete: false, error: "More than 16 FloatPrompt panel instances; additional instances were not captured." } });
  }
  function onFloatChange(event) {
    if (!active) return;
    const root = event.target instanceof Element && event.target.hasAttribute("data-floatprompt") ? event.target : null;
    const owner = root?.getAttribute("data-floatowner");
    if (owner && floatdataSeen.has(owner) && !root.querySelector('script[type="application/json"][data-floatdata="1"]')) endFloatData("change", owner, false);
    clearTimeout(floatdataTimer); floatdataTimer = setTimeout(() => { floatdataTimer = null; captureFloatData("change"); }, 250);
  }
  function onFloatDefault(event) {
    if (!active) return;
    clearTimeout(floatdataTimer); floatdataTimer = null;
    const ownerAttr = event?.target instanceof Element ? event.target.getAttribute?.("data-floatowner") : null;
    let record = C.floatdefaultRecord(event?.detail, ownerAttr);
    if (!record) {
      document.dispatchEvent(new CustomEvent("floatread"));
      const nodes = [...document.querySelectorAll('script[type="application/json"][data-floatdata="1"]')];
      const match = ownerAttr ? nodes.find((n) => n.getAttribute("data-floatowner") === ownerAttr) : nodes[0];
      if (match) {
        const snap = C.floatdataSnapshot(match.textContent);
        const latest = snap.setAsDefault?.[snap.setAsDefault.length - 1];
        if (latest) record = C.floatdefaultRecord({ ...latest, id: snap.id }, match.getAttribute("data-floatowner") || snap.id);
      }
    }
    if (record) void emit("floatdefault", record);
    captureFloatData("change");
  }
  function onFloatDefaultUndo(event) {
    if (!active) return;
    clearTimeout(floatdataTimer); floatdataTimer = null;
    const ownerAttr = event?.target instanceof Element ? event.target.getAttribute?.("data-floatowner") : null;
    const record = C.floatdefaultRecord(event?.detail, ownerAttr);
    if (record) void emit("floatdefaultundo", record);
    captureFloatData("change");
  }
  let commentEditorOpen = false;
  let lastCommentActivityAt = -Infinity;
  function setCommentEditorOpen(open) {
    if (commentEditorOpen === open) return;
    commentEditorOpen = open;
    if (active) void emit("floatcomment-editor", { open });
  }
  const isCommentEditor = (node) => Boolean(node instanceof Element && node.classList?.contains("floatprompt-comment-editor"));
  function syncCommentEditorOpen() {
    if (!active) return;
    const focused = document.activeElement;
    setCommentEditorOpen(Boolean(focused && isCommentEditor(focused) && focused.isConnected));
  }
  function onCommentFocusIn(event) {
    if (!active) return;
    if (isCommentEditor(event.target)) setCommentEditorOpen(true);
    else if (commentEditorOpen) syncCommentEditorOpen();
  }
  function onCommentFocusOut(event) {
    if (!active || !commentEditorOpen) return;
    if (isCommentEditor(event.target) && !isCommentEditor(event.relatedTarget)) setCommentEditorOpen(false);
  }
  function onCommentVisibility() {
    if (document.hidden && commentEditorOpen) setCommentEditorOpen(false);
  }
  function onCommentBlur() {
    if (commentEditorOpen) setCommentEditorOpen(false);
  }
  function onFloatComment(event) {
    if (!active) return;
    const verify = globalThis.FloatPromptPageBridge?.isValidCommentToken;
    if (typeof verify === "function" && !verify(event?.detail?.token)) return;
    const record = C.floatcommentRecord(event?.detail);
    if (record) void emit("floatcomment", record);
    if (commentEditorOpen) syncCommentEditorOpen();
  }
  function onFloatCommentActivity() {
    if (!active) return;
    const t = now();
    if (t - lastCommentActivityAt < 1500) return;
    lastCommentActivityAt = t;
    void emit("floatcomment-activity", {});
  }
  function releasedOver(x, y, grabbed) {
    const stack = (document.elementsFromPoint?.(x, y) || []).filter((node) => !isOurs(node) && node !== grabbed && !grabbed.contains(node));
    return stack.find((node) => node !== document.documentElement && node !== document.body) || null;
  }
  function finishDrag(x, y) {
    const started = press; press = null;
    if (!active || !started?.moved || !started.element.isConnected) return;
    const over = releasedOver(x, y, started.element);
    const lean = (element) => { const t = snapshot(element, false, true); return { id: t.id, tag: t.tag, label: t.label, selector: t.selector,
      ...(t.locator ? { locator: t.locator } : {}), data: t.data, attributes: t.attributes, box: t.box, ...(t.react ? { react: t.react } : {}), ...(t.source ? { source: t.source } : {}) }; };
    const selection = String(getSelection?.() || "").trim();
    const after = readout(started.element);
    lastDragEnd = { t: now(), element: started.element };
    void emit("drag", { startBrowserTimeMs: started.t, endBrowserTimeMs: now(), from: { x: started.x, y: started.y }, to: { x, y },
      target: lean(started.element), ...(over ? { over: lean(over) } : {}),
      ...(selection ? { selection: { text: C.max(selection, 80), length: selection.length } } : {}),
      ...(started.before && after && started.before !== after ? { before: started.before, after } : {}), scrollX, scrollY });
    if (includeImages && (started.deferred || now() <= speechUntil)) requestDragShot(started.element, over, { x, y });
  }
  function requestDragShot(element, over, at) {
    const own = element.getBoundingClientRect(), o = over?.getBoundingClientRect?.();
    const boxes = [own, o].filter((r) => r && r.width > 0 && r.height > 0);
    const x1 = Math.min(...boxes.map((r) => r.left)), y1 = Math.min(...boxes.map((r) => r.top));
    const box = { x: x1, y: y1, w: Math.max(...boxes.map((r) => r.right)) - x1, h: Math.max(...boxes.map((r) => r.bottom)) - y1 };
    requestShot("drag", { ...snapshot(element, true), box }, element, { point: { x: at.x, y: at.y }, overId: over ? idFor(over) : null });
  }
  function onPointerUp(event) { if (press) finishDrag(event.clientX, event.clientY); }
  function onPointerCancel() { press = null; }
  function onDragEnd(event) { if (press) { press.moved = true; finishDrag(event.clientX, event.clientY); } }
  const VALUE_TYPES = new Set(["range", "number", "checkbox", "radio", "color", "date", "time", "datetime-local", "month", "week"]);
  const valueBursts = new Map(), lastValues = new WeakMap();
  const valueOf = (el) => el.type === "checkbox" || el.type === "radio" ? (el.checked ? "on" : "off")
    : el.tagName === "SELECT" ? C.max(el.selectedOptions?.[0]?.textContent?.trim() || el.value, 60) : C.max(String(el.value), 40);
  function onValue(event) {
    const el = event.target;
    if (!active || !event.isTrusted || !(el instanceof Element) || isOurs(el)) return;
    if (!(el.tagName === "SELECT" || (el.tagName === "INPUT" && VALUE_TYPES.has(el.type)))) return;
    const t = now();
    let burst = valueBursts.get(el);
    if (!burst) { burst = { start: t, from: lastValues.get(el) ?? null, element: el, timer: null, session: sessionId }; valueBursts.set(el, burst); }
    burst.to = valueOf(el); burst.end = t;
    clearTimeout(burst.timer);
    burst.timer = setTimeout(() => settleValue(el, burst, active && burst.session === sessionId), VALUE_QUIET_MS);
  }
  function settleValue(el, burst, report) {
    clearTimeout(burst.timer);
    valueBursts.delete(el); lastValues.set(el, burst.to);
    if (!report) return;
    const target = snapshot(el, false, true);
    void emit("value", { startBrowserTimeMs: burst.start, endBrowserTimeMs: burst.end, to: burst.to,
      ...(burst.from !== null ? { from: burst.from } : {}),
      ...(el.min ? { min: C.max(el.min, 20) } : {}), ...(el.max ? { max: C.max(el.max, 20) } : {}),
      ...(el.getAttribute("aria-valuetext") ? { valueText: C.max(el.getAttribute("aria-valuetext"), 60) } : {}),
      target: { id: target.id, tag: target.tag, label: target.label, selector: target.selector, ...(target.locator ? { locator: target.locator } : {}),
        attributes: target.attributes, box: target.box } });
  }
  function rememberValue(event) {
    const el = event.target;
    if (el instanceof HTMLInputElement && VALUE_TYPES.has(el.type) || el instanceof HTMLSelectElement) {
      if (!valueBursts.has(el)) lastValues.set(el, valueOf(el));
    }
  }
  function onCopy(event) {
    if (!active || !event.isTrusted) return;
    const selection = String(getSelection?.() || "").trim();
    if (selection) void emit("copy", { browserTimeMs: now(), selection: { text: C.max(selection, 80), length: selection.length } });
  }
  function onClick(event) {
    if (!active || !event.isTrusted || event.detail === 0) return;
    if (lastDragEnd && now() - lastDragEnd.t < DRAG_CLICK_MS && (lastDragEnd.element === event.target || lastDragEnd.element.contains?.(event.target))) return;
    point = { x: event.clientX, y: event.clientY };
    const el = atPoint(point.x, point.y); if (!el || isOurs(el)) return;
    if (event.detail > 1) return;
    const rect = el.getBoundingClientRect();
    const at = { browserTimeMs: now(), point: { ...point }, scrollGeneration,
      box: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      viewport: topViewport() };
    let id = null;
    const finish = (stopping = false) => {
      if (id !== null) pendingClicks.delete(id);
      if (!active) return;
      const target = { ...snapshot(el, true), box: at.box, viewport: at.viewport };
      const candidates = visualCandidates(el, at.browserTimeMs, at.point);
      void emit("pin", { browserTimeMs: at.browserTimeMs, x: at.point.x, y: at.point.y, scrollX: at.viewport.scrollX, scrollY: at.viewport.scrollY,
        target, explicit: true, via: "click", ...(candidates.length ? { visualCandidates: candidates } : {}) });
      if (!stopping && !bluePause) requestShot("pin", target, el, at);
    };
    id = setTimeout(finish, 0);
    pendingClicks.set(id, finish);
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.to !== "content") return;
    (async () => {
      if (message.action === "prepare" || message.action === "start") {
        globalThis.FloatPromptAppCard?.remove();
        if (inkSessionId && inkSessionId !== message.sessionId) clearInk();
      }
      if (["prepare", "start", "stop"].includes(message.action)) {
        const previous = lifecycles.get(message.sessionId), token = Number.isFinite(message.lifecycleToken) ? message.lifecycleToken : 0;
        if (previous?.terminal || token < (previous?.token ?? -1)) return { ignored: true };
        lifecycles.set(message.sessionId, { token, terminal: Boolean(message.terminal) });
        while (lifecycles.size > 8) lifecycles.delete(lifecycles.keys().next().value);
      }
      if (message.action === "speech" && active && message.sessionId === sessionId) {
        speechUntil = now() + SPEECH_WINDOW_MS; schedule(); return { received: true };
      }
      if (message.action === "pointing") {
        if ([sessionId, operationSessionId].includes(message.sessionId) && pointerGate.pointing(message.sessionId)) pointerReleased();
        return { received: true };
      }
      if (message.action === "front" && active && message.sessionId === sessionId) {
        if (!bluePause && hover?.captured && startPoint && point?.x === startPoint.x && point?.y === startPoint.y) {
          hover.imageRequested = false; requestShot("hover", hoverTarget(hover), hover.element);
        }
        return { received: true };
      }
      if (message.action === "imageResult" && active && message.sessionId === sessionId && imageFeedback &&
        message.targetId === imageFeedback.targetId && (message.intervalId ?? null) === imageFeedback.intervalId) {
        if (["captured", "reused", "skipped"].includes(message.status)) imageFeedback = { ...imageFeedback, status: message.status,
          diskFull: message.diskFull === true, until: now() + C.OUTLINE.tagDuration * 1000 };
        else if (message.status === "deferred") { if (press?.moved) press.deferred = true; imageFeedback = null; }
        else if (message.status === "held") { pointerGate.heldAnswer(); imageFeedback = null; }
        schedule(); return { received: true };
      }
      if (message.action === "captureContext" && message.sessionId === contextSessionId && point) {
        const el = atPoint(point.x, point.y), rect = el?.getBoundingClientRect();
        const sample = { browserTimeMs: now(), active, documentId, url: location.href, point: { ...point }, scrollGeneration,
          targetId: el ? idFor(el) : null, intervalId: hover?.element === el ? hover.intervalId : null,
          targetBox: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null, moving: isMoving(el), dragging: Boolean(press?.moved),
          ...(el && includeImages ? { visualKey: visualKey(snapshot(el, true, false), el), reuseAllowed: reuseAllowed(el) } : {}),
          viewport: topViewport() };
        if (window === window.top) return sample;
        try { return toTopViewport(sample, await frameGeometry()); }
        catch (error) { return { error: `the frame's place in the page wasn't found (${error.code || "timeout"})` }; }
      }
      if (message.action === "pageContext" && message.sessionId === contextSessionId && window === window.top) {
        return { browserTimeMs: now(), documentId, url: location.href, viewport: topViewport() };
      }
      if (message.action === "clock" && message.sessionId === sessionId) return { browserTimeMs: now() };
      if (message.action === "ink-option" && active && message.sessionId === sessionId) { redOnly(message.held === true); schedule(); return { received: true }; }
      if (message.action === "ink") return inkCommand(message);
      if (message.action === "ink-under") return inkUnder(message);
      if (message.action === "view-stream" && message.sessionId === sessionId && window === window.top) {
        if (message.on === true && active) { if (viewStream.on) viewStream.now(); else streamView(true); }
        else streamView(false);
        return { streaming: viewStream.on };
      }
      if (message.action === "prepare") {
        const operation = ++lifecycleOperation; operationSessionId = message.sessionId;
        await stop();
        if (operation !== lifecycleOperation) return { ignored: true };
        resetChannel();
        clockOffsetMs = 0; sessionId = message.sessionId;
        const auth = message.pageErrors;
        pageErrorAuth = window === window.top && auth && typeof auth.id === "string" && Array.isArray(auth.tokens)
          ? { id: auth.id, tokens: new Set(auth.tokens.filter((token) => typeof token === "string").slice(0, 256)) } : null;
        listen(true);
        return { browserTimeMs: now(), documentId, url: location.href };
      }
      if (message.action === "start") {
        if (active && sessionId === message.sessionId) return { started: true };
        const operation = ++lifecycleOperation; operationSessionId = message.sessionId;
        await stop();
        if (operation !== lifecycleOperation) return { ignored: true };
        resetChannel();
        sessionId = message.sessionId; active = true; switchPageErrors(true); bluePause = null;
        floatdataSeen.clear();
        commentEditorOpen = false;
        lastCommentActivityAt = -Infinity;
        pointerGate.start(sessionId, message.pointed);
        clockOffsetMs = Number.isFinite(message.clockOffsetMs) ? message.clockOffsetMs : 0;
        if (message.resetPoint) point = null;
        startPoint = point ? { ...point } : null;
        contextSessionId = sessionId; scrollGeneration = 0;
        includeImages = message.includeImages === true;
        quietCapture = message.quiet === true;
        previousPointer = null; lastPointerAt = 0; lastFrame = 0; lastScrollAt = -Infinity;
        lastFingerprintAt = 0; contentDirty = true; currentURL = location.href;
        void emit("navigation", { reason: message.continuation ? "document-resumed" : "session-start", title: C.max(document.title, 200),
          ...(window === window.top ? { build: buildInfo() } : {}),
          clock: { adjustmentMs: clockOffsetMs, uncertaintyMs: message.clockUncertaintyMs || 0,
            rawBrowserTimeMs: performance.timeOrigin + performance.now(), source: "document-midpoint" } });
        void emit("viewport", { reason: "start", ...viewState() });
        captureFloatData("start");
        makeOutline();
        listen(true);
        mutations.observe(document.documentElement, { subtree: true, childList: true, characterData: true,
          attributes: true, attributeFilter: OBSERVED_ATTRIBUTES });
        schedule();
        return { started: true, documentId };
      }
      if (message.action === "stop" && [sessionId, operationSessionId, contextSessionId].includes(message.sessionId)) {
        if (message.terminal && inkSessionId === message.sessionId) { clearTimeout(inkLinger); inkLinger = setTimeout(clearInk, INK_LINGER_MS); }
        ++lifecycleOperation; operationSessionId = null; return stop();
      }
      return { ignored: true };
    })().then(reply, (error) => reply({ error: C.max(error.message || error, 300) }));
    return true;
  });
  globalThis.__floatpromptContentTeardown = () => {
    for (const [, burst] of [...valueBursts]) clearTimeout(burst.timer);
    valueBursts.clear();
    haltObservation();
    clearInk();
    removeEventListener("pageshow", onPageShow);
    pendingMessages.clear();
    lifecycles.clear();
    floatdataSeen.clear();
    sessionId = null;
    operationSessionId = null;
    contextSessionId = null;
    delete globalThis.__floatPromptCaptureV1;
    delete globalThis.__floatpromptContentTeardown;
  };
})();
})(globalThis.FloatPromptPageBridge.chrome);

})();

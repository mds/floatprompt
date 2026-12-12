// Vendored animated FloatPrompt ghost mark. Wrapped as a scoped function by scripts/build.mjs (?scoped import)
// and driven through src/panel/render/ghost.ts. Respects prefers-reduced-motion with a static frame.
(() => {
  const GM = { loop: 1.05, scallops: 1, travel: 4, waveHeight: 1.2, bob: 0.5, bobsPerLoop: 2, lean: 2, tailWeight: 0.15 }
  const HEM = [[[5,16],[5,17.7],[4.5,19.1],[3.5,20.5]],[[3.5,20.5],[5.9,20.5],[7.7,19.2],[9.9,19.2]],[[9.9,19.2],[12.4,19.2],[13.3,20.5],[15.5,20.5]],[[15.5,20.5],[17.6,20.5],[19,19.2],[19,16.9]]]
  const gss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const genv = (s) => gss(0, .2, s) * gss(1, .8, s), gtail = (s) => (s < .25 ? gss(.02, .25, s) : 1 - gss(.25, .5, s))
  const gbez = (c, u) => { const v = 1 - u, a = v*v*v, b = 3*v*v*u, d = 3*v*u*u, e = u*u*u; return [a*c[0][0]+b*c[1][0]+d*c[2][0]+e*c[3][0], a*c[0][1]+b*c[1][1]+d*c[2][1]+e*c[3][1]] }
  const f3 = (v) => (Math.round(v * 1000) / 1000).toString()
  function ghostFrame(t) {
    const k = (((t % GM.loop) + GM.loop) % GM.loop) / GM.loop, ph = 2 * Math.PI * GM.travel * k
    const pt = (seg, u) => { const r = gbez(HEM[seg], u), s = Math.min(1, Math.max(0, (seg + u) / 4))
      const w = .5 * (1 - Math.cos(2 * Math.PI * (r[0] - 3.5) * GM.scallops / 15.5 + ph)); return [r[0], r[1] - GM.waveHeight * genv(s) * (1 + GM.tailWeight * gtail(s)) * w] }
    let d = 'M12 3.5C7.9 3.5 5 6.6 5 10.6L5 16'; const h = 1e-4
    for (let s = 0; s < 4; s++) for (let j = 0; j < 8; j++) {
      const u0 = j / 8, u1 = (j + 1) / 8, du = u1 - u0
      const tan = (u) => { const a = pt(s, u - h), b = pt(s, u + h); return [(b[0] - a[0]) / (2 * h), (b[1] - a[1]) / (2 * h)] }
      const p0 = pt(s, u0), p3 = pt(s, u1), t0 = tan(u0), t3 = tan(u1)
      d += `C${f3(p0[0]+t0[0]*du/3)} ${f3(p0[1]+t0[1]*du/3)} ${f3(p3[0]-t3[0]*du/3)} ${f3(p3[1]-t3[1]*du/3)} ${f3(p3[0])} ${f3(p3[1])}`
    }
    d += 'L19 10.6C19 6.6 16.1 3.5 12 3.5Z'
    return { d, tr: `translate(0 ${f3(-GM.bob * .5 * (1 - Math.cos(2 * Math.PI * GM.bobsPerLoop * k)))}) rotate(${GM.lean} 12 10)` }
  }
  const GHOST_SVG = (id) => `<svg viewBox="1 1 22 22"><mask id="${id}" maskUnits="userSpaceOnUse" x="-10" y="-10" width="44" height="44"><rect x="-10" y="-10" width="44" height="44" fill="#fff"/><g class="ge"><ellipse cx="9.35" cy="12" rx="1.646" ry="2.94" fill="#000"/><ellipse cx="14.65" cy="12" rx="1.646" ry="2.94" fill="#000"/></g></mask><g mask="url(#${id})"><path class="gb" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g></svg>`
  const ghostLive = (el, reduce) => {
    const body = el.querySelector('.gb'), eyes = el.querySelector('.ge')
    const set = (t) => { const f = ghostFrame(t); body.setAttribute('d', f.d); body.setAttribute('transform', f.tr); eyes.setAttribute('transform', f.tr) }
    set(0)
    // Centered on its own drawn box (its body leans and its hem sits left of 12), so it shares one center line with everything under it.
    // A ghost that starts hidden (display: none) measures an empty box, so center it once first shown.
    const svg = el.querySelector('svg')
    const centre = () => { const bb = svg.querySelector('g[mask]').getBBox(); if (!bb.width) return false
      svg.setAttribute('viewBox', `${(bb.x + bb.width / 2 - 11).toFixed(3)} ${(bb.y + bb.height / 2 - 11).toFixed(3)} 22 22`); return true }
    if (!centre()) { const ro = new ResizeObserver(() => { if (centre()) ro.disconnect() }); ro.observe(el) }
    if (reduce) return
    // Continuous drift loop: full speed for the first 5s, eases to a slow drift, and ramps up on hover/focus (and 3s
    // after). Advancing an internal clock by speed keeps stroke motion smooth. Reduced motion stays on the static frame.
    const SLOW = 0.3
    let last = -1, t = 0, speed = 1, fastUntil = -1, held = false
    const tick = (now) => {
      if (last < 0) { last = now; fastUntil = now + 5000 }   // start clock on first painted frame so background tabs start cleanly
      const dt = Math.min(.1, (now - last) / 1000); last = now
      const want = held || now < fastUntil ? 1 : SLOW; speed += (want - speed) * Math.min(1, dt * 2.5)
      t += dt * speed; set(t); requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const link = el.closest('a')
    if (link) { const on = () => { held = true }, off = () => { held = false; fastUntil = performance.now() + 3000 }
      link.addEventListener('mouseenter', on); link.addEventListener('mouseleave', off); link.addEventListener('focus', on); link.addEventListener('blur', off) }
  }
  const go = () => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelectorAll('.side .brand img, [data-ghost-live]').forEach((el, n) => {
      const span = document.createElement('span'); span.className = 'ghost-live'; span.setAttribute('aria-hidden', 'true'); span.innerHTML = GHOST_SVG(`gl${n}`); span.style.cssText = 'display:block;width:20px;height:20px'; span.firstChild.setAttribute('width', '20'); span.firstChild.setAttribute('height', '20')   // sized here too, so a stale stylesheet can't hide it
      if (el.tagName === 'IMG') el.replaceWith(span); else el.replaceChildren(span)
      ghostLive(span, reduce)
    })
  }
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go()
})()

// Keep the gradient behind the transparent SVG so opacity affects only the strokes.
function albumRings(width, opacity) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="164" viewBox="0 0 200 164" fill="none" stroke="#322444" stroke-width="${width}" stroke-opacity="${opacity / 100}">
  <g id="rings" transform="translate(50 132)">
    <circle r="7"/><circle r="15"/><circle r="23"/><circle r="31"/><circle r="39"/>
    <circle r="47"/><circle r="55"/><circle r="63"/><circle r="71"/><circle r="79"/>
    <circle r="87"/><circle r="95"/><circle r="103"/><circle r="111"/>
  </g>
  <use href="#rings" x="96" y="-76"/>
</svg>`
  return "data:image/svg+xml," + encodeURIComponent(svg)
}

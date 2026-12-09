// Recording colour sliders shown live: an SVG filter on the canvas, same maths as videoFilter() in video.js.
const NS = 'http://www.w3.org/2000/svg';
export const isNeutral = (k) => ['contrast', 'brightness', 'saturation', 'gamma'].every((n) => (k?.[n] ?? 1) === 1);

export function showLook(canvas, k, on) {
  if (!on || isNeutral(k)) { canvas.style.filter = ''; return; }
  let svg = document.getElementById('look-svg');
  if (!svg) {
    svg = document.createElementNS(NS, 'svg'); svg.id = 'look-svg'; svg.setAttribute('style', 'position:absolute;width:0;height:0');
    document.body.append(svg);
  }
  const s = k.saturation, d = 1 - s, r = 0.2126 * d, g = 0.7152 * d, b = 0.0722 * d, c = k.contrast * k.brightness, i = (0.5 - 0.5 * k.contrast) * k.brightness;
  const fn = (t) => ['R', 'G', 'B'].map((x) => `<feFunc${x} ${t}/>`).join('');
  svg.innerHTML = `<filter id="look" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1">
    <feColorMatrix type="matrix" values="${r + s} ${g} ${b} 0 0 ${r} ${g + s} ${b} 0 0 ${r} ${g} ${b + s} 0 0 0 0 0 1 0"/>
    <feComponentTransfer>${fn(`type="linear" slope="${c}" intercept="${i}"`)}</feComponentTransfer>
    <feComponentTransfer>${fn(`type="gamma" exponent="${1 / k.gamma}"`)}</feComponentTransfer></filter>`;
  canvas.style.filter = 'url(#look)';
}

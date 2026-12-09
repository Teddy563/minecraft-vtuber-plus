// Video colours. Chrome's recorder writes full-range colour (black = 0, white = 255) and many players and editors read it
// as the usual video range (16-235), which looks far too contrasty. Everything we save is converted to standard BT.709.
const { spawn } = require('child_process');

const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
const parseLook = (o = {}) => ({ contrast: num(o.contrast, 1, 0.3, 2), brightness: num(o.brightness, 1, 0.3, 2), saturation: num(o.saturation, 1, 0, 2.5), gamma: num(o.gamma, 1, 0.4, 2.5) });

/** ffmpeg filter: the user's recording sliders, then standard video colours. Same maths as lookFilter() in src/look.js. */
function videoFilter(look, alpha) {
  const { contrast: c, brightness: b, saturation: s, gamma: g } = parseLook(look), f = [];
  if (c !== 1 || b !== 1 || s !== 1 || g !== 1) {
    const [R, G, B] = [0.2126, 0.7152, 0.0722], k = 1 - s, n = (v) => v.toFixed(5);
    f.push(`format=${alpha ? 'gbrap' : 'gbrp'}`);
    if (s !== 1) f.push(`colorchannelmixer=rr=${n(R * k + s)}:rg=${n(G * k)}:rb=${n(B * k)}:gr=${n(R * k)}:gg=${n(G * k + s)}:gb=${n(B * k)}:br=${n(R * k)}:bg=${n(G * k)}:bb=${n(B * k + s)}`);
    const e = `'255*pow(clip(((val/255-0.5)*${c}+0.5)*${b},0,1),1/${g})'`;
    f.push(`lutrgb=r=${e}:g=${e}:b=${e}`);
  }
  f.push('scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int',
    `format=${alpha ? 'yuva420p' : 'yuv420p'}`, 'setparams=range=tv:colorspace=bt709:color_trc=bt709:color_primaries=bt709');
  return f.join(',');
}

/** Encode: input = ffmpeg input arguments. Calls done(error or null) once. */
function encode({ input, out, look, alpha, fps, live }, done) {
  const args = ['-y', ...input, '-vf', videoFilter(look, alpha), '-r', String(fps),
    ...(alpha ? ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '18', ...(live ? ['-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1'] : []), '-c:a', 'libopus']
      : ['-c:v', 'libx264', '-crf', '16', '-preset', live ? 'veryfast' : 'slow', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k']),
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709', out];
  let err = '', ended = false;
  const end = (e) => { if (!ended) { ended = true; done(e); } };
  const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  p.on('error', (e) => end('ffmpeg not found: ' + e.message));
  p.on('close', (code) => end(code === 0 ? null : err));
}
module.exports = { videoFilter, encode };

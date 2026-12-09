// Video colours. Chrome's recorder writes full-range colour (black = 0, white = 255) and many players and editors read it
// as the usual video range (16-235), which looks far too contrasty. Everything we save is converted to standard BT.709.
const fs = require('fs');
const { spawn } = require('child_process');

const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
const parseLook = (o = {}) => ({ contrast: num(o.contrast, 1, 0.3, 2), brightness: num(o.brightness, 1, 0.3, 2), saturation: num(o.saturation, 1, 0, 2.5), gamma: num(o.gamma, 1, 0.4, 2.5) });

/** ffmpeg filter: the user's recording sliders, then standard video colours. Same maths as lookFilter() in src/look.js. */
function videoFilter(look, alpha, short) {
  const { contrast: c, brightness: b, saturation: s, gamma: g } = parseLook(look), f = [];
  if (c !== 1 || b !== 1 || s !== 1 || g !== 1) {
    const [R, G, B] = [0.2126, 0.7152, 0.0722], k = 1 - s, n = (v) => v.toFixed(5);
    f.push(`format=${alpha ? 'gbrap' : 'gbrp'}`);
    if (s !== 1) f.push(`colorchannelmixer=rr=${n(R * k + s)}:rg=${n(G * k)}:rb=${n(B * k)}:gr=${n(R * k)}:gg=${n(G * k + s)}:gb=${n(B * k)}:br=${n(R * k)}:bg=${n(G * k)}:bb=${n(B * k + s)}`);
    const e = `'255*pow(clip(((val/255-0.5)*${c}+0.5)*${b},0,1),1/${g})'`;
    f.push(`lutrgb=r=${e}:g=${e}:b=${e}`);
  }
  // short: largest allowed short side (720 = 720p, whatever the shape); never scales up
  const size = short ? `w='if(gt(iw,ih),-2,min(${short},trunc(iw/2)*2))':h='if(gt(iw,ih),min(${short},trunc(ih/2)*2),-2)'` : 'trunc(iw/2)*2:trunc(ih/2)*2';
  f.push(`scale=${size}:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int`,
    `format=${alpha ? 'yuva420p' : 'yuv420p'}`, 'setparams=range=tv:colorspace=bt709:color_trc=bt709:color_primaries=bt709');
  return f.join(',');
}

const COLOR = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709'];
function ffmpeg(args, done) {
  let err = '', ended = false;
  const end = (e) => { if (!ended) { ended = true; done(e); } };
  const p = spawn('ffmpeg', ['-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  p.on('error', (e) => end('ffmpeg not found: ' + e.message));
  p.on('close', (code) => end(code === 0 ? null : err));
}

const CRF = { high: 16, medium: 22, small: 28 };
/** Encode: input = ffmpeg input arguments. Calls done(error or null) once. */
function encode({ input, out, look, alpha, fps, live, quality = 'high', mbps = 0 }, done) {
  const crf = CRF[quality] || CRF.high;
  ffmpeg([...input, '-vf', videoFilter(look, alpha), '-r', String(fps),
    ...(alpha ? ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf + 2), ...(live ? ['-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1'] : []), '-c:a', 'libopus']
      : ['-c:v', 'libx264', '-crf', String(crf), '-preset', live ? 'veryfast' : 'slow', ...(mbps ? ['-maxrate', `${mbps}M`, '-bufsize', `${mbps * 2}M`] : []), '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k']),
    ...COLOR, out], done);
}

/** Bitrate, size and frame rate so `seconds` of video fits in `mb` megabytes (with 4% to spare). */
function fitPlan(mb, seconds, fps, audio) {
  const ak = audio ? 96 : 0, kbps = Math.max(80, Math.floor(mb * 8000 * 0.96 / Math.max(1, seconds)) - ak);
  return { ak, kbps: Math.min(kbps, 16000), short: kbps >= 6000 ? 1440 : kbps >= 3500 ? 1080 : kbps >= 900 ? 720 : kbps >= 400 ? 480 : 360, fps: Math.min(fps, kbps >= 2200 ? 60 : kbps >= 250 ? 30 : 20) };
}
/** Two-pass encode that ends up under `mb` megabytes (Discord's upload limit). */
function encodeToFit({ input, out, look, fps, mb, seconds, audio }, done, shrink = 1, tries = 3) {
  const p = fitPlan(mb * shrink, seconds, fps, audio), log = out + '.pass';
  const common = [...input, '-vf', videoFilter(look, false, p.short), '-r', String(p.fps), '-c:v', 'libx264', '-preset', 'medium', '-b:v', `${p.kbps}k`, '-maxrate', `${Math.round(p.kbps * 1.5)}k`, '-bufsize', `${p.kbps * 2}k`, '-passlogfile', log];
  const end = (err) => { for (const x of ['-0.log', '-0.log.mbtree']) fs.rmSync(log + x, { force: true }); done(err, p); };
  ffmpeg([...common, '-pass', '1', '-an', '-f', 'null', '-'], (e1) => (e1 ? end(e1) : ffmpeg([...common, '-pass', '2', ...(p.ak ? ['-c:a', 'aac', '-b:a', `${p.ak}k`] : ['-an']), '-movflags', '+faststart', ...COLOR, out], (e2) => {
    if (e2) return end(e2);
    const over = fs.statSync(out).size / (mb * 1e6);
    if (over > 1 && tries > 1) return encodeToFit({ input, out, look, fps, mb, seconds, audio }, done, shrink / over * 0.95, tries - 1);
    end(null);
  })));
}
module.exports = { videoFilter, encode, encodeToFit, fitPlan };

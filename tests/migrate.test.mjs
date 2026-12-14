// Settings migration check: node tests/migrate.test.mjs
import { loadSrc } from './load-src.mjs';
const { mergeImported, DEFAULTS } = await loadSrc('settings.js');
const assert = (c, m) => { if (!c) throw new Error(m); };
const v5 = { version: 5, model: { outerStyle: 'flat' }, face: { eyeHeight: 1.4, trackOpenness: true, pupilSize: 0.5 }, perf: { shadowSize: 1024 } };
const a = mergeImported(v5);
assert(a.model.outerStyle === 'flat', 'v5 keeps outerStyle');
assert(a.face.pupilSize === 0.5, 'v5 keeps pupilSize');
assert(a.face.eyeHeight === 1.4, 'v5 keeps eyeHeight (v5 step already ran)');
assert(a.face.trackOpenness === false && a.perf.shadowSize === 4096, 'v6 step resets');
const old = mergeImported({ model: { outerStyle: 'flat', scale: 2 }, face: { eyeHeight: 1.4 } });
assert(old.model.outerStyle === 'voxel' && old.model.scale === 2 && old.face.eyeHeight === 1, 'v0 gets all steps, keeps others');
const again = mergeImported(a);
assert(JSON.stringify(again) === JSON.stringify(a), 'idempotent');
assert(mergeImported(DEFAULTS()).version === DEFAULTS().version, 'current untouched');
assert(mergeImported({ version: 6, lighting: { edgeShadow: 0.3, edgeGlimmer: 0.9 } }).lighting.edgeShadow === 0, 'v7 zeroes edgeShadow');
assert(mergeImported({ version: 6, lighting: { edgeGlimmer: 0.9 } }).lighting.edgeGlimmer === 0.5, 'v8 resets glimmer to render look');
const v7 = mergeImported({ version: 7, lighting: { exposure: 2, toneMapping: 'neutral', showHelpers: true, lights: [] }, model: { ao: 0, scale: 2 } });
assert(v7.lighting.toneMapping === 'agx' && v7.lighting.exposure === 1.1 && v7.lighting.lights.length === 3 && v7.lighting.showHelpers === true, 'v8 applies render look, keeps helpers');
assert(v7.model.ao === 0.6 && v7.model.scale === 2, 'v8 resets ao, keeps scale');
const v8 = mergeImported({ version: 8, body: { yaw: 0.6, roll: 2 }, face: { lookDeadzone: 0.25, lookThreshold: 0.3 } });
assert(v8.body.yaw === 1 && v8.face.lookDeadzone === 0.4 && v8.face.lookThreshold === 0.3, 'v9 resets yaw + deadzone only');
assert(DEFAULTS().body.maxTilt === 18 && DEFAULTS().animation.idleArms === 'down', 'v9/v10 defaults');
assert(mergeImported({ version: 9, animation: { idleArms: 'desk', stride: 2 } }).animation.idleArms === 'down', 'v10 resets idleArms to down');
assert(mergeImported({ version: 9, animation: { stride: 2 } }).animation.stride === 2, 'v10 keeps other animation');
// Full body / motion capture: only new keys (no version bump), so old saves keep everything and gain the defaults.
const v10 = mergeImported({ version: 10, animation: { stride: 2 }, tracking: { mirror: false, neutral: { yaw: 0.2 } } });
assert(v10.version === DEFAULTS().version && DEFAULTS().version >= 10, 'full-body keys merge without their own version bump');
assert(v10.legs.track === true && v10.legs.minVisibility === 0.6 && v10.space.enabled === false && v10.space.maxDistance === 3 && v10.video.mirror === false, 'v10 save gains leg / space / video defaults');
assert(v10.animation.stride === 2 && v10.tracking.mirror === false && v10.tracking.neutral.yaw === 0.2 && v10.tracking.neutral.hipW === 0, 'v10 save keeps its own values, neutral gains hip origin');
{ const v = mergeImported({ version: 10, face: { blinkSource: 'tracked', trackOpenness: true, pupilSize: 0.7 } }); assert(v.face.blinkSource === 'random' && v.face.trackOpenness === false && v.face.pupilSize === 0.7, 'v11 resets blinks/openness only'); }
{ const v = mergeImported({ version: 11, emotes: { angryTh: 0.7, smileTh: 0.5 } }); assert(v.emotes.angryTh === 0.3 && v.emotes.smileTh === 0.5, 'v12 lowers brow thresholds only'); }
{ const v = mergeImported({ version: 21, audio: { faceQuiet: 0.15, faceLoud: 0.45, gain: 3 } }); assert(v.audio.faceQuiet === 0.27 && v.audio.faceLoud === 0.56 && v.audio.gain === 3, 'v22 takes the new jaw thresholds only'); }
{ const v = mergeImported({ version: 21, face: { rig: { enabled: true, mirror: false } } }); assert(v.face.rig.useEyes === true && !('enabled' in v.face.rig), 'old designed-face switch still upgrades'); }
console.log('migrations ok');

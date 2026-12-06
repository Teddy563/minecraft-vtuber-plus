# Studio roadmap (research done 2026-12-06, Opus subagents; nothing below is built yet unless marked DONE)

DONE (commit 1eec437):
- Offline pipeline: `app.offline.mocap(file)` tracks every video frame with an exact 1/fps clock and saves `clips/<name>.json`.
  `app.offline.render({timeline|clip, fps, size, alpha})` steps frames, the server encodes them with ffmpeg to `renders/<name>.mp4` (or `.webm` with alpha).
- Body lock + pose setup sliders (`settings.rig`): only the head, face and mouth are tracked.
- Heavy pose model option.

## 1. Cameras that follow the character, and scenes (cameras.js, motion.js) — DONE (branch feat/camera-scenes, see SCENES.md; close / ecu / ots / hero retuned after screenshots)
- `SHOTS` named offsets relative to the character root (feet), in skin pixels; `fov` in degrees:

  | Shot | pos | target | fov |
  |---|---|---|---|
  | establish | [-50,64,240] | [-56,18,0] | 36 |
  | wide | [-24,30,160] | [-32,18,0] | 30 |
  | full | [0,18,80] | [0,16,0] | 30 |
  | medium | [0,24,48] | [0,22,0] | 30 |
  | mcu | [0,27,36] | [0,26,0] | 30 |
  | close | [0,28,32] | [0,27.5,0] | 28 |
  | ecu | [0,27.5,20] | [0,27.5,0] | 24 |
  | side | [58,26,2] | [0,24,0] | 32 |
  | three4 | [-42,26,52] | [0,22,0] | 30 |
  | ots | [14,32,-30] | [-6,22,80] | 36 |
  | hero | [10,4,44] | [0,22,0] | 40 |
  | high | [0,84,52] | [0,12,0] | 34 |
  | top | [0,160,1] | [0,0,0] | 40 |

- `Director.anchor()` returns root position, yaw and scale. `view(shot)` gives absolute pos and target; `facing: true` makes the camera turn with the character.
- Timeline items: `{cam}` cut, `{cam, dur, ease}` move, `{orbit:{deg,dur}}`, `{push:{to,dur}}`, `{end:true}`, `{record:{res,fps}}`.
  - `Motion.update` routes camera keys to `director.shot(k)`.
  - `play()` sets `active` only if the timeline has pose or clip items, so camera-only scenes keep live tracking.
- Throttle the camera's overlay send to 40 ms; skip `app.save()` while a timeline runs; send relative shots to the overlay.

## 2. Left-side set (world.js) — DONE (branch feat/camera-scenes)
- `scene.set: 'none' | 'corner' | 'patch'` at screen-left (x −9…−3 blocks, z −5…+2), at least 3 blocks from the character.
  - corner: walls, bookshelf, desk, lantern.
  - patch: grass, oak tree, flowers.
- Hoist `box()` out of `furniture()`.
- Lighting: the set gets its own warm PointLight. `fitShadow` fits the union of the character and the set; follow the root when it moves.

## 3. Minecraft map import (server: new `mcmap.js`; browser: `world.js` 'import')
- Parse in Node with zero dependencies: gunzip plus a small NBT reader.
  - Formats: `.schem` (Sponge v2/v3), vanilla `.nbt`, later `.litematic` and `.mca`.
  - Maps live in `data/maps/` (private, gitignored); served at `/api/map/<name>` as `{size, palette, data(base64 Uint16), markers}`.
- Step 1, full cubes:
  - Face-culled merged geometry, one material group per texture.
  - The spawn sign `[vtuber]` is moved to the origin facing +Z, so bake, shadow fit and presets keep working.
  - Camera signs `[cam:name]`, line 2 = height offset.
- Step 2, real block models from the user's own jar:
  - Widen the `openMcZip` filter to `blockstates/` and `models/`.
  - Resolve variants and multipart; generic element mesher.
- Step 3, Minecraft-style light baked into vertex colours:
  - Sky and block light by BFS; emitters: torch 14, lantern 15, glowstone 15, …
  - 0fps-style vertex AO.
  - Add 4–6 point lights near spawn for the character.
- Risks:
  - Block names and sign text formats change across versions; log unknown blocks.
  - Glass and water sorting.
  - Map size: cap the face count.

## 4. Tracking accuracy (tracking.js, arms.js, legs.js) — items 3-5 DONE (clipsmooth.js, two-pass `offline.mocap`)
Ranked by win per effort:
1. ~~Frame-stepped offline video~~ (DONE: `offline.mocap`).
2. Heavy model for offline (DONE: option).
3. Offline two-pass smoothing on raw landmarks:
   - Fill gaps where visibility is below 0.5.
   - Savitzky-Golay filter (window 9–15, order 2–3), weighted by visibility.
   - Then run the solvers with smoothing at 0.
4. Geometry fixes:
   - Lean = tilt of hip-mid → shoulder-mid in world space (now it is the sideways offset, `arms.js:404`).
   - Torso yaw: average the shoulder and hip lines.
   - Legs relative to the pelvis (`legs.js:52`).
   - Leg bone-length gating.
5. Visibility-weighted One Euro cutoff: `mc * (0.3 + 0.7*vis)`.
6. Best quality offline: GVHMR (research licence) or WHAM (MIT) give SMPL.
   - Map SMPL joints to MediaPipe indices and reuse the solvers; root x/z/turn from `transl` / `global_orient`; foot locking.
   - Needs WSL2; the SMPL model licence is non-commercial.
7. "Acting" without tracking:
   - Whisper word timestamps.
   - An LLM picks pose ids from `pngtuber/pose-guide.csv`.
   - Send a `[{t,pose,dur}]` timeline to `POST /api/motion`, plus audio-energy nods.

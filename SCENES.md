# Scenes: follow cameras, timelines and the left-side set

A scene is a motion timeline (`src/motion.js`) whose items can also move the camera (`src/cameras.js`).
Send it from any local tool:

```sh
curl -X POST localhost:8417/api/motion -d '{"timeline": {"items": [...]}}'
```

or from the page: `app.motion.play(items)`, or pre-render it: `app.offline.render({ timeline, seconds, fps, size, name })`.

## Items

Every item has `t` (seconds from the start). Items with the same `t` run together.

| Item | What it does |
|---|---|
| `{t, pose, dur, ease, x, z, turn}` | tween to a pose from `pngtuber/poses.json`; `x` / `z` walk on the floor (skin pixels, 16 = 1 block), `turn` in radians |
| `{t, clip, loop, speed}` | play a motion clip (`/clips/<name>.json`) |
| `{t, cam: 'medium'}` | cut to a shot and keep following the character every frame |
| `{t, cam: 'medium', dur: 1.2, ease: 'smooth'}` | move smoothly into the shot, landing on the character even while it walks |
| `{t, orbit: {deg: 40, dur: 1}}` | orbit around the character (positive = counter-clockwise seen from above) |
| `{t, push: {to: 0.6, dur: 0.8}}` | scale the camera-to-target distance (0.6 = 40% closer, above 1 pulls back) |
| `{t, fov: 20, dur: 0.5}` | zoom (field of view in degrees) |
| `{t, end: true}` | end the scene: the character goes back to tracking, follow stops, a recording stops |

`cam` looks up your saved cameras (Scene & camera → studio cameras) by name first, then the built-in shots:
`establish, wide, full, medium, mcu, close, ecu, side, three4, ots, hero, high, top`.
`side` and `ots` turn with the character; the others only move with it. `establish` and `wide` frame the
character right of centre, leaving the left of the frame for the set.
Eases: `smooth` (default), `linear`, `pop` (overshoots).

Orbit / push / zoom work on the current shot, or on the current free view when no shot is active.
Dragging the view with the mouse ends the follow.

A timeline with only camera items leaves face and body tracking live. With `pose` or `clip` items the
script drives the body.

## Recording

`{"timeline": {"record": {"res": "1080p", "fps": 60}, "items": [...]}}` starts the live recorder
(never the microphone) before the clock starts and stops it on `{end: true}`. A recorded scene needs an
`end` item. For frame-exact output use `app.offline.render({ timeline, ... })` instead (`renders/<name>.mp4`).

## Left-side set

Scene & camera → **Set (left side)**: `none`, `corner` (reading corner: planks floor, two walls with log
pillars, bookshelves, a desk with a lantern, a plant, glowstone) or `patch` (grass, oak tree, flowers, a
path, a fence). It stands screen-left of the character (x −9…−3 blocks, z −5…+2), on top of any block
scene or none; **Set further left** shifts it. Inside the Minecraft room / dark oak house it shrinks to
stay clear of their walls and shelves. Settings: `scene.set`, `scene.setX`.

**Shot** in the same folder cuts to a built-in shot.

## Example

```json
{ "timeline": { "items": [
  { "t": 0,   "cam": "establish" },
  { "t": 0,   "pose": "wave" },
  { "t": 0.6, "cam": "medium", "dur": 1.2 },
  { "t": 0.6, "pose": "explain", "x": 32 },
  { "t": 1.9, "orbit": { "deg": -50, "dur": 1 } },
  { "t": 2.2, "pose": "cheer", "x": -16, "z": 8 },
  { "t": 3,   "push": { "to": 0.6, "dur": 0.8 } },
  { "t": 4,   "cam": "side", "dur": 0.6 },
  { "t": 6,   "end": true }
] } }
```

OBS overlays follow shots from their own character, so the camera stays locked to it even with network jitter.

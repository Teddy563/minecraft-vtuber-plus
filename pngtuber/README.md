# PNGtuber kit

Pose images of the character, a player with pop-in animation for OBS / recordings, and a pose guide for editing agents.

- `poses.json`: the pose set. Each entry has an id, name, emotion, hotkey, **when to use**, **cue words** and **avoid when**, plus the render spec.
- `poses/<id>.png`: 2048×2048 transparent images (soft trailer-style light with an edge glint, no outline).
- `sheet-labelled.png` / `sheet-transparent.png`: all poses on one 2048×2048 sheet.
- `thumbs/<id>.png` + `sheet-thumbs-*.png`: thumbnail set, 1024×1024, turned 15–40° to the right. `thumbs.json` lists faces and bodies that combine freely, plus the 30 rendered combos (render: `__kit.thumb(id)`, then `postprocess.py <dir> --thumbs dump.json`).
- `pose-guide.xlsx` / `.csv`: the pose table with agent rules and a cue example.

## Player (served by the app: `npm start`, then open these)
| URL | What |
|---|---|
| `http://localhost:8417/pngtuber/?nohelp` | OBS browser source (transparent). Pops between poses. |
| `http://localhost:8417/pngtuber/?control` | Control panel: click a pose or press its key, and every player page switches. |
| `…/pngtuber/?bg=green` | Green screen (for video editors) |
| `…/pngtuber/?mic=1` | Bounce and grow with your voice |
| `…/pngtuber/?cycle=4` | Auto-cycle every 4 s |
| `…/pngtuber/?cues=cues.json&autoplay` | Play a cue list: `[{"t":0,"pose":"wave"},{"t":2.5,"pose":"explain","dur":3}]` |

Keys in the player: the pose hotkeys (see the panel), `←/→` previous / next, `Space` auto-cycle, `P` play cues, `N` show the pose name, `H` help.

## Live 3D motion (the app, not the PNGs)
The app's character tweens between the same poses and moves around the canvas. Clicks in `?control` drive it too.
```
curl -X POST localhost:8417/api/motion -d '{"pose":"wave","x":10,"turn":0.4,"dur":0.4}'
curl -X POST localhost:8417/api/motion -d '{"timeline":[{"t":0,"pose":"wave"},{"t":2,"pose":"explain","x":-8},{"t":4,"clip":"/clips/dance.json","loop":true}]}'
curl -X POST localhost:8417/api/motion -d '{"stop":true}'
```
Options: `x` / `z` move on the floor (skin pixels, 16 = one block; z toward the camera), `turn` in radians, `dur` seconds, `ease` pop / smooth / linear.
Clips (recorded motion): `{"rec":"start"}` / `{"rec":"stop"}` records the tracked motion and downloads `clip.json`; for mocap from a video (e.g. a dance reference), turn on "Save motion clip at the end" in the video options and open the video file: the clip downloads when it ends. Put clips in `/clips/` and play them with `{"clip":"/clips/name.json","x":0,"speed":1,"loop":true}`. Record the result with the app's Record button.

## Re-rendering
Pose specs live in `poses.json`. `tools/render-kit.js` renders them in the app (paste into a page evaluate on a test port, never 8417), and `tools/postprocess.py` crops them and makes the sheets. `tools/make-table.py` rebuilds the guide.

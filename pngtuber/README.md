# PNGtuber kit

Pose images of the character, a player with pop-in animation for OBS / recordings, and a pose guide for editing agents.

- `poses.json`: the pose set. Each entry has an id, name, emotion, hotkey, **when to use**, **cue words** and **avoid when**, plus the render spec.
- `poses/<id>.png`: 2048×2048 transparent images. `poses/sticker/<id>.png` is the same with a white sticker outline.
- `sheet-labelled.png` / `sheet-transparent.png`: all poses on one 2048×2048 sheet.
- `pose-guide.xlsx` / `.csv`: the pose table with agent rules and a cue example.

## Player (served by the app: `npm start`, then open these)
| URL | What |
|---|---|
| `http://localhost:8417/pngtuber/?nohelp` | OBS browser source (transparent). Pops between poses. |
| `http://localhost:8417/pngtuber/?control` | Control panel: click a pose or press its key, and every player page switches. |
| `…/pngtuber/?style=plain` | Images without the sticker outline |
| `…/pngtuber/?bg=green` | Green screen (for video editors) |
| `…/pngtuber/?mic=1` | Bounce and grow with your voice |
| `…/pngtuber/?cycle=4` | Auto-cycle every 4 s |
| `…/pngtuber/?cues=cues.json&autoplay` | Play a cue list: `[{"t":0,"pose":"wave"},{"t":2.5,"pose":"explain","dur":3}]` |

Keys in the player: the pose hotkeys (see the panel), `←/→` previous / next, `Space` auto-cycle, `P` play cues, `N` show the pose name, `H` help.

## Re-rendering
Pose specs live in `poses.json`. `tools/render-kit.js` renders them in the app (paste into a page evaluate on a test port, never 8417), and `tools/postprocess.py` crops them and makes the stickers and sheets. `tools/make-table.py` rebuilds the guide.

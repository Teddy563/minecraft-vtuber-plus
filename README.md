# Minecraft VTuber Plus

A Minecraft-style VTuber studio: your webcam drives a 3D block character made from any Minecraft skin, sitting at a desk
in a Minecraft room. It runs in your browser from a small local server and works **fully offline** after the first
install. Your webcam and mic never leave your computer.

Minecraft VTuber Plus is a fork of [niam-n/minecraft-vtuber](https://github.com/niam-n/minecraft-vtuber) by
[Teddy563](https://github.com/Teddy563), built with help from Claude. It adds a streamer desk, block rooms, camera
angles, motion-capture projects and a new editor layout.

*NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.*

![The editor: webcam and arm settings on the left, faces and moods on the right, the bear at the desk in the magic library in the middle](docs/ui.jpg)

## Quick start (Windows)

1. Install [Node.js](https://nodejs.org/) (the LTS version).
2. On this page click **Code → Download ZIP** and extract it, or run
   `git clone https://github.com/Teddy563/minecraft-vtuber-plus.git`.
3. Double-click **`make-shortcuts.bat`** once. It puts **Minecraft VTuber Plus** on your desktop and in the Start menu.
4. Open it from there. The first start downloads the libraries and tracking models, then the app opens in its own
   window, without tabs or an address bar. Closing the window stops it, unless OBS is still showing the overlay.
5. Press **Start webcam** in the Webcam tab, look at your screen, press **C** to calibrate.

On macOS or Linux, run `npm install` then `npm start` and open http://localhost:8417. There are no release downloads:
running it from the code is the simplest way, and `start.bat` keeps it up to date with `npm install` each time.

## Rooms

![Nine of the rooms, each with a different mood: cabin, gamer bedroom, magic library, cherry garden, nether, sci-fi lab, beach hut, mine, treehouse](docs/rooms.jpg)

Over a dozen block rooms, drawn with the textures of your own installed Minecraft, so no game files are in this repository. Two
more choices have no room at all:
- **Just the desk:** only the table, keyboard and monitor, on a transparent background, no chair. Use it as an OBS layer.
- **Plain studio:** the desk and chair on your background colour.

Rooms have game particles (enchanting glyphs flying into the book, smoke, torch flames), the game's chest, lanterns
hanging on chains, and switches to turn off the 3D props or the particles.

## Faces and emotions

![Twelve poses with their moods: cheer, laugh, sad, angry, surprised, shocked, shrug, suspicious, smug, thinking, facepalm, flex](docs/faces.jpg)

The face copies yours through the webcam. Hold **F + 1…0** for a mood (happy, sad, angry, surprised, confused,
suspicious, shocked, excited, curious, sleepy, smug), or pick one of 34 poses under *Body lock & pose setup*. Paint your own faces in
the face editor, or build one from parts in the face designer. The pupils follow where you look, and blinks and winks
are tracked.

## What's new in Plus

- **New editor layout:** tabs on both sides (Webcam, Rooms, Desk, Presets on the left; Faces, Look, Motion, Lights,
  Record on the right), mood buttons along the bottom, and **H** hides it all for streaming.
- **Streamer desk:** the character sits at a desk. With *Follow my keyboard and mouse* on, the hands copy your real
  typing and mouse. When you stop, it keeps typing and moving the mouse on its own instead of freezing.
- **Your own desk:** pick the keyboard, mouse, pad, chair, table and desk item, and recolour each one (Desk tab →
  *Colours*), with RGB lights on or off.
- **Cameras:** 12 desk angles (webcam, over the shoulder, close-up, low hero, hands, top down, wide, room view and more).
  Drag the view to set up your own, then click *📌 Save this angle*.
- **Arms:** block arms follow your palm, and a raised hand swings out from the head like in the trailers, so waves read
  cleanly. *Arm style* presets: *Trailer*, *Vanilla*, *Exact* and *Bendy* (elbows and knees).
- **Motion-capture projects:** in the Record tab press **⏺ Take**, act it out, press again and name it. A project keeps
  your motion (head, eyes, mouth, arms, body, moods) and the scene. Play it back in any room, with other props and
  cameras, keep the new scene, or **Render video** to an MP4. Renders go frame by frame at the Record settings, so no
  frames drop.
  Projects are saved in `data/projects/`.
- **Recording:** *🎬 Video setup* sets 1080p, 60 fps, 16:9, trailer lighting and steadier hands in one click. **R**
  records.
- **Side webcam:** if your webcam stands beside your screen, set *Webcam angle* in the Desk tab and press **C** while
  looking at your screen. If the saved webcam is unplugged, it falls back to another one.

## Installation

### Requirements
- **[Node.js](https://nodejs.org/) 18 or newer.** It's used only to install the libraries and run a small local web server. Choose the LTS installer, and check it worked with `node --version`.
- **Google Chrome, Microsoft Edge or Opera.** Other browsers haven't been tested.
- **A webcam.** A **microphone** is optional, for mouth movement.
- **An internet connection for the first install**, to download the libraries and the tracking models. After that it runs offline.

### Steps
1. **Get the code.** Clone the repository, or download it as a ZIP and extract it somewhere, for example `Documents\Minecraft VTuber Plus`.
   ```
   git clone https://github.com/Teddy563/minecraft-vtuber-plus.git "Minecraft VTuber Plus"
   cd "Minecraft VTuber Plus"
   ```
2. **Install** the libraries (three.js, MediaPipe and lil-gui go into `node_modules/`) and the tracking models (into `models/`):
   ```
   npm install
   ```
   On Windows you can skip this step, because `start.bat` runs it automatically every time it starts. Models already in
   `models/` aren't downloaded again.

### Running it
- **Windows:** double-click **`start.bat`**. It starts the server and opens the app in its own Chrome, Edge or Opera window. That window keeps running at full speed when a fullscreen game covers it (see *Fullscreen games* below). It uses its own browser profile, stored in `data/browser`, so the first time it asks again for camera and mic permission.
- **Any system:** run `npm start`, then open http://localhost:8417.

Keep the terminal window open while you use the app, and press Ctrl+C in it to stop. The first time you start the webcam and microphone, the browser asks for permission. Click **Allow**.

You must open the page through the server. Opening `index.html` directly won't work, because browsers only allow webcam access on `localhost` or `https`.

### Updating
Pull or download the new version, run `npm install` again, then restart. Your settings, skin, painted faces and background are kept.

### Troubleshooting
- **`EADDRINUSE` error when starting:** another copy is probably already running (or the MC Skin VTuber Studio app), so close it. Or use a different port: `PORT=9000 npm start` (macOS/Linux) or `set PORT=9000 && npm start` (Windows Command Prompt).
- **Webcam permission denied:** click the camera icon in the address bar, allow the camera and the microphone, then reload.
- **Webcam is black or won't start:** another app (OBS, Discord, Zoom, Teams) may be using it. Close that app, or in OBS use the overlay instead of capturing the webcam directly.
- **"Face tracking failed to load":** the models aren't in `models/`. Connect to the internet and run `npm install` again.
- **Fullscreen games (e.g. Minecraft) stop the tracking:** when a window is covered, Windows tells the browser it's hidden, and the browser slows down or pauses that page, including the webcam. Open the app with `start.bat`, whose window is launched with that turned off. If you open the app in a normal browser tab instead, put it on a second monitor, or play in windowed or borderless mode. If Windows or another app does switch the webcam off, the app reconnects to it by itself.
- **Low FPS:** turn on *Performance → Show FPS counter* and try *Fast preset*, and make sure hardware acceleration is on in your browser settings.

## Using it
- **Skin:** drag a skin PNG onto the page or use *Upload skin PNG*. 64×64, legacy 64×32 and HD skins all work, and slim
  arms are detected automatically.
- **Tracking:** press **Start webcam** in the Webcam tab, look straight at the camera, then press **Calibrate** (or **C**).
- **Faces:** *Expressions → Open face editor* paints the face for *Normal*, *Eyes closed*, *Talking* and *Loud*.
- **Face designer:** *Expressions → Open face designer* builds a Story Mode-style face from separate parts: eyes, pupils
  that follow where you look, a closed eye, eyebrows that rise and lower with yours, and a mouth that smiles, frowns and
  opens as you talk (built from settings, or painted shapes). Each part has its own pixel grid; drag it into place on the
  face and scroll to resize it. It is off by default (the 3D eye layer is the default); turn on *Use designed eyes* or
  *Use designed mouth* to use it, and mix them freely, e.g. designed eyes with the simple mouth. The default design is
  made for the default skin.
- **One eye:** if you have one eye, set *Accessibility → Eye tracking* to *My left eye only* or *My right eye only* (your own
  side, whether or not *Mirror* is on). That eye then drives blinks and pupils for both of the avatar's eyes, and the other
  side of your face is ignored for them. Press **Calibrate** again after changing it.
- **Text size:** *Accessibility → Text size* zooms the settings panel.
- **Mouth:** *Mouth (mic + face)* picks whether the mic, your mouth, or both open it.
- **Nametag:** *Nametag → Show nametag* puts a Minecraft-style name above the head ("Player" until you type a *Name*).
  *Attach mode* makes it face the camera, turn with the head, or sit fixed on the head in 3D. *Text sharpness* only changes
  how crisp the text is; use *Size* to make it bigger.
- **Hair motion:** *Model → Hair motion* (off by default) lets the head's outer layer hang from the top of the head and trail a little
  behind when you turn or nod. *Hair motion amount* sets how far.
- **Background:** upload an image or a looping video, or use a colour or green screen.
- **Settings search:** type in the search box at the top of the panel to find a setting.
- **H** hides all UI. Drag to orbit, scroll to zoom, right-drag to pan.

## Getting the model into your stream or call
1. **OBS / Streamlabs Browser Source (recommended, transparent):** *Sources → + → Browser*, URL
   `http://localhost:8417/overlay`, width/height = your canvas (e.g. 1920 × 1080). Leave *Shutdown source when not
   visible* and *Refresh browser when scene becomes active* unchecked. The control page's *OBS* section then shows
   **1 connected**. Keep the control page running while you stream: it does the tracking.
2. **Output window, for anything that captures windows** (OBS Window Capture, Discord or Zoom screen share): in the
   *OBS* section, click **Open output window**. It shows only the model, on green, and follows the main window live.
   In OBS, add a **Chroma Key** filter to remove the green.
3. **Discord / Zoom / Teams as your camera, through OBS Virtual Camera:** set up option 1 in an OBS scene, click
   **Start Virtual Camera** in OBS, then pick **OBS Virtual Camera** as your camera in Discord (*Settings → Voice & Video*)
   or Zoom. The call shows the whole OBS scene, so add a background behind the model in OBS.

Settings, skin, painted faces and background are stored by the server in `data/`, which is how the OBS overlay (with its
own browser storage) gets them. Use *Save / load files* to export everything to a file, or to move your setup to or from
the MC Skin VTuber Studio app.

## Development
`npm run check` runs the tests (poses, overlay relay, face tracking sides, follow camera).

## Files
- `server.js`: local server. It serves the page, stores shared state in `data/` and relays tracking to the OBS overlay
- `src/`: the page (tracking, model, face designer, UI), shared with the MC Skin VTuber Studio app
- `scripts/get-models.js`: downloads the tracking models into `models/` (run by `npm install`)
- `scripts/check-*.mjs`: the tests
- `start.bat`: Windows launcher (installs, starts the server, opens the full-speed browser window)
- `src/fonts/Monocraft.ttf`: the nametag's Minecraft-style font, [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees
  Hassan, under the SIL Open Font License 1.1 (`src/fonts/Monocraft-LICENSE.txt`)

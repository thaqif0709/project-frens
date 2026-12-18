# Ship Happens

A browser prototype of an online co-op party game for 2-4 friends on a voice call.
You crew a floating restaurant ship: cook orders while sailing between three islands,
keep someone on the wheel, hold on when the waves hit, and deliver the food before the
customers storm off. Seagulls will steal any plate you leave alone.

It is a 3D game with a third-person camera, built on three.js. Working title, original game.
Every model, texture, sound effect and tune is generated in code: there are no art or audio files.

## Run it

Requires Node.js 18+.

```bash
npm install
npm start          # http://localhost:3000
```

- `PORT` sets the port (default 3000).
- `GAME_SPEED=4 npm start` fast-forwards the simulation, useful for reaching the end screen while testing.
- There is no build step. The browser loads the client as ES modules and three.js is served
  from `node_modules` by the game server (`/vendor/three/`), so nothing comes from a CDN.

Open the page, type a nickname and click **Create a ship**. Share the 4-letter code
(or the URL, which gets `?room=CODE` added) with your friends; they enter the code and click **Join**.
The captain (whoever created the ship) starts the voyage. One player is allowed for testing;
the wind is gentler when you sail solo.

URL options: `?q=low` or `?q=high` forces the graphics quality, `?maxfps=30` caps the frame rate.

## How to play

| Input | Action |
| --- | --- |
| `WASD` / arrow keys | Move, relative to the camera |
| Mouse | Look around. Click the view to capture the cursor (Esc frees it), or hold a mouse button and drag. Wheel zooms. |
| `E` / `Space` | Pick up, put down, use the station you are next to. Hold at a cutting board to chop. |
| `Q` | Swat seagulls (empty hands) or throw what you are holding |
| `A` / `D` at the wheel | Steer. `E` lets go of the wheel. |
| `M` | Mute / unmute |

A prompt at the bottom of the screen always says what `E` will do, and the station you can
reach is outlined.

**Stations**

- **Crates** (port rail): fish, bun, tortilla, meat, lettuce. You carry one thing at a time.
- **Chopping boards**: put raw lettuce down, then hold `E` with empty hands to chop it.
- **Grills**: put raw fish or meat down. Green bar = cooking, red bar = about to burn. Burnt food goes in the bin.
- **Plating counter** (middle of the deck): drop prepared ingredients on a place mat to build a dish. When it matches a recipe it turns into the finished dish on a gold-rimmed plate. Pick the plate up with empty hands.
- **Wheel** (in front of the galley cabin): grab it and keep the COURSE needle in the green. Off course, the ship crawls and visibly swings off its heading; pinned in the red for a few seconds and you hit a rock (lose coins, everyone gets thrown about). The camera pulls back while you steer.
- **DELIVER counter** (starboard rail, under the sign): only open when docked (lamps turn green). Hand over a finished plate that someone ordered.
- **Bin**: throws away whatever you are holding.

**Recipes**

- Fish Taco: tortilla + chopped lettuce + grilled fish
- Deck Burger: bun + grilled meat + chopped lettuce
- Surf & Turf Wrap: tortilla + grilled fish + grilled meat (from the second island on)

**The voyage**

Three islands in a row. Orders for the next island are radioed ahead while you sail, and a
walk-up customer or two appears when you dock. Customers queue on the island's dock with a
mood bubble over their heads. Faster delivery means a bigger tip. The ship leaves a dock once
every order there is delivered or has expired.

**Things that go wrong**

- Waves: a warning arrow shows which way the deck is about to tip. The whole ship rolls, and crew and anything lying on the deck slide. Loose food can go under the rope rail and overboard.
- Seagulls: they go for plates with no crew nearby (on the counter or on the deck). Swat them with `Q`. Swat one that has already grabbed a plate and it drops it.
- Throwing: `Q` while holding something lobs it. A crewmate with free hands catches it.

The end screen shows coins, tips, orders delivered and failed, plus a few awards nobody asked for.

## Settings

The gear button (top right, on every screen) opens the settings panel:

- Master, music and sound-effect volume, and a mute toggle (`M`). Saved in `localStorage`.
- Graphics quality. **High** has soft shadows, full particle counts and up to 1.75x pixel ratio.
  **Low** turns shadows off, thins out particles, simplifies the sea foam and renders at 1x pixel ratio.
- The current frame rate.

Sound starts on your first click (browsers do not allow audio before that).

## Project layout

```
server/index.js            HTTP static files + WebSocket endpoint (/ws) on one port; serves three.js from node_modules
server/rooms.js            room codes, lobby, per-room game loop, message handling
server/game.js             the authoritative simulation (movement, stations, orders, waves, gulls, scoring)
shared/constants.js        deck layout, recipes, islands and tuning numbers (used by server and client)
public/index.html          menu, lobby, HUD, results and settings markup
public/style.css
public/js/main.js          networking, lobby UI, keyboard + mouse input, frame loop, sound triggers
public/js/hud.js           HTML overlay: orders, coins, route, course meter, prompts, toasts
public/js/icons.js         2D ingredient icons for the order cards
public/js/audio.js         synthesised sound effects, positional audio, procedural music
public/js/world/index.js   scene set-up, per-frame update, third-person camera
public/js/world/ship.js    hull, deck, railing, cabin, mast, sail, flags, deck clutter
public/js/world/stations.js  crates, boards, grills, plating counter, wheel, delivery counter, bin
public/js/world/food.js    ingredients (raw / prepared / burnt), plates and finished dishes
public/js/world/crew.js    character builder (bodies, outfits, hats, swappable faces) and crew animation
public/js/world/gulls.js   seagulls
public/js/world/island.js  the three ports (beach, harbour town, volcano), docks, locals, customers
public/js/world/scenery.js sea rocks, buoys, driftwood, jumping fish, far birds
public/js/world/ocean.js   ocean shader (waves, shallows, foam, wake) and shoreline surf
public/js/world/sky.js     sky dome, sun, clouds, lights, horizon islands
public/js/world/effects.js particles: smoke, steam, sparks, splashes, feathers, coins
public/js/world/textures.js  procedural canvas textures (wood, sailcloth, signs, ...)
public/js/world/util.js    small helpers, noise, and `bake()` which merges static meshes to cut draw calls
```

**How it fits together.** The server simulates each room at 20 ticks per second on a flat 2D
deck and broadcasts a full state snapshot every tick. Clients send only inputs: a move direction
(already converted from camera-relative to deck coordinates), whether interact is held, a steering
value, and action presses. The client turns each snapshot into the 3D scene and smooths positions
between snapshots. 40 server "pixels" are one metre. Heights (thrown items, gulls) and the wave
tilt direction come from the server, so what you see sliding is what the server is sliding.
Rooms live in memory: restarting the server ends every game, and you must run a single instance.

## Assets, sources and licences

There are no downloaded assets in this repository.

| What | Source | Licence |
| --- | --- | --- |
| 3D models (ship, stations, food, characters, gulls, islands) | Built from three.js primitives and custom geometry in `public/js/world/` | Part of this project |
| Textures (wood, sailcloth, signs, sand, coals) | Drawn onto canvases at start-up in `textures.js` | Part of this project |
| Sound effects and ambience | Synthesised into audio buffers at start-up in `audio.js` | Part of this project |
| Music (lobby, sailing, docked, results jingle) | Original tunes played by a small Web Audio sequencer in `audio.js` | Part of this project |
| [three.js](https://threejs.org/) r187 | npm dependency | MIT |
| [ws](https://github.com/websockets/ws) | npm dependency | MIT |

Text uses whatever "Trebuchet MS" / system sans-serif font the browser has.

## Deploy

It is one Node process that serves the client and the WebSocket on the same port, so any host
that runs Node and supports WebSockets works. Keep it to **one instance** (rooms are in memory).
`node_modules` must be present at runtime because three.js is served from it.

### Render

1. Push this repo to GitHub and create a new **Web Service** from it.
2. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
3. Render sets `PORT` for you. WebSockets work out of the box.
4. Free instances sleep when idle, which drops running games; the first visit after a nap takes a while.

### Fly.io

A `Dockerfile` is included (listens on 8080).

```bash
fly launch --no-deploy     # accept the Dockerfile, set internal_port = 8080 in fly.toml
fly deploy
fly scale count 1          # one machine only
```

If you let Fly stop idle machines (`auto_stop_machines`), running games end when it stops.

## Known limits of the prototype

- No reconnect: refreshing the page mid-voyage drops you, and you cannot join a voyage in progress.
- No client-side prediction, so movement has the latency of your connection to the server.
- Keyboard and mouse only: no touch or gamepad controls.
- The simulation is 2D underneath. The deck is flat, crew cannot fall overboard, and thrown items pass over stations.
- Balance numbers are first guesses; tweak `TUNING` in `shared/constants.js`.

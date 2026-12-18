# Ship Happens

A browser prototype of an online co-op party game for 2-4 friends on a voice call.
You crew a floating restaurant ship: cook orders while sailing between three islands,
keep someone on the wheel, hold on when the waves hit, and deliver the food before the
customers storm off. Seagulls will steal any plate you leave alone.

Working title, original game, no external art: everything is drawn with canvas shapes.

## Run it

Requires Node.js 18+.

```bash
npm install
npm start          # http://localhost:3000
```

- `PORT` sets the port (default 3000).
- `GAME_SPEED=4 npm start` fast-forwards the simulation, useful for reaching the end screen while testing.

Open the page, type a nickname and click **Create a ship**. Share the 4-letter code
(or the URL, which gets `?room=CODE` added) with your friends; they enter the code and click **Join**.
The captain (whoever created the ship) starts the voyage. One player is allowed for testing;
the wind is gentler when you sail solo.

## How to play

| Key | Action |
| --- | --- |
| `WASD` / arrow keys | Move |
| `E` / `Space` | Pick up, put down, use the station you are next to. Hold at a cutting board to chop. |
| `Q` | Swat seagulls (empty hands) or throw what you are holding |
| `A` / `D` at the wheel | Steer. `E` lets go of the wheel. |

**Stations**

- **Crates** (top rail): fish, bun, tortilla, meat, lettuce. You carry one thing at a time.
- **CHOP** boards: put raw lettuce down, then hold `E` with empty hands to chop it.
- **GRILL**: put raw fish or meat down. Green bar = cooking, red bar = about to burn. Burnt food goes in the bin.
- **PLATE** counter (middle of the deck): drop prepared ingredients on a slot to build a dish. When it matches a recipe it gets a gold rim. Pick the plate up with empty hands.
- **HELM**: grab the wheel and keep the COURSE needle in the green. Off course, the ship crawls; pinned in the red for a few seconds and you hit a rock (lose coins, everyone gets thrown about).
- **DELIVER** mat: only open when docked. Hand over a finished plate that someone ordered.
- **BIN**: throws away whatever you are holding.

**Recipes**

- Fish Taco: tortilla + chopped lettuce + grilled fish
- Deck Burger: bun + grilled meat + chopped lettuce
- Surf & Turf Wrap: tortilla + grilled fish + grilled meat (from the second island on)

**The voyage**

Three islands in a row. Orders for the next island are radioed ahead while you sail, and a
walk-up customer or two appears when you dock. Faster delivery means a bigger tip. The ship
leaves a dock once every order there is delivered or has expired.

**Things that go wrong**

- Waves: a warning arrow shows which way the deck is about to tilt. Crew and anything lying on the deck slide, and there are no railings, so loose food can go overboard.
- Seagulls: they go for plates with no crew nearby (on the counter or on the deck). Swat them with `Q`. Swat one that has already grabbed a plate and it drops it.
- Throwing: `Q` while holding something throws it. A crewmate with free hands catches it.

The end screen shows coins, tips, orders delivered and failed, plus a few awards nobody asked for.

## Project layout

```
server/index.js       HTTP static file server + WebSocket endpoint (/ws) on one port
server/rooms.js       room codes, lobby, per-room game loop, message handling
server/game.js        the authoritative simulation (movement, stations, orders, waves, gulls, scoring)
shared/constants.js   deck layout, recipes, islands and tuning numbers (used by server and client)
public/index.html     menu, lobby, game and results screens
public/style.css
public/js/main.js     networking, lobby UI, keyboard input
public/js/render.js   canvas drawing and interpolation
```

The server simulates each room at 20 ticks per second and broadcasts a full state snapshot
every tick. Clients send only their inputs (movement direction, interact held, action presses)
and smooth entity positions between snapshots. Rooms live in memory: restarting the server
ends every game, and you must run a single instance.

## Deploy

It is one Node process that serves the client and the WebSocket on the same port, so any host
that runs Node and supports WebSockets works. Keep it to **one instance** (rooms are in memory).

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
- No sound, no touch controls.
- Balance numbers are first guesses; tweak `TUNING` in `shared/constants.js`.

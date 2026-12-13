# 2.5D

**[Play it in your browser: 25d.earthtojake.com](https://25d.earthtojake.com/)**

An open-world, third-person web-swinging game in a painterly Brooklyn at dusk. Swing between towers, dive down avenues, climb walls, ride the trains, ferries and aerial tram, and race a 16-checkpoint challenge. The whole city is built in code and painted by custom shaders in Three.js.

[![2.5D: leaping off a Brooklyn rooftop at sunset](docs/screenshot.jpg)](https://25d.earthtojake.com/)

[![Swinging through the city](docs/preview.webp)](https://25d.earthtojake.com/)

[Watch the 30-second trailer](https://x.com/earthtojake/status/2131870709098107222)

The look is inspired by the Spider-Verse films. This project is not affiliated with Sony Pictures or Marvel.

## Controls

You start on top of the tallest tower. Hold **W + E** to leap and chain swings down the avenue. For a faster dive, sprint with **W + Shift**, jump with **Space** and hold **Q**, then switch to **E** near the rooftops and release on the upswing for height. Move into a wall to climb.

| Action | Keyboard and mouse | Touch | Standard gamepad |
| --- | --- | --- | --- |
| Move (camera-relative) | WASD | Drag from lower left | Left stick |
| Slow walk / sprint | Hold C / Shift | Push farther to run | Tilt gently / hold LT |
| Look | Click to capture the mouse, right drag or arrow keys | Drag on the right | Right stick |
| Zoom | Wheel | Pinch above the sticks | LB / RB |
| Jump | Space | Jump | A |
| Swing | Hold E | Hold Swing and drag to aim | Hold RT |
| Dive | Hold Q or Ctrl | Hold Dive | Hold B |
| Pause and controls | Esc, P or / | Pause | Menu |

Keyboard shortcuts:

| Key | Action |
| --- | --- |
| V | Back to the top of the tower |
| R | Rooftop studio |
| T | Start or end the challenge (R retries) |
| B | Painted / base rendering, same view |
| N | Sunset / dusk |
| M | Sound on or off |
| F | Fullscreen |
| H | Hide or show the overlay |

In the pause menu, use the D-pad to move, A to select and B to resume. The challenge clock starts when you move, and your best run's splits are saved in the browser.

## How it works

- **Three.js 0.180** with hand-written GLSL. Every building, street, bridge, train and passer-by is generated at load time ([`src/world/`](src/world)). The [material](src/render/light.js) layers [surface patterns](src/render/swatches.js), [brush marks](src/render/paper.js), light and shadows in [`wash.frag`](src/render/wash.frag). The [final pass](src/render/finish.frag) adds ink, color separation and depth effects. Press **B** to compare with plain shading.
- **Player**: a rigged human model with a retargeted walk, re-dressed in code ([`src/player/`](src/player)). Swinging, climbing, parkour and swimming live in [`src/game/`](src/game).
- **Audio**: the score and city sounds are synthesized offline in plain JavaScript ([`scripts/sound/`](scripts/sound)) and encoded to MP3 with FFmpeg. No samples.
- **Vite** builds the client. The paintings ([`art/`](art)) and the character are packed into one binary scene file.
- **Cloudflare Worker** ([`worker/`](worker)) serves the build. Scene blocks are sent only to same-origin POSTs and encrypted per request with ephemeral ECDH and AES-GCM ([`src/delivery.js`](src/delivery.js)). It also accepts optional, anonymous play counts (see [Play counts](#play-counts)).

## Build it yourself

You need Node 24, npm, FFmpeg with `libmp3lame`, and a browser with hardware-accelerated WebGL 2. To build the character you also need Blender 5.2 and ImageMagick.

```sh
npm ci
```

### 1. Get the character model

The character model is not included in this repository. It is built from two free models by [Renderpeople](https://renderpeople.com/free-3d-people/), used under their [terms](https://renderpeople.com/general-terms-and-conditions/). Download the FBX archives `rp_carla_rigged_001_FBX.zip` and `rp_nathan_animated_003_walking_FBX.zip` into one directory. The [rig script](scripts/rig.py) transfers the walk onto the rigged model and writes `out/scans/Carla.glb`, which the game uses:

```sh
ARCHIVES=/path/to/the/zips
BLENDER=/path/to/blender   # Blender 5.2 with FBX import; ImageMagick's convert on PATH
mkdir -p out/scans
"$BLENDER" -b -noaudio -t 4 --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/rig.py -- "$ARCHIVES" out/scans
```

### 2. Pack, record and run

```sh
npm run pack    # out/pack.bin: paintings, compressed mesh, color map and walk
npm run sound   # out/sound/rooftops.mp3 and crossings.mp3 (takes about a minute)
npm run dev     # builds out/build and serves it through the Worker
```

Open <http://127.0.0.1:4173/>. After code changes, run `npm run build` again, or `npm run preview` to serve the existing build. Repack after changing the rig or a painting.

### Add a painted prop

Use [`Batch`](src/world/batch.js) in a [world builder](src/world.js) before the shadow bake. It accepts a static Three.js mesh in metres:

```js
import { Batch } from './batch.js'

export function addProp(ctx, source) {
  source.updateWorldMatrix(true, false)
  const batch = new Batch()
  batch.mesh(source.geometry, { color: 0xb7513d, kind: 'brick', ao: 0.94 }, source.matrixWorld)
  return batch.build(ctx, { name: 'Chimney' })
}
```

The batch copies positions, normals and UVs and adds vertex color, surface kind, glow and occlusion. Use one batch per `map`, as in the [studio](src/world/studio.js). Set `dynamic: true` on moving batches and register collisions with `ctx.solid` or `ctx.box`.

## Test

```sh
npm test               # play-count unit tests, then browser checks on a test build
npm run test:footing   # movement and climbing against the real city geometry
```

`npm test` runs the [play-count tests](test/activity.test.mjs) on Node's SQLite, builds `out/test` and drives it in headless Chromium through a temporary local Worker ([`test/browser.mjs`](test/browser.mjs)): delivery, keyboard, mouse, simulated touch in both orientations, the challenge, audio and the visual toggles. Screenshots go to `out/shots/`. Playwright's Chromium is used if installed (`npx playwright install chromium`); otherwise set `CHROME` to a Chromium executable. Software WebGL works but is slow, so allow several minutes.

`npm run test:footing` builds `out/capture`, which adds a deterministic `?proof` clock, and checks individual physics steps. [`scripts/replay.mjs`](scripts/replay.mjs) uses the same build to render scripted input to PNG frames; run it with `--help`.

## Deploy to Cloudflare

The [Worker config](wrangler.jsonc) serves `out/edge` with `run_worker_first`, so every request goes through [`worker/index.js`](worker/index.js).

```sh
npx wrangler login
npm run deploy    # packs, builds out/edge, then runs wrangler deploy
```

To use your own domain, uncomment `routes` in `wrangler.jsonc`. If you turn on Cloudflare Web Analytics for the site, `node test/browser.mjs https://your.domain/ --edge` checks the live deployment, including the analytics beacon.

### Play counts

The game can report anonymous session totals (active time, swings, jumps, distance and so on) to `/play` on first movement, every 30 seconds of play and when play stops. A random browser ID lasts 90 days, and the Worker hashes both IDs before storage. There are no positions, keystrokes or network addresses, and no read endpoint. Players can switch **Stats off** in the pause menu, and Do Not Track and Global Privacy Control turn reporting off automatically.

Reporting is off unless you set it up:

1. `npx wrangler d1 create 2-5d-play`, then uncomment `d1_databases` in `wrangler.jsonc` and paste the database ID.
2. `npx wrangler d1 execute 2-5d-play --remote --file worker/play.sql`
3. Deploy with your site's origin: `PLAY_ORIGIN=https://your.domain npm run deploy`

Rows older than 90 days are pruned as new sessions arrive.

## Layout

| Path | Contents |
| --- | --- |
| `src/` | The game: [`main.js`](src/main.js), `world/` (the city), `player/`, `game/` (movement, camera, input, challenge), `render/` (shaders), `sound/` |
| `art/` | Sky and mural paintings, packed into the scene |
| `scripts/` | Pack, rig, audio recorder, local server and replay tool |
| `worker/` | Cloudflare Worker, play counter and its schema |
| `test/` | Unit and browser tests |
| `out/` | Everything generated or downloaded (ignored by git) |

## License

Code and the paintings in `art/` are released under the [MIT License](LICENSE). The Renderpeople models are not included and remain under their publisher's license.

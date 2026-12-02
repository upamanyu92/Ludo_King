# Ludo Realms

A Ludo game for the web and Android with four themed realms, a cast of
original animated characters, computer players, soft synthesised sound,
vibration, two hero-team realms (Hero Legends and your own Custom Hero Teams),
and Bluetooth games for up to four phones.

The whole game is one self-contained file, `www/index.html`. Open it in a
browser and it plays. The `android/` folder wraps the same file in an Android
app, which is what makes Bluetooth play possible.

## What is in the game

- **Players.** 2, 3 or 4 players. Choose how many are computer players: none
  (everyone shares the device), some, or all but you. Computer skill is Easy,
  Normal or Hard.
- **Bluetooth games.** Two to four phones: one hosts and up to three friends
  join. Android app only.
- **Realms.** Starfall (space saga), Spellspire (wizard academy), Coral Coast
  (pirate seas) and Metro Mighty (superhero city). A realm changes the board,
  scenery, dice, typeface, sounds, effect words and the four characters.
- **Wildlife & Aquatic (3D).** The default realm, drawn with three.js as a
  tabletop diorama: a crafted board, four miniature biomes, sixteen animated
  animals and a die that is thrown onto the board. See below.
- **Hero Legends.** A realm of sixteen original heroes in four teams (Steel
  Vanguard, Wild Talents, Star Rovers and Spark Street Crew), one hero per
  token. Every hero has a power that decides how a capture looks, sounds and
  feels. See below.
- **Custom Hero Teams.** A sixth realm with the same four-teams-of-four layout,
  driven by one file you can edit, for your own art and names. See below.
- **Customize a team.** On the setup screen, **Customize** lets you rename a
  team and its heroes, rewrite their speech bubbles and swap any portrait for
  a picture from your gallery. It works in both hero realms.
- **Characters.** Sixteen original designs drawn in code. They blink, look
  around, hop, cheer, sulk, get dizzy when captured, and talk in speech
  bubbles. Captures and homecomings get a full-width cameo.
- **Sound.** Everything is synthesised with the Web Audio API, kept quiet on
  purpose, with a light reverb and a gentle generated tune per realm.
- **Vibration.** Separate patterns for the dice, hops, captures, being
  captured, reaching home and winning.
- **Settings.** Sound effects, volume, music, vibration, visual effects
  (Ultra, Balanced or Low-power), camera, speech bubbles, automatic single moves, game speed, realm.

## Rules

- Roll a 6 to bring a token out of your yard.
- Tokens travel clockwise around the track, then up their coloured lane.
- Landing on a lone rival sends it back to its yard. Star cells and start
  cells are safe.
- Two of your tokens on the same cell shield each other.
- A 6, a capture, or bringing a token home earns another roll. A third 6 in a
  row ends the turn.
- Home needs the exact number. First to bring all four tokens home wins.

## Run it

```bash
npm install
npm run build      # writes www/index.html
npm run serve      # builds, then serves www/ on a local port
npm test           # rules engine and computer-player tests
```

`npm run build -- --dev` skips minification.

## Android app

You need Android Studio (or the Android SDK) and JDK 21.

```bash
npm install
npm run android:sync   # build the web game and copy it into android/
npm run android:open   # open the project in Android Studio, then Run
```

Or from a terminal: `cd android && ./gradlew assembleDebug`. The APK lands in
`android/app/build/outputs/apk/debug/`.

Every push to `main` also builds a debug APK on GitHub Actions. Open the
latest run of the **Build** workflow and download the
`ludo-realms-debug-apk` artifact.

### Bluetooth games (2 to 4 phones)

1. Install the app on every phone and turn Bluetooth on.
2. Everyone taps **Bluetooth game**.
3. One person taps **Host a game** and allows the phone to be visible.
4. Everyone else taps **Join a game** and picks the host from the list.
5. The lobby lists who has joined and which team each person will play. When
   at least one friend is in (up to three), the host taps **Start the game**.

Seats: 2 players sit opposite each other, 3 and 4 fill the next corners. Each
phone turns its board so your own corner is nearest.

The app asks for the Nearby devices permission on Android 12 and higher. On
Android 11 and lower it asks for Location, which Android requires before it
will list nearby Bluetooth devices; location services must also be on.

The link uses Bluetooth Classic (RFCOMM) in a star: every friend connects to
the host. The host decides every dice roll, passes each friend's move on to the
others, and sends a checksum after each move so all phones agree. If a friend
leaves mid-game, the game goes on and a computer player takes their seat on
every phone. If the host leaves, the others can finish against the computer.
Only seat numbers, team ids and token numbers travel over the link, never
pictures, so every phone draws the heroes from its own copy of the pack.

A web browser cannot open a Bluetooth connection between phones, so in the
browser the Bluetooth screen explains this and offers the same group link
between up to four tabs of one browser, which is useful for trying the protocol.

## Hero Legends and Custom Hero Teams

Both realms use the same pack layout: four teams (Red, Blue, Green, Yellow),
four heroes each, one hero per token (token 1 to 4). Each lives in its own
folder:

```
public/themes/hero-legends/    Hero Legends (original heroes, shipped)
public/themes/custom-teams/    Custom Hero Teams (placeholders for your own art)
  teams.json        the one file to edit: names, roles, powers, colours, speech lines
  avatars/
    red-1.svg ...   portraits, red-1 .. yellow-4
    logo-red.svg    team logos
```

`teams.json` has four teams. Each has `teamId` (`red`, `blue`, `green` or
`yellow`; this decides the board corner), `teamName`, `primaryColor`,
`accentColor`, `teamLogo` and four `members`. Each member has `id`, `name`,
`role`, `power`, `avatar` and `lines` with short quips for `rollSix`,
`capture`, `captured` and `home`. Bad or missing entries fall back to the
built-in pack instead of breaking the game.

**Hero Legends.** The sixteen heroes are original designs with their own names,
looks and lines. They are not characters from any film or comic. `node
tools/gen-legends.mjs` rewrites their portraits and `teams.json`.

| Team | Heroes (role, power) |
| --- | --- |
| Steel Vanguard (red) | Arc Marshal (leader, blast), Bastion Prime (tactician, shock), Stormhammer (heavy, lightning), Gargantus (tank, shock) |
| Wild Talents (blue) | Razorback (striker, slash), Captain Visor (leader, blast), Gale Queen (elemental, lightning), Psyra (telekinetic, psychic) |
| Star Rovers (green) | Cosmo Rogue (leader, blast), Sable Edge (striker, slash), Timberon (tank, roots), Fuse (tech, blast) |
| Spark Street Crew (yellow) | Silkrunner (agile, web), Nightstitch (stealth, venom), Cinder Kid (striker, flame), Rockjaw (tank, shock) |

**Powers.** `power` is one of `blast`, `lightning`, `flame`, `web`, `slash`,
`roots`, `psychic`, `venom` or `shock`. When a hero captures, its power picks
the visual effect (a lightning flash, a web burst, a flame burst, an energy
beam, claw cuts, vines, rings pulled inward, venom drips, a ground slam), a
soft matching sound and a matching vibration. The Visual effects, Sound and
Vibration settings apply as usual: with effects on Low there are no screen
flashes and fewer particles. The phone of a player who just got captured feels
the usual "hit" vibration instead.

**Your own pictures.** Put `red-1.png` (or `.webp`) in `avatars/` next to
`red-1.svg`. A `.png` is used first, then `.webp`, then the file `avatar` points
to. Square images work best; they are cropped to a circle. Then run
`npm run build`. The build copies the folders next to `index.html` and also
builds the pictures into the single file, so both the Android app and the
stand-alone page show them. Placeholders are only used where you supplied
nothing.

**Customize (in the game).** On the setup screen each seat shows its team and
its four heroes. **Change team** swaps the team in that seat with another.
**Customize** opens a sheet for that team: a new team name, each hero's name,
four speech-bubble fields per hero (put `|` between lines to give a hero
several; each line is cut at 34 letters) and **Choose photo**, which opens the
device gallery. The photo is cut to a square from the middle, scaled to
256 x 256 and saved in the browser's IndexedDB on that phone. Names and quips
are saved in local storage. **Original** brings back a hero's own picture and
**Reset team to the original** clears every edit for that team. Nothing
changes until you tap Save.

These edits are local. Over Bluetooth only team ids, seat numbers and token
numbers travel, so a friend sees the same teams drawn from their own phone's
copy, with their own edits. If the browser refuses to store data (some private
windows), edits last until the page is closed.

**In the game.** Each token shows its hero in a glowing team-coloured ring.
Tokens blink, bob, hop, cheer at home and sulk when captured, using any
picture. Stacked tokens fan out so each face stays visible. Heroes speak their
own lines, and a capture shows a banner such as "Bastion Prime knocked out
Timberon!" with both portraits.

`node tools/gen-pack.mjs` rewrites the Custom Hero Teams placeholder SVGs. Add
`--json` only if you want it to overwrite `teams.json` too.

## Wildlife & Aquatic (3D)

The only realm drawn with a real 3D engine (three.js, WebGL2). It is built as a
tabletop diorama: a wooden table, a crafted board on it, a miniature biome in
each yard and sixteen animals. The other realms stay on the 2D canvas.

| Team | Yard | Animals | Capture effect |
| --- | --- | --- | --- |
| Ocean Tide (blue) | A lagoon: animated water over a sandy bed, shore stones, a sandbar, reeds | Dolphin, Orca, Sea Turtle, Manta Ray | splash wave |
| Savanna Pride (yellow) | Golden savanna: swaying grass, warm boulders, an acacia | Lion, Tiger, Cheetah, Brown Bear | claw slash |
| Sky Flight (red) | A windy cliffside: crimson rock spires, a nest, drifting mist | Scarlet Macaw, Northern Cardinal, Red-Tailed Hawk, Crimson Flamingo | wing gust |
| Jungle Hop (green) | A lily pond: mossy banks, ferns, lotus flowers, floating pollen | Tree Frog, Green Butterfly, Emerald Beetle, Grasshopper | leaf burst |

**How the picture is made**

- **Materials.** Every surface is PBR with albedo, normal and a packed
  occlusion/roughness/metalness map. The maps are not downloaded: `src/texgen.js`
  bakes them on the GPU when the realm starts (2048 px for the table, 1024 px
  for the board, terrain and animal skins on Ultra; half that on Balanced).
- **Board.** A mitred hardwood frame with bevelled edges and a clear coat, a
  dark bed with every cell set into it as its own honed-stone tile, and
  brushed-gold inlays: stars on the safe houses, rings on the start tiles,
  chevrons up the home paths, a medallion in the centre.
- **Light.** A real HDR sky (Poly Haven "Quarry 01", CC0, in `assets/env/`)
  filtered with PMREM for reflections, a warm sun with a 2048 px soft shadow
  map, cool and warm fill lights, a rim light, and soft contact shadows under
  every animal.
- **Post-processing** (`src/post.js`): the scene is drawn in HDR, then bloom
  (stars, the 6 shockwave, glints on the water), ACES tone mapping, FXAA and a
  light vignette.
- **Water.** One shader for the lagoon and the pond: the bed seen through the
  waves, drifting caustics, foam where it laps the bank, sun glints, and real
  sky reflections from the standard lighting.
- **Animals.** Each is a procedural rig of rounded parts (no `.glb` files),
  with baked skins: tiger stripes, cheetah spots, a scuted turtle shell, fur,
  layered feathers, wet skin with a clear coat, an iridescent beetle shell,
  veined butterfly wings. They breathe and blink. `src/rigmesh.js` merges the
  parts of an animal into a few skinned meshes bound to its rig, so sixteen
  animals cost about fifty draw calls and not six hundred.
- **Dice.** An ivory die with gold pips is thrown onto the middle of the board:
  it drops, bounces three times and settles, with a wooden clatter at each
  bounce. A 6 sends out a shockwave and a burst of sparks.

**How it plays**

- **Dice and speed.** A 1 is a gentle walk, cruise or hop. A 2 to 5 ramps up
  animation speed, travel speed and trail density. A 6 is the full sprint, with
  speed lines, a small camera zoom, a rush of sound and a rapid vibration.
- **Safe houses.** Landing on a star tile or reaching home starts a looping
  dance with sparkles and a chime; it plays big for a moment, then keeps going
  gently while the animal stays there.
- **Captures** play the attacker's effect with a short camera lean and shake
  before the victim goes home.
- **Camera.** The cube button in the game bar (and Settings) switches between
  the tilted 3D view and a top-down view; the camera glides between them and
  leans toward the player whose turn it is.
- **Graphics** (Settings): **Ultra** is the full picture and the default.
  **Balanced** halves the texture and shadow sizes, the particles and the mesh
  detail. **Low-power** draws the flat 2D board with portrait tokens; it is
  also used automatically when a phone has no WebGL2. On Ultra and Balanced the
  picture is drawn at a lower resolution for a while when frames run long.
- **Sound and vibration.** A footfall per animal (splash, paw, flap, croak,
  flutter, hum, chitter), all synthesised and kept quiet. Vibration is a soft
  tap on a 1, firmer with each number, a burst on a 6 and a double pulse for
  the dance.
- **Bluetooth.** Only the realm id, team and animal choices, dice values and
  token positions cross the link. Each phone draws its own 3D scene.

The models and textures are generated by code. They are detailed and stylised;
they are not sculpted, console-grade assets, which would need authored model
files.

The pack lives in `public/themes/wildlife/`. `teams.json` is written by
`node tools/gen-wildlife.mjs`; the portraits are rendered from the 3D models by
`python3 tools/gen_wildlife.py` (needs headless Chrome and Pillow). A hero in
any pack can name an `"animal"` (see `src/animal-info.js` for the sixteen) and
a power of `splash`, `claw`, `gust` or `leaf`.

### Animals as .glb files (Blender)

The sixteen animals are also shipped as `.glb` files in `public/models/`, and the
game uses them when they load (fetched on demand, only the animals of the game
being played, and only on the Ultra preset). If a file is missing or fails to
load, that animal is built in code, as before.

Each file holds the mesh, its skeleton, its textures (WebP) and eleven animation
clips: `idle`, `walk`, `run`, `sprint`, `dance0` to `dance3`, `sad`, `cheer`,
`dizzy`. `src/models.js` mixes them from the token's state: the gait phase sets
the stride, speed picks walk, run or sprint, and a safe-house dance plays the
dance clip.

To make or change them:

1. `python3 tools/export_glb.py` builds every animal with its real skins in
   headless Chrome, records the clips by posing the rig, and writes
   `assets/models-src/*.glb` (not committed; it is regenerated).
2. Open any of them in Blender to sculpt, repaint or re-rig. Keep the clip
   names and the bone names (`models.json` names the chest and eye bones).
3. `python3 tools/blender/refine.py [src] [out]` imports each file with the
   `bpy` module (`pip install bpy`) or inside Blender
   (`blender -b -P tools/blender/refine.py`), tidies it, limits skin weights to
   four bones, and writes `public/models/*.glb` plus `models.json`.
4. `python3 tools/glb_anim.py` photographs the files beside the code-built animals
   in the same poses; `python3 tools/glb_check.py` plays the game with them.

Joints in the files carry no scale: the shape scale of each part is folded into
its children's offsets, because Blender drops bone scale on import.

## Movement and dancing

Tokens in the older realms are drawn with a faux 3D pose on the canvas (lean,
stride squash, perspective scale, turning to face where it goes,
light-from-above shading). Only Wildlife & Aquatic uses a real 3D engine.

- Dice 1: slow walk. Dice 2 to 5: walk, a little faster each number.
- Dice 6 (and leaving the yard): the character's fast mode, run, fly or swim.
- Reaching the safe house: a full dance, then a gentle one while it stays there.

The fast mode of the sixteen drawn characters is the `ABILITY` map in
`src/gait.js`. A hero in a pack can set `"move": "run" | "fly" | "swim"` in
`teams.json`; without it the move follows the hero's `power`. On the
low graphics setting the shading pass is skipped.

## Vibration support

| Where | Works |
| --- | --- |
| Android app | Yes |
| Chrome and other Chromium browsers on Android | Yes, after the first tap |
| iPhone and iPad | No vibration API. Recent iOS versions give a light tick through a fallback; older ones stay silent |
| Desktop browsers | No |

## Play online

**Play with friends** on the home screen has three ways to play with up to four people: online through the relay in `server/` (a private room with a four-letter code, or quick match with random opponents), Bluetooth between Android phones, or tabs of one browser for trying it out. Online and Bluetooth share the same host-authoritative game link, so a dropped player is replaced by the computer. See `server/README.md` to run or deploy the relay; set `RELAY_URL` when building to use your own server. `MODE=room|quick python3 tools/link_test.py` plays whole 4-player games through a local relay.

## Google Play Games Services

Sign-in, 11 achievements, 2 leaderboards and a cloud save (progress and
preferences move to a new phone) are built into the Android app, and stay off
until the Play Games app id is added: see `play/GAMES.md`. Counting lives in
`src/progress.js`, the bridge in `src/playgames.js`, the native side in
`PlayGamesPlugin.java`. On the web, or before the id is set, nothing changes.

## Project layout

```
src/
  board.js       board geometry: track, lanes, yards
  engine.js      rules; pure and deterministic
  ai.js          computer players
  themes.js      the realms (including the two hero-team themes): colours, cast, lines, music
  pack.js        loads and checks the hero packs (teams.json, avatars) and lays player edits over them
  edits.js       saves team edits (local storage) and gallery portraits (IndexedDB), crops photos
  avatar.js      draws a pack picture as an animated ring token or portrait
  characters.js  the sixteen characters, drawn with canvas paths
  boardart.js    paints the board for a realm
  world3d.js     the 3D world: renderer, camera, lights, tokens, the thrown die, particles
  diorama.js     the table, the crafted board and the four biome yards
  texgen.js      bakes the PBR texture sets on the GPU (wood, stone, gold, terrain, animal skins)
  env.js         the HDR sky, filtered for reflections
  post.js        bloom, tone mapping, FXAA, vignette
  animals.js     the sixteen procedural 3D animals and their animations
  rigmesh.js     merges an animal's parts into a few skinned meshes
  animal-info.js plain data about each animal: biome, gait, sound, power, skin, portrait frame
  diemesh.js     the ivory die with gold pips
  dice3d.js      the small die in a player's plate
  backdrop.js    animated scenery
  gait.js        how a token moves: walk, run, fly, swim, and the home dance
  render.js      frame loop, tokens, animations, cameo, speech bubbles
  fx.js          particles, rings, lines and bolts, flashes, confetti, effect words
  audio.js       synthesised sound effects and music
  haptics.js     vibration patterns
  dice.js        the 3D die
  net.js         group link for up to four players: Bluetooth and browser-tab transports
  game.js        one match: turns, input, events
  ui.js          screens, plates, setup, settings, lobby
  progress.js    achievements, leaderboard scores and the cloud save (counted on the phone)
  playgames.js   bridge to the Play Games plugin (does nothing on the web)
  main.js        wiring
  index.html, styles.css
public/          files copied next to index.html (the three packs, and the .glb animals in models/)
test/            node:test suites: rules, computer players, the packs, wildlife, the .glb animals, the group link
tools/           headless-browser scripts used during development
android/         Capacitor Android project
  app/src/main/java/.../BluetoothLinkPlugin.java   native Bluetooth link
assets/env/      the HDR sky (Poly Haven, CC0); built into the bundle
build.mjs        bundles src/ and fonts into www/index.html
```

## What has and has not been tested

- The rules engine and computer players have automated tests, including 240
  simulated games.
- The built game was played start to finish in headless Chrome: computer-only
  games, a game driven by taps, and a linked game between four tabs with a
  rematch and a player leaving mid-game (`tools/link_test.py`).
- The group link (relay of moves, waiting on one friend, a friend leaving) has
  automated tests against an in-memory network.
- The 3D realm was checked in headless Chrome on a software renderer: both
  cameras, the three graphics presets, portrait and landscape, the thrown die,
  and computer-only games running without console errors. That says it renders
  correctly, not how fast it runs. Frame rate, memory use (Ultra bakes roughly
  165 MB of textures on the GPU) and heat have not been measured on a phone;
  Balanced and the automatic resolution scaling are there for phones that
  struggle.
- The Android Bluetooth plugin was written against the Capacitor 8 plugin API
  but has not been run on physical phones. Treat it as untested until a group
  of devices has completed a game. Hosting for three friends at once, in
  particular, has only been exercised with the browser-tab transport.

## Credits

Fonts: Baloo 2, Oxanium, Almendra, Pirata One and Bangers, all under the SIL
Open Font License, embedded through Fontsource.

3D engine: three.js (MIT). Sky: "Quarry 01" from Poly Haven (CC0), taken from
the three.js examples.

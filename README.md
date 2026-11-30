# Ludo Realms

A Ludo game for the web and Android with four themed realms, a cast of
original animated characters, computer players, soft synthesised sound,
vibration, Custom Hero Teams (your own art and names), and Bluetooth games
for up to four phones.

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
- **Custom Hero Teams.** A fifth realm where each player commands a team of
  four different heroes, one per token. It is driven by one file you can edit;
  see below.
- **Characters.** Sixteen original designs drawn in code. They blink, look
  around, hop, cheer, sulk, get dizzy when captured, and talk in speech
  bubbles. Captures and homecomings get a full-width cameo.
- **Sound.** Everything is synthesised with the Web Audio API, kept quiet on
  purpose, with a light reverb and a gentle generated tune per realm.
- **Vibration.** Separate patterns for the dice, hops, captures, being
  captured, reaching home and winning.
- **Settings.** Sound effects, volume, music, vibration, visual effects
  (High or Low), speech bubbles, automatic single moves, game speed, realm.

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

## Custom Hero Teams

Choose the **Custom Hero Teams** realm. Each of the four teams (Red, Blue,
Green, Yellow) has four characters, one per token (token 1 to 4). Everything
about them lives in `public/themes/custom-teams/`:

```
public/themes/custom-teams/
  teams.json        the one file to edit: names, roles, colours, speech lines
  avatars/
    red-1.svg ...   placeholder portraits, red-1 .. yellow-4
    logo-red.svg    team logos
```

`teams.json` has four teams. Each has `teamId` (`red`, `blue`, `green` or
`yellow`; this decides the board corner), `teamName`, `primaryColor`,
`accentColor`, `teamLogo` and four `members`. Each member has `id`, `name`,
`role`, `avatar` and `lines` with short quips for `rollSix`, `capture`,
`captured` and `home`. Bad or missing entries fall back to the built-in pack
instead of breaking the game.

**Your own pictures.** Put `red-1.png` (or `.webp`) in `avatars/` next to
`red-1.svg`. A `.png` is used first, then `.webp`, then the file `avatar` points
to. Square images work best; they are cropped to a circle. Then run
`npm run build`. The build copies the folder next to `index.html` and also
builds the pictures into the single file, so both the Android app and the
stand-alone page show them. Placeholders are only used where you supplied
nothing.

**In the game.** Each token shows its hero in a glowing team-coloured ring.
Tokens blink, bob, hop, cheer at home and sulk when captured, using any
picture. Stacked tokens fan out so each face stays visible. Heroes speak their
own lines, and a capture shows a banner such as "Bulwark knocked out Viper!"
with both portraits. On the setup screen each seat shows its team and its four
heroes, and **Change team** swaps the team in that seat with another.

`node tools/gen-pack.mjs` rewrites the placeholder SVGs. Add `--json` only if
you want it to overwrite `teams.json` too. The placeholders are original hero
archetypes, not characters from any film or comic.

## Vibration support

| Where | Works |
| --- | --- |
| Android app | Yes |
| Chrome and other Chromium browsers on Android | Yes, after the first tap |
| iPhone and iPad | No vibration API. Recent iOS versions give a light tick through a fallback; older ones stay silent |
| Desktop browsers | No |

## Project layout

```
src/
  board.js       board geometry: track, lanes, yards
  engine.js      rules; pure and deterministic
  ai.js          computer players
  themes.js      the realms (and the Custom Hero Teams theme): colours, cast, lines, music
  pack.js        loads and checks public/themes/custom-teams (teams.json, avatars)
  avatar.js      draws a pack picture as an animated ring token or portrait
  characters.js  the sixteen characters, drawn with canvas paths
  boardart.js    paints the board for a realm
  backdrop.js    animated scenery
  render.js      frame loop, tokens, animations, cameo, speech bubbles
  fx.js          particles, rings, confetti, effect words
  audio.js       synthesised sound effects and music
  haptics.js     vibration patterns
  dice.js        the 3D die
  net.js         group link for up to four players: Bluetooth and browser-tab transports
  game.js        one match: turns, input, events
  ui.js          screens, plates, setup, settings, lobby
  main.js        wiring
  index.html, styles.css
public/          files copied next to index.html (the custom hero pack)
test/            node:test suites: rules, computer players, the pack, the group link
tools/           headless-browser scripts used during development
android/         Capacitor Android project
  app/src/main/java/.../BluetoothLinkPlugin.java   native Bluetooth link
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
- The Android Bluetooth plugin was written against the Capacitor 8 plugin API
  but has not been run on physical phones. Treat it as untested until a group
  of devices has completed a game. Hosting for three friends at once, in
  particular, has only been exercised with the browser-tab transport.

## Credits

Fonts: Baloo 2, Oxanium, Almendra, Pirata One and Bangers, all under the SIL
Open Font License, embedded through Fontsource.

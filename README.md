# Ludo Realms

A Ludo game for the web and Android with four themed realms, a cast of
original animated characters, computer players, soft synthesised sound,
vibration, and a two-phone Bluetooth duel.

The whole game is one self-contained file, `www/index.html`. Open it in a
browser and it plays. The `android/` folder wraps the same file in an Android
app, which is what makes Bluetooth play possible.

## What is in the game

- **Players.** 2, 3 or 4 players. Choose how many are computer players: none
  (everyone shares the device), some, or all but you. Computer skill is Easy,
  Normal or Hard.
- **Bluetooth duel.** Two phones, one hosts and one joins. Android app only.
- **Realms.** Starfall (space saga), Spellspire (wizard academy), Coral Coast
  (pirate seas) and Metro Mighty (superhero city). A realm changes the board,
  scenery, dice, typeface, sounds, effect words and the four characters.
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

### Bluetooth duel

1. Install the app on both phones and turn Bluetooth on.
2. Both players tap **Bluetooth duel**.
3. One taps **Host a game** and allows the phone to be visible.
4. The other taps **Join a game** and picks the host from the list.
5. The host taps **Start the duel**.

The app asks for the Nearby devices permission on Android 12 and higher. On
Android 11 and lower it asks for Location, which Android requires before it
will list nearby Bluetooth devices; location services must also be on.

The link uses Bluetooth Classic (RFCOMM). The host decides every dice roll,
both phones apply the same rolls and moves to the same rules engine, and a
checksum after each move confirms they agree. If a player leaves, the other
can finish the game against the computer.

A web browser cannot open a Bluetooth connection between two phones, so in
the browser the Bluetooth screen explains this and offers the same link
between two tabs of one browser, which is useful for trying the protocol.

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
  themes.js      the four realms: colours, cast, lines, music
  characters.js  the sixteen characters, drawn with canvas paths
  boardart.js    paints the board for a realm
  backdrop.js    animated scenery
  render.js      frame loop, tokens, animations, cameo, speech bubbles
  fx.js          particles, rings, confetti, effect words
  audio.js       synthesised sound effects and music
  haptics.js     vibration patterns
  dice.js        the 3D die
  net.js         two-player link: Bluetooth and browser-tab transports
  game.js        one match: turns, input, events
  ui.js          screens, plates, setup, settings, lobby
  main.js        wiring
  index.html, styles.css
test/            node:test suites for the rules and computer players
tools/           headless-browser scripts used during development
android/         Capacitor Android project
  app/src/main/java/.../BluetoothLinkPlugin.java   native Bluetooth link
build.mjs        bundles src/ and fonts into www/index.html
```

## What has and has not been tested

- The rules engine and computer players have automated tests, including 240
  simulated games.
- The built game was played start to finish in headless Chrome: computer-only
  games, a game driven by taps, and a linked game between two tabs with a
  rematch and a dropped connection.
- The Android Bluetooth plugin was written against the Capacitor 8 plugin API
  but has not been run on physical phones. Treat it as untested until two
  devices have completed a duel.

## Credits

Fonts: Baloo 2, Oxanium, Almendra, Pirata One and Bangers, all under the SIL
Open Font License, embedded through Fontsource.

# Google Play Games Services

The game has Play Games Services built in: sign-in, 11 achievements, 2 leaderboards and a cloud save (progress and preferences follow the player to a new phone). It stays **switched off** until you give it the app id from Play Console. Until then the game plays exactly as before and the Play Games row in Settings stays hidden.

## What the app does

- **Sign-in:** automatic when the player has Play Games; a *Sign in* button in Settings otherwise.
- **Achievements and leaderboards:** counted on the phone (`src/progress.js`), sent when signed in, and sent again after each sign-in, so nothing earned offline is lost. Only wins by one person on a phone count (pass-and-play wins do not).
- **Cloud save:** one saved game named `ludo-realms-progress` holds the counts, what is earned, and these preferences: name, realm, hero teams, level, players, computers, speed, sound, volume, music, vibration, speech bubbles, auto move. Picture settings (graphics, camera) stay on the phone. A new phone takes the cloud preferences once and restarts; counts always merge (the larger of each).
- **Not included:** Play Games multiplayer (the Bluetooth link already covers playing with friends).

## Set it up in Play Console (about 20 minutes)

1. **Play Console, your app, Grow users, Play Games Services, Setup and management, Configuration.** Create a new Play Games Services project for the game (or link the existing one). Note the **Application ID** (a number of about 12 digits).
2. **Credentials.** Add an **Android** credential for package `com.upamanyu.ludorealms`. Create an OAuth client with the SHA-1 of the **app signing key**: Play Console, Test and release, Setup, App signing. Add a second credential for the **upload key** SHA-1 if you want builds you sideload to sign in too, and one for the debug key if you test debug APKs.
3. **Saved Games.** In the same Configuration page, switch **Saved Games** on.
4. **Achievements.** Create these exactly as named (the name decides the resource name the app looks up):

| Name | Description | Type | Resource |
|---|---|---|---|
| First Victory | Win a game. | Standard | `achievement_first_victory` |
| First Capture | Send an opponent's token back to its yard. | Standard | `achievement_first_capture` |
| Safe at Home | Bring a token all the way home. | Standard | `achievement_safe_at_home` |
| Lucky Sixes | Roll three sixes in a row. | Standard | `achievement_lucky_sixes` |
| Flawless Win | Win a game without losing a token. | Standard | `achievement_flawless_win` |
| Better Together | Finish a Bluetooth game with a friend. | Standard | `achievement_better_together` |
| Realm Hopper | Play a game in four different realms. | Standard | `achievement_realm_hopper` |
| Rising Champion | Win 5 games. | Incremental, 5 steps | `achievement_rising_champion` |
| Ludo Legend | Win 25 games. | Incremental, 25 steps | `achievement_ludo_legend` |
| Token Hunter | Capture 25 tokens. | Incremental, 25 steps | `achievement_token_hunter` |
| Happy Feet | Make an animal dance on a safe house 10 times. | Incremental, 10 steps | `achievement_happy_feet` |

   Give each an icon (512 by 512) and 5 to 100 points if asked.
5. **Leaderboards.**

| Name | Order | Format | Resource |
|---|---|---|---|
| Total Wins | Larger is better | Numeric, 0 decimals | `leaderboard_total_wins` |
| Quickest Win | Smaller is better | Numeric, 0 decimals, unit: turns | `leaderboard_quickest_win` |

6. **Testers.** Under Testing, add your own Google account (and your closed-testing group) as Play Games testers; until the game's Play Games project is published only they can sign in.
7. **Get the resources.** On the Achievements page, then the Leaderboards page, choose **Get resources**, then **Android**. Copy the `<string>` lines they give you over the `unset` lines in `android/app/src/main/res/values/games_ids.xml`, and set `app_id` to your Application ID. Leave out the `package_name` line the console includes (it is already in `strings.xml`; a second one stops the build). Keep every other line.
8. **Build and upload** a new release (the Release workflow raises the version code by itself). Test sign-in on a phone, play a game and win, and check the Achievements and Leaderboards buttons in Settings.
9. **Publish** the Play Games Services project from the Configuration page (Publishing). Players outside the tester list can sign in after that.

`app_id` must be set for anything to work. Any other id left as `unset` just skips that one achievement or leaderboard; nothing breaks.

## Notes

- The version of the SDK is in `android/app/build.gradle` (`play-services-games-v2`).
- The native code is `android/app/src/main/java/com/upamanyu/ludorealms/PlayGamesPlugin.java`; the web side is `src/playgames.js`.
- Play Games shows its own banner when an achievement unlocks, so the game adds none.
- Add the new Play Games features to the store listing and the Data safety form (the Google account name and game progress are processed by Google Play Games, not by this app's servers; the app has none).

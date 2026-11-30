# Hero Legends pack

Sixteen original heroes in four teams. Edit `teams.json`, or drop your own
`red-1.png` ... `yellow-4.png` (or `.webp`) into `avatars/`, then run
`npm run build`. You can also change names, speech bubbles and photos inside the
game with **Customize** on the setup screen.

- `teamId` must stay `red`, `blue`, `green` or `yellow`.
- `members[0..3]` are tokens 1 to 4 of that team.
- `power` is one of `blast`, `lightning`, `flame`, `web`, `slash`, `roots`,
  `psychic`, `venom`, `shock`. It picks the capture effect, sound and vibration.
- `lines` hold short quips (34 letters or fewer) for `rollSix`, `capture`,
  `captured` and `home`.

`node tools/gen-legends.mjs` rewrites the portraits and this `teams.json`.

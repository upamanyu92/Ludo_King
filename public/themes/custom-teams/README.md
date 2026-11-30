# Custom Hero Teams pack

Edit `teams.json`, drop your own `red-1.png` ... `yellow-4.png` (or `.webp`)
into `avatars/`, then run `npm run build` from the project root.

- `teamId` must stay `red`, `blue`, `green` or `yellow`.
- `members[0..3]` are tokens 1 to 4 of that team.
- `avatar` is the placeholder file; a `.png` or `.webp` with the same name wins.
- `lines` hold short quips (about 30 characters or fewer) for `rollSix`,
  `capture`, `captured` and `home`.
- Colours are `#rgb` or `#rrggbb`.

Each member also takes a `power` (blast, lightning, flame, web, slash, roots, psychic, venom or shock). Full notes are in the project README under "Hero Legends and Custom Hero Teams".

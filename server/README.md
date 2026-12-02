# Ludo Realms relay

A small WebSocket server for internet games. It does not know the rules: it pairs players and forwards messages, keeping the game's star shape (guests talk to the host, the host talks to guests). Up to four players per room.

- **Private rooms**: the host gets a four-letter code (no I, L, O, 0 or 1), friends enter it.
- **Quick match**: players queue; four pair at once, otherwise two or three are paired after 12 seconds. The first in the queue hosts and the game starts by itself.
- Limits: 16 KB per message, 60 messages per second per connection, 12 connections per IP, 2000 rooms, idle rooms close after 30 minutes. `GET /healthz` reports rooms and waiting players.

Run it locally:

```
cd server && npm install && npm start      # listens on $PORT or 8080
```

Point a page at it with `?server=ws://127.0.0.1:8080` (or the Settings override). The app's built-in address comes from the `RELAY_URL` environment variable at build time (default `wss://ludo-realms-relay.onrender.com`).

Deploy: `render.yaml` at the repository root describes a free Render web service. The free plan sleeps after 15 idle minutes, so the first player waits up to a minute for it to wake.

Known limits: the host rolls the dice and runs the rules, which is fine for friends but not tamper-proof against strangers; a dropped player is replaced by the computer (no rejoin).

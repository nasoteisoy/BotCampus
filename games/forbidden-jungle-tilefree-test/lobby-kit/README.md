# lobby-kit

Start screen, save slot and public games (no room numbers) for small 2-player web games.
Written for Forbidden Jungle. Meant to be copied into Fleet Clash, sprite-stack race and Spectre Spire.

## What the player sees
- **Play solo** (or **Continue** with the save's date and turn, plus **New game**).
- **Public game** -> **Host a game** (game name defaults to "<your name>'s game", optional password, player count)
  or **Open games** (name, host, Players X/Y, a Password lock label, Join). A locked game asks for the password.
- **Continue: <game>** for online games you are already in. A host who left can come back and resume.
- No room codes anywhere.

## Use it
```js
import { createLobby } from './lobby-kit/lobby.js';
const lb = createLobby({
  db: 'https://<your-db>.firebaseio.com/<gameNode>',   // lists live in <db>/lobby, games in <db>/games
  gameKey: 'fj', title, tagline, rules: [{ icon, label }], icon, audio, toast,
  minPlayers: 2, maxPlayers: 2,                         // equal = fixed size, else the host picks
  saveKey: 'game:save', mineKey: 'game:mine', nameKey: 'game:name',   // localStorage keys, one set per game
});
const res = await lb.start();   // { room, me, bot, name, id?, isHost, resume?, resumed? }
```
- `res.room` is a small Firebase room (`get/put/patch/listen`) or a local one for solo. `res.me` is `p1`, `p2`...
- `res.resume` (solo only) is the saved snapshot to put back into the room. `res.resumed` is true when an online game is resumed.
- Call after every action: solo `lb.saveSolo(snapshot, { turn })`; online `lb.touch(id, name, me)` now and then.
- When the game ends: `lb.endGame()` and (solo) `lb.clearSolo()`.
- Online state is just whatever the game writes into `res.room`; it stays there, so anyone rejoining resumes.

## Files it needs
`../shared/net.js` (firebaseRoom, localRoom, playerId), `../shared/icons.js` (needs `lock save globe play plus join users user check back repeat alert`),
and the shared button/screen CSS classes (`.btn`, `.primary`, `.screen`, `.title`, `.sub`, `.rules`, `.rule`, `.dots`, `.fannote`). Its own `lk-*` CSS is injected.

## Behaviour
- Game ids are random and opaque. Passwords are stored only as SHA-256(id + ":" + password).
- Open games shows games updated in the last 3 hours and not full. The host refreshes its listing every minute,
  a full game comes off the list, and the host's listing is deleted on game end. Entries older than 24 hours are tidied.
- Firebase rules are not touched: the paths just have to be writable.

## Known limits
- The password check runs in the browser. Anyone who reads the database could read the hash and the game data,
  so it keeps casual players out; it is not private-grade security. Real enforcement needs server rules.
- Two people grabbing the last seat in the same instant: the seat is re-read after writing, and the loser is told.

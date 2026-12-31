# Escales

A multiplayer merchant shipping game played in **real time**: one day in the game is one real day, and a crossing takes
as many hours as its miles divided by your knots. Set in the 1980s, inspired by the Amiga classic *Ports of Call*.

**Play it:** https://escales.intarynx.com (installable on a phone as a web app, English and French)

*Version française : [README.fr.md](README.fr.md).*

## What is in the game

- A real world map, 28 ports, 36 sea routes, four ship classes, freight with deadlines, paying passengers.
- Weather, breakdowns, rescues, rats, quarantine, war risks and smuggling, all derived from a simulation.
- Harbour manoeuvres, ice fields and shoals steered by hand; the server replays the inputs and decides.
- Loading, refuelling and repairs take hours. Notifications tell you when a ship needs you.

## Run it

```bash
node server.js                     # http://localhost:8080
DAY_SECONDS=300 node server.js     # a five-minute day, for trying things out
```

Node 18 or later. No dependencies, no database, no build step.

## Code

| Folder | Content |
|---|---|
| `shared/` | rules engine, world, simulation and translations, the same files on server and client |
| `public/` | vanilla JavaScript client, canvas art, service worker |
| `server.js`, `push.js` | HTTP server with server-sent events, and Web Push written by hand |
| `test/`, `tools/` | tests, and `tools/partie.js`: twelve captains play a full year and every rule is checked |

```bash
node --test
node tools/partie.js
```

Code comments and source strings are in French; `shared/en.js` holds the English.

The world map comes from [Natural Earth](https://www.naturalearthdata.com/) (public domain).
This project is not affiliated with the authors or owners of *Ports of Call*, and contains none of its files.

MIT licence.

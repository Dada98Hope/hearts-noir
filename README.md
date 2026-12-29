# Hearts Noir

Phone-first Hearts against hundreds of computer regulars, built from Poker Noir. You start a career in a back room with $1,000 and work up through cash games and tournaments to the World Series of Noir. In English and Czech. It is a plain website with no server behind it, works offline, and keeps its save in the browser.

## Run it

You need Node 24 or newer. There is nothing to install.

```bash
npm run dev
```

Open http://localhost:3100.

| Command | What it does |
| --- | --- |
| `npm start` | Serve the game locally |
| `npm run dev` | The same, restarting when server files change |
| `npm test` | Run the tests |
| `npm run build` | Write the finished game to `dist/` |

After you change a file in `public/`, reload twice: the first load still comes from the offline cache.

## Put it online

The game is live at https://dada98hope.github.io/hearts-noir/, served by GitHub Pages from the `gh-pages` branch, which holds only the contents of `dist/`.

To host it elsewhere, run `npm run build` and upload `dist/` to any static host. It also works from a subfolder. Use HTTPS, because browsers only allow offline mode and installing to the home screen there (or on localhost).

Use the build, not `public/` directly: the build fills in the list of files to keep for offline play.

On a phone, open the address in Safari (iPhone) or Chrome (Android) and add it to the home screen. An iPhone keeps the home screen app's save apart from Safari's, so move progress across with a save code.

The icon is `public/icons/icon.svg`; the PNGs next to it are exports of it, and `icon-maskable-512.png` has extra margin for Android's round icons.

## The rules it plays by

- Four players, thirteen cards each. Before play you pass three cards: left, right, across, and every fourth hand none.
- The two of clubs leads. You follow suit if you can. No points on the first trick unless points are all you hold, and hearts can't be led until one has been played.
- Each heart is one point, the queen of spades thirteen. Whoever takes a point pays the table's price for it into the pot right away.
- The fewest points win the pot, and a tie shares it. Take all 26 and you shoot the moon: you get your own money back, plus 26 points from each of the others.
- In tournaments a point costs more at every level. The event ends when fewer than four players are left, and chips decide the final places.

## How saving works

- **One slot.** Everything (career, stats, notes, settings, the table in progress) is one save in the browser. It is overwritten after every action, so reloading can't undo a lost hand. "Save now" writes the same slot.
- **Moving to another device.** The save can be exported as a file or a code. Every save has an id and a counter. A device refuses a save that is older than one it has already seen, and codes that were edited or cut short.
- **Limits.** The game runs entirely on the player's device, so this discourages cheating but cannot prevent it. Two devices that both keep playing from the same save don't merge; the one you load replaces the other.

`public/js/save.js` holds what a save contains and how it can change; `public/js/store.js` reads and writes it.

## Languages

English text is the key: `L('Next hand')` looks up the Czech in `public/js/data/cs.js`, and a test fails if one is missing. Table chat is in `chat.en.js` and `chat.cs.js`. In Czech, regulars from Czechia and Slovakia write Czech and the rest write English. Anyone Czech also answers in Czech when written to in Czech.

## The opponents

All 800 are written down in `public/js/data/regulars.js`: nickname, country, one of 30 playing styles and one of 10 temperaments (described in `players.js`). Players keep notes on them, so never change or remove an entry; only add. A test fails if anyone's identity changes. `engine/people.js` derives the finer details, such as portrait, stakes, way of typing and playing hours, from the name, and works out from the clock who is online and at which table, so nothing about them needs storing. Only your history with them is saved. The weekly ranking and the news in the main menu come from the clock too.

`engine/bot.js` never looks at anyone else's cards. It keeps track of who has run out of which suit, deals the unseen cards at random many times, plays each deal out, and lets personality and mood bend the decision. `engine/chat.js` decides who says what, and when. It all runs on the device, so it works offline.

## Releasing an update

Add an entry at the top of `public/js/data/changelog.js`, in both languages, and set the same version in `package.json`. The main menu and its "What's new" page read from that file.

## Where things are

```
public/
  js/engine/   the rules of Hearts, the bot brain, the regulars, chat (no DOM)
  js/ui/       screens and sheets
  js/data/     stakes, avatars, regulars, chat lines, Czech, version log
  js/save.js   what a save contains
  js/store.js  the save slot, export and import
  js/i18n.js   languages, numbers and prices
  css/         themes, lobby, table, sheets
  sw.js        offline cache
server/        local server and build
tests/
```

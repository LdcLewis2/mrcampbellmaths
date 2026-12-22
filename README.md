# Mr Campbell Maths

The website at **mrcampbellmaths.com**. It is plain HTML, CSS and JavaScript with no build step:
GitHub Pages serves the files in this repository exactly as they are.

## What is here

| Path | What it is |
| --- | --- |
| `index.html` | The home page: every game, tool and printable, sorted into sections (add new things to the `ITEMS` list near the bottom) |
| `gameshow/` | The Maths Game Show (setup page, host screen, pupil screen) |
| `play/` | Short link for pupils: `mrcampbellmaths.com/play` |
| `pirate/` | The Pirate Game: live game (`index.html`), paper-game caller (`caller.html`) and the A4 class sheet (PDF) |
| `counters/`, `algebra-tiles/`, `fraction-wall/`, `ratio-table/`, `bar-model/`, `place-value-chart/` | Manipulatives: double-sided counters, algebra tiles, a fraction wall, a ratio table with a double number line, a bar model builder and a Gattegno place value chart |
| `do-now/`, `three-levels/`, `practice-sheet/`, `practice/`, `codebreaker/` | Question makers: the Do Now board, Bronze/Silver/Gold, the one-page practice sheet, self-marking practice for pupils' own devices, and the codebreaker maker |
| `area-model/`, `balance/`, `loop-cards/` | The grid method as an area model, balance scales for solving equations, and a loop card (I have, who has) maker |
| `place-value-counters/`, `hundred-square/`, `number-line/` | Place value counters with exchanging, a hundred square to colour, cover and count on, and a number line with jumps, zoom and a mystery arrow |
| `clock/` | A teaching clock with geared hands, the time in words and digital, time passed, and Roman numerals |
| `chart-maker/` | Bar charts, pictograms, line graphs and tally charts from typed numbers, with questions |
| `column-methods/` | Column addition and subtraction, short multiplication and short division, stepped and explained |
| `averages/` | Mean, median, mode and range on a small set of numbers, with towers to share out and challenges |
| `line-graphs/` | y = mx + c explorer with a gradient triangle, table of values, a second line and mystery lines |
| `venn/` | A Venn diagram for sorting numbers by two rules, with mystery rules to work out |
| `factor-tree/` | An interactive factor tree with index form, and two trees for HCF and LCM |
| `money/` | UK coins and notes with totals, amounts to make, change and fewest coins |
| `angles/` | An angle maker with a protractor overlay, angle types and missing angles |
| `coordinate-grid/` | A coordinate grid for points, shapes, area and perimeter, and all four transformations with a mystery move |
| `multiplication-square/` | A 12 by 12 multiplication square with fact families, arrays, covering and a mixed-up printable grid |
| `fdp-grid/` | A shading grid that shows a fraction, decimal and percentage, with two squares to compare |
| `chance-lab/` | Dice, coins and a design-your-own spinner with a live bar chart and theoretical probabilities |
| `jigsaw/` | Triangle jigsaws (in the style of Tarsia) with a question or answer on every edge, printed scrambled with a solution |
| `one-thing-changes/`, `bingo/`, `toolkit/` | Minimally different question sequences, a bingo caller with printable cards, and a timer, name picker and group maker |
| `example-pairs/`, `spot-the-mistake/` | Worked example pairs ("I do, you do") and worked solutions with a planted misconception, both built on `shared/worked.js` |
| `target-number/`, `digit-dice/`, `factor-chain/`, `four-in-a-row/`, `guess-my-rule/`, `higher-or-lower/`, `bank-it/` | Whole-class and pairs games that need no server |
| `shared/` | Code the tools share: the question bank (`questions.js`), the top bar, pieces engine and skill picker (`tool.js`) and their look (`tool.css`) |
| `docs/research.md` | The research the game design is based on |
| `tests/` | Automated tests |
| `.github/workflows/keepalive.yml` | A ping, four times a day, that stops the free live-play server going to sleep |

## The Pirate Game

- **Live game** (`pirate/index.html`): pupils go to `mrcampbellmaths.com/pirate` and join with a 5-character code. The teacher opens `mrcampbellmaths.com/pirate/?host`.
  Settings on the board: who makes the choices (pupils with a time limit, pupils with the teacher revealing, or complete control by the teacher), secret mode, eleven optional extra squares, how the game ends, and what is on the Wheel.
  Ticked squares are dealt with one at a time, top to bottom in the class sheet's order.
- **Caller** (`pirate/caller.html`): runs the paper version from the board. Nothing is sent anywhere; progress is kept in the browser.
- **Class sheet** (`pirate/pirate-game-class-sheet.pdf`).

Each Pirate Game page is a single self-contained HTML file built from the source in `pirate/src/`: edit the source, then run `python3 pirate/src/build.py`.

**What the live Pirate Game stores:** unlike the Game Show, it saves the game in the `pirate_games` table so the teacher's board can be refreshed or reopened mid-game.
That saved game holds the pupils' first names, their grids and their gold. It can only be read with the teacher's private key (kept in the teacher's browser),
and games are deleted automatically 30 days after they were last used.

## The manipulatives, question makers and small games

These pages need no server and store nothing about pupils. Each is one `index.html` in its own folder, using the shared files in `shared/`.

- **The question bank** (`shared/questions.js`) makes every generated question on the site. It has 36 topics, each at three levels
  (Bronze, Silver, Gold), which makes 108 "skills", including angle and area questions drawn as diagrams. Each skill is tagged with the school year it is usually first taught, which is how the
  "taught by the end of Year 6" lists work. To add a topic, copy one of the `def(...)` blocks, give it a new id, and add its years to `YEAR`.
- **Codes.** A five-letter code plus the chosen skills always gives the same questions, so a starter or sheet can be reopened later, and the
  link button on every page copies a link that restores exactly what is on screen. Nothing is sent anywhere: it is all in the link.
- **Pieces** (`MCM.Pieces` in `shared/tool.js`) is the engine behind the counters and tiles: dragging, tapping to choose, flipping,
  snapping, undo and printing. A new manipulative mostly needs a list of piece types and how to draw them.
- **What is remembered.** Settings such as the last year group, a Do Now set saved for a class, or the last sheet layout are kept in the
  browser's own storage on that device only.

Tests for these:

```
node --test tests/questions.test.mjs    # the question bank: every skill, with answers re-worked by a second method
node --test tests/worked.test.mjs       # the worked solutions and their planted mistakes
python3 tests/serve.py 8765 &           # then, with Playwright installed:
python3 tests/tools.py                  # every tool in a real browser, at board, laptop and phone sizes
```

## The Maths Game Show

- **Setup page** (`gameshow/index.html`): choose devices or paper, individuals or teams, the length, the questions and the rounds.
- **Host screen** (`gameshow/host.html`): goes on the projector and runs the show.
- **Pupil screen** (`gameshow/play.html`): pupils join with a 4-letter code and a nickname.

How the pieces fit together:

- `js/game.js` is the game engine. It runs on the host screen and decides everything: timing, scoring, what is in each chest.
  It has no browser code in it, so it can be tested on its own.
- `js/host-app.js`, `js/play-app.js` and `js/hub-app.js` are the three screens.
- `js/questions.js` holds the times tables generator, the spreadsheet-paste reader and the answer marking.
- `js/transport.js` carries messages between the host and the pupils' devices.
- `js/audio.js` makes all the sound effects and music in the browser, so there are no sound files.

### Live play and privacy

Devices talk to each other through a free [Supabase](https://supabase.com) project using Realtime "broadcast".
Messages are passed along and the Game Show **stores nothing**: no accounts, no names, no scores. Its only database table is a
single row used by the keep-alive ping. (The Pirate Game is different: see above.) The key in `gameshow/js/config.js` is a publishable key, which is designed to be public.

Supabase's security adviser flags the `ping()` function because anyone can call it without signing in. That is on purpose:
it is the keep-alive, it takes no input and it can only update its own timestamp.

### How much live play the free plan allows

The free Supabase plan relays 2 million messages a month, and it counts one for every device a message is delivered to.
The game is built to be light on this: the host sends its updates to the class about once a second (straight away for big
moments like a new question), and pupils post their answers to the host only, never to each other. Measured with 30 robot
players, a 20-minute show uses about 46,000 messages, so there is room for roughly 40 full-class shows a month
(`python3 tests/measure.py` repeats the measurement). Paper shows and practice shows with robot players use none.

If the Supabase project is ever paused or deleted, paper shows still work (they need no internet). To restore live play,
create a new free Supabase project and put its URL and publishable key in `gameshow/js/config.js`.

### Changing things

- **The built-in questions** are generated in `gameshow/js/questions.js` (`genTimesTables`).
- **Round timings and points** are in `gameshow/js/game.js`. Each round has its own section.
- **Colours and fonts** are at the top of `gameshow/css/base.css`.
- **The show's name** is in `gameshow/js/config.js`.

After changing a file, bump the `?v=` number on the matching line of the HTML page so browsers fetch the new copy.

### Tests

```
node --test tests/engine.test.mjs       # the engine: whole shows played by robot players
python3 tests/serve.py 8765 &           # then, with Playwright installed:
python3 tests/e2e.py devices 5          # a full show in a real browser
python3 tests/e2e.py paper 10
python3 tests/near.py                   # the two no-question games, with screenshots
```

### Credits

Uses [Preact](https://preactjs.com) and [htm](https://github.com/developit/htm), [supabase-js](https://github.com/supabase/supabase-js) and
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (all MIT or Apache 2.0, copied into `gameshow/vendor/`),
and the fonts [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Lexend](https://fonts.google.com/specimen/Lexend) (SIL Open Font License).

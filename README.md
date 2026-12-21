# matho-mth

The `.mth` game file for Mathsmith, and the code to read it, write it and draw the board. [Matho](https://matho.lol) uses it for game export, import and analysis.

A `.mth` file is a plain-text record of one game, one line per turn:

```
mth 1
player1: Ada
player2: Ben
result: 362 455

1 | 1 × 3 + 0 18 1 = | H8 across 18 × 0 + 1 = 1 | 21
2 | + 6 6 ÷ 2 ×÷ 2 17 | D8 across 17 ÷ 6 ×÷:× (18) (×) (0) (+) (1) (=) (1) | 29
```

You can type one by hand from a paper scoresheet, and any program that reads `.mth` can replay and analyze it.

![The board after move 16 of examples/bot-game.mth](examples/bot-game-move-16.svg)

## What is here

| Path | What it is |
|---|---|
| [`spec/mth-format.md`](spec/mth-format.md) | The format, version 1. Start here. |
| [`src/mth.js`](src/mth.js) | Read (`parse`), check (`replay`, `check`) and write (`write`, `describePlay`) `.mth` files. |
| [`src/rules.js`](src/rules.js) | The tile set, premium squares, equation checking and scoring that replaying needs. |
| [`src/board-svg.js`](src/board-svg.js) | `renderBoard()`: draws any position as an SVG string, in Node or a browser. |
| [`bin/mth.js`](bin/mth.js) | Command line: check a file, render a board, tidy a file. |
| [`viewer/`](viewer/index.html) | A static web page that opens a `.mth` file and steps through the game. |
| [`examples/`](examples) | Sample games. |

No dependencies. Plain JavaScript modules, Node 18 or newer, or any modern browser.

## Use it

```js
import { check, renderBoard, placedSquares } from './src/index.js';

const result = check(text);            // parse + replay
if (!result.ok) throw new Error(result.message);   // "Line 7: K8 has 3, not 4"
result.warnings;                       // things a person should look at, like a score that does not add up
const last = result.positions.length - 1;
const { board, totals } = result.positions[last];
const svg = renderBoard(board, { size: 600, highlight: placedSquares(board, last - 1) });
```

`result.positions[0]` is the empty board and `result.positions[i]` is the board after move `i`, with that move's score and the running totals.

To save a game from your own program, build the same `{ headers, notes, moves }` object that `parse()` returns and pass it to `write()`. `describePlay(boardBefore, placements)` turns tiles you placed into the `square`, `direction` and `tiles` of a play move.

### Command line

```
node bin/mth.js check game.mth
node bin/mth.js render game.mth --move 12 --size 800 > board.svg
node bin/mth.js format game.mth
```

### Viewer

Serve the repository folder with any static server and open `viewer/`:

```
python3 -m http.server
# then open http://localhost:8000/viewer/
```

The file never leaves the browser.

## Tests

```
npm test
```

## Contributing

Issues and pull requests are welcome, especially:

- programs and sites that read or write `.mth`,
- games that this reader gets wrong (please attach the file),
- unclear parts of the spec.

Changes to the format itself start as an issue, so that files written today keep working.

## License

[MIT](LICENSE). The format is free for anyone to use in any program.

# The .mth game file

A plain-text record of one Mathsmith game, one line per turn. You can read it, type it by hand from a scoresheet, and open it in any program that reads .mth to replay and analyze the game.

This is version 1.

## Example

```
mth 1
board: standard
date: 2026-12-20T06:57:38Z
player1: Ada
player2: Ben
rating1: 1540
rating2: 1488
result: 634 336

# Notes about the whole game go here.

1 | 12 ± 8 9 = ± - × | exchange 12 8 9 - |
2 | 5 = 14 3 15 ×÷ 2 8 | H8 across 15 = 3 ×÷:× 5 | 19
1 | ± = ± × ÷ 19 3 = | J7 down ±:- (3) = ±:- 3 | 7
2 | 14 2 8 0 17 4 6 7 | J6 down 0 (±:-) (3) (=) (±:-) (3) | 8
1 | × ÷ 19 = ÷ 9 2 = | J2 down 19 ÷ 2 × (0) (±:-) (3) (=) (±:-) (3) | 32  # a note on this turn
2 | 14 2 8 17 4 6 7 1 | exchange 14 8 17 4 |
1 | = ÷ 9 = = × ÷ 3 | J11 across (3) × 3 = 9 | 11
```

## The lines

- The first line is `mth 1`.
- Then come **header lines**, `name: value`, before the first move. All are optional.
- Then one **move line** per turn, in the order they were played.
- Anything after `#` is a note. A `#` line before the first move is a note on the whole game. A `#` at the end of a move line, or on its own line after it, is a note on that turn.
- Blank lines are ignored. The file is UTF-8 text. Line endings may be `\n` or `\r\n`.

## Header lines

| Name | Meaning |
|---|---|
| `board` | `standard` (default) or `primary` (the smaller primary tile set, with no tiles above 10 and no blanks). |
| `date` | When the game ended, as ISO 8601, like `2026-12-20T07:45:47Z` or `2026-12-20`. |
| `player1`, `player2` | Player names. Move lines say 1 or 2, so a name is written only once. |
| `rating1`, `rating2` | Each player's rating when the game started, as a whole number. |
| `result` | Final scores after end-of-game rack adjustments, player 1 first, like `362 455`. |
| `event` | Tournament or club name and round, free text. |

Header names are case-insensitive. Readers skip headers they do not know, so new ones can be added without breaking old files. Programs may add their own headers; give them a name that will not clash, like `matho-game-id`.

## Move lines

Four columns split by `|`:

```
player | rack | move | score
```

- **player**: `1` or `2`.
- **rack**: the tiles on the rack before the turn, split by spaces. Leave it empty if you do not know it, for example when copying from a scoresheet. Analysis needs racks to suggest better moves.
- **move**: a play, `exchange`, `pass`, or a challenge (below).
- **score**: points for the play, without a running total. Optional: a reader works the score out itself and may warn if the file disagrees. Leave it empty for anything that is not a play.

### A play

```
H8 across 18 × 0 + 1 = 1
A1 down 8 1 - (7) 8 = 3
```

- A square, then `across` or `down`, then the whole equation the play makes along that line, tile by tile.
- Squares are always column letter `A` to `O`, then row `1` to `15`. `A1` is the top left corner and `H8` is the center star. The direction is a word, never hidden in the order of the letter and number.
- The square is where the written equation starts, which can be a tile that was already on the board.
- Tiles that were already on the board go in brackets: `(7)`. So the line reads as the full equation, and the reader can check it against the board.
- For a single tile, write the line it makes its main equation in.

### Exchange and pass

```
exchange 12 8 9 -
exchange 4 tiles
pass
```

List the tiles you put back, or just how many (`exchange 1 tile`, `exchange 4 tiles`), if that is all you know.

### Challenges

```
1 | | J11 across (=) 5 ÷ 5 = ?:1 | 0
2 | | challenge won |
1 | | challenge lost |
```

- `challenge won` goes on its own line by the challenger, right after the play. That play is taken back: its tiles leave the board and it scores 0.
- `challenge lost` is the challenger's turn, which they lose.

## Tiles

| Tile | Write | Also read |
|---|---|---|
| Numbers | `0` to `20` | |
| Plus, minus | `+` `-` | `−` |
| Times, divide | `×` `÷` | `*` `x` `/` |
| Equals | `=` | |
| Plus-or-minus tile | `±` | `+-` `+/-` |
| Times-or-divide tile | `×÷` | `*/` `x/` |
| Blank | `?` | `_` |

On the board, a blank or a two-way tile also says what it stands for, after a colon: `?:7` is a blank used as 7, `±:-` is the plus-or-minus tile used as minus, `×÷:÷` is the times-or-divide tile used as divide. On a rack, write just `?`, `±` or `×÷`.

Tiles are always split by spaces, so `1 2` is two tiles (which make 12 when joined) and `12` is the single 12 tile.

Writers should use the first spelling in the table. Readers should accept every spelling.

## Reading a file

A reader plays the moves on an empty board in order. For each play it should check that:

- every bracketed tile matches the tile already on that square,
- every tile not in brackets goes on an empty square,
- the written line is the whole run of tiles in that direction (no tile touches either end),
- the play follows the placement rules and makes true equations.

A play that breaks the equation rules may still have stood if nobody challenged it, so readers should keep it and warn rather than reject the file. A play that cannot be placed at all (an occupied square, a bracket that does not match) makes the file invalid.

Scores in the file are optional. The `result` header, when present, is the final score; otherwise a reader can add up the turns, which leaves out end-of-game rack adjustments.

## Scoresheet shorthand (optional)

People copying a game from a paper scoresheet often write plays the way the sheet does. Writers must always use the full form above. Readers may also accept this shorthand, and should then write the file back in the full form:

```
1 | | 8G 3 + 4 = 7 | 12
2 | | K8 7 × 1 = 7 | 9
```

- **No direction word.** A square with the row first (`8G`) means across. A square with the column first (`K8`) means down.
- **No brackets.** A tile already on the board can be written without brackets, as long as it shows the same face as the tile on that square. A tile that does not match is still an error.
- **Blanks and two-way tiles written as plain faces.** A sheet may write the plus-or-minus tile used as minus just as `-`, or a blank used as 7 just as `7`. When the move has no rack and its written score does not match, a reader may try swapping up to three tiles for the blank or two-way tile with the same face, and keep the first set of swaps that gives the written score. It should prefer two-way tiles to blanks, since sheets usually mark blanks, and it should say which tiles it changed.

A reader that does not accept the shorthand reports these lines as errors.

## File names and media type

Use the extension `.mth` and the media type `text/plain; charset=utf-8`.

## Versions

A later version of the format starts with a higher number, like `mth 2`. A reader that meets a version it does not know should still try to read the file and warn that parts may be missed.

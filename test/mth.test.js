import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { check, describePlay, parse, replay, write } from '../src/mth.js';
import { emptyBoard, makeTile, validateEquation } from '../src/rules.js';
import { renderBoard, placedSquares } from '../src/board-svg.js';

const example = (name) => readFileSync(new URL('../examples/' + name, import.meta.url), 'utf8');

test('example games read, replay and write back unchanged', () => {
  for (const name of ['bot-game.mth', 'spec-example.mth']) {
    const text = example(name);
    const result = check(text);
    assert.equal(result.ok, true, result.message);
    assert.deepEqual(result.warnings, []);
    assert.equal(write(result.game), text);
  }
});

test('bot game scores match the file and the result header', () => {
  const result = check(example('bot-game.mth'));
  assert.equal(result.positions.length, 23);
  assert.deepEqual(result.scores.result, [362, 455]);
  assert.deepEqual(result.scores.turns, [363, 460]);
  assert.equal(result.positions[1].score, 21);
  assert.equal(result.game.headers.rating1, '1500');
});

test('a scoresheet game with no racks or scores is valid', () => {
  const text = 'mth 1\n\n1 | | H8 across 1 + 2 = 3 |\n2 | | I7 down 3 (+) 4 = 7 |\n';
  const result = check(text);
  assert.equal(result.ok, true, result.message);
  // H8 is a triple-piece square and L8 a double-piece square: 1×3 + 2 + 1 + 1 + 1×2.
  assert.equal(result.positions[1].score, 9);
  assert.equal(result.positions[2].move.tiles[1].existing, true);
});

test('a wrong score is a warning, not an error', () => {
  const result = check('mth 1\n1 | | H8 across 1 + 2 = 3 | 99\n');
  assert.equal(result.ok, true);
  assert.match(result.warnings[0], /says 99 points; the rules give 9/);
});

test('a false equation is kept with a warning', () => {
  const result = check('mth 1\n1 | | H8 across 1 + 2 = 4 |\n');
  assert.equal(result.ok, true);
  assert.match(result.warnings[0], /not equal/);
});

test('a bracket that does not match the board is an error', () => {
  const result = check('mth 1\n1 | | H8 across 1 + 2 = 3 |\n2 | | L7 down 7 (4) |\n');
  assert.equal(result.ok, false);
  assert.equal(result.line, 3);
  assert.match(result.message, /L8 has 3, not 4/);
});

test('challenge won takes the play back', () => {
  const text = 'mth 1\n1 | | H8 across 1 + 2 = 3 |\n2 | | H9 across 7 = 8 |\n1 | | challenge won |\n';
  const result = check(text);
  assert.equal(result.ok, true, result.message);
  const last = result.positions[3];
  assert.equal(last.board[8][7], null);
  assert.deepEqual(last.totals, [9, 0]);
  assert.equal(result.positions[2].withdrawn, true);
});

test('blanks and two-way tiles need a face on the board', () => {
  assert.equal(check('mth 1\n1 | | H8 across 1 ± 2 = 3 |\n').ok, false);
  const ok = check('mth 1\n1 | | H8 across 1 ±:+ 2 = ?:3 |\n');
  assert.equal(ok.ok, true, ok.message);
  assert.equal(ok.positions[1].score, 1 * 3 + 1 + 1 + 1 + 0 * 2);
});

test('aliases read as the canonical tiles', () => {
  const parsed = parse('mth 1\n1 | 1 x / +- _ * − | exchange +/- x/ |\n');
  assert.equal(parsed.ok, true, parsed.message);
  assert.deepEqual(parsed.game.moves[0].rack, ['1', '×', '÷', '±', '?', '×', '-']);
  assert.deepEqual(parsed.game.moves[0].exchanged, ['±', '×÷']);
});

test('shape errors name the line', () => {
  assert.match(parse('hello').message, /starts with "mth 1"/);
  assert.match(parse('mth 1\n3 | | pass |').message, /^Line 2: .*1 or 2/);
  assert.match(parse('mth 1\n1 | | H8 sideways 1 |').message, /"sideways" is not a tile/);
  assert.match(parse('mth 1\n1 | | O8 across 1 + 2 = 3 |').message, /off the board/);
});

test('describePlay writes the whole line with brackets', () => {
  const board = emptyBoard();
  [['1', 7], ['+', 8], ['2', 9], ['=', 10], ['3', 11]].forEach(([p, c]) => { board[7][c] = makeTile(p); });
  const play = describePlay(board, [{ row: 6, col: 11, tile: makeTile('9') }, { row: 8, col: 11, tile: makeTile('?', '9') }]);
  assert.equal(play.square, 'L7');
  assert.equal(play.direction, 'down');
  assert.deepEqual(play.tiles.map((t) => [t.printed, t.face, t.existing]), [['9', '9', false], ['3', '3', true], ['?', '9', false]]);
});

test('equation rules', () => {
  assert.equal(validateEquation(['1', '2', '=', '12']).ok, true);
  assert.equal(validateEquation(['-', '3', '+', '5', '=', '2']).ok, true);
  assert.equal(validateEquation(['6', '÷', '4', '=', '3', '÷', '2']).ok, true);
  assert.equal(validateEquation(['0', '1', '=', '1']).ok, false);
  assert.equal(validateEquation(['12', '3', '=', '123']).ok, false);
  assert.equal(validateEquation(['1', '2', '3', '4', '=', '1234']).ok, false);
  assert.equal(validateEquation(['5', '÷', '0', '=', '0']).ok, false);
  assert.equal(validateEquation(['1', '+', '1']).ok, false);
});

test('board SVG draws tiles, premiums and the highlight', () => {
  const result = check(example('bot-game.mth'));
  const board = result.positions[1].board;
  const svg = renderBoard(board, { size: 300, highlight: placedSquares(board, 0) });
  assert.match(svg, /^<svg [^>]*viewBox="0 0 300 300"/);
  assert.equal((svg.match(/class="tile"/g) || []).length, 7);
  assert.equal(placedSquares(board, 0).length, 7);
  assert.match(svg, /#5b21b6/);
  assert.match(svg, />3E</);
  assert.doesNotMatch(renderBoard(emptyBoard(), { coordinates: false }), />A</);
});

test('scoresheet shorthand: 8H is across, H8 is down, brackets optional', () => {
  const text = 'mth 1\n1 | | 8H 1 + 2 = 3 | 9\n2 | | L7 7 3 = 7 3 |\n';
  const result = check(text);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.warnings, []);
  const second = result.game.moves[1];
  assert.equal(second.direction, 'down');
  assert.deepEqual(second.tiles.map((t) => t.existing), [false, true, false, false, false]);
  assert.equal(write(result.game).split('\n')[2], '1 | | H8 across 1 + 2 = 3 | 9');
  assert.equal(write(result.game).split('\n')[3], '2 | | L7 down 7 (3) = 7 3 |');
});

test('scoresheet shorthand: the written score tells a blank or two-way tile apart', () => {
  // As written, 1 + 2 = 3 scores 9. With the + as the two-way tile it scores 8.
  const result = check('mth 1\n1 | | 8H 1 + 2 = 3 | 8\n');
  assert.equal(result.ok, true, result.message);
  assert.equal(result.positions[1].score, 8);
  assert.match(result.warnings[0], /read ±:\+ to match the written 8 points/);
  assert.match(write(result.game), /H8 across 1 ±:\+ 2 = 3 \| 8/);
});

test('a wrong unbracketed tile is still an error', () => {
  const result = check('mth 1\n1 | | H8 across 1 + 2 = 3 |\n2 | | L7 down 7 4 = 7 4 |\n');
  assert.equal(result.ok, false);
  assert.match(result.message, /L8 already has 3, not 4/);
});

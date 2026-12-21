#!/usr/bin/env node
/**
 * mth check <file.mth>                         check a game file
 * mth render <file.mth> [--move N] [--size PX]  print the board after move N as SVG
 * mth format <file.mth>                        print the file in the standard layout
 */
import { readFileSync } from 'node:fs';
import { check, write } from '../src/mth.js';
import { renderBoard, placedSquares } from '../src/board-svg.js';

const USAGE = `Usage:
  mth check <file.mth>
  mth render <file.mth> [--move N] [--size PX] > board.svg
  mth format <file.mth>`;

function option(args, name, fallback) {
  const at = args.indexOf(name);
  if (at < 0) return fallback;
  const value = Number(args[at + 1]);
  if (!Number.isInteger(value)) {
    console.error(name + ' needs a whole number');
    process.exit(2);
  }
  return value;
}

function main(argv) {
  const [command, file, ...rest] = argv;
  if (!command || !file || !['check', 'render', 'format'].includes(command)) {
    console.error(USAGE);
    return 2;
  }
  const text = readFileSync(file === '-' ? 0 : file, 'utf8');
  const result = check(text);
  if (!result.ok) {
    console.error(file + ': ' + result.message);
    return 1;
  }
  result.warnings.forEach((w) => console.error(file + ': warning: ' + w));
  const moves = result.positions.length - 1;
  if (command === 'check') {
    const h = result.game.headers;
    const names = [h.player1 || 'Player 1', h.player2 || 'Player 2'];
    const final = result.scores.result || result.scores.turns;
    console.log(file + ': ok, ' + moves + ' moves, ' + names[0] + ' ' + final[0] + ', ' + names[1] + ' ' + final[1]
      + (result.scores.result ? '' : ' (turn points only)'));
  } else if (command === 'render') {
    const n = option(rest, '--move', moves);
    if (n < 0 || n > moves) {
      console.error('--move must be 0 to ' + moves);
      return 2;
    }
    const board = result.positions[n].board;
    const title = n ? 'Board after move ' + n : 'Empty board';
    process.stdout.write(renderBoard(board, { size: option(rest, '--size', 600), highlight: n ? placedSquares(board, n - 1) : [], title }) + '\n');
  } else {
    process.stdout.write(write(result.game));
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));

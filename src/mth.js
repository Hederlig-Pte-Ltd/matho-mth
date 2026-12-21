/**
 * Read and write .mth game files. See spec/mth-format.md.
 *
 *   parse(text)   -> { ok: true, game, warnings } | { ok: false, line, message }
 *   write(game)   -> .mth text
 *   replay(game)  -> board after every move, with scores worked out
 *   check(text)   -> parse + replay in one step
 *   describePlay(board, placements) -> { square, direction, tiles } for writers
 */
import {
  BLANK, MINUS, PLUS_MINUS, TIMES_DIV, RULES,
  applyPlacements, emptyBoard, inBounds, lineRun, makeTile, normalizeFace,
  scorePlacements, specOf, tileSpecs,
} from './rules.js';

export const VERSION = 1;
export const EXTENSION = '.mth';
export const MEDIA_TYPE = 'text/plain';

const COLS = 'ABCDEFGHIJKLMNO';
const MAX_BYTES = 256 * 1024;
const MAX_MOVES = 400;

/** Header order used by write(). Other headers follow in the order given. */
const HEADER_ORDER = ['board', 'date', 'event', 'player1', 'player2', 'rating1', 'rating2', 'result'];

const PRINTED_ALIASES = {
  '?': BLANK, '_': BLANK,
  '±': PLUS_MINUS, '+-': PLUS_MINUS, '+/-': PLUS_MINUS, '-+': PLUS_MINUS, '∓': PLUS_MINUS,
  '×÷': TIMES_DIV, '*/': TIMES_DIV, 'x/': TIMES_DIV, 'X/': TIMES_DIV, '×/÷': TIMES_DIV, '÷×': TIMES_DIV,
};

// ---------------------------------------------------------------- tokens

/** Read a printed-tile token ('7', '±', '?', 'x' ...). Returns the canonical token or null. */
export function readPrinted(token) {
  const raw = String(token == null ? '' : token).trim();
  if (!raw) return null;
  if (Object.prototype.hasOwnProperty.call(PRINTED_ALIASES, raw)) return PRINTED_ALIASES[raw];
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n <= 20 && String(n) === raw ? raw : null;
  }
  const face = normalizeFace(raw);
  return specOf(face) && specOf(face).kind === 'operator' ? face : null;
}

/**
 * Read a board token: '7', '?:7', '±:-', optionally in brackets for a tile
 * that was already on the board. Returns { ok, tile: { printed, face, existing } }.
 */
export function readBoardToken(token) {
  let text = String(token || '');
  let existing = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    existing = true;
    text = text.slice(1, -1);
  }
  const colon = text.indexOf(':');
  const printedPart = colon > 0 ? text.slice(0, colon) : text;
  const facePart = colon > 0 ? text.slice(colon + 1) : null;
  const printed = readPrinted(printedPart);
  if (!printed) return { ok: false, message: '"' + token + '" is not a tile' };
  const spec = specOf(printed);
  let face = printed;
  if (spec.kind === 'blank' || spec.kind === 'dual') {
    if (facePart == null || facePart === '') {
      return { ok: false, message: printed + ' on the board needs the face it stands for, like ' + printed + ':' + (spec.kind === 'dual' ? '-' : '7') };
    }
    face = readPrinted(facePart);
    const allowed = spec.kind === 'blank'
      ? face && specOf(face).kind !== 'dual' && specOf(face).kind !== 'blank'
      : face && (printed === PLUS_MINUS ? (face === '+' || face === MINUS) : (face === '×' || face === '÷'));
    if (!allowed) return { ok: false, message: printed + ' cannot stand for ' + facePart };
  } else if (facePart != null) {
    return { ok: false, message: printed + ' is not a blank or two-way tile, so it takes no ":"' };
  }
  return { ok: true, tile: { printed, face, existing } };
}

/** Write one board tile as a token. */
export function boardToken(tile) {
  const spec = specOf(tile.printed);
  const base = spec && (spec.kind === 'blank' || spec.kind === 'dual') ? tile.printed + ':' + tile.face : tile.printed;
  return tile.existing ? '(' + base + ')' : base;
}

export function squareName(row, col) {
  return COLS.charAt(col) + (row + 1);
}

/**
 * 'H8' -> { row: 7, col: 7, rowFirst: false }. Also reads the scoresheet
 * form '8H' (row first), with rowFirst: true. Returns null if not a square.
 */
export function readSquare(text) {
  const raw = String(text || '').trim();
  let m = /^([A-Oa-o])(\d{1,2})$/.exec(raw);
  let letter;
  let number;
  let rowFirst = false;
  if (m) {
    [, letter, number] = m;
  } else {
    m = /^(\d{1,2})([A-Oa-o])$/.exec(raw);
    if (!m) return null;
    [, number, letter] = m;
    rowFirst = true;
  }
  const row = Number(number) - 1;
  if (row < 0 || row >= RULES.boardSize) return null;
  return { row, col: COLS.indexOf(letter.toUpperCase()), rowFirst };
}

/** 'result' header '362 455' -> [362, 455], or null. */
export function readResult(value) {
  const m = /^\s*(-?\d+)\s*[\s:–—-]\s*(-?\d+)\s*$/.exec(String(value || ''));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// --------------------------------------------------------------- parsing

function fail(line, message) {
  return { ok: false, line, message: (line ? 'Line ' + line + ': ' : '') + message };
}

function splitComment(line) {
  const at = line.indexOf('#');
  return at < 0 ? { body: line, note: '' } : { body: line.slice(0, at), note: line.slice(at + 1).trim() };
}

function tokensOf(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean);
}

function parseMove(cols, lineNo) {
  const player = Number(cols[0]);
  let rack = null;
  if (cols[1]) {
    rack = [];
    for (const tok of tokensOf(cols[1])) {
      const printed = readPrinted(tok);
      if (!printed) return fail(lineNo, '"' + tok + '" in the rack is not a tile');
      rack.push(printed);
    }
    if (rack.length > RULES.rackSize) return fail(lineNo, 'A rack holds at most ' + RULES.rackSize + ' tiles');
  }
  const scoreText = (cols[3] || '').replace(/^\+/, '').trim();
  let score = null;
  if (scoreText !== '') {
    if (!/^-?\d+$/.test(scoreText)) return fail(lineNo, 'The score must be a whole number');
    score = Number(scoreText);
  }
  const words = tokensOf(cols[2]);
  const head = (words[0] || '').toLowerCase();
  const move = { player, rack, type: null, score, note: '', line: lineNo };
  if (!words.length) return fail(lineNo, 'The move column is empty');
  if (head === 'pass' && words.length === 1) {
    move.type = 'pass';
  } else if (head === 'challenge' && words.length === 2 && /^(won|lost)$/i.test(words[1])) {
    move.type = words[1].toLowerCase() === 'won' ? 'challenge-won' : 'challenge-lost';
  } else if (head === 'exchange') {
    move.type = 'exchange';
    const rest = words.slice(1);
    move.exchanged = null;
    move.count = null;
    if (rest.length === 2 && /^\d+$/.test(rest[0]) && /^tiles?$/i.test(rest[1])) {
      move.count = Number(rest[0]);
    } else if (rest.length) {
      move.exchanged = [];
      for (const tok of rest) {
        const printed = readPrinted(tok);
        if (!printed) return fail(lineNo, '"' + tok + '" is not a tile');
        move.exchanged.push(printed);
      }
      move.count = move.exchanged.length;
    }
    if (move.count != null && (move.count < 1 || move.count > RULES.rackSize)) {
      return fail(lineNo, 'An exchange puts back 1 to ' + RULES.rackSize + ' tiles');
    }
  } else {
    const square = readSquare(words[0]);
    if (!square) return fail(lineNo, 'Expected a square like H8, or exchange, pass, challenge won, challenge lost');
    let dir = (words[1] || '').toLowerCase();
    let skip = 2;
    if (dir !== 'across' && dir !== 'down') {
      // Scoresheet shorthand: no direction word. 8H (row first) is across, H8 is down.
      dir = square.rowFirst ? 'across' : 'down';
      skip = 1;
    }
    if (words.length <= skip) return fail(lineNo, 'The play lists no tiles');
    move.type = 'play';
    move.square = squareName(square.row, square.col);
    move.direction = dir;
    move.tiles = [];
    for (const tok of words.slice(skip)) {
      const read = readBoardToken(tok);
      if (!read.ok) return fail(lineNo, read.message);
      move.tiles.push(read.tile);
    }
    if (!move.tiles.some((t) => !t.existing)) return fail(lineNo, 'The play places no new tiles');
    if (move.tiles.length < 2) return fail(lineNo, 'Write the whole equation the play makes, not just the new tile');
    const end = dir === 'across' ? square.col + move.tiles.length - 1 : square.row + move.tiles.length - 1;
    if (end >= RULES.boardSize) return fail(lineNo, 'The play runs off the board');
  }
  return { ok: true, move };
}

/**
 * Read .mth text. Checks the file's shape and every token, but not the
 * board: use replay() (or check()) for that.
 */
export function parse(text) {
  if (typeof text !== 'string') return fail(0, 'Not a text file');
  if (text.length > MAX_BYTES) return fail(0, 'The file is too large for one game');
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const warnings = [];
  const game = { version: VERSION, headers: {}, notes: [], moves: [] };
  let sawMagic = false;
  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (!sawMagic) {
      const m = /^mth\s+(\d+)$/i.exec(trimmed);
      if (!m) return fail(lineNo, 'A .mth file starts with "mth 1"');
      game.version = Number(m[1]);
      if (game.version > VERSION) {
        warnings.push('This is a version ' + m[1] + ' file; this reader knows version ' + VERSION + '.');
      }
      sawMagic = true;
      continue;
    }
    if (trimmed.startsWith('#')) {
      const note = trimmed.replace(/^#\s?/, '');
      const last = game.moves[game.moves.length - 1];
      if (!last) game.notes.push(note);
      else last.note = last.note ? last.note + '\n' + note : note;
      continue;
    }
    if (!trimmed.includes('|')) {
      const hm = /^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(trimmed);
      if (hm && !game.moves.length) {
        game.headers[hm[1].toLowerCase()] = hm[2].trim();
        continue;
      }
      return fail(lineNo, 'Expected a move line like "1 | rack | H8 across 3 + 4 = 7 | 14"');
    }
    const { body, note } = splitComment(lines[i]);
    const cols = body.split('|').map((c) => c.trim());
    if (cols.length < 3 || cols.length > 4) return fail(lineNo, 'A move line has the columns player | rack | move | score');
    if (cols[0] !== '1' && cols[0] !== '2') return fail(lineNo, 'The first column is the player: 1 or 2');
    const read = parseMove(cols, lineNo);
    if (!read.ok) return read;
    if (note) read.move.note = note;
    game.moves.push(read.move);
    if (game.moves.length > MAX_MOVES) return fail(lineNo, 'Too many moves for one game');
  }
  if (!sawMagic) return fail(0, 'A .mth file starts with "mth 1"');
  const set = game.headers.board;
  if (set && set !== 'standard' && set !== 'primary') {
    warnings.push('Unknown board "' + set + '"; reading it as standard.');
  }
  if (game.headers.result && !readResult(game.headers.result)) {
    warnings.push('Could not read result "' + game.headers.result + '".');
  }
  return { ok: true, game, warnings };
}

// --------------------------------------------------------------- writing

function clean(value) {
  return String(value == null ? '' : value).replace(/[\r\n]+/g, ' ').trim();
}

function moveText(move) {
  switch (move.type) {
    case 'play': return move.square + ' ' + move.direction + ' ' + move.tiles.map(boardToken).join(' ');
    case 'exchange':
      if (move.exchanged && move.exchanged.length) return 'exchange ' + move.exchanged.join(' ');
      if (move.count) return 'exchange ' + move.count + (move.count === 1 ? ' tile' : ' tiles');
      return 'exchange';
    case 'challenge-won': return 'challenge won';
    case 'challenge-lost': return 'challenge lost';
    default: return 'pass';
  }
}

/** Write a game (the shape parse() returns) as .mth text. */
export function write(game) {
  const out = ['mth ' + VERSION];
  const headers = game.headers || {};
  const keys = HEADER_ORDER.filter((k) => headers[k] != null && clean(headers[k]) !== '')
    .concat(Object.keys(headers).filter((k) => !HEADER_ORDER.includes(k) && /^[A-Za-z][A-Za-z0-9_-]*$/.test(k)
      && headers[k] != null && clean(headers[k]) !== ''));
  keys.forEach((k) => out.push(k.toLowerCase() + ': ' + clean(headers[k])));
  const notes = (game.notes || []).flatMap((n) => String(n).split('\n'));
  if (notes.length) {
    out.push('');
    notes.forEach((n) => out.push('# ' + n.trim()));
  }
  out.push('');
  (game.moves || []).forEach((move) => {
    const rack = move.rack && move.rack.length ? ' ' + move.rack.join(' ') : '';
    const score = move.score != null && move.type === 'play' ? ' ' + move.score : '';
    const note = move.note ? '  # ' + String(move.note).replace(/\s*\n\s*/g, ' ').trim() : '';
    out.push(move.player + ' |' + rack + ' | ' + moveText(move) + ' |' + score + note);
  });
  return out.join('\n') + '\n';
}

/**
 * Build the play part of a move from tiles placed on a board.
 * board: the board before the play. placements: [{ row, col, tile }] with
 * tile { printed, face }. Returns { square, direction, tiles }.
 */
export function describePlay(board, placements) {
  const after = applyPlacements(board, placements);
  const first = placements[0];
  let dir;
  if (placements.length > 1) {
    dir = placements.every((p) => p.row === first.row) ? 'H' : 'V';
  } else {
    const h = lineRun(after, first.row, first.col, 'H');
    const v = lineRun(after, first.row, first.col, 'V');
    dir = v.cells.length > h.cells.length ? 'V' : 'H';
  }
  const run = lineRun(after, first.row, first.col, dir);
  const fresh = new Set(placements.map((p) => p.row + ',' + p.col));
  return {
    square: squareName(run.cells[0].row, run.cells[0].col),
    direction: dir === 'H' ? 'across' : 'down',
    tiles: run.cells.map((cell) => {
      const t = after[cell.row][cell.col];
      return { printed: t.printed, face: t.face, existing: !fresh.has(cell.row + ',' + cell.col) };
    }),
  };
}

// -------------------------------------------------------------- replaying

function sameTile(a, b) {
  return a.printed === b.printed && a.face === b.face;
}

/**
 * Play a parsed game on a board. Checks that bracketed tiles match the
 * board, that new squares are empty, and that every play follows the rules
 * and makes true equations (a false equation is a warning, since it may
 * have stood unchallenged). Works out each play's score.
 *
 * Returns { ok: true, positions, scores, warnings } where positions[0] is
 * the empty board and positions[i] is the board after move i:
 *   { board, move, score, totals: [p1, p2], equations, bingo }
 * board squares are null or { printed, face, kind, points, player, moveIndex }.
 * scores is { turns: [p1, p2], result: [p1, p2] | null } with result from the
 * result header (which includes end-of-game rack adjustments).
 * On error: { ok: false, line, message }.
 */
export function replay(input) {
  const game = JSON.parse(JSON.stringify(input));
  const warnings = [];
  const set = game.headers && game.headers.board === 'primary' ? 'primary' : 'standard';
  const inSet = new Set(tileSpecs(set).map((s) => s.printed));
  let board = emptyBoard();
  const totals = [0, 0];
  const positions = [{ board, move: null, score: 0, totals: totals.slice(), equations: [], bingo: false }];
  const note = (move, text) => warnings.push('Line ' + move.line + ': ' + text);

  for (let index = 0; index < game.moves.length; index += 1) {
    const move = game.moves[index];
    const seat = move.player - 1;
    (move.rack || []).concat(move.exchanged || []).forEach((p) => {
      if (!inSet.has(p)) note(move, p + ' is not in the ' + set + ' tile set.');
    });
    let score = 0;
    let equations = [];
    let bingo = false;

    if (move.type === 'play') {
      const start = readSquare(move.square);
      const dr = move.direction === 'down' ? 1 : 0;
      const dc = move.direction === 'across' ? 1 : 0;
      const placements = [];
      const placementSource = [];
      const pool = move.rack ? move.rack.slice() : null;
      for (let j = 0; j < move.tiles.length; j += 1) {
        const t = move.tiles[j];
        const row = start.row + dr * j;
        const col = start.col + dc * j;
        if (!inBounds(row, col)) return fail(move.line, 'The play runs off the board');
        const there = board[row][col];
        if (t.existing) {
          if (!there) return fail(move.line, squareName(row, col) + ' is empty, but (' + boardToken({ ...t, existing: false }) + ') says a tile is there');
          if (!sameTile(there, t)) {
            return fail(move.line, squareName(row, col) + ' has ' + boardToken({ ...there, existing: false }) + ', not ' + boardToken({ ...t, existing: false }));
          }
          continue;
        }
        if (there) {
          // Scoresheet shorthand: a tile already on the board written without brackets.
          if (there.face === t.face) {
            Object.assign(t, { printed: there.printed, face: there.face, existing: true });
            continue;
          }
          return fail(move.line, squareName(row, col) + ' already has ' + boardToken({ ...there, existing: false })
            + ', not ' + boardToken({ ...t, existing: false }) + '. Put tiles already on the board in brackets, like (7)');
        }
        if (!inSet.has(t.printed)) note(move, t.printed + ' is not in the ' + set + ' tile set.');
        if (pool) {
          const k = pool.indexOf(t.printed);
          if (k < 0) note(move, t.printed + ' is not on the rack.');
          else pool.splice(k, 1);
        }
        const tile = Object.assign(makeTile(t.printed, t.face), { player: move.player, moveIndex: index });
        placements.push({ row, col, tile });
        placementSource.push(t);
      }
      // The written line must be the whole run: no tiles touching either end.
      const before = { row: start.row - dr, col: start.col - dc };
      const last = move.tiles.length - 1;
      const after = { row: start.row + dr * (last + 1), col: start.col + dc * (last + 1) };
      const nextBoard = applyPlacements(board, placements);
      [before, after].forEach((sq) => {
        if (inBounds(sq.row, sq.col) && nextBoard[sq.row][sq.col]) {
          note(move, 'the equation continues onto ' + squareName(sq.row, sq.col) + '; write the whole line.');
        }
      });
      let scored = scorePlacements(board, placements);
      if (!scored.ok) {
        const loose = scorePlacements(board, placements, { checkEquations: false });
        if (!loose.ok) return fail(move.line, scored.message);
        note(move, scored.message + ' (kept as played).');
        scored = loose;
      }
      score = scored.total;
      equations = scored.equations;
      bingo = scored.bingo;
      const fit = move.score != null && move.score !== score && !move.rack
        ? fitWrittenScore(board, placements, move.score)
        : null;
      if (fit) {
        // Scoresheets often write a blank or two-way tile as the face it
        // stood for. The written score says which tiles they were.
        fit.swaps.forEach((k) => {
          placements[k].tile = fit.placements[k].tile;
          const written = move.tiles.find((t) => !t.existing && t === placementSource[k]);
          Object.assign(written, { printed: placements[k].tile.printed, face: placements[k].tile.face });
        });
        scored = fit.scored;
        score = scored.total;
        equations = scored.equations;
        bingo = scored.bingo;
        note(move, 'read ' + fit.swaps.map((k) => boardToken(placementSource[k])).join(', ')
          + ' to match the written ' + move.score + ' points.');
      } else if (move.score != null && move.score !== score) {
        note(move, 'the file says ' + move.score + ' points; the rules give ' + score + '.');
      }
      board = scored.board;
    } else if (move.type === 'challenge-won') {
      const prev = positions[positions.length - 1];
      if (!prev.move || prev.move.type !== 'play' || prev.move.player === move.player) {
        return fail(move.line, 'challenge won must come right after the other player\'s play');
      }
      // Take the challenged play back: restore the board and its points.
      const prevSeat = prev.move.player - 1;
      totals[prevSeat] -= prev.score;
      board = positions[positions.length - 2].board;
      prev.withdrawn = true;
    } else if (move.type === 'exchange' && move.rack && move.exchanged) {
      const pool = move.rack.slice();
      move.exchanged.forEach((p) => {
        const k = pool.indexOf(p);
        if (k < 0) note(move, p + ' is put back but is not on the rack.');
        else pool.splice(k, 1);
      });
    }
    totals[seat] += score;
    positions.push({ board, move, score, totals: totals.slice(), equations, bingo });
  }
  const result = readResult(game.headers && game.headers.result);
  return { ok: true, game, positions, scores: { turns: totals.slice(), result }, warnings };
}

// Tiles that show the same face: the two-way tile for + - × ÷, and a blank.
function lookalikes(tile) {
  const out = [];
  const make = (printed) => Object.assign(makeTile(printed, tile.face), { player: tile.player, moveIndex: tile.moveIndex });
  if (tile.kind === 'operator' && (tile.face === '+' || tile.face === MINUS)) out.push(make(PLUS_MINUS));
  if (tile.kind === 'operator' && (tile.face === '×' || tile.face === '÷')) out.push(make(TIMES_DIV));
  if (tile.kind !== 'blank') out.push(make(BLANK));
  return out;
}

// Find up to 3 tile swaps that make a play score `target`. Scoresheets
// usually mark blanks but not two-way tiles, so a blank costs more.
function fitWrittenScore(board, placements, target) {
  const options = placements.map((p) => lookalikes(p.tile));
  let best = null;
  const costOf = (picks) => picks.reduce((sum, [i, a]) => sum + (options[i][a].kind === 'blank' ? 3 : 1), 0);
  const tryCombo = (picks) => {
    const cost = costOf(picks);
    if (best && cost >= best.cost) return;
    const trial = placements.map((p, i) => {
      const alt = picks.find((pk) => pk[0] === i);
      return alt ? { row: p.row, col: p.col, tile: options[i][alt[1]] } : p;
    });
    const scored = scorePlacements(board, trial, { checkEquations: false });
    if (scored.ok && scored.total === target) best = { cost, placements: trial, scored, swaps: picks.map((pk) => pk[0]) };
  };
  const search = (start, left, picks) => {
    if (picks.length) tryCombo(picks);
    if (!left) return;
    for (let i = start; i < placements.length; i += 1) {
      for (let a = 0; a < options[i].length; a += 1) search(i + 1, left - 1, picks.concat([[i, a]]));
    }
  };
  search(0, Math.min(3, placements.length), []);
  return best;
}

/** parse() and replay() in one go. */
export function check(text) {
  const parsed = parse(text);
  if (!parsed.ok) return parsed;
  const played = replay(parsed.game);
  if (!played.ok) return played;
  return { ...played, warnings: parsed.warnings.concat(played.warnings) };
}

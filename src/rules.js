/**
 * Mathsmith board rules: the tile set, the premium squares, equation checking
 * and scoring. This is what a .mth reader needs to replay a game and work
 * out each play's points. It has no dependencies and runs in browsers and
 * in Node.
 *
 * Faces are written the way .mth files write them: '0' to '20', '+', '-',
 * '×', '÷' and '='.
 */

export const PLUS = '+';
export const MINUS = '-';
export const TIMES = '×';
export const DIV = '÷';
export const EQUALS = '=';

/** Printed tokens for the tiles that can stand for more than one face. */
export const PLUS_MINUS = '±';
export const TIMES_DIV = '×÷';
export const BLANK = '?';

const OPERATORS = new Set([PLUS, MINUS, TIMES, DIV, EQUALS]);

export const RULES = Object.freeze({
  boardSize: 15,
  center: 7,
  rackSize: 8,
  bingoBonus: 40,
  minFirstMove: 3,
  maxDigits: 3,
});

/** kind, printed token, points, how many are in the standard set. */
export const TILE_SPECS = Object.freeze([
  ['number', '0', 1, 5], ['number', '1', 1, 6], ['number', '2', 1, 6], ['number', '3', 1, 5],
  ['number', '4', 2, 5], ['number', '5', 2, 4], ['number', '6', 2, 4], ['number', '7', 2, 4],
  ['number', '8', 2, 4], ['number', '9', 2, 4], ['number', '10', 3, 2], ['number', '11', 4, 1],
  ['number', '12', 3, 2], ['number', '13', 6, 1], ['number', '14', 4, 1], ['number', '15', 4, 1],
  ['number', '16', 4, 1], ['number', '17', 6, 1], ['number', '18', 4, 1], ['number', '19', 7, 1],
  ['number', '20', 5, 1],
  ['operator', PLUS, 2, 4], ['operator', MINUS, 2, 4], ['dual', PLUS_MINUS, 1, 5],
  ['operator', TIMES, 2, 4], ['operator', DIV, 2, 4], ['dual', TIMES_DIV, 1, 4],
  ['operator', EQUALS, 1, 11], ['blank', BLANK, 0, 4],
].map(([kind, printed, points, count]) => Object.freeze({ kind, printed, points, count })));

const SPEC_BY_PRINTED = new Map(TILE_SPECS.map((spec) => [spec.printed, spec]));

/** TE triple equation, DE double equation, TP triple piece, DP double piece. */
export const PREMIUMS = Object.freeze([
  ['TE', null, null, 'DP', null, null, null, 'TE', null, null, null, 'DP', null, null, 'TE'],
  [null, 'DE', null, null, null, 'TP', null, null, null, 'TP', null, null, null, 'DE', null],
  [null, null, 'DE', null, null, null, 'DP', null, 'DP', null, null, null, 'DE', null, null],
  ['DP', null, null, 'DE', null, null, null, 'DP', null, null, null, 'DE', null, null, 'DP'],
  [null, null, null, null, 'TP', null, null, null, null, null, 'TP', null, null, null, null],
  [null, 'TP', null, null, null, 'TP', null, null, null, 'TP', null, null, null, 'TP', null],
  [null, null, 'DP', null, null, null, 'DP', null, 'DP', null, null, null, 'DP', null, null],
  ['TE', null, null, 'DP', null, null, null, 'TP', null, null, null, 'DP', null, null, 'TE'],
  [null, null, 'DP', null, null, null, 'DP', null, 'DP', null, null, null, 'DP', null, null],
  [null, 'TP', null, null, null, 'TP', null, null, null, 'TP', null, null, null, 'TP', null],
  [null, null, null, null, 'TP', null, null, null, null, null, 'TP', null, null, null, null],
  ['DP', null, null, 'DE', null, null, null, 'DP', null, null, null, 'DE', null, null, 'DP'],
  [null, null, 'DE', null, null, null, 'DP', null, 'DP', null, null, null, 'DE', null, null],
  [null, 'DE', null, null, null, 'TP', null, null, null, 'TP', null, null, null, 'DE', null],
  ['TE', null, null, 'DP', null, null, null, 'TE', null, null, null, 'DP', null, null, 'TE'],
].map((row) => Object.freeze(row)));

export const PREMIUM_LABEL = Object.freeze({
  TE: 'triple equation',
  DE: 'double equation',
  TP: 'triple piece',
  DP: 'double piece',
});

function fail(message) {
  return { ok: false, message };
}

/** Map the other ways people type operators onto the canonical face. */
export function normalizeFace(face) {
  if (face === '-' || face === '\u2212' || face === '\u2013' || face === '\u2014') return MINUS;
  if (face === '*' || face === 'x' || face === 'X' || face === TIMES) return TIMES;
  if (face === '/' || face === DIV) return DIV;
  return face;
}

export function isOperator(face) {
  return OPERATORS.has(face);
}

function isNumberFace(face) {
  return typeof face === 'string' && face !== '' && !isOperator(face);
}

// ------------------------------------------------------------- tile set

function isPrimarySpec(spec) {
  if (spec.kind === 'blank') return false;
  if (spec.kind === 'number' && Number(spec.printed) >= 11) return false;
  return true;
}

/** The tile set for a board header: 'standard' (default) or 'primary'. */
export function tileSpecs(set) {
  return set === 'primary' ? TILE_SPECS.filter(isPrimarySpec) : TILE_SPECS.slice();
}

export function specOf(printed) {
  return SPEC_BY_PRINTED.get(printed) || null;
}

/**
 * A tile object: { printed, face, kind, points }. face is null for a blank
 * or two-way tile that has not been set yet.
 */
export function makeTile(printed, face) {
  const spec = specOf(printed);
  if (!spec) throw new Error('Unknown tile ' + printed);
  const fixed = spec.kind === 'number' || spec.kind === 'operator';
  return {
    printed: spec.printed,
    face: fixed ? spec.printed : (face == null ? null : normalizeFace(face)),
    kind: spec.kind,
    points: spec.points,
  };
}

/** Faces a tile may stand for. */
export function allowedFaces(tile) {
  if (tile.kind === 'blank') {
    const faces = [];
    for (let n = 0; n <= 20; n += 1) faces.push(String(n));
    return faces.concat([PLUS, MINUS, TIMES, DIV, EQUALS]);
  }
  if (tile.kind === 'dual') return tile.printed === PLUS_MINUS ? [PLUS, MINUS] : [TIMES, DIV];
  return [tile.printed];
}

// ------------------------------------------------------------ equations

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function rat(n, d = 1) {
  if (d < 0) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

const addRat = (a, b) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
const subRat = (a, b) => addRat(a, { n: -b.n, d: b.d });
const mulRat = (a, b) => rat(a.n * b.n, a.d * b.d);
const divRat = (a, b) => (b.n === 0 ? null : rat(a.n * b.d, a.d * b.n));

function eqRat(a, b) {
  const x = rat(a.n, a.d);
  const y = rat(b.n, b.d);
  return x.n === y.n && x.d === y.d;
}

function formatRat(value) {
  const v = rat(value.n, value.d);
  return v.d === 1 ? String(v.n) : v.n + '/' + v.d;
}

function concatenateFaces(faces) {
  const tokens = [];
  for (let i = 0; i < faces.length; i += 1) {
    const face = faces[i];
    if (!isNumberFace(face)) {
      tokens.push({ kind: 'op', op: face });
      continue;
    }
    if (face.length > 1) {
      if (i + 1 < faces.length && isNumberFace(faces[i + 1])) {
        return fail('A two-digit tile cannot be joined to another digit (' + face + ' ' + faces[i + 1] + ')');
      }
      tokens.push({ kind: 'number', digits: face, value: rat(Number(face)), negative: false });
      continue;
    }
    let digits = face;
    let j = i + 1;
    while (j < faces.length && isNumberFace(faces[j])) {
      if (faces[j].length > 1) {
        return fail('A two-digit tile cannot be joined to another digit (' + digits + ' ' + faces[j] + ')');
      }
      if (digits.length >= RULES.maxDigits) {
        return fail('Numbers may use at most 3 digits (' + digits + faces[j] + ' is too long)');
      }
      digits += faces[j];
      j += 1;
    }
    if (digits.length > 1 && digits.startsWith('0')) {
      return fail('Leading zeros are not allowed (' + digits + ')');
    }
    tokens.push({ kind: 'number', digits, value: rat(Number(digits)), negative: false });
    i = j - 1;
  }
  return { ok: true, tokens };
}

function applyUnaryMinus(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const previous = out.length ? out[out.length - 1] : null;
    const atStart = out.length === 0 || (previous.kind === 'op' && previous.op === EQUALS);
    if (token.kind === 'op' && token.op === MINUS && atStart) {
      const next = tokens[i + 1];
      if (!next || next.kind !== 'number') {
        return fail('A minus at the start of a side must be followed by a number');
      }
      if (next.digits === '0') return fail('Cannot put a minus right before 0');
      out.push({ kind: 'number', digits: next.digits, value: rat(-Number(next.digits)), negative: true });
      i += 1;
      continue;
    }
    if (token.kind === 'op' && token.op === PLUS && atStart) {
      return fail('A side cannot start with +');
    }
    out.push(token);
  }
  return { ok: true, tokens: out };
}

function checkAdjacency(tokens) {
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (tokens[i].kind === 'op' && tokens[i + 1].kind === 'op') {
      return fail('Cannot place operators together (' + tokens[i].op + tokens[i + 1].op + ')');
    }
  }
  if (tokens.length && tokens[0].kind === 'op') {
    return fail('An equation cannot start with ' + tokens[0].op);
  }
  if (tokens.length && tokens[tokens.length - 1].kind === 'op') {
    return fail('An equation cannot end with an operator');
  }
  return { ok: true };
}

function evalSide(tokens) {
  if (!tokens.length) return fail('Empty expression');
  const terms = [];
  let sign = 1;
  let factors = [];
  const flush = () => {
    if (!factors.length) return;
    terms.push({ sign, factors });
    factors = [];
    sign = 1;
  };
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind === 'number') {
      if (factors.length) return fail('Missing operator between numbers');
      factors.push({ op: null, value: token.value });
      continue;
    }
    const op = token.op;
    if (op === TIMES || op === DIV) {
      const next = tokens[i + 1];
      if (!next || next.kind !== 'number') return fail(op + ' must be followed by a number');
      if (op === DIV && next.value.n === 0) return fail('Cannot divide by 0');
      if (!factors.length) return fail(op + ' cannot start an expression');
      factors.push({ op, value: next.value });
      i += 1;
      continue;
    }
    if (op === PLUS || op === MINUS) {
      if (!factors.length) return fail(op + ' cannot appear here');
      flush();
      sign = op === PLUS ? 1 : -1;
      continue;
    }
    return fail('Unexpected ' + op);
  }
  flush();
  let total = rat(0);
  for (const term of terms) {
    let value = term.factors[0].value;
    for (let i = 1; i < term.factors.length; i += 1) {
      const factor = term.factors[i];
      value = factor.op === TIMES ? mulRat(value, factor.value) : divRat(value, factor.value);
      if (!value) return fail('Cannot divide by 0');
    }
    total = term.sign === 1 ? addRat(total, value) : subRat(total, value);
  }
  return { ok: true, value: total };
}

function formatSide(tokens) {
  return tokens.map((t) => (t.kind === 'number' ? (t.negative ? MINUS + t.digits : t.digits) : t.op)).join('');
}

/**
 * Check a line of faces as an equation, for example
 * ['1', '2', '+', '3', '=', '15']. Single-digit tiles next to each other join
 * into one number of up to 3 digits; two-digit tiles never join.
 * Returns { ok: true, sides, values } or { ok: false, message }.
 */
export function validateEquation(rawFaces) {
  const faces = rawFaces.map(normalizeFace);
  if (!faces.length) return fail('Empty equation');
  const joined = concatenateFaces(faces);
  if (!joined.ok) return joined;
  const unary = applyUnaryMinus(joined.tokens);
  if (!unary.ok) return unary;
  const adjacent = checkAdjacency(unary.tokens);
  if (!adjacent.ok) return adjacent;
  const sides = [[]];
  unary.tokens.forEach((token) => {
    if (token.kind === 'op' && token.op === EQUALS) sides.push([]);
    else sides[sides.length - 1].push(token);
  });
  if (sides.length < 2) return fail('An equation needs at least one =');
  if (sides.some((side) => !side.length)) return fail('= needs an expression on both sides');
  const values = [];
  for (const side of sides) {
    const result = evalSide(side);
    if (!result.ok) return result;
    values.push(result.value);
  }
  for (let i = 1; i < values.length; i += 1) {
    if (!eqRat(values[0], values[i])) {
      return fail('Sides are not equal (' + sides.map(formatSide).join(' = ') + ' → '
        + values.map(formatRat).join(' = ') + ')');
    }
  }
  return { ok: true, sides: sides.map(formatSide), values: values.map(formatRat) };
}

// ---------------------------------------------------------------- board

/** A 15×15 array of null (empty) or tile objects. */
export function emptyBoard() {
  return Array.from({ length: RULES.boardSize }, () => Array(RULES.boardSize).fill(null));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function inBounds(row, col) {
  return row >= 0 && row < RULES.boardSize && col >= 0 && col < RULES.boardSize;
}

export function premiumAt(row, col) {
  return PREMIUMS[row][col];
}

function pieceMultiplier(premium) {
  return premium === 'TP' ? 3 : premium === 'DP' ? 2 : 1;
}

function equationMultiplier(premium) {
  return premium === 'TE' ? 3 : premium === 'DE' ? 2 : 1;
}

/** The run of filled squares through (row, col) along 'H' (across) or 'V' (down). */
export function lineRun(board, row, col, direction) {
  const dr = direction === 'V' ? 1 : 0;
  const dc = direction === 'H' ? 1 : 0;
  let r = row;
  let c = col;
  while (inBounds(r - dr, c - dc) && board[r - dr][c - dc]) {
    r -= dr;
    c -= dc;
  }
  const cells = [];
  while (inBounds(r, c) && board[r][c]) {
    cells.push({ row: r, col: c });
    r += dr;
    c += dc;
  }
  return { direction, cells };
}

function boardHasTiles(board) {
  return board.some((row) => row.some(Boolean));
}

/** placements: [{ row, col, tile }]. Returns a new board. */
export function applyPlacements(board, placements) {
  const next = cloneBoard(board);
  placements.forEach((p) => { next[p.row][p.col] = p.tile; });
  return next;
}

function tilePoints(tile) {
  return tile.kind === 'blank' ? 0 : tile.points;
}

function scoreLines(board, lines, placements) {
  const placed = new Set(placements.map((p) => p.row + ',' + p.col));
  const equations = [];
  let total = 0;
  lines.forEach((line) => {
    let sum = 0;
    let eqMult = 1;
    line.cells.forEach((cell) => {
      let mult = 1;
      if (placed.has(cell.row + ',' + cell.col)) {
        const premium = premiumAt(cell.row, cell.col);
        mult = pieceMultiplier(premium);
        eqMult *= equationMultiplier(premium);
      }
      sum += tilePoints(board[cell.row][cell.col]) * mult;
    });
    const points = sum * eqMult;
    total += points;
    equations.push({
      direction: line.direction,
      cells: line.cells,
      text: line.cells.map((cell) => board[cell.row][cell.col].face).join(' '),
      points,
    });
  });
  const bingo = placements.length === RULES.rackSize;
  if (bingo) total += RULES.bingoBonus;
  return { total, bingo, equations };
}

/**
 * Score a play. placements: [{ row, col, tile }] where every tile has a face.
 * Checks placement rules and, unless options.checkEquations is false, that
 * every line made is a true equation.
 * Returns { ok: true, board, total, bingo, equations, equationsValid }
 * or { ok: false, message }.
 */
export function scorePlacements(board, placements, options) {
  const checkEquations = !options || options.checkEquations !== false;
  if (!placements.length) return fail('Place at least one tile');
  const seen = new Set();
  for (const p of placements) {
    if (!p.tile || !p.tile.face) return fail('Every tile needs a face');
    if (!inBounds(p.row, p.col)) return fail('A tile is off the board');
    if (board[p.row][p.col]) return fail('That square already has a tile');
    const key = p.row + ',' + p.col;
    if (seen.has(key)) return fail('Two tiles cannot share a square');
    seen.add(key);
  }
  const rows = new Set(placements.map((p) => p.row));
  const cols = new Set(placements.map((p) => p.col));
  if (rows.size > 1 && cols.size > 1) return fail('All tiles in a turn must be in one row or one column');
  const direction = placements.length > 1 && cols.size === 1 ? 'V' : 'H';
  if (!boardHasTiles(board)) {
    if (placements.length < RULES.minFirstMove) return fail('The first play must use at least 3 tiles');
    if (!placements.some((p) => p.row === RULES.center && p.col === RULES.center)) {
      return fail('The first play must cover the center star');
    }
  } else {
    const touches = placements.some((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => (
      inBounds(p.row + dr, p.col + dc) && board[p.row + dr][p.col + dc])));
    if (!touches) return fail('New tiles must touch a tile already on the board');
  }
  const next = applyPlacements(board, placements);
  const main = lineRun(next, placements[0].row, placements[0].col, direction);
  for (const p of placements) {
    if (!main.cells.some((cell) => cell.row === p.row && cell.col === p.col)) {
      return fail('There is a gap in the line');
    }
  }
  const lines = [];
  const addLine = (line) => {
    if (line.cells.length < 2) return;
    const id = line.direction + line.cells[0].row + ',' + line.cells[0].col;
    if (!lines.some((existing) => existing.id === id)) lines.push(Object.assign({ id }, line));
  };
  if (placements.length === 1) {
    addLine(lineRun(next, placements[0].row, placements[0].col, 'H'));
    addLine(lineRun(next, placements[0].row, placements[0].col, 'V'));
  } else {
    addLine(main);
    const cross = direction === 'H' ? 'V' : 'H';
    placements.forEach((p) => addLine(lineRun(next, p.row, p.col, cross)));
  }
  if (!lines.length) return fail('That play does not make an equation');
  let equationsValid = true;
  for (const line of lines) {
    const faces = line.cells.map((cell) => next[cell.row][cell.col].face);
    const result = validateEquation(faces);
    if (!result.ok) {
      equationsValid = false;
      if (checkEquations) return fail(faces.join(' ') + ': ' + result.message);
    }
  }
  const score = scoreLines(next, lines, placements);
  return { ok: true, board: next, total: score.total, bingo: score.bingo, equations: score.equations, equationsValid };
}

/** Points left on a rack, for end-of-game adjustments. */
export function rackPoints(tiles) {
  return tiles.reduce((sum, tile) => sum + tilePoints(tile), 0);
}

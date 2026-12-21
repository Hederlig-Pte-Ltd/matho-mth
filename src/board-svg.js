/**
 * Draw a Mathsmith board as an SVG string. No DOM needed, so it runs in Node
 * (for images and thumbnails) and in browsers (set it as innerHTML).
 *
 *   renderBoard(board, { size, coordinates, highlight, theme })
 *
 * board: 15×15 array of null or { printed, face } tiles, like the boards in
 * replay() positions.
 */
import { PREMIUMS, PREMIUM_LABEL, RULES, specOf } from './rules.js';

export const THEME = Object.freeze({
  background: '#241c14',
  frame: '#111111',
  empty: '#1a1a1a',
  line: '#555555',
  star: '#8b4513',
  starGlyph: '#f3d19a',
  premium: { TE: '#c4382b', DE: '#d9a20b', TP: '#2c6cb5', DP: '#e07a2f' },
  premiumText: { TE: '#ffffff', DE: '#111111', TP: '#ffffff', DP: '#111111' },
  tileFace: '#ffffff',
  tileRim: '#bdbdbd',
  tileGlyph: '#111111',
  setGlyph: '#5b21b6',
  highlightFace: '#5b21b6',
  highlightRim: '#d8b4fe',
  highlightGlyph: '#ffffff',
  coordinate: '#c9b89a',
  font: 'Nunito, "Helvetica Neue", Arial, sans-serif',
});

const PREMIUM_SHORT = { TE: '3E', DE: '2E', TP: '3P', DP: '2P' };
const COLS = 'ABCDEFGHIJKLMNO';

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function num(n) {
  return Math.round(n * 100) / 100;
}

/** The glyph shown on a tile: its face, with − for minus. */
function glyph(face) {
  return face === '-' ? '\u2212' : String(face == null ? '' : face);
}

function tileSvg(tile, x, y, cell, theme, highlighted) {
  const spec = specOf(tile.printed);
  const pad = cell * 0.04;
  const s = cell - pad * 2;
  const face = highlighted ? theme.highlightFace : theme.tileFace;
  const rim = highlighted ? theme.highlightRim : theme.tileRim;
  const settable = spec && (spec.kind === 'blank' || spec.kind === 'dual');
  const color = highlighted ? theme.highlightGlyph : (settable ? theme.setGlyph : theme.tileGlyph);
  const text = glyph(tile.face);
  const big = text.length >= 2 ? 0.46 : 0.6;
  const points = spec ? (spec.kind === 'blank' ? 0 : spec.points) : '';
  const parts = [
    '<g class="tile">',
    '<rect x="' + num(x + pad) + '" y="' + num(y + pad) + '" width="' + num(s) + '" height="' + num(s)
      + '" rx="' + num(s * 0.08) + '" fill="' + face + '" stroke="' + rim + '" stroke-width="' + num(Math.max(0.5, s * 0.03)) + '"/>',
    '<text x="' + num(x + cell * 0.46) + '" y="' + num(y + cell * 0.5) + '" font-size="' + num(cell * big)
      + '" font-weight="800" fill="' + color + '" text-anchor="middle" dominant-baseline="central"'
      + (tile.kind === 'blank' || tile.printed === '?' ? ' font-style="italic"' : '') + '>' + esc(text) + '</text>',
    '<text x="' + num(x + cell * 0.88) + '" y="' + num(y + cell * 0.86) + '" font-size="' + num(cell * 0.22)
      + '" font-weight="700" fill="' + color + '" text-anchor="end">' + points + '</text>',
    '</g>',
  ];
  return parts.join('');
}

/**
 * options:
 *   size        width and height in px (default 600)
 *   coordinates true to draw A-O and 1-15 around the board (default true)
 *   highlight   [{ row, col }] squares to draw as the latest play
 *   labels      true to write 3E/2E/3P/2P on premium squares (default true)
 *   theme       colours to override, see THEME
 *   title       accessible title for the image
 */
export function renderBoard(board, options) {
  const opts = options || {};
  const theme = Object.assign({}, THEME, opts.theme || {});
  theme.premium = Object.assign({}, THEME.premium, (opts.theme && opts.theme.premium) || {});
  theme.premiumText = Object.assign({}, THEME.premiumText, (opts.theme && opts.theme.premiumText) || {});
  const n = RULES.boardSize;
  const size = opts.size || 600;
  const coords = opts.coordinates !== false;
  const labels = opts.labels !== false;
  const margin = coords ? size * 0.05 : size * 0.015;
  const cell = (size - margin * 2) / n;
  const hl = new Set((opts.highlight || []).map((p) => p.row + ',' + p.col));
  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 '
    + size + ' ' + size + '" font-family="' + esc(theme.font) + '" role="img">');
  out.push('<title>' + esc(opts.title || 'Mathsmith board') + '</title>');
  out.push('<rect width="' + size + '" height="' + size + '" fill="' + theme.background + '"/>');
  out.push('<rect x="' + num(margin - 2) + '" y="' + num(margin - 2) + '" width="' + num(cell * n + 4) + '" height="'
    + num(cell * n + 4) + '" rx="3" fill="' + theme.frame + '"/>');
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const x = margin + c * cell;
      const y = margin + r * cell;
      const premium = PREMIUMS[r][c];
      const center = r === RULES.center && c === RULES.center;
      const tile = board && board[r] && board[r][c];
      const fill = tile ? theme.empty : (center ? theme.star : (premium ? theme.premium[premium] : theme.empty));
      out.push('<rect x="' + num(x) + '" y="' + num(y) + '" width="' + num(cell) + '" height="' + num(cell)
        + '" fill="' + fill + '" stroke="' + theme.line + '" stroke-width="' + num(Math.max(0.5, cell * 0.025)) + '">'
        + (premium && !tile ? '<title>' + PREMIUM_LABEL[premium] + '</title>' : '') + '</rect>');
      if (tile) {
        out.push(tileSvg(tile, x, y, cell, theme, hl.has(r + ',' + c)));
      } else if (center) {
        out.push('<text x="' + num(x + cell / 2) + '" y="' + num(y + cell / 2) + '" font-size="' + num(cell * 0.6)
          + '" fill="' + theme.starGlyph + '" text-anchor="middle" dominant-baseline="central">★</text>');
      } else if (premium && labels && cell >= 18) {
        out.push('<text x="' + num(x + cell / 2) + '" y="' + num(y + cell / 2) + '" font-size="' + num(cell * 0.3)
          + '" font-weight="700" fill="' + theme.premiumText[premium] + '" text-anchor="middle" dominant-baseline="central">'
          + PREMIUM_SHORT[premium] + '</text>');
      }
    }
  }
  if (coords) {
    const fs = num(Math.min(margin * 0.5, cell * 0.42));
    for (let i = 0; i < n; i += 1) {
      const mid = num(margin + i * cell + cell / 2);
      out.push('<text x="' + mid + '" y="' + num(margin / 2) + '" font-size="' + fs + '" font-weight="700" fill="'
        + theme.coordinate + '" text-anchor="middle" dominant-baseline="central">' + COLS[i] + '</text>');
      out.push('<text x="' + num(margin / 2) + '" y="' + mid + '" font-size="' + fs + '" font-weight="700" fill="'
        + theme.coordinate + '" text-anchor="middle" dominant-baseline="central">' + (i + 1) + '</text>');
    }
  }
  out.push('</svg>');
  return out.join('');
}

/**
 * Squares holding the tiles placed by move number moveIndex (0-based), for
 * the highlight option: placedSquares(positions[i].board, i - 1).
 */
export function placedSquares(board, moveIndex) {
  const out = [];
  board.forEach((row, r) => row.forEach((tile, c) => {
    if (tile && tile.moveIndex === moveIndex) out.push({ row: r, col: c });
  }));
  return out;
}

import type { ActivePiece, CellValue, MatchStats, RotationIndex, TetrominoType } from './types.ts';

export const BOARD_COLS = 10;
export const VISIBLE_ROWS = 20;
export const BUFFER_ROWS = 4;
export const TOTAL_ROWS = VISIBLE_ROWS + BUFFER_ROWS;

export const TETROMINO_TYPES: TetrominoType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

// Tactile matte jewel-tone palette (distinct hues & luminance for clarity)
export const PIECE_COLORS: Record<TetrominoType | 'G', { fill: string; light: string; dark: string; glow: string }> = {
  I: { fill: '#22B8CF', light: '#66D9E8', dark: '#0C8599', glow: 'rgba(34, 184, 207, 0.25)' },
  O: { fill: '#FCC419', light: '#FFE066', dark: '#E67700', glow: 'rgba(252, 196, 25, 0.25)' },
  T: { fill: '#9775FA', light: '#C0A9FF', dark: '#6741D9', glow: 'rgba(151, 117, 250, 0.28)' },
  S: { fill: '#40C057', light: '#8CE99A', dark: '#2B8A3E', glow: 'rgba(64, 192, 87, 0.25)' },
  Z: { fill: '#FA5252', light: '#FFA8A8', dark: '#C92A2A', glow: 'rgba(250, 82, 82, 0.25)' },
  J: { fill: '#4C6EF5', light: '#91A7FF', dark: '#364FC7', glow: 'rgba(76, 110, 245, 0.25)' },
  L: { fill: '#FD7E14', light: '#FFC078', dark: '#D9480F', glow: 'rgba(253, 126, 20, 0.25)' },
  G: { fill: '#64748B', light: '#94A3B8', dark: '#334155', glow: 'rgba(100, 116, 139, 0.2)' },
};

// Standard SRS rotation matrices (row-major 4x4 for I/O, 3x3 for others)
export const PIECE_SHAPES: Record<TetrominoType, number[][][]> = {
  I: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
    ],
  ],
  O: [
    [
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 1, 0],
      [0, 1, 1, 0],
      [0, 0, 0, 0],
    ],
  ],
  T: [
    [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  S: [
    [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 0, 0],
      [0, 1, 1],
      [1, 1, 0],
    ],
    [
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  Z: [
    [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  ],
  J: [
    [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 1],
      [0, 1, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  ],
  L: [
    [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [1, 0, 0],
    ],
    [
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ],
  ],
};

// SRS Wall Kick offsets: [dx, dy] where +y is down
const JLSTZ_KICKS: Record<string, Array<[number, number]>> = {
  '0>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '1>0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '1>2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '2>1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '2>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '3>2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '3>0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '0>3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const I_KICKS: Record<string, Array<[number, number]>> = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

const FLIP_180_KICKS: Array<[number, number]> = [
  [0, 0],
  [0, -1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
];

// Standard combo garbage bonus table (index = combo count starting at 1)
export const COMBO_ATTACK_TABLE = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];

export function createEmptyBoard(): CellValue[][] {
  return Array.from({ length: TOTAL_ROWS }, () => Array<CellValue>(BOARD_COLS).fill(null));
}

export function createEmptyStats(): MatchStats {
  return {
    score: 0,
    lines: 0,
    linesSent: 0,
    piecesPlaced: 0,
    maxCombo: 0,
    tetrises: 0,
    tSpins: 0,
    level: 1,
    apm: 0,
    pps: 0,
  };
}

export function createEmptyBoardString(): string {
  return '.'.repeat(BOARD_COLS * VISIBLE_ROWS);
}

export function serializeVisibleBoard(board: CellValue[][]): string {
  let out = '';
  for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
    const row = board[r];
    for (let c = 0; c < BOARD_COLS; c++) {
      out += row[c] ?? '.';
    }
  }
  return out;
}

export function deserializeVisibleBoard(encoded: string): CellValue[][] {
  const board: CellValue[][] = [];
  for (let r = 0; r < VISIBLE_ROWS; r++) {
    const row: CellValue[] = [];
    for (let c = 0; c < BOARD_COLS; c++) {
      const ch = encoded[r * BOARD_COLS + c];
      if (!ch || ch === '.') {
        row.push(null);
      } else if (
        ch === 'I' ||
        ch === 'O' ||
        ch === 'T' ||
        ch === 'S' ||
        ch === 'Z' ||
        ch === 'J' ||
        ch === 'L' ||
        ch === 'G'
      ) {
        row.push(ch);
      } else {
        row.push(null);
      }
    }
    board.push(row);
  }
  return board;
}

// Deterministic PRNG (Mulberry32) so both players share identical 7-bag sequence
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateBag(rng: () => number): TetrominoType[] {
  const bag: TetrominoType[] = [...TETROMINO_TYPES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

export function getSpawnPiece(type: TetrominoType): ActivePiece {
  const x = type === 'I' || type === 'O' ? 3 : 3;
  // Spawn right above visible area so pieces enter smoothly
  const y = type === 'I' ? BUFFER_ROWS - 2 : BUFFER_ROWS - 2;
  return { type, x, y, rotation: 0 };
}

export function getPieceBlocks(piece: ActivePiece): Array<[number, number]> {
  const shape = PIECE_SHAPES[piece.type][piece.rotation];
  const blocks: Array<[number, number]> = [];
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) {
        blocks.push([piece.x + c, piece.y + r]);
      }
    }
  }
  return blocks;
}

export function isValidPosition(board: CellValue[][], piece: ActivePiece): boolean {
  const shape = PIECE_SHAPES[piece.type][piece.rotation];
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const bx = piece.x + c;
      const by = piece.y + r;
      if (bx < 0 || bx >= BOARD_COLS || by >= TOTAL_ROWS) {
        return false;
      }
      if (by >= 0 && board[by][bx] !== null) {
        return false;
      }
    }
  }
  return true;
}

export function getGhostY(board: CellValue[][], piece: ActivePiece): number {
  let gy = piece.y;
  while (isValidPosition(board, { ...piece, y: gy + 1 })) {
    gy++;
  }
  return gy;
}

export function tryRotate(
  board: CellValue[][],
  piece: ActivePiece,
  direction: 1 | -1 | 2
): { piece: ActivePiece; kickIndex: number } | null {
  if (piece.type === 'O') {
    return { piece: { ...piece }, kickIndex: 0 };
  }
  const from = piece.rotation;
  const to = (((from + direction) % 4) + 4) % 4 as RotationIndex;

  if (direction === 2) {
    for (let i = 0; i < FLIP_180_KICKS.length; i++) {
      const [dx, dy] = FLIP_180_KICKS[i];
      const candidate: ActivePiece = { ...piece, x: piece.x + dx, y: piece.y + dy, rotation: to };
      if (isValidPosition(board, candidate)) {
        return { piece: candidate, kickIndex: i };
      }
    }
    return null;
  }

  const key = `${from}>${to}`;
  const table = piece.type === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];
  for (let i = 0; i < table.length; i++) {
    const [dx, dy] = table[i];
    const candidate: ActivePiece = { ...piece, x: piece.x + dx, y: piece.y + dy, rotation: to };
    if (isValidPosition(board, candidate)) {
      return { piece: candidate, kickIndex: i };
    }
  }
  return null;
}

export type TSpinType = 'NONE' | 'MINI' | 'FULL';

// Guideline 3-corner T-Spin detection
export function detectTSpin(
  board: CellValue[][],
  piece: ActivePiece,
  lastActionWasRotate: boolean,
  lastKickIndex: number
): TSpinType {
  if (piece.type !== 'T' || !lastActionWasRotate) return 'NONE';

  const cx = piece.x + 1;
  const cy = piece.y + 1;
  const isBlocked = (x: number, y: number) => {
    if (x < 0 || x >= BOARD_COLS || y >= TOTAL_ROWS) return true;
    if (y < 0) return false;
    return board[y][x] !== null;
  };

  const corners = [
    isBlocked(cx - 1, cy - 1), // top-left
    isBlocked(cx + 1, cy - 1), // top-right
    isBlocked(cx + 1, cy + 1), // bottom-right
    isBlocked(cx - 1, cy + 1), // bottom-left
  ];

  const occupied = corners.filter(Boolean).length;
  if (occupied < 3) return 'NONE';

  // Front two corners depend on rotation state
  const frontPairs: Record<RotationIndex, [number, number]> = {
    0: [0, 1],
    1: [1, 2],
    2: [2, 3],
    3: [3, 0],
  };
  const [f1, f2] = frontPairs[piece.rotation];
  if (corners[f1] && corners[f2]) return 'FULL';
  // Last kick index 4 (TST / fin kick) upgrades mini to full
  if (lastKickIndex === 4) return 'FULL';
  return 'MINI';
}

export interface ClearResult {
  board: CellValue[][];
  clearedRows: number[];
  clearedCount: number;
  isPerfectClear: boolean;
}

export function lockPieceAndClear(board: CellValue[][], piece: ActivePiece): ClearResult {
  const next = board.map((row) => row.slice());
  for (const [bx, by] of getPieceBlocks(piece)) {
    if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < BOARD_COLS) {
      next[by][bx] = piece.type;
    }
  }

  const clearedRows: number[] = [];
  for (let r = 0; r < TOTAL_ROWS; r++) {
    if (next[r].every((cell) => cell !== null)) {
      clearedRows.push(r);
    }
  }

  if (clearedRows.length > 0) {
    const remaining = next.filter((_, idx) => !clearedRows.includes(idx));
    while (remaining.length < TOTAL_ROWS) {
      remaining.unshift(Array<CellValue>(BOARD_COLS).fill(null));
    }
    const isPerfectClear = remaining.every((row) => row.every((cell) => cell === null));
    return {
      board: remaining,
      clearedRows,
      clearedCount: clearedRows.length,
      isPerfectClear,
    };
  }

  return {
    board: next,
    clearedRows: [],
    clearedCount: 0,
    isPerfectClear: false,
  };
}

export interface AttackCalculation {
  attackLines: number;
  scoreDelta: number;
  qualifiesForB2B: boolean;
  label: string | null;
  sublabel?: string;
  accent?: 'amber' | 'teal' | 'violet' | 'rose' | 'emerald';
}

export function calculateAttackAndScore(
  clearedCount: number,
  tSpin: TSpinType,
  isPerfectClear: boolean,
  combo: number, // already incremented for this clear (1 = first clear)
  wasB2B: boolean,
  level: number
): AttackCalculation {
  let baseAttack = 0;
  let baseScore = 0;
  let qualifiesForB2B = false;
  let label: string | null = null;
  let accent: AttackCalculation['accent'] = 'amber';

  if (tSpin === 'FULL') {
    if (clearedCount === 0) {
      baseScore = 400;
      label = 'T-SPIN';
      accent = 'violet';
    } else if (clearedCount === 1) {
      baseAttack = 2;
      baseScore = 800;
      qualifiesForB2B = true;
      label = 'T-SPIN SINGLE';
      accent = 'violet';
    } else if (clearedCount === 2) {
      baseAttack = 4;
      baseScore = 1200;
      qualifiesForB2B = true;
      label = 'T-SPIN DOUBLE';
      accent = 'violet';
    } else if (clearedCount >= 3) {
      baseAttack = 6;
      baseScore = 1600;
      qualifiesForB2B = true;
      label = 'T-SPIN TRIPLE';
      accent = 'violet';
    }
  } else if (tSpin === 'MINI') {
    if (clearedCount === 0) {
      baseScore = 100;
      label = 'T-SPIN MINI';
      accent = 'violet';
    } else if (clearedCount === 1) {
      baseAttack = 0;
      baseScore = 200;
      qualifiesForB2B = true;
      label = 'T-SPIN MINI SINGLE';
      accent = 'violet';
    } else if (clearedCount >= 2) {
      baseAttack = 1;
      baseScore = 400;
      qualifiesForB2B = true;
      label = 'T-SPIN MINI DOUBLE';
      accent = 'violet';
    }
  } else if (clearedCount === 1) {
    baseAttack = 0;
    baseScore = 100;
    label = null;
  } else if (clearedCount === 2) {
    baseAttack = 1;
    baseScore = 300;
    label = 'DOUBLE';
    accent = 'emerald';
  } else if (clearedCount === 3) {
    baseAttack = 2;
    baseScore = 500;
    label = 'TRIPLE';
    accent = 'teal';
  } else if (clearedCount === 4) {
    baseAttack = 4;
    baseScore = 800;
    qualifiesForB2B = true;
    label = 'TETRIS';
    accent = 'amber';
  }

  let attackLines = baseAttack;
  let scoreDelta = baseScore * level;
  let sublabel: string | undefined;

  if (clearedCount > 0 && qualifiesForB2B && wasB2B) {
    attackLines += 1;
    scoreDelta = Math.round(scoreDelta * 1.5);
    sublabel = 'B2B';
  }

  if (clearedCount > 0 && combo >= 2) {
    const comboIdx = Math.min(combo, COMBO_ATTACK_TABLE.length - 1);
    attackLines += COMBO_ATTACK_TABLE[comboIdx];
    scoreDelta += 50 * (combo - 1) * level;
    sublabel = sublabel ? `${sublabel} · ${combo - 1} REN` : `${combo - 1} REN`;
  }

  if (isPerfectClear) {
    attackLines += 10;
    scoreDelta += 3500 * level;
    label = 'ALL CLEAR';
    accent = 'rose';
  }

  return {
    attackLines,
    scoreDelta,
    qualifiesForB2B,
    label,
    sublabel,
    accent,
  };
}

export function addGarbageLines(board: CellValue[][], lines: number, holeCol: number): { board: CellValue[][]; toppedOut: boolean } {
  if (lines <= 0) return { board, toppedOut: false };
  const safeHole = Math.max(0, Math.min(BOARD_COLS - 1, holeCol));
  const next = board.map((row) => row.slice());
  let toppedOut = false;

  for (let i = 0; i < lines; i++) {
    const removed = next.shift();
    if (removed && removed.some((cell) => cell !== null)) {
      toppedOut = true;
    }
    const garbageRow: CellValue[] = Array<CellValue>(BOARD_COLS).fill('G');
    garbageRow[safeHole] = null;
    next.push(garbageRow);
  }

  return { board: next, toppedOut };
}

export function getGravityMs(level: number): number {
  // Guideline-inspired crisp speed curve
  const clamped = Math.max(1, Math.min(15, level));
  return Math.max(55, Math.round(Math.pow(0.8 - (clamped - 1) * 0.007, clamped - 1) * 1000));
}

export function generateRoomCode(): string {
  // Exclude ambiguous characters (0, O, 1, I)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

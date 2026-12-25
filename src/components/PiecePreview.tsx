import { PIECE_COLORS, PIECE_SHAPES } from '../shared/tetris';
import type { TetrominoType } from '../shared/types';

interface PiecePreviewProps {
  type: TetrominoType | null;
  size?: number;
  dimmed?: boolean;
}

export function PiecePreview({ type, size = 18, dimmed = false }: PiecePreviewProps) {
  if (!type) {
    return (
      <div
        className="flex items-center justify-center rounded-md bg-[#0C0E12]/60"
        style={{ width: size * 4, height: size * 2.4 }}
      />
    );
  }

  const shape = PIECE_SHAPES[type][0];
  const palette = PIECE_COLORS[type];

  // Calculate tight bounding box so piece is optically centered
  let minR = shape.length;
  let maxR = -1;
  let minC = shape[0].length;
  let maxC = -1;
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }

  const rows = maxR - minR + 1;
  const cols = maxC - minC + 1;
  const svgW = cols * size;
  const svgH = rows * size;

  return (
    <div
      className={`flex items-center justify-center transition-opacity duration-150 ${
        dimmed ? 'opacity-35' : 'opacity-100'
      }`}
      style={{ width: size * 4, height: size * 2.3 }}
    >
      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} aria-label={type}>
        {shape.map((row, r) =>
          row.map((cell, c) => {
            if (!cell) return null;
            const x = (c - minC) * size + 1;
            const y = (r - minR) * size + 1;
            const w = size - 2;
            const h = size - 2;
            return (
              <g key={`${r}-${c}`}>
                <rect x={x} y={y} width={w} height={h} rx={2.5} fill={palette.fill} />
                <rect x={x + 1} y={y + 1} width={w - 2} height={Math.max(2, h * 0.18)} rx={1} fill={palette.light} opacity={0.45} />
                <rect x={x + 1} y={y + h - Math.max(2, h * 0.2)} width={w - 2} height={Math.max(2, h * 0.16)} rx={1} fill={palette.dark} opacity={0.55} />
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import {
  BOARD_COLS,
  BUFFER_ROWS,
  PIECE_COLORS,
  PIECE_SHAPES,
  VISIBLE_ROWS,
} from '../shared/tetris';
import type { ActivePiece, CellValue } from '../shared/types';

interface BoardCanvasProps {
  board: CellValue[][];
  activePiece: ActivePiece | null;
  ghostY?: number | null;
  pendingGarbage?: number;
  flashRows?: number[];
  flashTimestamp?: number;
  width: number;
  height: number;
  /** True when board already contains 20 visible rows instead of 24 (buffer+visible) */
  visibleOnly?: boolean;
  dimmed?: boolean;
  className?: string;
}

function drawBeveledCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  type: NonNullable<CellValue>,
  alpha = 1
) {
  const palette = PIECE_COLORS[type];
  const pad = Math.max(1, size * 0.04);
  const rx = x + pad;
  const ry = y + pad;
  const rw = size - pad * 2;
  const rh = size - pad * 2;
  const r = Math.max(1.5, Math.min(4, size * 0.14));

  ctx.save();
  ctx.globalAlpha = alpha;

  // Base rounded tile
  ctx.beginPath();
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + rw - r, ry);
  ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
  ctx.lineTo(rx + rw, ry + rh - r);
  ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
  ctx.lineTo(rx + r, ry + rh);
  ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();

  ctx.fillStyle = palette.fill;
  ctx.fill();

  // Subtle top bevel highlight
  const bevel = Math.max(1.5, size * 0.14);
  ctx.fillStyle = palette.light;
  ctx.globalAlpha = alpha * 0.42;
  ctx.fillRect(rx + r * 0.4, ry + 1, rw - r * 0.8, bevel * 0.85);

  // Subtle bottom shadow
  ctx.fillStyle = palette.dark;
  ctx.globalAlpha = alpha * 0.55;
  ctx.fillRect(rx + r * 0.4, ry + rh - bevel * 0.9, rw - r * 0.8, bevel * 0.9);

  // Tactile inner recessed square
  if (size >= 14) {
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillStyle = '#0C0E12';
    const inset = size * 0.24;
    ctx.fillRect(rx + inset, ry + inset, rw - inset * 2, rh - inset * 2);
  }

  // Crisp subtle hairline border for separation
  ctx.globalAlpha = alpha * 0.35;
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = 0.75;
  ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

  ctx.restore();
}

export function BoardCanvas({
  board,
  activePiece,
  ghostY = null,
  flashRows = [],
  flashTimestamp = 0,
  width,
  height,
  visibleOnly = false,
  dimmed = false,
  className = '',
}: BoardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cellW = width / BOARD_COLS;
    const cellH = height / VISIBLE_ROWS;

    const rowOffset = visibleOnly ? 0 : BUFFER_ROWS;

    const drawFrame = (flashAlpha: number) => {
      // Deep recessed playfield well
      ctx.fillStyle = '#0C0E12';
      ctx.fillRect(0, 0, width, height);

      // Subtle hairline architectural grid
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < BOARD_COLS; c++) {
        const gx = Math.round(c * cellW) + 0.5;
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
      }
      for (let r = 1; r < VISIBLE_ROWS; r++) {
        const gy = Math.round(r * cellH) + 0.5;
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
      }
      ctx.stroke();

      // Draw locked cells
      for (let vr = 0; vr < VISIBLE_ROWS; vr++) {
        const row = board[vr + rowOffset];
        if (!row) continue;
        for (let c = 0; c < BOARD_COLS; c++) {
          const cell = row[c];
          if (!cell) continue;
          drawBeveledCell(ctx, c * cellW, vr * cellH, Math.min(cellW, cellH), cell, dimmed ? 0.55 : 1);
        }
      }

      // Draw ghost piece outline
      if (activePiece && ghostY !== null && ghostY > activePiece.y && !dimmed) {
        const shape = PIECE_SHAPES[activePiece.type][activePiece.rotation];
        const palette = PIECE_COLORS[activePiece.type];
        ctx.save();
        ctx.strokeStyle = palette.light;
        ctx.fillStyle = palette.glow;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.55;
        for (let r = 0; r < shape.length; r++) {
          for (let c = 0; c < shape[r].length; c++) {
            if (!shape[r][c]) continue;
            const vr = ghostY + r - BUFFER_ROWS;
            if (vr < 0 || vr >= VISIBLE_ROWS) continue;
            const gx = (activePiece.x + c) * cellW + 2;
            const gy = vr * cellH + 2;
            ctx.fillRect(gx, gy, cellW - 4, cellH - 4);
            ctx.strokeRect(gx + 0.5, gy + 0.5, cellW - 5, cellH - 5);
          }
        }
        ctx.restore();
      }

      // Draw active piece
      if (activePiece) {
        const shape = PIECE_SHAPES[activePiece.type][activePiece.rotation];
        for (let r = 0; r < shape.length; r++) {
          for (let c = 0; c < shape[r].length; c++) {
            if (!shape[r][c]) continue;
            const vr = activePiece.y + r - BUFFER_ROWS;
            if (vr < 0 || vr >= VISIBLE_ROWS) continue;
            drawBeveledCell(
              ctx,
              (activePiece.x + c) * cellW,
              vr * cellH,
              Math.min(cellW, cellH),
              activePiece.type,
              dimmed ? 0.6 : 1
            );
          }
        }
      }

      // Brief subtle line-clear highlight flash
      if (flashAlpha > 0 && flashRows.length > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 248, 220, ${flashAlpha})`;
        for (const r of flashRows) {
          const vr = r - rowOffset;
          if (vr >= 0 && vr < VISIBLE_ROWS) {
            ctx.fillRect(0, vr * cellH, width, cellH);
          }
        }
        ctx.restore();
      }

      if (dimmed) {
        ctx.fillStyle = 'rgba(12, 14, 18, 0.42)';
        ctx.fillRect(0, 0, width, height);
      }
    };

    let flashRaf = 0;
    const elapsedInitial = flashTimestamp > 0 ? performance.now() - flashTimestamp : 999;
    if (flashRows.length > 0 && elapsedInitial < 220) {
      const renderFlash = () => {
        const elapsed = performance.now() - flashTimestamp;
        if (elapsed < 220) {
          const alpha = (1 - elapsed / 220) * 0.45;
          drawFrame(alpha);
          flashRaf = requestAnimationFrame(renderFlash);
        } else {
          drawFrame(0);
        }
      };
      renderFlash();
    } else {
      drawFrame(0);
    }

    return () => {
      if (flashRaf) cancelAnimationFrame(flashRaf);
    };
  }, [activePiece, board, dimmed, flashRows, flashTimestamp, ghostY, height, visibleOnly, width]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className={`block select-none rounded-[6px] ${className}`}
    />
  );
}

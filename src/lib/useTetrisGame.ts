import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addGarbageLines,
  calculateAttackAndScore,
  createEmptyBoard,
  createEmptyStats,
  createSeededRng,
  detectTSpin,
  generateBag,
  getGhostY,
  getGravityMs,
  getSpawnPiece,
  isValidPosition,
  lockPieceAndClear,
  serializeVisibleBoard,
  tryRotate,
} from '../shared/tetris';
import type {
  ActionCallout,
  ActivePiece,
  CellValue,
  GameSettings,
  GarbageAttackPayload,
  MatchStats,
  TetrominoType,
} from '../shared/types';
import { soundEngine } from './audio';

const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const MAX_GARBAGE_PER_DROP = 8;
const STATE_SYNC_INTERVAL_MS = 75;

export interface TetrisRenderState {
  board: CellValue[][];
  activePiece: ActivePiece | null;
  ghostY: number | null;
  holdPiece: TetrominoType | null;
  holdUsed: boolean;
  nextQueue: TetrominoType[];
  pendingGarbage: number;
  stats: MatchStats;
  combo: number;
  b2b: boolean;
  callout: ActionCallout | null;
  shakeLevel: 'none' | 'soft' | 'hard';
  flashRows: number[];
  flashTimestamp: number;
  isPlaying: boolean;
  isGameOver: boolean;
  isPaused: boolean;
}

interface UseTetrisGameOptions {
  mode: 'online' | 'solo';
  settings: GameSettings;
  onStateSync?: (payload: {
    board: string;
    activePiece: ActivePiece | null;
    holdPiece: TetrominoType | null;
    pendingGarbage: number;
    stats: MatchStats;
    lastCallout?: string | null;
  }) => void;
  onAttack?: (lines: number, label?: string | null) => void;
  onTopOut?: (stats: MatchStats) => void;
}

export function useTetrisGame(options: UseTetrisGameOptions) {
  const { mode, settings, onStateSync, onAttack, onTopOut } = options;

  const boardRef = useRef<CellValue[][]>(createEmptyBoard());
  const activePieceRef = useRef<ActivePiece | null>(null);
  const holdPieceRef = useRef<TetrominoType | null>(null);
  const holdUsedRef = useRef<boolean>(false);
  const queueRef = useRef<TetrominoType[]>([]);
  const rngRef = useRef<() => number>(createSeededRng(Date.now()));
  const statsRef = useRef<MatchStats>(createEmptyStats());
  const comboRef = useRef<number>(0);
  const b2bRef = useRef<boolean>(false);
  const garbageQueueRef = useRef<GarbageAttackPayload[]>([]);
  const lastActionRotateRef = useRef<boolean>(false);
  const lastKickIndexRef = useRef<number>(0);
  const playingRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const gameOverRef = useRef<boolean>(false);
  const startedAtRef = useRef<number>(0);
  const lastGravityAtRef = useRef<number>(0);
  const lockTimerRef = useRef<number | null>(null);
  const lockResetsRef = useRef<number>(0);
  const lastSyncAtRef = useRef<number>(0);
  const lastCalloutTextRef = useRef<string | null>(null);
  const calloutTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const flashRowsRef = useRef<number[]>([]);
  const flashTimestampRef = useRef<number>(0);
  const dirtyRef = useRef<boolean>(false);
  const settingsRef = useRef<GameSettings>(settings);
  const modeRef = useRef<'online' | 'solo'>(mode);

  const callbacksRef = useRef({ onStateSync, onAttack, onTopOut });
  useEffect(() => {
    callbacksRef.current = { onStateSync, onAttack, onTopOut };
  }, [onStateSync, onAttack, onTopOut]);

  useEffect(() => {
    settingsRef.current = settings;
    soundEngine.setConfig(settings.soundEnabled, settings.volume);
  }, [settings]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const [renderState, setRenderState] = useState<TetrisRenderState>(() => ({
    board: createEmptyBoard(),
    activePiece: null,
    ghostY: null,
    holdPiece: null,
    holdUsed: false,
    nextQueue: [],
    pendingGarbage: 0,
    stats: createEmptyStats(),
    combo: 0,
    b2b: false,
    callout: null,
    shakeLevel: 'none',
    flashRows: [],
    flashTimestamp: 0,
    isPlaying: false,
    isGameOver: false,
    isPaused: false,
  }));

  const getPendingGarbageCount = useCallback((): number => {
    return garbageQueueRef.current.reduce((sum, g) => sum + g.lines, 0);
  }, []);

  const updateDerivedStats = useCallback(() => {
    const elapsedSec = Math.max(0.5, (performance.now() - startedAtRef.current) / 1000);
    const minutes = elapsedSec / 60;
    statsRef.current.pps = Math.round((statsRef.current.piecesPlaced / elapsedSec) * 100) / 100;
    statsRef.current.apm = Math.round((statsRef.current.linesSent / minutes) * 10) / 10;
  }, []);

  const commitRender = useCallback(
    (forceSync = false) => {
      const piece = activePieceRef.current;
      const ghostY = piece && settingsRef.current.showGhost ? getGhostY(boardRef.current, piece) : null;
      const pendingGarbage = getPendingGarbageCount();
      setRenderState((prev) => ({
        ...prev,
        board: boardRef.current,
        activePiece: piece ? { ...piece } : null,
        ghostY,
        holdPiece: holdPieceRef.current,
        holdUsed: holdUsedRef.current,
        nextQueue: queueRef.current.slice(0, 5),
        pendingGarbage,
        stats: { ...statsRef.current },
        combo: comboRef.current,
        b2b: b2bRef.current,
        flashRows: flashRowsRef.current,
        flashTimestamp: flashTimestampRef.current,
        isPlaying: playingRef.current,
        isGameOver: gameOverRef.current,
        isPaused: pausedRef.current,
      }));

      if (modeRef.current === 'online' && callbacksRef.current.onStateSync) {
        const now = performance.now();
        if (forceSync || now - lastSyncAtRef.current >= STATE_SYNC_INTERVAL_MS) {
          lastSyncAtRef.current = now;
          dirtyRef.current = false;
          callbacksRef.current.onStateSync({
            board: serializeVisibleBoard(boardRef.current),
            activePiece: piece ? { ...piece } : null,
            holdPiece: holdPieceRef.current,
            pendingGarbage,
            stats: { ...statsRef.current },
            lastCallout: lastCalloutTextRef.current,
          });
        } else {
          dirtyRef.current = true;
        }
      }
    },
    [getPendingGarbageCount]
  );

  const showCallout = useCallback((callout: Omit<ActionCallout, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    lastCalloutTextRef.current = callout.label;
    setRenderState((prev) => ({
      ...prev,
      callout: { id, ...callout },
    }));
    if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
    calloutTimerRef.current = window.setTimeout(() => {
      setRenderState((prev) => (prev.callout?.id === id ? { ...prev, callout: null } : prev));
      lastCalloutTextRef.current = null;
    }, 980);
  }, []);

  const triggerShake = useCallback((level: 'soft' | 'hard') => {
    setRenderState((prev) => ({ ...prev, shakeLevel: level }));
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      setRenderState((prev) => ({ ...prev, shakeLevel: 'none' }));
    }, level === 'hard' ? 220 : 140);
  }, []);

  const refillQueue = useCallback(() => {
    while (queueRef.current.length < 14) {
      queueRef.current.push(...generateBag(rngRef.current));
    }
  }, []);

  const triggerTopOut = useCallback(() => {
    if (gameOverRef.current) return;
    playingRef.current = false;
    gameOverRef.current = true;
    activePieceRef.current = null;
    updateDerivedStats();
    soundEngine.defeat();
    commitRender(true);
    callbacksRef.current.onTopOut?.({ ...statsRef.current });
  }, [commitRender, updateDerivedStats]);

  const spawnNextPiece = useCallback(
    (forcedType?: TetrominoType): boolean => {
      refillQueue();
      const type = forcedType ?? queueRef.current.shift()!;
      refillQueue();
      const next = getSpawnPiece(type);
      lastActionRotateRef.current = false;
      lastKickIndexRef.current = 0;
      lockTimerRef.current = null;
      lockResetsRef.current = 0;
      lastGravityAtRef.current = performance.now();

      if (!isValidPosition(boardRef.current, next)) {
        // Attempt 1-row nudge upward before declaring top out
        const nudged = { ...next, y: next.y - 1 };
        if (isValidPosition(boardRef.current, nudged)) {
          activePieceRef.current = nudged;
          return true;
        }
        activePieceRef.current = next;
        triggerTopOut();
        return false;
      }

      activePieceRef.current = next;
      return true;
    },
    [refillQueue, triggerTopOut]
  );

  const isGrounded = useCallback((): boolean => {
    const piece = activePieceRef.current;
    if (!piece) return false;
    return !isValidPosition(boardRef.current, { ...piece, y: piece.y + 1 });
  }, []);

  const resetLockDelayIfGrounded = useCallback(() => {
    if (isGrounded() && lockTimerRef.current !== null && lockResetsRef.current < MAX_LOCK_RESETS) {
      lockTimerRef.current = performance.now();
      lockResetsRef.current += 1;
    }
  }, [isGrounded]);

  const applyPendingGarbage = useCallback((): boolean => {
    if (garbageQueueRef.current.length === 0) return false;
    let remainingBudget = MAX_GARBAGE_PER_DROP;
    let toppedOut = false;

    while (garbageQueueRef.current.length > 0 && remainingBudget > 0) {
      const head = garbageQueueRef.current[0];
      const take = Math.min(head.lines, remainingBudget);
      const res = addGarbageLines(boardRef.current, take, head.holeCol);
      boardRef.current = res.board;
      if (res.toppedOut) toppedOut = true;
      remainingBudget -= take;
      if (take >= head.lines) {
        garbageQueueRef.current.shift();
      } else {
        garbageQueueRef.current[0] = { ...head, lines: head.lines - take };
      }
    }

    soundEngine.garbageIn();
    triggerShake('soft');
    return toppedOut;
  }, [triggerShake]);

  const lockActivePiece = useCallback(() => {
    const piece = activePieceRef.current;
    if (!piece || !playingRef.current) return;

    const tSpin = detectTSpin(
      boardRef.current,
      piece,
      lastActionRotateRef.current,
      lastKickIndexRef.current
    );

    const clearResult = lockPieceAndClear(boardRef.current, piece);
    boardRef.current = clearResult.board;
    statsRef.current.piecesPlaced += 1;
    holdUsedRef.current = false;

    if (clearResult.clearedCount > 0) {
      comboRef.current += 1;
      statsRef.current.lines += clearResult.clearedCount;
      statsRef.current.maxCombo = Math.max(statsRef.current.maxCombo, comboRef.current - 1);
      if (clearResult.clearedCount === 4) statsRef.current.tetrises += 1;
      if (tSpin !== 'NONE') statsRef.current.tSpins += 1;

      if (modeRef.current === 'solo') {
        statsRef.current.level = Math.min(15, Math.floor(statsRef.current.lines / 10) + 1);
      }

      const calc = calculateAttackAndScore(
        clearResult.clearedCount,
        tSpin,
        clearResult.isPerfectClear,
        comboRef.current,
        b2bRef.current,
        statsRef.current.level
      );

      statsRef.current.score += calc.scoreDelta;
      b2bRef.current = calc.qualifiesForB2B;

      flashRowsRef.current = clearResult.clearedRows;
      flashTimestampRef.current = performance.now();

      if (tSpin !== 'NONE') {
        soundEngine.tSpin();
      } else {
        soundEngine.clear(clearResult.clearedCount, comboRef.current - 1);
      }

      if (clearResult.clearedCount >= 4 || tSpin === 'FULL' || clearResult.isPerfectClear) {
        triggerShake('hard');
      } else if (clearResult.clearedCount >= 2) {
        triggerShake('soft');
      }

      if (calc.label) {
        showCallout({ label: calc.label, sublabel: calc.sublabel, accent: calc.accent });
      } else if (calc.sublabel) {
        showCallout({ label: calc.sublabel, accent: 'emerald' });
      }

      // Handle garbage cancellation and attack dispatch
      let outgoing = calc.attackLines;
      if (outgoing > 0 && modeRef.current === 'online') {
        while (outgoing > 0 && garbageQueueRef.current.length > 0) {
          const head = garbageQueueRef.current[0];
          const canceled = Math.min(head.lines, outgoing);
          outgoing -= canceled;
          if (canceled >= head.lines) {
            garbageQueueRef.current.shift();
          } else {
            garbageQueueRef.current[0] = { ...head, lines: head.lines - canceled };
          }
        }
        if (outgoing > 0) {
          statsRef.current.linesSent += outgoing;
          callbacksRef.current.onAttack?.(outgoing, calc.label);
        }
      }
    } else {
      comboRef.current = 0;
      if (tSpin !== 'NONE') {
        const calc = calculateAttackAndScore(0, tSpin, false, 0, b2bRef.current, statsRef.current.level);
        statsRef.current.score += calc.scoreDelta;
        if (calc.label) showCallout({ label: calc.label, accent: 'violet' });
        soundEngine.tSpin();
      } else {
        soundEngine.lock();
      }

      if (modeRef.current === 'online' && garbageQueueRef.current.length > 0) {
        const garbageToppedOut = applyPendingGarbage();
        if (garbageToppedOut) {
          updateDerivedStats();
          triggerTopOut();
          return;
        }
      }
    }

    updateDerivedStats();
    const spawned = spawnNextPiece();
    if (spawned) {
      commitRender(true);
    }
  }, [
    applyPendingGarbage,
    commitRender,
    showCallout,
    spawnNextPiece,
    triggerShake,
    triggerTopOut,
    updateDerivedStats,
  ]);

  const moveHorizontal = useCallback(
    (dx: -1 | 1): boolean => {
      if (!playingRef.current || pausedRef.current || !activePieceRef.current) return false;
      const candidate: ActivePiece = {
        ...activePieceRef.current,
        x: activePieceRef.current.x + dx,
      };
      if (isValidPosition(boardRef.current, candidate)) {
        activePieceRef.current = candidate;
        lastActionRotateRef.current = false;
        soundEngine.move();
        resetLockDelayIfGrounded();
        commitRender(false);
        return true;
      }
      return false;
    },
    [commitRender, resetLockDelayIfGrounded]
  );

  const rotatePiece = useCallback(
    (direction: 1 | -1 | 2): boolean => {
      if (!playingRef.current || pausedRef.current || !activePieceRef.current) return false;
      const res = tryRotate(boardRef.current, activePieceRef.current, direction);
      if (res) {
        activePieceRef.current = res.piece;
        lastActionRotateRef.current = true;
        lastKickIndexRef.current = res.kickIndex;
        soundEngine.rotate();
        resetLockDelayIfGrounded();
        commitRender(false);
        return true;
      }
      return false;
    },
    [commitRender, resetLockDelayIfGrounded]
  );

  const softDropStep = useCallback((): boolean => {
    if (!playingRef.current || pausedRef.current || !activePieceRef.current) return false;
    const candidate: ActivePiece = {
      ...activePieceRef.current,
      y: activePieceRef.current.y + 1,
    };
    if (isValidPosition(boardRef.current, candidate)) {
      activePieceRef.current = candidate;
      statsRef.current.score += 1;
      lastActionRotateRef.current = false;
      lastGravityAtRef.current = performance.now();
      lockTimerRef.current = null;
      soundEngine.softDrop();
      commitRender(false);
      return true;
    }
    if (lockTimerRef.current === null) {
      lockTimerRef.current = performance.now();
    }
    return false;
  }, [commitRender]);

  const hardDrop = useCallback(() => {
    if (!playingRef.current || pausedRef.current || !activePieceRef.current) return;
    const gy = getGhostY(boardRef.current, activePieceRef.current);
    const dropDistance = gy - activePieceRef.current.y;
    if (dropDistance > 0) {
      statsRef.current.score += dropDistance * 2;
      lastActionRotateRef.current = false;
    }
    activePieceRef.current = { ...activePieceRef.current, y: gy };
    soundEngine.hardDrop();
    triggerShake('soft');
    lockActivePiece();
  }, [lockActivePiece, triggerShake]);

  const holdCurrentPiece = useCallback(() => {
    if (!playingRef.current || pausedRef.current || !activePieceRef.current || holdUsedRef.current) return;
    const currentType = activePieceRef.current.type;
    const previousHold = holdPieceRef.current;
    holdPieceRef.current = currentType;
    holdUsedRef.current = true;
    soundEngine.hold();
    if (previousHold) {
      spawnNextPiece(previousHold);
    } else {
      spawnNextPiece();
    }
    commitRender(true);
  }, [commitRender, spawnNextPiece]);

  const startGame = useCallback(
    (seed: number = Date.now()) => {
      if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);

      boardRef.current = createEmptyBoard();
      rngRef.current = createSeededRng(seed);
      queueRef.current = [];
      refillQueue();
      holdPieceRef.current = null;
      holdUsedRef.current = false;
      statsRef.current = createEmptyStats();
      comboRef.current = 0;
      b2bRef.current = false;
      garbageQueueRef.current = [];
      flashRowsRef.current = [];
      flashTimestampRef.current = 0;
      lastCalloutTextRef.current = null;
      playingRef.current = true;
      pausedRef.current = false;
      gameOverRef.current = false;
      startedAtRef.current = performance.now();
      lastGravityAtRef.current = performance.now();
      lockTimerRef.current = null;
      lockResetsRef.current = 0;

      spawnNextPiece();
      setRenderState((prev) => ({
        ...prev,
        callout: null,
        shakeLevel: 'none',
      }));
      commitRender(true);
    },
    [commitRender, refillQueue, spawnNextPiece]
  );

  const stopGame = useCallback(() => {
    playingRef.current = false;
    pausedRef.current = false;
    activePieceRef.current = null;
    commitRender(true);
  }, [commitRender]);

  const togglePause = useCallback(() => {
    if (modeRef.current !== 'solo' || !playingRef.current) return;
    pausedRef.current = !pausedRef.current;
    lastGravityAtRef.current = performance.now();
    lockTimerRef.current = null;
    commitRender(false);
  }, [commitRender]);

  const enqueueGarbage = useCallback(
    (attack: GarbageAttackPayload) => {
      if (!playingRef.current) return;
      garbageQueueRef.current.push(attack);
      commitRender(true);
    },
    [commitRender]
  );

  // Main 60fps gravity, lock-delay, and throttled network sync loop
  useEffect(() => {
    let rafId = 0;
    const tick = (now: number) => {
      if (playingRef.current && !pausedRef.current && activePieceRef.current) {
        const gravityMs = getGravityMs(statsRef.current.level);

        if (isGrounded()) {
          if (lockTimerRef.current === null) {
            lockTimerRef.current = now;
          } else if (now - lockTimerRef.current >= LOCK_DELAY_MS) {
            lockActivePiece();
          }
        } else {
          lockTimerRef.current = null;
          if (now - lastGravityAtRef.current >= gravityMs) {
            const candidate = {
              ...activePieceRef.current,
              y: activePieceRef.current.y + 1,
            };
            if (isValidPosition(boardRef.current, candidate)) {
              activePieceRef.current = candidate;
              lastActionRotateRef.current = false;
              lastGravityAtRef.current = now;
              commitRender(false);
            }
          }
        }

        if (dirtyRef.current && modeRef.current === 'online' && now - lastSyncAtRef.current >= STATE_SYNC_INTERVAL_MS) {
          commitRender(true);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [commitRender, isGrounded, lockActivePiece]);

  // Responsive keyboard input with DAS/ARR handling
  useEffect(() => {
    const heldDirs = new Set<'left' | 'right' | 'down'>();
    let activeDir: 'left' | 'right' | null = null;
    let dasTimeout: number | null = null;
    let arrInterval: number | null = null;
    let softDropInterval: number | null = null;

    const clearHorizontalRepeat = () => {
      if (dasTimeout !== null) {
        window.clearTimeout(dasTimeout);
        dasTimeout = null;
      }
      if (arrInterval !== null) {
        window.clearInterval(arrInterval);
        arrInterval = null;
      }
    };

    const startHorizontalRepeat = (dir: 'left' | 'right') => {
      clearHorizontalRepeat();
      activeDir = dir;
      const dx = dir === 'left' ? -1 : 1;
      moveHorizontal(dx);

      dasTimeout = window.setTimeout(() => {
        if (activeDir !== dir) return;
        const arr = Math.max(10, settingsRef.current.arr);
        arrInterval = window.setInterval(() => {
          if (activeDir !== dir || !playingRef.current || pausedRef.current) return;
          moveHorizontal(dx);
        }, arr);
      }, Math.max(60, settingsRef.current.das));
    };

    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;
      if (!playingRef.current) return;

      const code = e.code;
      const gameKeys = [
        'ArrowLeft',
        'ArrowRight',
        'ArrowDown',
        'ArrowUp',
        'Space',
        'KeyZ',
        'KeyX',
        'KeyC',
        'KeyA',
        'ShiftLeft',
        'ShiftRight',
        'KeyP',
      ];
      if (gameKeys.includes(code)) {
        e.preventDefault();
      }

      if (e.repeat) return;

      switch (code) {
        case 'ArrowLeft':
          heldDirs.add('left');
          startHorizontalRepeat('left');
          break;
        case 'ArrowRight':
          heldDirs.add('right');
          startHorizontalRepeat('right');
          break;
        case 'ArrowDown':
          heldDirs.add('down');
          softDropStep();
          if (softDropInterval !== null) window.clearInterval(softDropInterval);
          softDropInterval = window.setInterval(() => {
            if (!playingRef.current || pausedRef.current) return;
            softDropStep();
          }, Math.max(18, settingsRef.current.sdf));
          break;
        case 'ArrowUp':
        case 'KeyX':
          rotatePiece(1);
          break;
        case 'KeyZ':
          rotatePiece(-1);
          break;
        case 'KeyA':
          rotatePiece(2);
          break;
        case 'Space':
          hardDrop();
          break;
        case 'KeyC':
        case 'ShiftLeft':
        case 'ShiftRight':
          holdCurrentPiece();
          break;
        case 'KeyP':
        case 'Escape':
          togglePause();
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft') {
        heldDirs.delete('left');
        if (activeDir === 'left') {
          clearHorizontalRepeat();
          activeDir = null;
          if (heldDirs.has('right')) startHorizontalRepeat('right');
        }
      } else if (code === 'ArrowRight') {
        heldDirs.delete('right');
        if (activeDir === 'right') {
          clearHorizontalRepeat();
          activeDir = null;
          if (heldDirs.has('left')) startHorizontalRepeat('left');
        }
      } else if (code === 'ArrowDown') {
        heldDirs.delete('down');
        if (softDropInterval !== null) {
          window.clearInterval(softDropInterval);
          softDropInterval = null;
        }
      }
    };

    const onBlur = () => {
      heldDirs.clear();
      activeDir = null;
      clearHorizontalRepeat();
      if (softDropInterval !== null) {
        window.clearInterval(softDropInterval);
        softDropInterval = null;
      }
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      clearHorizontalRepeat();
      if (softDropInterval !== null) window.clearInterval(softDropInterval);
    };
  }, [hardDrop, holdCurrentPiece, moveHorizontal, rotatePiece, softDropStep, togglePause]);

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current) window.clearTimeout(calloutTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  return {
    state: renderState,
    startGame,
    stopGame,
    togglePause,
    enqueueGarbage,
    actions: {
      moveLeft: () => moveHorizontal(-1),
      moveRight: () => moveHorizontal(1),
      rotateCW: () => rotatePiece(1),
      rotateCCW: () => rotatePiece(-1),
      softDrop: () => softDropStep(),
      hardDrop,
      hold: holdCurrentPiece,
    },
  };
}

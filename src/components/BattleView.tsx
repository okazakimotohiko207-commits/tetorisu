import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronsDown,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  LogOut,
  Repeat2,
} from 'lucide-react';
import { deserializeVisibleBoard } from '../shared/tetris';
import type { PlayerSnapshot, RoomState } from '../shared/types';
import type { TetrisRenderState } from '../lib/useTetrisGame';
import { BoardCanvas } from './BoardCanvas';
import { PiecePreview } from './PiecePreview';

interface BattleViewProps {
  mode: 'online' | 'solo';
  gameState: TetrisRenderState;
  playerName: string;
  soloHighScore: number;
  room?: RoomState | null;
  clientId?: string;
  onRematch?: () => void;
  onRestartSolo?: () => void;
  onTogglePause?: () => void;
  onLeave: () => void;
  actions: {
    moveLeft: () => void;
    moveRight: () => void;
    rotateCW: () => void;
    rotateCCW: () => void;
    softDrop: () => void;
    hardDrop: () => void;
    hold: () => void;
  };
}

const CALLOUT_COLOR: Record<string, string> = {
  amber: 'text-amber-300',
  teal: 'text-cyan-300',
  violet: 'text-violet-300',
  rose: 'text-rose-300',
  emerald: 'text-emerald-300',
};

function useBoardSize(mode: 'online' | 'solo') {
  const [size, setSize] = useState({ mainW: 280, mainH: 560, oppW: 190, oppH: 380 });

  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 768) {
        const availableH = Math.max(300, vh - 290);
        const maxW = Math.min(vw - 130, 240);
        const w = Math.max(170, Math.min(maxW, Math.floor(availableH / 2)));
        setSize({
          mainW: w,
          mainH: w * 2,
          oppW: 86,
          oppH: 172,
        });
      } else {
        const availableH = Math.max(440, vh - 170);
        const w = Math.max(240, Math.min(mode === 'solo' ? 300 : 280, Math.floor(availableH / 2)));
        const ow = Math.max(160, Math.min(200, Math.floor(w * 0.68)));
        setSize({
          mainW: w,
          mainH: w * 2,
          oppW: ow,
          oppH: ow * 2,
        });
      }
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [mode]);

  return size;
}

export function BattleView({
  mode,
  gameState,
  playerName,
  soloHighScore,
  room,
  clientId,
  onRematch,
  onRestartSolo,
  onTogglePause,
  onLeave,
  actions,
}: BattleViewProps) {
  const { mainW, mainH, oppW, oppH } = useBoardSize(mode);

  const me: PlayerSnapshot | undefined = useMemo(
    () => room?.players.find((p) => p.id === clientId),
    [room, clientId]
  );
  const opponent: PlayerSnapshot | undefined = useMemo(
    () => room?.players.find((p) => p.id !== clientId),
    [room, clientId]
  );

  const opponentBoard = useMemo(
    () => (opponent ? deserializeVisibleBoard(opponent.board) : null),
    [opponent]
  );

  const isFinished = mode === 'online' ? room?.phase === 'FINISHED' : gameState.isGameOver;
  const isVictory = mode === 'online' && room?.phase === 'FINISHED' && room.winnerId === clientId;
  const isDraw = mode === 'online' && room?.phase === 'FINISHED' && room.winnerId === null;
  const isCountdown = mode === 'online' && room?.phase === 'COUNTDOWN';

  const garbageRatio = Math.min(1, gameState.pendingGarbage / 20);
  const shakeClass =
    gameState.shakeLevel === 'hard'
      ? 'animate-shake-hard'
      : gameState.shakeLevel === 'soft'
      ? 'animate-shake-soft'
      : '';

  return (
    <div className="mx-auto flex w-full max-w-[1160px] flex-col items-center gap-4 px-3 py-4 md:px-6 md:py-6">
      {/* Compact Arena Bar */}
      <div className="flex w-full max-w-[920px] items-center justify-between gap-4 border-b border-white/8 pb-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <span className="truncate font-semibold text-white">
            {mode === 'online' ? room?.name ?? 'オンライン対戦' : 'ソロ練習'}
          </span>
          {mode === 'online' && room && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono-num text-slate-400">
                {me?.wins ?? 0} - {opponent?.wins ?? 0}
              </span>
            </>
          )}
          {mode === 'solo' && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono-num text-slate-400">
                ベスト {soloHighScore.toLocaleString()}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mode === 'solo' && !isFinished && (
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#181B22] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 whitespace-nowrap cursor-pointer"
            >
              {gameState.isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {gameState.isPaused ? '再開' : '一時停止'}
            </button>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-400 transition-colors hover:text-white whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            {mode === 'online' ? '退室' : 'ロビーへ'}
          </button>
        </div>
      </div>

      {/* Main Play Area */}
      <div className="flex w-full flex-wrap items-start justify-center gap-5 md:flex-nowrap md:gap-8">
        {/* Player Cluster */}
        <div className={`flex items-start gap-2.5 md:gap-3.5 ${shakeClass}`}>
          {/* Left Column: Hold & Stats */}
          <div className="flex w-[76px] flex-col gap-3 md:w-[104px]">
            <div className="rounded-lg border border-white/8 bg-[#181B22] p-2 md:p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
                <span>ホールド</span>
                <span className="hidden text-[10px] text-slate-500 md:inline">C</span>
              </div>
              <div className="flex justify-center">
                <PiecePreview type={gameState.holdPiece} size={13} dimmed={gameState.holdUsed} />
              </div>
            </div>

            <div className="flex flex-col gap-2.5 rounded-lg border border-white/8 bg-[#181B22] p-2.5 md:p-3">
              <div>
                <div className="text-[10px] text-slate-500 md:text-[11px]">スコア</div>
                <div className="font-mono-num text-sm font-semibold text-white md:text-base">
                  {gameState.stats.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 md:text-[11px]">ライン</div>
                <div className="font-mono-num text-sm font-semibold text-white">
                  {gameState.stats.lines}
                </div>
              </div>
              {mode === 'online' ? (
                <div>
                  <div className="text-[10px] text-slate-500 md:text-[11px]">送信</div>
                  <div className="font-mono-num text-sm font-semibold text-amber-400">
                    {gameState.stats.linesSent}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-[10px] text-slate-500 md:text-[11px]">レベル</div>
                  <div className="font-mono-num text-sm font-semibold text-amber-400">
                    {gameState.stats.level}
                  </div>
                </div>
              )}
              <div className="hidden border-t border-white/6 pt-2 md:block">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">PPS</span>
                  <span className="font-mono-num text-slate-200">{gameState.stats.pps.toFixed(2)}</span>
                </div>
                {mode === 'online' && (
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">APM</span>
                    <span className="font-mono-num text-slate-200">{gameState.stats.apm.toFixed(1)}</span>
                  </div>
                )}
              </div>
              {gameState.b2b && (
                <div className="text-[11px] font-semibold text-amber-300">B2B 継続中</div>
              )}
            </div>
          </div>

          {/* Garbage Meter + Player Well */}
          <div className="relative flex items-stretch gap-1.5">
            {mode === 'online' && (
              <div
                className="relative flex w-2 flex-col justify-end overflow-hidden rounded-full bg-[#0C0E12] border border-white/8"
                aria-label={`お邪魔予告 ${gameState.pendingGarbage}ライン`}
              >
                <div
                  className={`w-full transition-all duration-150 ${
                    gameState.pendingGarbage >= 8 ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                  style={{ height: `${garbageRatio * 100}%` }}
                />
              </div>
            )}

            <div className="relative rounded-lg border border-white/12 bg-[#0C0E12] p-1 shadow-xl">
              <BoardCanvas
                board={gameState.board}
                activePiece={gameState.activePiece}
                ghostY={gameState.ghostY}
                flashRows={gameState.flashRows}
                flashTimestamp={gameState.flashTimestamp}
                width={mainW}
                height={mainH}
                dimmed={gameState.isPaused || isFinished || isCountdown}
              />

              {/* Incoming garbage numeric cue */}
              {mode === 'online' && gameState.pendingGarbage > 0 && (
                <div className="font-mono-num pointer-events-none absolute bottom-2 left-2 rounded bg-rose-600/90 px-1.5 py-0.5 text-xs font-bold text-white shadow">
                  +{gameState.pendingGarbage}
                </div>
              )}

              {/* Floating Action Callout */}
              {gameState.callout && (
                <div
                  key={gameState.callout.id}
                  className="animate-callout pointer-events-none absolute inset-x-0 top-[28%] flex flex-col items-center text-center"
                >
                  <span
                    className={`font-display text-xl font-bold tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] md:text-2xl ${
                      CALLOUT_COLOR[gameState.callout.accent ?? 'amber']
                    }`}
                  >
                    {gameState.callout.label}
                  </span>
                  {gameState.callout.sublabel && (
                    <span className="font-mono-num text-xs font-semibold text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                      {gameState.callout.sublabel}
                    </span>
                  )}
                </div>
              )}

              {/* Countdown Overlay */}
              {isCountdown && room && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-md bg-black/45">
                  <span className="font-display text-7xl font-bold text-amber-400 drop-shadow-[0_4px_20px_rgba(0,0,0,0.75)]">
                    {room.countdown}
                  </span>
                  <span className="mt-2 text-xs font-medium text-slate-200">開始までお待ちください</span>
                </div>
              )}

              {/* Solo Pause Overlay */}
              {gameState.isPaused && mode === 'solo' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 rounded-md bg-black/65">
                  <p className="font-display text-2xl font-bold text-white">一時停止中</p>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    className="min-h-[42px] rounded-lg bg-amber-500 px-6 text-sm font-semibold text-[#111318] hover:bg-amber-400 cursor-pointer"
                  >
                    再開する
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Next Queue */}
          <div className="flex w-[72px] flex-col gap-2 rounded-lg border border-white/8 bg-[#181B22] p-2 md:w-[96px] md:p-2.5">
            <div className="text-[11px] font-medium text-slate-400">ネクスト</div>
            <div className="flex flex-col items-center gap-2">
              {gameState.nextQueue.slice(0, 5).map((type, idx) => (
                <div key={`${idx}-${type}`} className={idx === 0 ? 'scale-100' : 'opacity-85'}>
                  <PiecePreview type={type} size={idx === 0 ? 14 : 11.5} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Opponent Live Board (Online Only) */}
        {mode === 'online' && opponent && opponentBoard && (
          <div className="flex flex-col items-center gap-2.5 rounded-xl border border-white/10 bg-[#181B22] p-3 md:p-4">
            <div className="flex w-full items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400">対戦相手</div>
                <div className="truncate text-sm font-semibold text-white">{opponent.name}</div>
              </div>
              {!opponent.connected && (
                <span className="text-[10px] font-medium text-rose-400 whitespace-nowrap">再接続待ち</span>
              )}
            </div>

            <div className="relative rounded-md border border-white/10 bg-[#0C0E12] p-0.5">
              <BoardCanvas
                board={opponentBoard}
                activePiece={opponent.activePiece}
                width={oppW}
                height={oppH}
                visibleOnly
                dimmed={!opponent.alive || isCountdown}
              />
              {opponent.pendingGarbage > 0 && (
                <div className="font-mono-num pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-amber-600/90 px-1 py-0.5 text-[10px] font-bold text-white">
                  +{opponent.pendingGarbage}
                </div>
              )}
              {opponent.lastCallout && (
                <div className="pointer-events-none absolute inset-x-0 top-[26%] text-center text-xs font-bold text-amber-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                  {opponent.lastCallout}
                </div>
              )}
            </div>

            <div className="grid w-full grid-cols-3 gap-2 border-t border-white/8 pt-2.5 text-center text-[11px]">
              <div>
                <div className="text-[10px] text-slate-500">ライン</div>
                <div className="font-mono-num font-semibold text-slate-200">{opponent.stats.lines}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">送信</div>
                <div className="font-mono-num font-semibold text-amber-400">{opponent.stats.linesSent}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">勝数</div>
                <div className="font-mono-num font-semibold text-slate-200">{opponent.wins}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Touch Controls */}
      {!isFinished && !isCountdown && !gameState.isPaused && (
        <div className="grid w-full max-w-[360px] grid-cols-5 gap-2 pt-1 md:hidden">
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.hold(); }}
            className="flex min-h-[48px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-xs font-semibold text-slate-200 active:bg-white/15"
          >
            HOLD
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.rotateCCW(); }}
            aria-label="左回転"
            className="flex min-h-[48px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-200 active:bg-white/15"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.hardDrop(); }}
            aria-label="ハードドロップ"
            className="flex min-h-[48px] items-center justify-center rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 active:bg-amber-500/35"
          >
            <ChevronsDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.rotateCW(); }}
            aria-label="右回転"
            className="flex min-h-[48px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-200 active:bg-white/15"
          >
            <RotateCw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.softDrop(); }}
            aria-label="ソフトドロップ"
            className="flex min-h-[48px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-200 active:bg-white/15"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.moveLeft(); }}
            aria-label="左移動"
            className="col-span-2 flex min-h-[50px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-100 active:bg-white/15"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
          <div />
          <button
            type="button"
            onPointerDown={(e) => { e.preventDefault(); actions.moveRight(); }}
            aria-label="右移動"
            className="col-span-2 flex min-h-[50px] items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-100 active:bg-white/15"
          >
            <ArrowRight className="h-6 w-6" />
          </button>
        </div>
      )}

      {/* Compact Desktop Controls Legend */}
      <div className="hidden items-center gap-4 text-[11px] text-slate-500 md:flex">
        <span>← → 移動</span>
        <span aria-hidden="true">·</span>
        <span>↑ / X 右回転</span>
        <span aria-hidden="true">·</span>
        <span>Z 左回転</span>
        <span aria-hidden="true">·</span>
        <span>C / Shift ホールド</span>
        <span aria-hidden="true">·</span>
        <span>Space ハードドロップ</span>
      </div>

      {/* Match / Solo Result Modal */}
      {isFinished && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#181B22] p-6 shadow-2xl">
            <div className="text-center space-y-1.5">
              <p className="text-xs font-medium text-slate-400">
                {mode === 'online'
                  ? room?.finishReason === 'DISCONNECT'
                    ? '相手が切断したため終了'
                    : '対戦終了'
                  : 'ゲームオーバー'}
              </p>
              <h2
                className={`font-display text-3xl font-bold ${
                  mode === 'online'
                    ? isVictory
                      ? 'text-amber-400'
                      : isDraw
                      ? 'text-slate-200'
                      : 'text-rose-400'
                    : 'text-white'
                }`}
              >
                {mode === 'online'
                  ? isVictory
                    ? '勝利！'
                    : isDraw
                    ? '引き分け'
                    : '敗北'
                  : `${gameState.stats.score.toLocaleString()} 点`}
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 rounded-lg bg-[#0C0E12] p-4 text-center">
              <div>
                <div className="text-[11px] text-slate-500">ライン</div>
                <div className="font-mono-num text-lg font-semibold text-white">
                  {gameState.stats.lines}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">
                  {mode === 'online' ? '送信ライン' : 'テトリス'}
                </div>
                <div className="font-mono-num text-lg font-semibold text-amber-400">
                  {mode === 'online' ? gameState.stats.linesSent : gameState.stats.tetrises}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">最大コンボ</div>
                <div className="font-mono-num text-lg font-semibold text-white">
                  {gameState.stats.maxCombo}
                </div>
              </div>
            </div>

            {mode === 'online' && opponent && (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-white/8 px-4 py-2.5 text-xs">
                <span className="truncate text-slate-300">
                  {playerName} ({me?.wins ?? 0}) vs {opponent.name} ({opponent.wins})
                </span>
                <span className="font-mono-num text-slate-400">
                  PPS {gameState.stats.pps.toFixed(2)}
                </span>
              </div>
            )}

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={onLeave}
                className="min-h-[44px] flex-1 rounded-lg border border-white/12 bg-white/5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/10 cursor-pointer"
              >
                ロビーへ戻る
              </button>

              {mode === 'online' ? (
                <button
                  type="button"
                  disabled={!opponent || Boolean(me?.rematchReady)}
                  onClick={onRematch}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 text-sm font-semibold text-[#111318] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                >
                  <Repeat2 className="h-4 w-4" />
                  {me?.rematchReady ? '相手の応答待ち…' : 'もう一戦'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRestartSolo}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 text-sm font-semibold text-[#111318] transition-colors hover:bg-amber-400 cursor-pointer"
                >
                  <Repeat2 className="h-4 w-4" />
                  もう一度プレイ
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

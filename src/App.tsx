import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ActivePiece, GameSettings, GarbageAttackPayload, MatchStats, TetrominoType } from './shared/types';
import { soundEngine } from './lib/audio';
import { useMultiplayer } from './lib/useMultiplayer';
import { useTetrisGame } from './lib/useTetrisGame';
import { LobbyView } from './components/LobbyView';
import { WaitingRoom } from './components/WaitingRoom';
import { BattleView } from './components/BattleView';
import { ControlsModal } from './components/ControlsModal';

const SETTINGS_KEY = 'block_duel_settings';
const SOLO_HIGH_SCORE_KEY = 'block_duel_solo_high_score';

const DEFAULT_SETTINGS: GameSettings = {
  das: 135,
  arr: 30,
  sdf: 32,
  showGhost: true,
  soundEnabled: true,
  volume: 0.55,
};

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      das: typeof parsed.das === 'number' ? parsed.das : DEFAULT_SETTINGS.das,
      arr: typeof parsed.arr === 'number' ? parsed.arr : DEFAULT_SETTINGS.arr,
      sdf: typeof parsed.sdf === 'number' ? parsed.sdf : DEFAULT_SETTINGS.sdf,
      showGhost: typeof parsed.showGhost === 'boolean' ? parsed.showGhost : true,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      volume: typeof parsed.volume === 'number' ? parsed.volume : DEFAULT_SETTINGS.volume,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadHighScore(): number {
  try {
    const v = Number(localStorage.getItem(SOLO_HIGH_SCORE_KEY) || 0);
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [soloActive, setSoloActive] = useState<boolean>(false);
  const [soloHighScore, setSoloHighScore] = useState<number>(() => loadHighScore());
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);

  const activeMatchIdRef = useRef<string | null>(null);
  const joinedUrlRoomRef = useRef<boolean>(false);
  const gameStartRef = useRef<(seed: number) => void>(() => {});
  const gameStopRef = useRef<() => void>(() => {});
  const enqueueGarbageRef = useRef<(attack: GarbageAttackPayload) => void>(() => {});
  const sendPlayerStateRef = useRef<
    ((payload: {
      matchId: string;
      board: string;
      activePiece: ActivePiece | null;
      holdPiece: TetrominoType | null;
      pendingGarbage: number;
      stats: MatchStats;
      lastCallout?: string | null;
    }) => void) | null
  >(null);
  const sendAttackRef = useRef<((matchId: string, lines: number, label?: string | null) => void) | null>(null);
  const sendTopOutRef = useRef<((matchId: string, stats: MatchStats) => void) | null>(null);

  const updateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    soundEngine.setConfig(next.soundEnabled, next.volume);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const mp = useMultiplayer({
    onCountdown: (_matchId, countdown) => {
      setSoloActive(false);
      soundEngine.countdown(countdown === 0);
    },
    onGameStart: (matchId, seed) => {
      activeMatchIdRef.current = matchId;
      setSoloActive(false);
      soundEngine.countdown(true);
      gameStartRef.current(seed);
    },
    onIncomingGarbage: (matchId, attack) => {
      if (activeMatchIdRef.current !== matchId) return;
      enqueueGarbageRef.current(attack);
    },
  });

  useEffect(() => {
    sendPlayerStateRef.current = mp.sendPlayerState;
    sendAttackRef.current = mp.sendAttack;
    sendTopOutRef.current = mp.sendTopOut;
  }, [mp.sendAttack, mp.sendPlayerState, mp.sendTopOut]);

  const isOnlineMode = Boolean(mp.room && mp.room.phase !== 'WAITING');

  const game = useTetrisGame({
    mode: isOnlineMode ? 'online' : 'solo',
    settings,
    onStateSync: (payload) => {
      if (activeMatchIdRef.current && sendPlayerStateRef.current) {
        sendPlayerStateRef.current({ matchId: activeMatchIdRef.current, ...payload });
      }
    },
    onAttack: (lines, label) => {
      if (activeMatchIdRef.current && sendAttackRef.current) {
        sendAttackRef.current(activeMatchIdRef.current, lines, label);
      }
    },
    onTopOut: (stats) => {
      if (isOnlineMode && activeMatchIdRef.current && sendTopOutRef.current) {
        sendTopOutRef.current(activeMatchIdRef.current, stats);
      } else if (!isOnlineMode && stats.score > soloHighScore) {
        setSoloHighScore(stats.score);
        try {
          localStorage.setItem(SOLO_HIGH_SCORE_KEY, String(stats.score));
        } catch {
          // ignore
        }
      }
    },
  });

  useEffect(() => {
    gameStartRef.current = game.startGame;
    gameStopRef.current = game.stopGame;
    enqueueGarbageRef.current = game.enqueueGarbage;
  }, [game.enqueueGarbage, game.startGame, game.stopGame]);

  // Stop local engine cleanly when match finishes or player leaves
  useEffect(() => {
    if (mp.room?.phase === 'FINISHED') {
      const won = mp.room.winnerId === mp.clientId;
      if (won) soundEngine.victory();
      gameStopRef.current();
    } else if (!mp.room && !soloActive) {
      activeMatchIdRef.current = null;
      gameStopRef.current();
    }
  }, [mp.clientId, mp.room, soloActive]);

  // Auto-join room from URL query parameter (?room=XXXXX) once connected
  useEffect(() => {
    if (joinedUrlRoomRef.current || mp.status !== 'CONNECTED' || mp.room) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && code.trim().length >= 3) {
      joinedUrlRoomRef.current = true;
      mp.joinRoom(code.trim().toUpperCase());
      // Remove query param cleanly so refresh doesn't re-trigger unwanted joins
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [mp]);

  const handleStartSolo = useCallback(() => {
    if (mp.room) mp.leaveRoom();
    if (mp.queued) mp.leaveMatchmaking();
    activeMatchIdRef.current = null;
    setSoloActive(true);
    game.startGame(Math.floor(Math.random() * 0x7fffffff));
  }, [game, mp]);

  const handleLeaveToLobby = useCallback(() => {
    if (mp.room) {
      mp.leaveRoom();
    }
    if (soloActive) {
      setSoloActive(false);
    }
    activeMatchIdRef.current = null;
    game.stopGame();
  }, [game, mp, soloActive]);

  const handleOpenLobbyTab = useCallback(() => {
    if (soloActive) {
      setSoloActive(false);
      game.stopGame();
    }
  }, [game, soloActive]);

  const activeNav = mp.room || (!soloActive) ? 'lobby' : 'solo';

  return (
    <div className="flex min-h-screen flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="flex items-center justify-between gap-8 border-b border-white/8 bg-[#111318]/85 px-6 py-3.5 backdrop-blur-sm">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={handleOpenLobbyTab}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          ブロックデュエル
        </button>

        {/* Zone 2: Clean Typography Nav Links */}
        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          <button
            type="button"
            onClick={handleOpenLobbyTab}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeNav === 'lobby'
                ? 'text-white underline decoration-amber-500 decoration-2 underline-offset-8'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            対戦ロビー
          </button>
          <button
            type="button"
            onClick={handleStartSolo}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeNav === 'solo'
                ? 'text-white underline decoration-amber-500 decoration-2 underline-offset-8'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            ソロ練習
          </button>
          <button
            type="button"
            onClick={() => setControlsOpen(true)}
            className="text-slate-400 transition-colors hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            操作・設定
          </button>
        </nav>

        {/* Zone 3: Primary Action (Sound Toggle) */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setControlsOpen(true)}
            className="text-xs font-medium text-slate-300 md:hidden whitespace-nowrap shrink-0 cursor-pointer"
          >
            設定
          </button>
          <button
            type="button"
            onClick={() => updateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
            aria-label={settings.soundEnabled ? '効果音をミュート' : '効果音をオン'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#181B22] text-slate-200 transition-colors hover:border-white/25 hover:text-white shrink-0 cursor-pointer"
          >
            {settings.soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 flex-col justify-center">
        {mp.room ? (
          mp.room.phase === 'WAITING' ? (
            <WaitingRoom
              room={mp.room}
              clientId={mp.clientId}
              onSetReady={mp.setReady}
              onStart={mp.startRoom}
              onLeave={handleLeaveToLobby}
              onSendChat={mp.sendChat}
            />
          ) : (
            <BattleView
              mode="online"
              gameState={game.state}
              playerName={mp.playerName}
              soloHighScore={soloHighScore}
              room={mp.room}
              clientId={mp.clientId}
              onRematch={mp.requestRematch}
              onLeave={handleLeaveToLobby}
              actions={game.actions}
            />
          )
        ) : soloActive ? (
          <BattleView
            mode="solo"
            gameState={game.state}
            playerName={mp.playerName}
            soloHighScore={soloHighScore}
            onRestartSolo={handleStartSolo}
            onTogglePause={game.togglePause}
            onLeave={handleLeaveToLobby}
            actions={game.actions}
          />
        ) : (
          <LobbyView
            playerName={mp.playerName}
            onChangePlayerName={mp.setPlayerName}
            status={mp.status}
            onlineCount={mp.onlineCount}
            queueCount={mp.queueCount}
            queued={mp.queued}
            pingMs={mp.pingMs}
            publicRooms={mp.publicRooms}
            errorMessage={mp.errorMessage}
            onClearError={mp.clearError}
            onJoinMatchmaking={mp.joinMatchmaking}
            onLeaveMatchmaking={mp.leaveMatchmaking}
            onCreateRoom={mp.createRoom}
            onJoinRoom={mp.joinRoom}
            onStartSolo={handleStartSolo}
          />
        )}
      </main>

      <ControlsModal
        open={controlsOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        onClose={() => setControlsOpen(false)}
      />
    </div>
  );
}

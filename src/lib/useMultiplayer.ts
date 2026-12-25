import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActivePiece,
  ChatMessage,
  ClientMessage,
  GarbageAttackPayload,
  MatchStats,
  PlayerSnapshot,
  PublicRoomSummary,
  RoomState,
  ServerMessage,
  TetrominoType,
} from '../shared/types';

export type ConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';

const CLIENT_ID_STORAGE_KEY = 'block_duel_client_id';
const PLAYER_NAME_STORAGE_KEY = 'block_duel_player_name';

function getOrCreateClientId(): string {
  try {
    const saved = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (saved && saved.length >= 6) return saved;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `player-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `player-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getInitialPlayerName(): string {
  try {
    const saved = localStorage.getItem(PLAYER_NAME_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 16);
  } catch {
    // ignore
  }
  const suffix = Math.floor(Math.random() * 900 + 100);
  return `プレイヤー${suffix}`;
}

export interface MultiplayerEvents {
  onCountdown?: (matchId: string, countdown: number, seed: number) => void;
  onGameStart?: (matchId: string, seed: number, startedAt: number) => void;
  onIncomingGarbage?: (matchId: string, attack: GarbageAttackPayload) => void;
}

export function useMultiplayer(events?: MultiplayerEvents) {
  const [clientId] = useState<string>(() => getOrCreateClientId());
  const [playerName, setPlayerNameState] = useState<string>(() => getInitialPlayerName());
  const [status, setStatus] = useState<ConnectionStatus>('CONNECTING');
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [queueCount, setQueueCount] = useState<number>(0);
  const [queued, setQueued] = useState<boolean>(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef<number>(0);
  const playerNameRef = useRef<string>(playerName);
  const eventsRef = useRef<MultiplayerEvents | undefined>(events);
  const mountedRef = useRef<boolean>(true);
  const seenChatIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const connect = () => {
      if (!mountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      setStatus(attemptRef.current === 0 ? 'CONNECTING' : 'RECONNECTING');

      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setStatus('CONNECTED');
        setErrorMessage(null);
        ws.send(
          JSON.stringify({
            type: 'hello',
            clientId,
            name: playerNameRef.current,
          } satisfies ClientMessage)
        );
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies ClientMessage));

        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies ClientMessage));
          }
        }, 5000);
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome':
            setOnlineCount(msg.onlineCount);
            setQueueCount(msg.queueCount);
            setPublicRooms(msg.rooms);
            break;

          case 'lobby:update':
            setOnlineCount(msg.onlineCount);
            setQueueCount(msg.queueCount);
            setPublicRooms(msg.rooms);
            break;

          case 'matchmaking:status':
            setQueued(msg.queued);
            setQueueCount(msg.queueCount);
            break;

          case 'room:state':
            seenChatIdsRef.current = new Set(msg.room.chat.map((c) => c.id));
            setRoom(msg.room);
            setQueued(false);
            setErrorMessage(null);
            break;

          case 'room:left':
            seenChatIdsRef.current.clear();
            setRoom(null);
            break;

          case 'room:error':
            setErrorMessage(msg.message);
            break;

          case 'room:countdown':
            setRoom((prev) =>
              prev && prev.matchId === msg.matchId
                ? { ...prev, phase: 'COUNTDOWN', countdown: msg.countdown, seed: msg.seed }
                : prev
            );
            eventsRef.current?.onCountdown?.(msg.matchId, msg.countdown, msg.seed);
            break;

          case 'room:start':
            setRoom((prev) =>
              prev && prev.matchId === msg.matchId
                ? { ...prev, phase: 'PLAYING', countdown: 0, seed: msg.seed, startedAt: msg.startedAt }
                : prev
            );
            eventsRef.current?.onGameStart?.(msg.matchId, msg.seed, msg.startedAt);
            break;

          case 'player:updated':
            setRoom((prev) => {
              if (!prev) return prev;
              const nextPlayers = prev.players.map((p): PlayerSnapshot =>
                p.id === msg.playerId ? { ...p, ...msg.snapshot } : p
              );
              return { ...prev, players: nextPlayers };
            });
            break;

          case 'game:incoming_garbage':
            eventsRef.current?.onIncomingGarbage?.(msg.matchId, msg.attack);
            break;

          case 'room:chat_message': {
            if (seenChatIdsRef.current.has(msg.message.id)) break;
            seenChatIdsRef.current.add(msg.message.id);
            setRoom((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                chat: [...prev.chat.slice(-49), msg.message as ChatMessage],
              };
            });
            break;
          }

          case 'pong':
            setPingMs(Math.max(1, Math.round(Date.now() - msg.ts)));
            break;
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (!mountedRef.current) return;
        setStatus('DISCONNECTED');
        const delay = Math.min(8000, 1000 * Math.pow(1.5, attemptRef.current));
        attemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // Error is followed by onclose
      };
    };

    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (socketRef.current) {
        try {
          socketRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, [clientId]);

  const setPlayerName = useCallback(
    (rawName: string) => {
      const cleaned = rawName.trim().slice(0, 16);
      setPlayerNameState(cleaned);
      try {
        localStorage.setItem(PLAYER_NAME_STORAGE_KEY, cleaned);
      } catch {
        // ignore
      }
      if (cleaned) {
        send({ type: 'profile:update', name: cleaned });
      }
    },
    [send]
  );

  const joinMatchmaking = useCallback(() => {
    setErrorMessage(null);
    send({ type: 'matchmaking:join' });
  }, [send]);

  const leaveMatchmaking = useCallback(() => {
    send({ type: 'matchmaking:leave' });
  }, [send]);

  const createRoom = useCallback(
    (roomName: string, isPrivate: boolean) => {
      setErrorMessage(null);
      send({ type: 'room:create', roomName, isPrivate });
    },
    [send]
  );

  const joinRoom = useCallback(
    (code: string) => {
      setErrorMessage(null);
      send({ type: 'room:join', code: code.trim().toUpperCase() });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    send({ type: 'room:leave' });
    setRoom(null);
  }, [send]);

  const setReady = useCallback(
    (ready: boolean) => {
      send({ type: 'room:ready', ready });
    },
    [send]
  );

  const startRoom = useCallback(() => {
    send({ type: 'room:start' });
  }, [send]);

  const requestRematch = useCallback(() => {
    send({ type: 'room:rematch' });
  }, [send]);

  const sendChat = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (cleaned) send({ type: 'room:chat', text: cleaned });
    },
    [send]
  );

  const sendPlayerState = useCallback(
    (payload: {
      matchId: string;
      board: string;
      activePiece: ActivePiece | null;
      holdPiece: TetrominoType | null;
      pendingGarbage: number;
      stats: MatchStats;
      lastCallout?: string | null;
    }) => {
      send({ type: 'player:state', ...payload });
    },
    [send]
  );

  const sendAttack = useCallback(
    (matchId: string, lines: number, label?: string | null) => {
      const attackId = `${clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      send({ type: 'game:attack', attackId, matchId, lines, label });
    },
    [clientId, send]
  );

  const sendTopOut = useCallback(
    (matchId: string, stats: MatchStats) => {
      send({ type: 'game:topout', matchId, stats });
    },
    [send]
  );

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    clientId,
    playerName,
    setPlayerName,
    status,
    onlineCount,
    queueCount,
    queued,
    publicRooms,
    room,
    errorMessage,
    clearError,
    pingMs,
    joinMatchmaking,
    leaveMatchmaking,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    startRoom,
    requestRematch,
    sendChat,
    sendPlayerState,
    sendAttack,
    sendTopOut,
  };
}

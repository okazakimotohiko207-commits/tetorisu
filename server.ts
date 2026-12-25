import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BOARD_COLS,
  createEmptyBoardString,
  createEmptyStats,
  generateRoomCode,
} from './src/shared/tetris.ts';
import type {
  ChatMessage,
  ClientMessage,
  MatchStats,
  PlayerSnapshot,
  PublicRoomSummary,
  RoomState,
  ServerMessage,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 2;
const DISCONNECT_GRACE_MS = 12000;
const COUNTDOWN_SECONDS = 3;

interface InternalClient {
  id: string;
  name: string;
  socket: WebSocket;
  roomCode: string | null;
  subscribedLobby: boolean;
  isAlive: boolean;
}

interface InternalRoom {
  state: RoomState;
  seenAttackIds: Set<string>;
  lastHoleCol: number;
  countdownTimer: NodeJS.Timeout | null;
  disconnectTimers: Map<string, NodeJS.Timeout>;
  deleteTimer: NodeJS.Timeout | null;
}

const clients = new Map<string, InternalClient>();
const rooms = new Map<string, InternalRoom>();
const matchmakingQueue: string[] = [];

function sanitizeName(raw: unknown, fallback = 'プレイヤー'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return cleaned || fallback;
}

function sanitizeRoomName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24);
  return cleaned || fallback;
}

function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 140);
}

function sanitizeBoard(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length !== 200) {
    return createEmptyBoardString();
  }
  return raw;
}

function sanitizeStats(raw: unknown): MatchStats {
  const base = createEmptyStats();
  if (!raw || typeof raw !== 'object') return base;
  const s = raw as Record<string, unknown>;
  const num = (v: unknown, min = 0, max = 99999999) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : 0;
  return {
    score: Math.floor(num(s.score)),
    lines: Math.floor(num(s.lines, 0, 99999)),
    linesSent: Math.floor(num(s.linesSent, 0, 99999)),
    piecesPlaced: Math.floor(num(s.piecesPlaced, 0, 999999)),
    maxCombo: Math.floor(num(s.maxCombo, 0, 9999)),
    tetrises: Math.floor(num(s.tetrises, 0, 99999)),
    tSpins: Math.floor(num(s.tSpins, 0, 99999)),
    level: Math.floor(num(s.level, 1, 99)) || 1,
    apm: Math.round(num(s.apm, 0, 9999) * 10) / 10,
    pps: Math.round(num(s.pps, 0, 99) * 100) / 100,
  };
}

function sendJson(socket: WebSocket | undefined, message: ServerMessage): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // Ignore transient send errors; heartbeat cleanup handles closed sockets
  }
}

function sendToClient(clientId: string, message: ServerMessage): void {
  const client = clients.get(clientId);
  if (client) {
    sendJson(client.socket, message);
  }
}

function getPublicRoomSummaries(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.state.isPrivate) continue;
    if (room.state.phase === 'WAITING' && room.state.players.length < MAX_PLAYERS_PER_ROOM) {
      const host = room.state.players.find((p) => p.id === room.state.hostId) ?? room.state.players[0];
      list.push({
        code: room.state.code,
        name: room.state.name,
        hostName: host?.name ?? 'ホスト',
        playerCount: room.state.players.length,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        phase: room.state.phase,
      });
    }
  }
  return list.slice(0, 20);
}

function broadcastLobby(): void {
  const payload: ServerMessage = {
    type: 'lobby:update',
    onlineCount: clients.size,
    queueCount: matchmakingQueue.length,
    rooms: getPublicRoomSummaries(),
  };
  for (const client of clients.values()) {
    if (client.subscribedLobby || !client.roomCode) {
      sendJson(client.socket, payload);
    }
  }
}

function broadcastRoom(room: InternalRoom, message: ServerMessage, excludeId?: string): void {
  for (const player of room.state.players) {
    if (excludeId && player.id === excludeId) continue;
    sendToClient(player.id, message);
  }
}

function pushSystemChat(room: InternalRoom, text: string): void {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    senderId: 'system',
    senderName: 'システム',
    text,
    timestamp: Date.now(),
    system: true,
  };
  room.state.chat = [...room.state.chat.slice(-49), msg];
  broadcastRoom(room, { type: 'room:chat_message', message: msg });
}

function removeFromQueue(clientId: string): boolean {
  const idx = matchmakingQueue.indexOf(clientId);
  if (idx !== -1) {
    matchmakingQueue.splice(idx, 1);
    return true;
  }
  return false;
}

function createPlayerSnapshot(clientId: string, name: string): PlayerSnapshot {
  return {
    id: clientId,
    name,
    ready: false,
    connected: true,
    wins: 0,
    board: createEmptyBoardString(),
    activePiece: null,
    holdPiece: null,
    pendingGarbage: 0,
    alive: true,
    rematchReady: false,
    stats: createEmptyStats(),
    lastCallout: null,
  };
}

function createUniqueRoomCode(): string {
  for (let i = 0; i < 30; i++) {
    const code = generateRoomCode();
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function clearRoomTimers(room: InternalRoom): void {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.deleteTimer) {
    clearTimeout(room.deleteTimer);
    room.deleteTimer = null;
  }
  for (const timer of room.disconnectTimers.values()) {
    clearTimeout(timer);
  }
  room.disconnectTimers.clear();
}

function createRoom(host: InternalClient, roomName: string, isPrivate: boolean): InternalRoom {
  const code = createUniqueRoomCode();
  const state: RoomState = {
    code,
    name: sanitizeRoomName(roomName, `${host.name}のルーム`),
    isPrivate,
    phase: 'WAITING',
    hostId: host.id,
    seed: Math.floor(Math.random() * 0x7fffffff),
    matchId: crypto.randomUUID(),
    countdown: COUNTDOWN_SECONDS,
    startedAt: null,
    winnerId: null,
    finishReason: null,
    players: [createPlayerSnapshot(host.id, host.name)],
    chat: [],
  };

  const room: InternalRoom = {
    state,
    seenAttackIds: new Set<string>(),
    lastHoleCol: Math.floor(Math.random() * BOARD_COLS),
    countdownTimer: null,
    disconnectTimers: new Map<string, NodeJS.Timeout>(),
    deleteTimer: null,
  };

  rooms.set(code, room);
  host.roomCode = code;
  return room;
}

function resetPlayersForNewMatch(room: InternalRoom): void {
  for (const p of room.state.players) {
    p.board = createEmptyBoardString();
    p.activePiece = null;
    p.holdPiece = null;
    p.pendingGarbage = 0;
    p.alive = true;
    p.rematchReady = false;
    p.stats = createEmptyStats();
    p.lastCallout = null;
  }
  room.seenAttackIds.clear();
  room.lastHoleCol = Math.floor(Math.random() * BOARD_COLS);
}

function beginCountdown(room: InternalRoom): void {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.state.players.length < 2) return;

  resetPlayersForNewMatch(room);
  room.state.phase = 'COUNTDOWN';
  room.state.seed = Math.floor(Math.random() * 0x7fffffff);
  room.state.matchId = crypto.randomUUID();
  room.state.countdown = COUNTDOWN_SECONDS;
  room.state.startedAt = null;
  room.state.winnerId = null;
  room.state.finishReason = null;

  broadcastRoom(room, { type: 'room:state', room: room.state });
  broadcastRoom(room, {
    type: 'room:countdown',
    matchId: room.state.matchId,
    countdown: room.state.countdown,
    seed: room.state.seed,
  });

  room.countdownTimer = setInterval(() => {
    // Abort countdown if someone left
    if (room.state.players.length < 2) {
      if (room.countdownTimer) clearInterval(room.countdownTimer);
      room.countdownTimer = null;
      room.state.phase = 'WAITING';
      room.state.countdown = COUNTDOWN_SECONDS;
      broadcastRoom(room, { type: 'room:state', room: room.state });
      broadcastLobby();
      return;
    }

    room.state.countdown -= 1;
    if (room.state.countdown > 0) {
      broadcastRoom(room, {
        type: 'room:countdown',
        matchId: room.state.matchId,
        countdown: room.state.countdown,
        seed: room.state.seed,
      });
    } else {
      if (room.countdownTimer) clearInterval(room.countdownTimer);
      room.countdownTimer = null;
      room.state.phase = 'PLAYING';
      room.state.startedAt = Date.now();
      broadcastRoom(room, {
        type: 'room:start',
        matchId: room.state.matchId,
        seed: room.state.seed,
        startedAt: room.state.startedAt,
      });
      broadcastRoom(room, { type: 'room:state', room: room.state });
    }
  }, 1000);

  broadcastLobby();
}

function finishMatch(
  room: InternalRoom,
  winnerId: string | null,
  reason: 'TOPOUT' | 'DISCONNECT' | 'DRAW'
): void {
  if (room.state.phase === 'FINISHED') return;
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }

  room.state.phase = 'FINISHED';
  room.state.winnerId = winnerId;
  room.state.finishReason = reason;
  for (const p of room.state.players) {
    p.ready = false;
    p.rematchReady = false;
    if (winnerId && p.id === winnerId) {
      p.wins += 1;
    }
  }

  if (winnerId) {
    const winner = room.state.players.find((p) => p.id === winnerId);
    const label = reason === 'DISCONNECT' ? '相手の切断により勝利しました' : '勝利しました';
    if (winner) {
      pushSystemChat(room, `${winner.name}が${label}`);
    }
  } else {
    pushSystemChat(room, '引き分けで終了しました');
  }

  broadcastRoom(room, { type: 'room:state', room: room.state });
  broadcastLobby();
}

function leaveRoom(client: InternalClient, explicitLeave: boolean): void {
  const code = client.roomCode;
  if (!code) return;
  client.roomCode = null;

  const room = rooms.get(code);
  if (!room) {
    if (explicitLeave) sendToClient(client.id, { type: 'room:left' });
    return;
  }

  const timer = room.disconnectTimers.get(client.id);
  if (timer) {
    clearTimeout(timer);
    room.disconnectTimers.delete(client.id);
  }

  if (!explicitLeave && (room.state.phase === 'PLAYING' || room.state.phase === 'COUNTDOWN')) {
    const player = room.state.players.find((p) => p.id === client.id);
    if (player) {
      player.connected = false;
      broadcastRoom(room, { type: 'room:state', room: room.state });
      const graceTimer = setTimeout(() => {
        room.disconnectTimers.delete(client.id);
        const current = rooms.get(code);
        if (!current) return;
        const target = current.state.players.find((p) => p.id === client.id);
        if (target && !target.connected) {
          const opponent = current.state.players.find((p) => p.id !== client.id);
          if (current.state.phase === 'PLAYING' || current.state.phase === 'COUNTDOWN') {
            finishMatch(current, opponent?.id ?? null, 'DISCONNECT');
          }
          // Remove disconnected player cleanly
          current.state.players = current.state.players.filter((p) => p.id !== client.id);
          if (current.state.players.length === 0) {
            clearRoomTimers(current);
            rooms.delete(code);
          } else {
            current.state.hostId = current.state.players[0].id;
            broadcastRoom(current, { type: 'room:state', room: current.state });
          }
          broadcastLobby();
        }
      }, DISCONNECT_GRACE_MS);
      room.disconnectTimers.set(client.id, graceTimer);
      return;
    }
  }

  // If leaving during active match, opponent wins immediately
  if (room.state.phase === 'PLAYING' || room.state.phase === 'COUNTDOWN') {
    const opponent = room.state.players.find((p) => p.id !== client.id);
    if (opponent) {
      finishMatch(room, opponent.id, 'DISCONNECT');
    }
  }

  const leavingPlayer = room.state.players.find((p) => p.id === client.id);
  room.state.players = room.state.players.filter((p) => p.id !== client.id);

  if (explicitLeave) {
    sendToClient(client.id, { type: 'room:left' });
  }

  if (room.state.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(code);
  } else {
    if (room.state.hostId === client.id) {
      room.state.hostId = room.state.players[0].id;
    }
    if (room.state.phase === 'FINISHED') {
      room.state.phase = 'WAITING';
      room.state.winnerId = null;
      room.state.finishReason = null;
    }
    if (leavingPlayer) {
      pushSystemChat(room, `${leavingPlayer.name}が退室しました`);
    }
    broadcastRoom(room, { type: 'room:state', room: room.state });
  }
  broadcastLobby();
}

function tryPairMatchmaking(): void {
  // Prune disconnected clients from queue
  for (let i = matchmakingQueue.length - 1; i >= 0; i--) {
    const cid = matchmakingQueue[i];
    const c = clients.get(cid);
    if (!c || c.socket.readyState !== WebSocket.OPEN || c.roomCode) {
      matchmakingQueue.splice(i, 1);
    }
  }

  while (matchmakingQueue.length >= 2) {
    const firstId = matchmakingQueue.shift()!;
    const secondId = matchmakingQueue.shift()!;
    const p1 = clients.get(firstId);
    const p2 = clients.get(secondId);
    if (!p1 || !p2) continue;

    sendToClient(p1.id, { type: 'matchmaking:status', queued: false, queueCount: matchmakingQueue.length });
    sendToClient(p2.id, { type: 'matchmaking:status', queued: false, queueCount: matchmakingQueue.length });

    const room = createRoom(p1, 'クイックマッチ', true);
    p2.roomCode = room.state.code;
    room.state.players.push(createPlayerSnapshot(p2.id, p2.name));
    pushSystemChat(room, '対戦相手が見つかりました。間もなく開始します');
    beginCountdown(room);
  }
}

function handleMessage(client: InternalClient, msg: ClientMessage): void {
  switch (msg.type) {
    case 'ping': {
      sendJson(client.socket, { type: 'pong', ts: msg.ts });
      return;
    }

    case 'profile:update': {
      const nextName = sanitizeName(msg.name, client.name);
      client.name = nextName;
      if (client.roomCode) {
        const room = rooms.get(client.roomCode);
        const p = room?.state.players.find((pl) => pl.id === client.id);
        if (room && p) {
          p.name = nextName;
          broadcastRoom(room, { type: 'room:state', room: room.state });
        }
      }
      broadcastLobby();
      return;
    }

    case 'lobby:subscribe': {
      client.subscribedLobby = true;
      sendJson(client.socket, {
        type: 'lobby:update',
        onlineCount: clients.size,
        queueCount: matchmakingQueue.length,
        rooms: getPublicRoomSummaries(),
      });
      return;
    }

    case 'matchmaking:join': {
      if (client.roomCode) {
        leaveRoom(client, true);
      }
      if (!matchmakingQueue.includes(client.id)) {
        matchmakingQueue.push(client.id);
      }
      sendJson(client.socket, {
        type: 'matchmaking:status',
        queued: true,
        queueCount: matchmakingQueue.length,
      });
      tryPairMatchmaking();
      broadcastLobby();
      return;
    }

    case 'matchmaking:leave': {
      removeFromQueue(client.id);
      sendJson(client.socket, {
        type: 'matchmaking:status',
        queued: false,
        queueCount: matchmakingQueue.length,
      });
      broadcastLobby();
      return;
    }

    case 'room:create': {
      removeFromQueue(client.id);
      sendJson(client.socket, { type: 'matchmaking:status', queued: false, queueCount: matchmakingQueue.length });
      if (client.roomCode) {
        leaveRoom(client, false);
      }
      const room = createRoom(client, msg.roomName, Boolean(msg.isPrivate));
      pushSystemChat(room, `ルーム「${room.state.code}」を作成しました`);
      sendJson(client.socket, { type: 'room:state', room: room.state });
      broadcastLobby();
      return;
    }

    case 'room:join': {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        sendJson(client.socket, { type: 'room:error', message: '指定されたルームが見つかりません' });
        return;
      }

      const existing = room.state.players.find((p) => p.id === client.id);
      if (!existing && room.state.players.length >= MAX_PLAYERS_PER_ROOM) {
        sendJson(client.socket, { type: 'room:error', message: 'このルームは満員です' });
        return;
      }
      if (!existing && room.state.phase !== 'WAITING') {
        sendJson(client.socket, { type: 'room:error', message: 'このルームは既に対戦中です' });
        return;
      }

      removeFromQueue(client.id);
      sendJson(client.socket, { type: 'matchmaking:status', queued: false, queueCount: matchmakingQueue.length });
      if (client.roomCode && client.roomCode !== code) {
        leaveRoom(client, false);
      }

      if (existing) {
        existing.connected = true;
        existing.name = client.name;
        const timer = room.disconnectTimers.get(client.id);
        if (timer) {
          clearTimeout(timer);
          room.disconnectTimers.delete(client.id);
        }
      } else {
        room.state.players.push(createPlayerSnapshot(client.id, client.name));
        pushSystemChat(room, `${client.name}が入室しました`);
      }

      client.roomCode = code;
      broadcastRoom(room, { type: 'room:state', room: room.state });
      broadcastLobby();
      return;
    }

    case 'room:leave': {
      removeFromQueue(client.id);
      leaveRoom(client, true);
      return;
    }

    case 'room:ready': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.phase !== 'WAITING') return;
      const p = room.state.players.find((pl) => pl.id === client.id);
      if (!p) return;
      p.ready = Boolean(msg.ready);
      broadcastRoom(room, { type: 'room:state', room: room.state });

      if (room.state.players.length === 2 && room.state.players.every((pl) => pl.ready)) {
        beginCountdown(room);
      }
      return;
    }

    case 'room:start': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.phase !== 'WAITING') return;
      if (room.state.hostId !== client.id) return;
      if (room.state.players.length < 2) {
        sendJson(client.socket, { type: 'room:error', message: '対戦相手が揃うまでお待ちください' });
        return;
      }
      beginCountdown(room);
      return;
    }

    case 'room:rematch': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.phase !== 'FINISHED') return;
      const p = room.state.players.find((pl) => pl.id === client.id);
      if (!p) return;
      p.rematchReady = true;
      broadcastRoom(room, { type: 'room:state', room: room.state });

      if (room.state.players.length === 2 && room.state.players.every((pl) => pl.rematchReady)) {
        beginCountdown(room);
      }
      return;
    }

    case 'room:chat': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room) return;
      const text = sanitizeChatText(msg.text);
      if (!text) return;
      const chatMessage: ChatMessage = {
        id: crypto.randomUUID(),
        senderId: client.id,
        senderName: client.name,
        text,
        timestamp: Date.now(),
      };
      room.state.chat = [...room.state.chat.slice(-49), chatMessage];
      broadcastRoom(room, { type: 'room:chat_message', message: chatMessage });
      return;
    }

    case 'player:state': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.matchId !== msg.matchId) return;
      const p = room.state.players.find((pl) => pl.id === client.id);
      if (!p) return;

      p.board = sanitizeBoard(msg.board);
      p.activePiece = msg.activePiece ?? null;
      p.holdPiece = msg.holdPiece ?? null;
      p.pendingGarbage = Math.max(0, Math.min(40, Math.floor(msg.pendingGarbage || 0)));
      p.stats = sanitizeStats(msg.stats);
      if (typeof msg.lastCallout === 'string') {
        p.lastCallout = msg.lastCallout.slice(0, 32);
      } else if (msg.lastCallout === null) {
        p.lastCallout = null;
      }

      broadcastRoom(
        room,
        {
          type: 'player:updated',
          playerId: client.id,
          snapshot: {
            board: p.board,
            activePiece: p.activePiece,
            holdPiece: p.holdPiece,
            pendingGarbage: p.pendingGarbage,
            stats: p.stats,
            lastCallout: p.lastCallout,
          },
        },
        client.id
      );
      return;
    }

    case 'game:attack': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.phase !== 'PLAYING' || room.state.matchId !== msg.matchId) return;
      if (typeof msg.attackId !== 'string' || !msg.attackId) return;
      // Idempotency guard against duplicate deliveries
      if (room.seenAttackIds.has(msg.attackId)) return;
      room.seenAttackIds.add(msg.attackId);

      const sender = room.state.players.find((pl) => pl.id === client.id);
      const target = room.state.players.find((pl) => pl.id !== client.id);
      if (!sender || !sender.alive || !target || !target.alive) return;

      const lines = Math.max(0, Math.min(20, Math.floor(msg.lines || 0)));
      if (lines <= 0) return;

      // 70% hole consistency per attack wave for realistic guideline garbage
      if (Math.random() > 0.7) {
        room.lastHoleCol = Math.floor(Math.random() * BOARD_COLS);
      }

      sendToClient(target.id, {
        type: 'game:incoming_garbage',
        matchId: room.state.matchId,
        attack: {
          id: msg.attackId,
          fromPlayerId: sender.id,
          fromName: sender.name,
          lines,
          holeCol: room.lastHoleCol,
          timestamp: Date.now(),
        },
      });
      return;
    }

    case 'game:topout': {
      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      if (!room || room.state.phase !== 'PLAYING' || room.state.matchId !== msg.matchId) return;
      const p = room.state.players.find((pl) => pl.id === client.id);
      if (!p || !p.alive) return;

      p.alive = false;
      p.stats = sanitizeStats(msg.stats);
      const opponent = room.state.players.find((pl) => pl.id !== client.id && pl.alive);
      if (opponent) {
        finishMatch(room, opponent.id, 'TOPOUT');
      } else {
        finishMatch(room, null, 'DRAW');
      }
      return;
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      online: clients.size,
      rooms: rooms.size,
      queue: matchmakingQueue.length,
    });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket) => {
    let activeClient: InternalClient | null = null;

    socket.on('pong', () => {
      if (activeClient) activeClient.isAlive = true;
    });

    socket.on('message', (raw) => {
      let parsed: ClientMessage;
      try {
        parsed = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }

      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
        return;
      }

      if (parsed.type === 'hello') {
        const requestedId =
          typeof parsed.clientId === 'string' && parsed.clientId.length >= 6 && parsed.clientId.length <= 64
            ? parsed.clientId
            : crypto.randomUUID();
        const name = sanitizeName(parsed.name, `プレイヤー${Math.floor(Math.random() * 900 + 100)}`);

        const existing = clients.get(requestedId);
        if (existing) {
          // Close stale socket cleanly if replacing connection
          if (existing.socket !== socket && existing.socket.readyState === WebSocket.OPEN) {
            try {
              existing.socket.close(4000, 'reconnected');
            } catch {
              // ignore
            }
          }
          existing.socket = socket;
          existing.name = name;
          existing.isAlive = true;
          activeClient = existing;
        } else {
          activeClient = {
            id: requestedId,
            name,
            socket,
            roomCode: null,
            subscribedLobby: true,
            isAlive: true,
          };
          clients.set(requestedId, activeClient);
        }

        // Re-sync existing room if player reconnected during grace period
        let reattachedRoom: InternalRoom | undefined;
        for (const room of rooms.values()) {
          const player = room.state.players.find((p) => p.id === activeClient!.id);
          if (player) {
            reattachedRoom = room;
            activeClient.roomCode = room.state.code;
            player.connected = true;
            player.name = name;
            const timer = room.disconnectTimers.get(activeClient.id);
            if (timer) {
              clearTimeout(timer);
              room.disconnectTimers.delete(activeClient.id);
            }
            break;
          }
        }

        sendJson(socket, {
          type: 'welcome',
          clientId: activeClient.id,
          onlineCount: clients.size,
          queueCount: matchmakingQueue.length,
          rooms: getPublicRoomSummaries(),
        });

        if (reattachedRoom) {
          broadcastRoom(reattachedRoom, { type: 'room:state', room: reattachedRoom.state });
        }

        broadcastLobby();
        return;
      }

      if (!activeClient) return;
      activeClient.isAlive = true;
      handleMessage(activeClient, parsed);
    });

    socket.on('close', () => {
      if (!activeClient) return;
      // Ignore close event from a superseded socket
      const current = clients.get(activeClient.id);
      if (current && current.socket !== socket) return;

      removeFromQueue(activeClient.id);
      if (activeClient.roomCode) {
        leaveRoom(activeClient, false);
      }
      clients.delete(activeClient.id);
      broadcastLobby();
    });

    socket.on('error', () => {
      // Handled by close event
    });
  });

  // Periodic heartbeat to evict dead sockets
  const heartbeat = setInterval(() => {
    for (const [id, client] of clients.entries()) {
      if (!client.isAlive) {
        try {
          client.socket.terminate();
        } catch {
          // ignore
        }
        removeFromQueue(id);
        if (client.roomCode) leaveRoom(client, false);
        clients.delete(id);
        continue;
      }
      client.isAlive = false;
      try {
        client.socket.ping();
      } catch {
        // ignore
      }
    }
  }, 20000);

  server.on('close', () => {
    clearInterval(heartbeat);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Block Duel server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

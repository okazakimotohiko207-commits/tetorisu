export type TetrominoType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type CellValue = TetrominoType | 'G' | null;
export type RotationIndex = 0 | 1 | 2 | 3;

export interface ActivePiece {
  type: TetrominoType;
  x: number;
  y: number;
  rotation: RotationIndex;
}

export type RoomPhase = 'WAITING' | 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

export interface MatchStats {
  score: number;
  lines: number;
  linesSent: number;
  piecesPlaced: number;
  maxCombo: number;
  tetrises: number;
  tSpins: number;
  level: number;
  apm: number;
  pps: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  ready: boolean;
  connected: boolean;
  wins: number;
  board: string; // 200-char compact visible board string ('.' empty, 'I','O','T','S','Z','J','L','G')
  activePiece: ActivePiece | null;
  holdPiece: TetrominoType | null;
  pendingGarbage: number;
  alive: boolean;
  rematchReady: boolean;
  stats: MatchStats;
  lastCallout: string | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface RoomState {
  code: string;
  name: string;
  isPrivate: boolean;
  phase: RoomPhase;
  hostId: string;
  seed: number;
  matchId: string;
  countdown: number;
  startedAt: number | null;
  winnerId: string | null;
  finishReason: 'TOPOUT' | 'DISCONNECT' | 'DRAW' | null;
  players: PlayerSnapshot[];
  chat: ChatMessage[];
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
}

export interface GarbageAttackPayload {
  id: string;
  fromPlayerId: string;
  fromName: string;
  lines: number;
  holeCol: number;
  timestamp: number;
}

export interface ActionCallout {
  id: string;
  label: string;
  sublabel?: string;
  accent?: 'amber' | 'teal' | 'violet' | 'rose' | 'emerald';
}

export interface GameSettings {
  das: number;
  arr: number;
  sdf: number;
  showGhost: boolean;
  soundEnabled: boolean;
  volume: number;
}

// Client -> Server WebSocket Messages
export type ClientMessage =
  | { type: 'hello'; clientId: string; name: string }
  | { type: 'profile:update'; name: string }
  | { type: 'lobby:subscribe' }
  | { type: 'matchmaking:join' }
  | { type: 'matchmaking:leave' }
  | { type: 'room:create'; roomName: string; isPrivate: boolean }
  | { type: 'room:join'; code: string }
  | { type: 'room:leave' }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'room:chat'; text: string }
  | {
      type: 'player:state';
      matchId: string;
      board: string;
      activePiece: ActivePiece | null;
      holdPiece: TetrominoType | null;
      pendingGarbage: number;
      stats: MatchStats;
      lastCallout?: string | null;
    }
  | {
      type: 'game:attack';
      attackId: string;
      matchId: string;
      lines: number;
      label?: string | null;
    }
  | { type: 'game:topout'; matchId: string; stats: MatchStats }
  | { type: 'ping'; ts: number };

// Server -> Client WebSocket Messages
export type ServerMessage =
  | { type: 'welcome'; clientId: string; onlineCount: number; queueCount: number; rooms: PublicRoomSummary[] }
  | { type: 'lobby:update'; onlineCount: number; queueCount: number; rooms: PublicRoomSummary[] }
  | { type: 'matchmaking:status'; queued: boolean; queueCount: number }
  | { type: 'room:state'; room: RoomState }
  | { type: 'room:left' }
  | { type: 'room:error'; message: string }
  | { type: 'room:countdown'; matchId: string; countdown: number; seed: number }
  | { type: 'room:start'; matchId: string; seed: number; startedAt: number }
  | { type: 'player:updated'; playerId: string; snapshot: Partial<PlayerSnapshot> }
  | { type: 'game:incoming_garbage'; matchId: string; attack: GarbageAttackPayload }
  | { type: 'room:chat_message'; message: ChatMessage }
  | { type: 'pong'; ts: number };

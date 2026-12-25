/**
 * ブロックデュエル - Google Apps Script (GAS) バックエンド
 *
 * 機能:
 * - Webアプリ配信 (doGet) + ?room=XXXXX 招待リンク対応
 * - オンライン対戦ルーム作成 / 参加 / 公開一覧 / 退室 (CacheService + LockService)
 * - クイックマッチ (自動マッチング)
 * - ルームチャット / 準備OK / カウントダウン / 盤面同期 / お邪魔ライン送受信 / 再戦
 * - ソロモード 共有ランキング TOP10 (PropertiesService)
 */

var RANKING_KEY = 'BLOCK_DUEL_RANKING_V1';
var LOBBY_KEY = 'BLOCK_DUEL_LOBBY_CODES_V1';
var QUEUE_KEY = 'BLOCK_DUEL_QUEUE_V1';
var PRESENCE_KEY = 'BLOCK_DUEL_PRESENCE_V1';
var ROOM_PREFIX = 'BD_ROOM_';

var ROOM_TTL_SEC = 60 * 60 * 2; // 2時間
var MAX_RANKING = 10;
var MAX_CHAT = 40;
var BOARD_COLS = 10;
var VISIBLE_ROWS = 20;
var EMPTY_BOARD = repeatChar_('.', BOARD_COLS * VISIBLE_ROWS);
var DISCONNECT_GRACE_MS = 20000;
var PRESENCE_TTL_MS = 20000;
var COUNTDOWN_MS = 3200;

function doGet(e) {
  var tpl = HtmlService.createTemplateFromFile('index');
  var rawRoom = (e && e.parameter && e.parameter.room) ? String(e.parameter.room) : '';
  tpl.initialRoomCode = sanitizeRoomCode_(rawRoom);
  var baseUrl = '';
  try {
    baseUrl = ScriptApp.getService().getUrl() || '';
  } catch (err) {
    baseUrl = '';
  }
  tpl.appBaseUrl = baseUrl;

  return tpl
    .evaluate()
    .setTitle('ブロックデュエル | オンライン対戦テトリス')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ===========================
 * ユーティリティ
 * =========================== */

function repeatChar_(ch, count) {
  var out = '';
  for (var i = 0; i < count; i++) out += ch;
  return out;
}

function sanitizeName_(raw, fallback) {
  var s = String(raw || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return s || (fallback || 'プレイヤー');
}

function sanitizeRoomName_(raw, fallback) {
  var s = String(raw || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24);
  return s || (fallback || '対戦ルーム');
}

function sanitizeRoomCode_(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

function sanitizeChatText_(raw) {
  return String(raw || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 140);
}

function sanitizeClientId_(raw) {
  var s = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return s.length >= 6 ? s : Utilities.getUuid();
}

function sanitizeBoard_(raw) {
  if (typeof raw !== 'string' || raw.length !== BOARD_COLS * VISIBLE_ROWS) {
    return EMPTY_BOARD;
  }
  return raw;
}

function createEmptyStats_() {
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
    pps: 0
  };
}

function sanitizeStats_(raw) {
  var base = createEmptyStats_();
  if (!raw || typeof raw !== 'object') return base;
  var num = function (v, min, max) {
    var n = Number(v);
    if (!isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  };
  return {
    score: Math.floor(num(raw.score, 0, 99999999)),
    lines: Math.floor(num(raw.lines, 0, 99999)),
    linesSent: Math.floor(num(raw.linesSent, 0, 99999)),
    piecesPlaced: Math.floor(num(raw.piecesPlaced, 0, 999999)),
    maxCombo: Math.floor(num(raw.maxCombo, 0, 9999)),
    tetrises: Math.floor(num(raw.tetrises, 0, 99999)),
    tSpins: Math.floor(num(raw.tSpins, 0, 99999)),
    level: Math.floor(num(raw.level, 1, 99)),
    apm: Math.round(num(raw.apm, 0, 9999) * 10) / 10,
    pps: Math.round(num(raw.pps, 0, 99) * 100) / 100
  };
}

function cacheGetJson_(key, fallback) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function cachePutJson_(key, val, ttlSec) {
  CacheService.getScriptCache().put(key, JSON.stringify(val), ttlSec || ROOM_TTL_SEC);
}

function cacheRemove_(key) {
  CacheService.getScriptCache().remove(key);
}

function getRoom_(code) {
  var safe = sanitizeRoomCode_(code);
  if (!safe) return null;
  return cacheGetJson_(ROOM_PREFIX + safe, null);
}

function saveRoom_(room) {
  cachePutJson_(ROOM_PREFIX + room.code, room, ROOM_TTL_SEC);
}

function deleteRoom_(code) {
  var safe = sanitizeRoomCode_(code);
  if (!safe) return;
  cacheRemove_(ROOM_PREFIX + safe);
  var codes = cacheGetJson_(LOBBY_KEY, []);
  var next = [];
  for (var i = 0; i < codes.length; i++) {
    if (codes[i] !== safe) next.push(codes[i]);
  }
  cachePutJson_(LOBBY_KEY, next, ROOM_TTL_SEC);
}

function generateRoomCode_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 25; attempt++) {
    var code = '';
    for (var i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (!getRoom_(code)) return code;
  }
  return String(Date.now()).slice(-5);
}

function registerLobbyCode_(code) {
  var codes = cacheGetJson_(LOBBY_KEY, []);
  if (codes.indexOf(code) === -1) {
    codes.push(code);
    if (codes.length > 40) codes = codes.slice(-40);
    cachePutJson_(LOBBY_KEY, codes, ROOM_TTL_SEC);
  }
}

function touchPresence_(clientId, name) {
  var now = Date.now();
  var map = cacheGetJson_(PRESENCE_KEY, {});
  var next = {};
  var count = 0;
  for (var k in map) {
    if (Object.prototype.hasOwnProperty.call(map, k) && now - map[k].ts < PRESENCE_TTL_MS) {
      next[k] = map[k];
      count++;
    }
  }
  if (!next[clientId]) count++;
  next[clientId] = { name: sanitizeName_(name), ts: now };
  cachePutJson_(PRESENCE_KEY, next, 300);
  return count;
}

function getQueue_() {
  var now = Date.now();
  var q = cacheGetJson_(QUEUE_KEY, []);
  var next = [];
  for (var i = 0; i < q.length; i++) {
    if (q[i] && now - q[i].ts < 25000) next.push(q[i]);
  }
  return next;
}

function saveQueue_(q) {
  cachePutJson_(QUEUE_KEY, q, 300);
}

function removeFromQueue_(clientId) {
  var q = getQueue_();
  var next = [];
  for (var i = 0; i < q.length; i++) {
    if (q[i].id !== clientId) next.push(q[i]);
  }
  saveQueue_(next);
  return next;
}

function getPublicRoomSummaries_() {
  var codes = cacheGetJson_(LOBBY_KEY, []);
  var now = Date.now();
  var validCodes = [];
  var list = [];
  for (var i = 0; i < codes.length; i++) {
    var room = getRoom_(codes[i]);
    if (!room || !room.players || room.players.length === 0) continue;
    // 長時間通信がない部屋を自動掃除
    var anyActive = false;
    for (var j = 0; j < room.players.length; j++) {
      if (now - (room.players[j].lastSeen || 0) < 60000 * 15) {
        anyActive = true;
      }
    }
    if (!anyActive) {
      cacheRemove_(ROOM_PREFIX + codes[i]);
      continue;
    }
    validCodes.push(codes[i]);
    if (!room.isPrivate && room.phase === 'WAITING' && room.players.length < 2) {
      var host = room.players[0];
      for (var k = 0; k < room.players.length; k++) {
        if (room.players[k].id === room.hostId) host = room.players[k];
      }
      list.push({
        code: room.code,
        name: room.name,
        hostName: host ? host.name : 'ホスト',
        playerCount: room.players.length,
        maxPlayers: 2,
        phase: room.phase
      });
    }
  }
  if (validCodes.length !== codes.length) {
    cachePutJson_(LOBBY_KEY, validCodes, ROOM_TTL_SEC);
  }
  return list.slice(0, 20);
}

function createPlayer_(id, name) {
  return {
    id: id,
    name: sanitizeName_(name),
    ready: false,
    connected: true,
    wins: 0,
    board: EMPTY_BOARD,
    activePiece: null,
    holdPiece: null,
    pendingGarbage: 0,
    alive: true,
    rematchReady: false,
    stats: createEmptyStats_(),
    lastCallout: null,
    lastSeen: Date.now()
  };
}

function pushSystemChat_(room, text) {
  if (!room.chat) room.chat = [];
  room.chat.push({
    id: Utilities.getUuid(),
    senderId: 'system',
    senderName: 'システム',
    text: text,
    timestamp: Date.now(),
    system: true
  });
  if (room.chat.length > MAX_CHAT) room.chat = room.chat.slice(-MAX_CHAT);
}

function findRoomOfPlayer_(clientId) {
  var codes = cacheGetJson_(LOBBY_KEY, []);
  for (var i = 0; i < codes.length; i++) {
    var room = getRoom_(codes[i]);
    if (!room || !room.players) continue;
    for (var j = 0; j < room.players.length; j++) {
      if (room.players[j].id === clientId) return room;
    }
  }
  return null;
}

function resetPlayersForMatch_(room) {
  for (var i = 0; i < room.players.length; i++) {
    var p = room.players[i];
    p.board = EMPTY_BOARD;
    p.activePiece = null;
    p.holdPiece = null;
    p.pendingGarbage = 0;
    p.alive = true;
    p.rematchReady = false;
    p.stats = createEmptyStats_();
    p.lastCallout = null;
  }
  room.seenAttackIds = [];
  room.pendingAttacks = {};
  room.lastHoleCol = Math.floor(Math.random() * BOARD_COLS);
}

function beginCountdown_(room) {
  resetPlayersForMatch_(room);
  var now = Date.now();
  room.phase = 'COUNTDOWN';
  room.seed = Math.floor(Math.random() * 2147483647);
  room.matchId = Utilities.getUuid();
  room.countdownEndsAt = now + COUNTDOWN_MS;
  room.countdown = 3;
  room.startedAt = null;
  room.winnerId = null;
  room.finishReason = null;
  saveRoom_(room);
}

function advanceCountdownIfReady_(room) {
  if (room.phase !== 'COUNTDOWN') return room;
  var now = Date.now();
  var remainMs = (room.countdownEndsAt || now) - now;
  if (remainMs <= 0) {
    room.phase = 'PLAYING';
    room.countdown = 0;
    room.startedAt = now;
  } else {
    room.countdown = Math.max(1, Math.ceil(remainMs / 1000));
  }
  return room;
}

function finishMatch_(room, winnerId, reason) {
  if (room.phase === 'FINISHED') return;
  room.phase = 'FINISHED';
  room.winnerId = winnerId || null;
  room.finishReason = reason;
  var winnerName = null;
  for (var i = 0; i < room.players.length; i++) {
    room.players[i].ready = false;
    room.players[i].rematchReady = false;
    if (winnerId && room.players[i].id === winnerId) {
      room.players[i].wins = (room.players[i].wins || 0) + 1;
      winnerName = room.players[i].name;
    }
  }
  if (winnerName) {
    pushSystemChat_(
      room,
      winnerName + (reason === 'DISCONNECT' ? 'が相手の切断により勝利しました' : 'が勝利しました')
    );
  } else {
    pushSystemChat_(room, '引き分けで終了しました');
  }
}

function sanitizeRoomForClient_(room) {
  var now = Date.now();
  var safePlayers = [];
  for (var i = 0; i < room.players.length; i++) {
    var p = room.players[i];
    safePlayers.push({
      id: p.id,
      name: p.name,
      ready: !!p.ready,
      connected: now - (p.lastSeen || 0) < DISCONNECT_GRACE_MS,
      wins: p.wins || 0,
      board: p.board || EMPTY_BOARD,
      activePiece: p.activePiece || null,
      holdPiece: p.holdPiece || null,
      pendingGarbage: p.pendingGarbage || 0,
      alive: p.alive !== false,
      rematchReady: !!p.rematchReady,
      stats: p.stats || createEmptyStats_(),
      lastCallout: p.lastCallout || null
    });
  }
  return {
    code: room.code,
    name: room.name,
    isPrivate: !!room.isPrivate,
    phase: room.phase,
    hostId: room.hostId,
    seed: room.seed,
    matchId: room.matchId,
    countdown: room.countdown || 0,
    countdownEndsAt: room.countdownEndsAt || null,
    startedAt: room.startedAt || null,
    winnerId: room.winnerId || null,
    finishReason: room.finishReason || null,
    players: safePlayers,
    chat: room.chat || [],
    serverTime: now
  };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ===========================
 * ロビー / マッチメイキング API
 * =========================== */

function pollLobby(clientId, name) {
  var cid = sanitizeClientId_(clientId);
  return withLock_(function () {
    var onlineCount = touchPresence_(cid, name);
    var q = getQueue_();
    var queued = false;
    for (var i = 0; i < q.length; i++) {
      if (q[i].id === cid) {
        q[i].ts = Date.now();
        q[i].name = sanitizeName_(name);
        queued = true;
      }
    }
    if (queued) saveQueue_(q);

    // 既にマッチング済みの部屋があれば返す
    var myRoom = findRoomOfPlayer_(cid);
    if (myRoom) {
      advanceCountdownIfReady_(myRoom);
      saveRoom_(myRoom);
    }

    return {
      ok: true,
      onlineCount: onlineCount,
      queueCount: q.length,
      queued: queued,
      rooms: getPublicRoomSummaries_(),
      room: myRoom ? sanitizeRoomForClient_(myRoom) : null,
      serverTime: Date.now()
    };
  });
}

function joinMatchmaking(clientId, name) {
  var cid = sanitizeClientId_(clientId);
  var safeName = sanitizeName_(name);
  return withLock_(function () {
    touchPresence_(cid, safeName);
    var existing = findRoomOfPlayer_(cid);
    if (existing) {
      advanceCountdownIfReady_(existing);
      saveRoom_(existing);
      return { ok: true, queued: false, room: sanitizeRoomForClient_(existing), queueCount: getQueue_().length };
    }

    var q = getQueue_();
    var found = false;
    for (var i = 0; i < q.length; i++) {
      if (q[i].id === cid) {
        q[i].ts = Date.now();
        q[i].name = safeName;
        found = true;
      }
    }
    if (!found) {
      q.push({ id: cid, name: safeName, ts: Date.now() });
    }

    if (q.length >= 2) {
      var p1 = q.shift();
      var p2 = q.shift();
      saveQueue_(q);

      var code = generateRoomCode_();
      var room = {
        code: code,
        name: 'クイックマッチ',
        isPrivate: true,
        phase: 'WAITING',
        hostId: p1.id,
        seed: Math.floor(Math.random() * 2147483647),
        matchId: Utilities.getUuid(),
        countdown: 3,
        countdownEndsAt: null,
        startedAt: null,
        winnerId: null,
        finishReason: null,
        players: [createPlayer_(p1.id, p1.name), createPlayer_(p2.id, p2.name)],
        chat: [],
        seenAttackIds: [],
        pendingAttacks: {},
        lastHoleCol: Math.floor(Math.random() * BOARD_COLS)
      };
      pushSystemChat_(room, '対戦相手が見つかりました。間もなく開始します');
      registerLobbyCode_(code);
      beginCountdown_(room);
      return { ok: true, queued: false, queueCount: q.length, room: sanitizeRoomForClient_(room) };
    }

    saveQueue_(q);
    return { ok: true, queued: true, queueCount: q.length, room: null };
  });
}

function leaveMatchmaking(clientId) {
  var cid = sanitizeClientId_(clientId);
  return withLock_(function () {
    var q = removeFromQueue_(cid);
    return { ok: true, queued: false, queueCount: q.length };
  });
}

/* ===========================
 * ルーム管理 API
 * =========================== */

function createRoom(clientId, name, roomName, isPrivate) {
  var cid = sanitizeClientId_(clientId);
  var safeName = sanitizeName_(name);
  return withLock_(function () {
    touchPresence_(cid, safeName);
    removeFromQueue_(cid);
    var oldRoom = findRoomOfPlayer_(cid);
    if (oldRoom) leaveRoomInternal_(oldRoom, cid);

    var code = generateRoomCode_();
    var room = {
      code: code,
      name: sanitizeRoomName_(roomName, safeName + 'のルーム'),
      isPrivate: !!isPrivate,
      phase: 'WAITING',
      hostId: cid,
      seed: Math.floor(Math.random() * 2147483647),
      matchId: Utilities.getUuid(),
      countdown: 3,
      countdownEndsAt: null,
      startedAt: null,
      winnerId: null,
      finishReason: null,
      players: [createPlayer_(cid, safeName)],
      chat: [],
      seenAttackIds: [],
      pendingAttacks: {},
      lastHoleCol: Math.floor(Math.random() * BOARD_COLS)
    };
    pushSystemChat_(room, 'ルーム「' + code + '」を作成しました');
    registerLobbyCode_(code);
    saveRoom_(room);
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

function joinRoom(clientId, name, rawCode) {
  var cid = sanitizeClientId_(clientId);
  var safeName = sanitizeName_(name);
  var code = sanitizeRoomCode_(rawCode);
  return withLock_(function () {
    touchPresence_(cid, safeName);
    var room = getRoom_(code);
    if (!room) return { ok: false, message: '指定されたルームが見つかりません' };

    var existingPlayer = null;
    for (var i = 0; i < room.players.length; i++) {
      if (room.players[i].id === cid) existingPlayer = room.players[i];
    }

    if (!existingPlayer && room.players.length >= 2) {
      return { ok: false, message: 'このルームは満員です' };
    }
    if (!existingPlayer && room.phase !== 'WAITING') {
      return { ok: false, message: 'このルームは既に対戦中です' };
    }

    removeFromQueue_(cid);
    var oldRoom = findRoomOfPlayer_(cid);
    if (oldRoom && oldRoom.code !== code) leaveRoomInternal_(oldRoom, cid);

    if (existingPlayer) {
      existingPlayer.name = safeName;
      existingPlayer.connected = true;
      existingPlayer.lastSeen = Date.now();
    } else {
      room.players.push(createPlayer_(cid, safeName));
      pushSystemChat_(room, safeName + 'が入室しました');
    }

    registerLobbyCode_(code);
    advanceCountdownIfReady_(room);
    saveRoom_(room);
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

function leaveRoomInternal_(room, cid) {
  var leaving = null;
  var kept = [];
  for (var i = 0; i < room.players.length; i++) {
    if (room.players[i].id === cid) leaving = room.players[i];
    else kept.push(room.players[i]);
  }
  if (room.phase === 'PLAYING' || room.phase === 'COUNTDOWN') {
    if (kept.length > 0) finishMatch_(room, kept[0].id, 'DISCONNECT');
  }
  room.players = kept;
  if (kept.length === 0) {
    deleteRoom_(room.code);
    return;
  }
  if (room.hostId === cid) room.hostId = kept[0].id;
  if (room.phase === 'FINISHED') {
    room.phase = 'WAITING';
    room.winnerId = null;
    room.finishReason = null;
  }
  if (leaving) pushSystemChat_(room, leaving.name + 'が退室しました');
  saveRoom_(room);
}

function leaveRoom(clientId, rawCode) {
  var cid = sanitizeClientId_(clientId);
  var code = sanitizeRoomCode_(rawCode);
  return withLock_(function () {
    removeFromQueue_(cid);
    var room = code ? getRoom_(code) : findRoomOfPlayer_(cid);
    if (room) leaveRoomInternal_(room, cid);
    return { ok: true };
  });
}

function setRoomReady(clientId, rawCode, ready) {
  var cid = sanitizeClientId_(clientId);
  var code = sanitizeRoomCode_(rawCode);
  return withLock_(function () {
    var room = getRoom_(code);
    if (!room) return { ok: false, message: 'ルームが見つかりません' };
    if (room.phase !== 'WAITING') return { ok: true, room: sanitizeRoomForClient_(room) };
    for (var i = 0; i < room.players.length; i++) {
      if (room.players[i].id === cid) {
        room.players[i].ready = !!ready;
        room.players[i].lastSeen = Date.now();
      }
    }
    if (room.players.length === 2 && room.players[0].ready && room.players[1].ready) {
      beginCountdown_(room);
    } else {
      saveRoom_(room);
    }
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

function startRoom(clientId, rawCode) {
  var cid = sanitizeClientId_(clientId);
  var code = sanitizeRoomCode_(rawCode);
  return withLock_(function () {
    var room = getRoom_(code);
    if (!room) return { ok: false, message: 'ルームが見つかりません' };
    if (room.hostId !== cid) return { ok: false, message: 'ホストのみ開始できます' };
    if (room.players.length < 2) return { ok: false, message: '対戦相手が揃うまでお待ちください' };
    if (room.phase === 'WAITING') {
      beginCountdown_(room);
    }
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

function requestRematch(clientId, rawCode) {
  var cid = sanitizeClientId_(clientId);
  var code = sanitizeRoomCode_(rawCode);
  return withLock_(function () {
    var room = getRoom_(code);
    if (!room) return { ok: false, message: 'ルームが見つかりません' };
    if (room.phase !== 'FINISHED') return { ok: true, room: sanitizeRoomForClient_(room) };
    for (var i = 0; i < room.players.length; i++) {
      if (room.players[i].id === cid) {
        room.players[i].rematchReady = true;
        room.players[i].lastSeen = Date.now();
      }
    }
    if (room.players.length === 2 && room.players[0].rematchReady && room.players[1].rematchReady) {
      beginCountdown_(room);
    } else {
      saveRoom_(room);
    }
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

function sendRoomChat(clientId, rawCode, name, text) {
  var cid = sanitizeClientId_(clientId);
  var code = sanitizeRoomCode_(rawCode);
  var cleanText = sanitizeChatText_(text);
  if (!cleanText) return { ok: false };
  return withLock_(function () {
    var room = getRoom_(code);
    if (!room) return { ok: false, message: 'ルームが見つかりません' };
    if (!room.chat) room.chat = [];
    room.chat.push({
      id: Utilities.getUuid(),
      senderId: cid,
      senderName: sanitizeName_(name),
      text: cleanText,
      timestamp: Date.now()
    });
    if (room.chat.length > MAX_CHAT) room.chat = room.chat.slice(-MAX_CHAT);
    saveRoom_(room);
    return { ok: true, room: sanitizeRoomForClient_(room) };
  });
}

/* ===========================
 * 対戦中の状態同期 / 攻撃配送
 * =========================== */

function syncRoom(payload) {
  if (!payload || typeof payload !== 'object') return { ok: false };
  var cid = sanitizeClientId_(payload.clientId);
  var code = sanitizeRoomCode_(payload.code);
  return withLock_(function () {
    touchPresence_(cid, payload.name || 'プレイヤー');
    var room = getRoom_(code);
    if (!room) return { ok: false, message: 'ルームが終了しました' };

    var now = Date.now();
    var me = null;
    var opp = null;
    for (var i = 0; i < room.players.length; i++) {
      if (room.players[i].id === cid) me = room.players[i];
      else opp = room.players[i];
    }
    if (!me) return { ok: false, message: 'ルームに参加していません' };

    me.lastSeen = now;
    me.connected = true;
    if (payload.name) me.name = sanitizeName_(payload.name, me.name);

    advanceCountdownIfReady_(room);

    // 相手の長期切断チェック
    if (opp && (room.phase === 'PLAYING' || room.phase === 'COUNTDOWN')) {
      if (now - (opp.lastSeen || now) > DISCONNECT_GRACE_MS) {
        finishMatch_(room, me.id, 'DISCONNECT');
      }
    }

    var incomingAttacks = [];
    if (room.matchId && payload.matchId === room.matchId && room.phase === 'PLAYING') {
      if (typeof payload.board === 'string') me.board = sanitizeBoard_(payload.board);
      if (payload.activePiece !== undefined) me.activePiece = payload.activePiece;
      if (payload.holdPiece !== undefined) me.holdPiece = payload.holdPiece;
      if (payload.pendingGarbage !== undefined) {
        me.pendingGarbage = Math.max(0, Math.min(40, Math.floor(Number(payload.pendingGarbage) || 0)));
      }
      if (payload.stats) me.stats = sanitizeStats_(payload.stats);
      if (payload.lastCallout !== undefined) {
        me.lastCallout = payload.lastCallout ? String(payload.lastCallout).slice(0, 32) : null;
      }

      // 送信攻撃のべき等処理 -> 相手の待機キューへ積む
      if (!room.seenAttackIds) room.seenAttackIds = [];
      if (!room.pendingAttacks) room.pendingAttacks = {};
      if (Array.isArray(payload.outgoingAttacks) && opp && me.alive && opp.alive) {
        for (var a = 0; a < payload.outgoingAttacks.length; a++) {
          var atk = payload.outgoingAttacks[a];
          if (!atk || typeof atk.id !== 'string') continue;
          if (room.seenAttackIds.indexOf(atk.id) !== -1) continue;
          room.seenAttackIds.push(atk.id);
          if (room.seenAttackIds.length > 200) room.seenAttackIds = room.seenAttackIds.slice(-200);
          var lines = Math.max(0, Math.min(20, Math.floor(Number(atk.lines) || 0)));
          if (lines <= 0) continue;
          if (Math.random() > 0.7) {
            room.lastHoleCol = Math.floor(Math.random() * BOARD_COLS);
          }
          if (!room.pendingAttacks[opp.id]) room.pendingAttacks[opp.id] = [];
          room.pendingAttacks[opp.id].push({
            id: atk.id,
            fromPlayerId: me.id,
            fromName: me.name,
            lines: lines,
            holeCol: room.lastHoleCol,
            timestamp: now
          });
        }
      }

      // 自分宛のお邪魔ラインを取り出して返す
      if (room.pendingAttacks && Array.isArray(room.pendingAttacks[cid]) && room.pendingAttacks[cid].length > 0) {
        incomingAttacks = room.pendingAttacks[cid];
        room.pendingAttacks[cid] = [];
      }

      // トップアウト判定
      if (payload.toppedOut && me.alive) {
        me.alive = false;
        if (opp && opp.alive) {
          finishMatch_(room, opp.id, 'TOPOUT');
        } else {
          finishMatch_(room, null, 'DRAW');
        }
      }
    }

    saveRoom_(room);
    return {
      ok: true,
      room: sanitizeRoomForClient_(room),
      incomingAttacks: incomingAttacks
    };
  });
}

/* ===========================
 * ソロ 共有ランキング API
 * =========================== */

function getRanking() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty(RANKING_KEY);
    if (!raw) return [];
    var list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function submitScore(name, score, lines, level) {
  return withLock_(function () {
    var safeName = sanitizeName_(name, '名無し');
    var safeScore = Math.max(0, Math.min(99999999, Math.floor(Number(score) || 0)));
    var safeLines = Math.max(0, Math.min(99999, Math.floor(Number(lines) || 0)));
    var safeLevel = Math.max(1, Math.min(99, Math.floor(Number(level) || 1)));

    var list = getRanking();
    var dateStr = '';
    try {
      dateStr = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
    } catch (e) {
      dateStr = '';
    }

    list.push({
      name: safeName,
      score: safeScore,
      lines: safeLines,
      level: safeLevel,
      date: dateStr
    });
    list.sort(function (a, b) { return b.score - a.score; });
    var trimmed = list.slice(0, MAX_RANKING);
    PropertiesService.getScriptProperties().setProperty(RANKING_KEY, JSON.stringify(trimmed));
    return trimmed;
  });
}

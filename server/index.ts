import { createServer } from 'http';
import { Server } from 'socket.io';
import type { ClientEvents, MetaBonusPayload, ServerEvents } from '../shared/types';
import { ROOM_CODE_LENGTH, isPlayerClass, isDifficultyId, isBlessingId, isGameModeId, isTitleId, MAX_BOTS, isBotId } from '../shared/types';
import { GameRoom } from './GameRoom';
import { StateStream } from './StateStream';
import { getArchivedRun } from './RunArchive'; // [leaderboard]
import { isRunId } from '../shared/types'; // [leaderboard]
import { RESTART_NOTICE_MS } from '../shared/types'; // [resume]
import { parseCheckpoint } from './RunCheckpoint'; // [resume]
import { TokenBucket, asRecord, guard } from './SocketGuard'; // [guard]

const PORT = Number(process.env.PORT) || 3001;

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    // Read by the landing page's wake-up poke (src/lib/server-wake.ts) from another origin.
    const allowed = process.env.ALLOWED_ORIGINS?.split(',');
    const origin = req.headers.origin;
    const allow = !allowed ? '*' : origin && allowed.includes(origin) ? origin : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (allow) { headers['Access-Control-Allow-Origin'] = allow; headers.Vary = 'Origin'; }
    res.writeHead(200, headers);
    res.end(JSON.stringify({ status: 'ok', uptime: process.uptime() }));
    return;
  }
  // [leaderboard] Biten seferin özeti, Next'in /api/runs yolu için (sunucudan sunucuya).
  const runMatch = req.method === 'GET' && req.url ? /^\/runs\/([^/?#]+)$/.exec(req.url) : null;
  if (runMatch) {
    const runId = runMatch[1];
    const summary = isRunId(runId) ? getArchivedRun(runId) : undefined;
    res.writeHead(summary ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(summary ?? { error: 'not_found' }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Dungeon Mates Server');
});

const io = new Server<ClientEvents, ServerEvents>(httpServer, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') ?? '*',
    methods: ['GET', 'POST'],
  },
  transports: ['polling', 'websocket'],
  allowUpgrades: true,
  pingInterval: 10000,
  pingTimeout: 20000,
});

const rooms = new Map<string, GameRoom>();

// --- Input Validation ---
const MAX_PLAYER_NAME_LENGTH = 20;
const MIN_PLAYER_NAME_LENGTH = 1;
const PLAYER_NAME_REGEX = /^[a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u4e00-\u9fff\p{L}\s_-]+$/u;

function sanitizePlayerName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
  if (trimmed.length < MIN_PLAYER_NAME_LENGTH) return null;
  if (!PLAYER_NAME_REGEX.test(trimmed)) return null;
  return trimmed;
}

function isValidRoomCode(code: unknown): code is string {
  return typeof code === 'string' && code.length === ROOM_CODE_LENGTH && /^[A-Z0-9]+$/.test(code.toUpperCase());
}

// --- Rate Limiting ---
const RATE_LIMIT_WINDOW_MS = 1000;
const RATE_LIMIT_MAX_EVENTS = 30; // max events per second per socket
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

function checkRateLimit(socketId: string): boolean {
  const now = Date.now();
  let entry = rateLimitMap.get(socketId);
  if (!entry || now > entry.resetTime) {
    entry = { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS };
    rateLimitMap.set(socketId, entry);
    return true;
  }
  entry.count++;
  return entry.count <= RATE_LIMIT_MAX_EVENTS;
}

// [guard] Sohbet ayrıca sınırlı: genel sınır saniyede 30 olay, odadaki herkese yayılan mesaj için çok.
// 5 mesajlık patlama, sonra saniyede bir.
const chatLimiter = new TokenBucket(5, 1);

// Cleanup stale rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of rateLimitMap) {
    if (now > entry.resetTime) rateLimitMap.delete(id);
  }
}, 10000);

const generateRoomCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code: string;
  do {
    code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));
  return code;
};

const handleRoomCleanup = (roomCode: string): void => {
  const room = rooms.get(roomCode);
  if (room) {
    room.destroy();
    rooms.delete(roomCode);
    console.log(`[Room] ${roomCode} destroyed (empty)`);
  }
};

io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  let currentRoomCode: string | null = null;

  socket.on('room:create', guard('room:create', (data) => {
    const { playerName } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    const name = sanitizePlayerName(playerName);
    if (!name) {
      socket.emit('room:error', { message: 'Geçersiz oyuncu adı' });
      return;
    }
    if (currentRoomCode) {
      socket.emit('room:error', { message: 'Zaten bir odadasın' });
      return;
    }

    const roomCode = generateRoomCode();
    const room = new GameRoom(io, roomCode, handleRoomCleanup);
    room.setStateStream(new StateStream(io, roomCode));
    room.isSolo = false;
    rooms.set(roomCode, room);

    const playerId = room.addPlayer(socket, name);
    if (!playerId) return;

    currentRoomCode = roomCode;

    socket.emit('room:created', { roomCode, playerId });
    socket.emit('room:joined', {
      playerId,
      players: room.getAllPlayers(),
    });
    room.sendDifficulty(socket);
    console.log(`[Room] ${roomCode} created by ${name}`);
  }));

  socket.on('room:create_solo', guard('room:create_solo', (data) => {
    const { playerName, bots } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    const name = sanitizePlayerName(playerName);
    if (!name) {
      socket.emit('room:error', { message: 'Geçersiz oyuncu adı' });
      return;
    }
    if (currentRoomCode) {
      socket.emit('room:error', { message: 'Zaten bir odadasın' });
      return;
    }

    const roomCode = generateRoomCode();
    const room = new GameRoom(io, roomCode, handleRoomCleanup);
    room.setStateStream(new StateStream(io, roomCode));
    room.isSolo = true;
    rooms.set(roomCode, room);

    const playerId = room.addPlayer(socket, name);
    if (!playerId) return;

    currentRoomCode = roomCode;

    socket.emit('room:created', { roomCode, playerId });
    socket.emit('room:joined', {
      playerId,
      players: room.getAllPlayers(),
    });
    room.sendDifficulty(socket);

    // Solo: immediately transition to class_select (skip lobby waiting)
    room.skipToClassSelect();
    socket.emit('game:phase_change', { phase: 'class_select' });

    // "Tek Oyna" with company: the same private room, with AI companions in it.
    // Their classes are settled when the run starts, around what the player picks.
    const wanted = typeof bots === 'number' && Number.isFinite(bots)
      ? Math.max(0, Math.min(MAX_BOTS, Math.floor(bots)))
      : 0;
    for (let i = 0; i < wanted; i++) room.addBot(socket.id);

    console.log(`[Room] ${roomCode} created as SOLO by ${name}`);
  }));

  socket.on('room:join', guard('room:join', (data) => {
    const { roomCode, playerName } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    const name = sanitizePlayerName(playerName);
    if (!name) {
      socket.emit('room:error', { message: 'Geçersiz oyuncu adı' });
      return;
    }
    if (currentRoomCode) {
      socket.emit('room:error', { message: 'Zaten bir odadasın' });
      return;
    }
    if (!isValidRoomCode(roomCode)) {
      socket.emit('room:error', { message: 'Geçersiz oda kodu' });
      return;
    }

    const code = roomCode.toUpperCase();
    const room = rooms.get(code);

    if (!room) {
      socket.emit('room:error', { message: 'Oda bulunamadı' });
      return;
    }

    const playerId = room.addPlayer(socket, name);
    if (!playerId) return;

    currentRoomCode = code;

    const allPlayers = room.getAllPlayers();
    socket.emit('room:joined', {
      playerId,
      players: allPlayers,
    });

    room.sendDifficulty(socket);

    const joinedPlayer = allPlayers[playerId];
    if (joinedPlayer) {
      socket.to(code).emit('room:player_joined', { player: joinedPlayer });
    }

    // A friend who arrives while the others are already picking classes has to
    // be told so: phase changes are only broadcast when they happen, and the
    // client starts in `lobby`, so a late joiner was left on the waiting screen.
    // (A reconnect into a running game emits its own phase in addPlayer.)
    if (room.getPhase() === 'class_select') {
      socket.emit('game:phase_change', { phase: 'class_select' });
    }

    console.log(`[Room] ${name} joined ${code}`);
  }));

  // [resume] Sunucu yeniden başladıktan sonra dönen oyuncu: oda varsa olağan katılma (adıyla kahramanını
  // geri alır), yoksa kat başı kaydından aynı kodla kurulur.
  socket.on('room:resume', guard('room:resume', (data) => {
    if (!checkRateLimit(socket.id)) return;
    const name = sanitizePlayerName(data?.playerName);
    if (!name || currentRoomCode || !isValidRoomCode(data?.roomCode)) {
      socket.emit('room:error', { message: 'Oda bulunamadı' });
      return;
    }
    const code = data.roomCode.toUpperCase();
    let room = rooms.get(code);
    if (!room) {
      const parsed = parseCheckpoint(data.blob, data.sig, code);
      if (!parsed || !parsed.cp.heroes.some((h) => !h.bot && h.name === name)) {
        socket.emit('room:error', { message: 'Oda bulunamadı' });
        return;
      }
      room = new GameRoom(io, code, handleRoomCleanup);
      room.setStateStream(new StateStream(io, code));
      if (!room.restoreCheckpoint(parsed.cp, parsed.signed)) {
        room.destroy();
        socket.emit('room:error', { message: 'Oda bulunamadı' });
        return;
      }
      rooms.set(code, room);
      console.log(`[Room] ${code} resumed from checkpoint (floor ${parsed.cp.floor}, ${parsed.signed ? 'signed' : 'unsigned'})`);
    }
    const playerId = room.addPlayer(socket, name);
    if (!playerId) return;
    currentRoomCode = code;
    const phase = room.getPhase();
    if (phase === 'lobby' || phase === 'class_select') {
      // Oda hiç gitmemiş ve sefer başlamamış: olağan katılma (dönüş yolu kendi room:joined'ını yollar).
      socket.emit('room:joined', { playerId, players: room.getAllPlayers() });
      if (phase === 'class_select') socket.emit('game:phase_change', { phase });
    }
    room.sendDifficulty(socket);
    socket.to(code).emit('room:player_joined', { player: room.getAllPlayers()[playerId] });
  }));

  socket.on('room:start', guard('room:start', () => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    if (room.startClassSelect(socket.id)) {
      console.log(`[Room] ${currentRoomCode} moved to class select`);
    }
  }));

  socket.on('room:add_bot', guard('room:add_bot', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    // Optional class; anything else means "fill the missing role".
    const playerClass = isPlayerClass(data?.playerClass) ? data.playerClass : undefined;
    if (room.addBot(socket.id, playerClass)) {
      console.log(`[Room] ${currentRoomCode} bot added (${room.getBotCount()})`);
    }
  }));

  socket.on('room:remove_bot', guard('room:remove_bot', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (typeof data?.botId !== 'string' || data.botId.length > 40 || !isBotId(data.botId)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.removeBot(socket.id, data.botId);
  }));

  socket.on('room:set_difficulty', guard('room:set_difficulty', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    // Never trust the payload: it must be one of the four known tier ids.
    if (!isDifficultyId(data?.difficulty)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSetDifficulty(socket.id, data.difficulty);
  }));

  socket.on('room:set_curses', guard('room:set_curses', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    // The loadout is sanitised on the way in (shared/curses.ts → sanitizeCurses).
    room.handleSetCurses(socket.id, data?.curses);
  }));

  socket.on('room:set_mode', guard('room:set_mode', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    // Never trust the payload: it must be one of the known mode ids.
    if (!isGameModeId(data?.mode)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSetMode(socket.id, data.mode);
  }));

  socket.on('player:set_title', guard('player:set_title', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    // Cosmetic and client-owned (there are no accounts), but it must be a known id.
    const title = data?.title ?? null;
    if (title !== null && !isTitleId(title)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSetTitle(socket.id, title);
  }));

  socket.on('player:select_blessing', guard('player:select_blessing', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (!isBlessingId(data?.blessingId)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSelectBlessing(socket.id, data.blessingId);
  }));

  socket.on('player:class_select', guard('player:class_select', (data) => {
    const { playerClass, meta, cosmetic, profileId } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (!isPlayerClass(playerClass)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    // [guard] meta yalnız nesne olarak geçer; alanları handleClassSelect'te kırpılır.
    const metaBonus = meta !== null && typeof meta === 'object' && !Array.isArray(meta) ? (meta as MetaBonusPayload) : undefined;
    room.handleClassSelect(socket.id, playerClass, metaBonus, cosmetic, profileId); // [leaderboard] profileId
  }));

  socket.on('player:ready', guard('player:ready', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleReady(socket.id);
  }));

  socket.on('state:resync', guard('state:resync', () => {
    if (!currentRoomCode || !checkRateLimit(socket.id)) return;
    rooms.get(currentRoomCode)?.requestKeyframe(socket.id);
  }));

  socket.on('player:input', guard('player:input', (data) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleInput(socket.id, data);
  }));

  socket.on('player:attack', guard('player:attack', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleAttack(socket.id);
  }));

  socket.on('player:use_ability', guard('player:use_ability', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleAbility(socket.id);
  }));

  socket.on('player:use_ultimate', guard('player:use_ultimate', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleUltimate(socket.id);
  }));

  socket.on('player:use_skill2', guard('player:use_skill2', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSkill2(socket.id);
  }));

  socket.on('player:interact', guard('player:interact', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleInteract(socket.id);
  }));

  socket.on('player:select_talent', guard('player:select_talent', (data) => {
    const { talentId } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (typeof talentId !== 'string' || talentId.length > 10) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleSelectTalent(socket.id, talentId);
  }));

  socket.on('player:pick_card', guard('player:pick_card', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const cardId = data?.cardId;
    if (typeof cardId !== 'string' || cardId.length > 32) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handlePickCard(socket.id, cardId);
  }));

  // [loot] Envanterden silah kuşan; yük ve kural GameRoom → LootDirector'da doğrulanır.
  socket.on('player:equip_weapon', guard('player:equip_weapon', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleEquipWeapon(socket.id, data);
  }));

  socket.on('player:pause', guard('player:pause', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handlePause(socket.id, data?.paused === true);
  }));

  socket.on('player:reroll_cards', guard('player:reroll_cards', () => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleRerollCards(socket.id);
  }));

  socket.on('player:buy_item', guard('player:buy_item', (data) => {
    const { itemId } = asRecord(data);
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (typeof itemId !== 'string' || itemId.length > 30) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleBuyItem(socket.id, itemId);
  }));

  socket.on('player:shop_reroll', guard('player:shop_reroll', () => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleShopReroll(socket.id);
  }));

  socket.on('player:pick_path', guard('player:pick_path', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handlePickPath(socket.id, data?.path);
  }));

  socket.on('player:shop_done', guard('player:shop_done', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleShopDone(socket.id);
  }));

  // Chat — rate limited more strictly ([guard] chatLimiter)
  socket.on('chat:send', guard('chat:send', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    const { text } = asRecord(data);
    if (typeof text !== 'string') return;
    if (!chatLimiter.take(socket.id)) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleChat(socket.id, text);
  }));

  // Takım olayı (shared/coop.ts): işaret, söz, zar, oy, bağış. Genel sınırın
  // üstüne CoopDirector kendi jeton kovasını ve beklemelerini uygular.
  socket.on('coop:action', guard('coop:action', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    if (!data || typeof data !== 'object' || typeof data.t !== 'string') return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.handleCoopAction(socket.id, data);
  }));

  // [training] Antrenman paneli (doğrulama GameRoom → sanitizeTrainingAction).
  socket.on('training:action', guard('training:action', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode) return;
    rooms.get(currentRoomCode)?.handleTrainingAction(socket.id, data);
  }));

  // [duel] Takım tercihi (lobi / sınıf seçimi).
  socket.on('duel:set_team', guard('duel:set_team', (data) => {
    if (!checkRateLimit(socket.id)) return;
    if (!currentRoomCode || !data || typeof data !== 'object') return;
    rooms.get(currentRoomCode)?.handleDuelTeam(socket.id, data.team);
  }));

  socket.on('disconnect', guard('disconnect', (reason) => {
    console.log(`[Socket] Disconnected: ${socket.id} (${reason})`);
    chatLimiter.forget(socket.id);

    if (currentRoomCode) {
      const room = rooms.get(currentRoomCode);
      if (room) {
        room.removePlayer(socket.id);
      }
      currentRoomCode = null;
    }
  }));
});

httpServer.listen(PORT, () => {
  console.log(`[Server] Dungeon Mates server running on port ${PORT}`);
});

// --- Graceful Shutdown ---
let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] ${signal} received, shutting down gracefully...`);
  // [resume] Yeni sürüm: oyunculara söyle, istemci kat başı kaydıyla yeni sunucuya döner.
  io.emit('server:restarting', { reason: 'update' });
  setTimeout(() => closeAll(), rooms.size > 0 ? RESTART_NOTICE_MS : 0);
};
const closeAll = () => {
  for (const [code, room] of rooms) {
    room.destroy();
    rooms.delete(code);
  }
  io.close(() => {
    httpServer.close(() => {
      console.log('[Server] Shutdown complete');
      process.exit(0);
    });
  });
  // Force exit after 5s if graceful shutdown hangs
  setTimeout(() => process.exit(1), 5000);
};
// [stable] Bir olay işleyicisindeki ya da zamanlayıcıdaki beklenmedik hata süreci düşürmesin: bütün odalar,
// bütün oyuncular giderdi. Hata günlüğe yazılır, sunucu sürer (odanın kendi tick koruması GameRoom.safeTick).
process.on('uncaughtException', (err) => { console.error('[Server] yakalanmamış hata (sunucu sürüyor)', err); });
process.on('unhandledRejection', (err) => { console.error('[Server] yakalanmamış söz reddi (sunucu sürüyor)', err); });
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// ==========================================
// Dungeon Mates — Oyuncu Adı
//
// The name used to live only in the URL. Solo runs were always "Kahraman",
// "Tekrar Oyna" reset whatever the player had typed, and a friend opening an
// invite link had nowhere to type one at all. One remembered name now serves
// the landing form, solo runs, replays and invite links.
// ==========================================

const STORAGE_KEY = 'dungeon-mates-player-name';

/** Matches the landing input; the server accepts up to 20. */
export const PLAYER_NAME_MAX = 12;

export function cleanPlayerName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, PLAYER_NAME_MAX);
}

/** The remembered name, or '' when there is none (or storage is blocked). */
export function loadPlayerName(): string {
  try {
    return cleanPlayerName(localStorage.getItem(STORAGE_KEY) ?? '');
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  const clean = cleanPlayerName(name);
  if (!clean) return;
  try { localStorage.setItem(STORAGE_KEY, clean); } catch { /* private mode */ }
}

/**
 * [clean-urls] Game URLs carry no name (8 Dec 2026, owner: "?mode=solo&name=Kahraman …
 * pathleri tutarlı yapalım"). The name lives in storage; a tab that entered a room
 * from the landing form keeps a session ticket for that room, so the game page joins
 * at once instead of asking again, and a reload rejoins the same room.
 */
const ENTRY_KEY = 'dungeon-mates-entry';

/** A solo run; with no remembered name the game page asks for one. */
export function soloGameUrl(): string {
  return '/game?mode=solo';
}

/** Saves the name, marks this tab as entering `roomCode` ('new' = create) and gives its URL. */
export function joinGameUrl(roomCode: string, name: string): string {
  savePlayerName(name);
  const room = roomCode === 'new' ? 'new' : roomCode.toUpperCase();
  try { sessionStorage.setItem(ENTRY_KEY, room); } catch { /* private mode */ }
  return `/game?room=${encodeURIComponent(room)}`;
}

/** True when this tab came in through the landing form (or joined) for this room. */
export function hasRoomEntry(roomCode: string | null): boolean {
  if (!roomCode) return false;
  const room = roomCode === 'new' ? 'new' : roomCode.toUpperCase();
  try { return sessionStorage.getItem(ENTRY_KEY) === room; } catch { return false; }
}

/** What an invite carries: the room only — the friend picks their own name. */
export function inviteUrl(origin: string, roomCode: string): string {
  return `${origin}/game?room=${encodeURIComponent(roomCode)}`;
}

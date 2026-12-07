// ==========================================
// Dungeon Mates — gönderilen hareket girdilerinin kaydı (yerel tahmin için)
//
// `useGameSocket.sendInput` her `player:input` gönderişinde sıra numarası,
// yön ve gönderme zamanını buraya yazar; renderer'ın yerel tahmini
// (`renderer/LocalPredict.ts`) sunucunun henüz uygulamadığı girdileri buradan
// yeniden oynatır. Tek socket kuralı bozulmaz: bu yalnız bir halka tampon.
// Sabit tipli diziler, bellek ayırmaz.
// ==========================================

const SIZE = 128;

class InputLog {
  readonly seq = new Int32Array(SIZE);
  readonly t = new Float64Array(SIZE);
  readonly dx = new Float32Array(SIZE);
  readonly dy = new Float32Array(SIZE);
  readonly sprint = new Uint8Array(SIZE);
  /** [predict] The roll (Q) went out with this input. */
  readonly dodge = new Uint8Array(SIZE);
  /** Index of the next write. */
  head = 0;
  n = 0;
  /** [predict] Time of the newest attack press (the swing starts drawing at once). */
  attackAt = -1;
  /** [predict] When the renderer last drew a swing ahead of the server (ms). */
  swingPredAt = -1e9;
  /** [predict] Voices that swing on the same frame (set by the game page). */
  onPredictedSwing: (() => void) | null = null;
  /** [hit-predict] When the renderer last drew a melee impact ahead of the server (ms). */
  impactPredAt = -1e9;
  /** [hit-predict] Voices that impact (tile position; set by the game page). */
  onPredictedImpact: ((x: number, y: number) => void) | null = null;
  private next = 1;

  /** The number the next sent input carries. */
  nextSeq(): number {
    return this.next++;
  }

  record(seq: number, dx: number, dy: number, sprint: boolean, t: number, dodge = false): void {
    const i = this.head;
    this.seq[i] = seq; this.dx[i] = dx; this.dy[i] = dy; this.t[i] = t; this.sprint[i] = sprint ? 1 : 0; this.dodge[i] = dodge ? 1 : 0;
    this.head = (i + 1) % SIZE;
    if (this.n < SIZE) this.n++;
  }

  /** Ring index of the k-th newest entry (0 = newest). */
  at(k: number): number {
    return (this.head + SIZE * 2 - 1 - k) % SIZE;
  }

  reset(): void {
    this.n = 0;
    this.head = 0;
  }
}

export const inputLog = new InputLog();

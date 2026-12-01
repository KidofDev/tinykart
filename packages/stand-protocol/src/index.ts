/**
 * Protocole Realtime du mode stand (docs/backend/STAND.md).
 *
 * Fichier unique, sans dépendance : utilisable dans l'app (Hermes), Node et Deno. Les messages
 * transitent par Supabase Realtime Broadcast, canal privé `stand:<live_session_id>`. Aucun
 * message n'est stocké. Tout message reçu est traité comme non fiable : `decode` le valide
 * strictement (clés connues, bornes, taille) avant usage.
 */

export const TOPIC_PREFIX = 'stand:';
/** Taille maximale du JSON d'un message (octets UTF-8). */
export const MAX_MESSAGE_BYTES = 200;
export const MAX_SECTORS = 12;
export const MAX_TEXT_CHARS = 20;
export const MAX_LAP_N = 1000;
export const MAX_MS = 3_600_000;

/** Cadences (ms) : budget Free de ~400 messages par session suivie. */
export const STATE_INTERVAL_MS = 2000;
export const STAND_MSG_MIN_INTERVAL_MS = 2000;
/** Sans `state` depuis ce délai, le stand affiche « connexion perdue ». */
export const STALE_AFTER_MS = 6000;
export const RESEND_AFTER_MS = 5000;
export const MAX_SENDS = 3;
export const DEDUP_CAPACITY = 32;

export const COMMANDS = ['BOX', 'PLUS2', 'PUSH', 'SLOW', 'OK', 'LAST', 'TXT'] as const;
export type Command = (typeof COMMANDS)[number];

/** pilote → stand : état courant. `run` : 1 en piste, 0 à l'arrêt. */
export interface StateMsg {
  n: number;
  el: number;
  last: number | null;
  best: number | null;
  run: 0 | 1;
}
/** pilote → stand : tour terminé. `s` secteurs (ms, null = manqué), `b` meilleur tour, `d` écart au meilleur. */
export interface LapMsg {
  n: number;
  ms: number;
  s: (number | null)[];
  b: boolean;
  d: number | null;
}
/** stand → pilote : consigne. `t` seulement avec `TXT`. */
export interface CommandMsg {
  id: string;
  c: Command;
  t?: string;
}
/** pilote → stand : accusé de réception d'une consigne. */
export interface AckMsg {
  id: string;
}
/** stand → pilote : redemande un `state`. */
export type HelloMsg = Record<string, never>;
/** pilote → stand : fin de session. */
export type EndMsg = Record<string, never>;

export interface EventMap {
  state: StateMsg;
  lap: LapMsg;
  msg: CommandMsg;
  ack: AckMsg;
  hello: HelloMsg;
  end: EndMsg;
}
export type StandEvent = keyof EventMap;
export const EVENTS = ['state', 'lap', 'msg', 'ack', 'hello', 'end'] as const;

/** Qui a le droit d'émettre quoi (appliqué par l'app ; la RLS ne voit que le canal). */
export const SENDERS: Record<StandEvent, 'driver' | 'stand'> = {
  state: 'driver',
  lap: 'driver',
  ack: 'driver',
  end: 'driver',
  msg: 'stand',
  hello: 'stand',
};

/**
 * S12 — Realtime autorise au niveau du canal (topic + extension), pas de l'événement : tout membre
 * peut techniquement émettre n'importe quoi. Chaque app doit donc **ignorer** un message émis par
 * le mauvais rôle : un stand ne peut pas se faire passer pour le pilote (faux tours), et inversement.
 * `role` = le rôle de celui qui REÇOIT : il n'accepte que les événements de l'autre rôle.
 */
export function acceptsEvent(receiver: 'driver' | 'stand', event: string): boolean {
  if (!Object.hasOwn(SENDERS, event)) return false; // pas de recherche dans le prototype
  return SENDERS[event as StandEvent] !== receiver;
}

export type Decoded<E extends StandEvent> =
  { ok: true; value: EventMap[E] } | { ok: false; error: string };

// ---------------------------------------------------------------- topic

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function topicFor(liveSessionId: string): string {
  if (!UUID_RE.test(liveSessionId)) throw new Error('invalid live session id');
  return TOPIC_PREFIX + liveSessionId;
}

/** `stand:<uuid>` → uuid, sinon null. */
export function parseTopic(topic: string): string | null {
  if (!topic.startsWith(TOPIC_PREFIX)) return null;
  const id = topic.slice(TOPIC_PREFIX.length);
  return UUID_RE.test(id) ? id : null;
}

/** Code d'invitation : 6 caractères sans I, O, 0, 1 (comme `live_sessions.code`). */
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const normalizeCode = (raw: string): string => raw.replace(/[\s-]/g, '').toUpperCase();

// ---------------------------------------------------------------- validation

const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: string[]): boolean =>
  Object.keys(o).every((k) => keys.includes(k));
const ID_RE = /^[0-9a-z]{1,8}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export function byteSize(payload: unknown): number {
  const json = JSON.stringify(payload);
  let n = 0;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

type Validator = (v: Record<string, unknown>) => string | null;

const nullableMs = (v: unknown) => v === null || isInt(v, 1, MAX_MS);

const VALIDATORS: { [E in StandEvent]: Validator } = {
  state: (v) => {
    if (!onlyKeys(v, ['n', 'el', 'last', 'best', 'run'])) return 'unknown key';
    if (!isInt(v.n, 0, MAX_LAP_N)) return 'n';
    if (!isInt(v.el, 0, MAX_MS)) return 'el';
    if (!nullableMs(v.last)) return 'last';
    if (!nullableMs(v.best)) return 'best';
    if (v.run !== 0 && v.run !== 1) return 'run';
    return null;
  },
  lap: (v) => {
    if (!onlyKeys(v, ['n', 'ms', 's', 'b', 'd'])) return 'unknown key';
    if (!isInt(v.n, 1, MAX_LAP_N)) return 'n';
    if (!isInt(v.ms, 1, MAX_MS)) return 'ms';
    if (!Array.isArray(v.s) || v.s.length > MAX_SECTORS || !v.s.every(nullableMs)) return 's';
    if (typeof v.b !== 'boolean') return 'b';
    if (v.d !== null && !isInt(v.d, -MAX_MS, MAX_MS)) return 'd';
    return null;
  },
  msg: (v) => {
    if (!onlyKeys(v, ['id', 'c', 't'])) return 'unknown key';
    if (typeof v.id !== 'string' || !ID_RE.test(v.id)) return 'id';
    if (typeof v.c !== 'string' || !(COMMANDS as readonly string[]).includes(v.c)) return 'c';
    if (v.t !== undefined) {
      if (v.c !== 'TXT') return 't only with TXT';
      if (typeof v.t !== 'string' || v.t.length === 0 || [...v.t].length > MAX_TEXT_CHARS) {
        return 't';
      }
      if (CONTROL_RE.test(v.t)) return 't';
    } else if (v.c === 'TXT') return 't required';
    return null;
  },
  ack: (v) => {
    if (!onlyKeys(v, ['id'])) return 'unknown key';
    return typeof v.id === 'string' && ID_RE.test(v.id) ? null : 'id';
  },
  hello: (v) => (Object.keys(v).length === 0 ? null : 'unknown key'),
  end: (v) => (Object.keys(v).length === 0 ? null : 'unknown key'),
};

/** Valide un message reçu. Ne lève jamais : un message invalide est simplement ignoré. */
export function decode<E extends StandEvent>(event: E, payload: unknown): Decoded<E> {
  if (!Object.hasOwn(VALIDATORS, event)) return { ok: false, error: 'unknown event' };
  const validator = VALIDATORS[event];
  if (!isObj(payload)) return { ok: false, error: 'payload must be an object' };
  const err = validator(payload);
  if (err) return { ok: false, error: err };
  if (byteSize(payload) > MAX_MESSAGE_BYTES) return { ok: false, error: 'too large' };
  return { ok: true, value: payload as unknown as EventMap[E] };
}

/** Prépare un message à émettre ; lève si le message est invalide ou trop gros (bug de l'appelant). */
export function encode<E extends StandEvent>(event: E, payload: EventMap[E]) {
  const r = decode(event, payload);
  if (!r.ok) throw new Error(`invalid ${event}: ${r.error}`);
  return { type: 'broadcast' as const, event, payload: r.value };
}

/** Tour terminé ⇒ message `lap` (ms entiers, écart au meilleur précédent). */
export function lapMessage(
  lap: { n: number; timeMs: number; sectorMs: (number | null)[] },
  isBest: boolean,
  deltaMs: number | null,
): LapMsg {
  return {
    n: lap.n,
    ms: Math.round(lap.timeMs),
    s: lap.sectorMs.slice(0, MAX_SECTORS).map((s) => (s === null ? null : Math.round(s))),
    b: isBest,
    d: deltaMs === null ? null : Math.round(deltaMs),
  };
}

// ---------------------------------------------------------------- fiabilité

/** Identifiant de consigne : 8 caractères base 36. */
export function newCommandId(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += Math.floor(rand() * 36).toString(36);
  return s;
}

/** Côté pilote : ignore une consigne déjà traitée (livraison au moins une fois). */
export class Dedup {
  private readonly ids: string[] = [];
  constructor(private readonly capacity = DEDUP_CAPACITY) {}
  /** `true` si l'id est nouveau (et le mémorise). */
  isNew(id: string): boolean {
    if (this.ids.includes(id)) return false;
    this.ids.push(id);
    if (this.ids.length > this.capacity) this.ids.shift();
    return true;
  }
}

/** Côté stand : renvoie une consigne tant qu'elle n'est pas acquittée (3 envois, tous les 5 s). */
export class Outbox {
  private readonly pending = new Map<string, { msg: CommandMsg; sends: number; at: number }>();

  /** Enregistre et marque comme envoyée à `now`. */
  add(msg: CommandMsg, now: number): CommandMsg {
    this.pending.set(msg.id, { msg, sends: 1, at: now });
    return msg;
  }
  ack(id: string): boolean {
    return this.pending.delete(id);
  }
  /** Consignes à renvoyer maintenant ; celles épuisées sont listées dans `failed`. */
  due(now: number): { resend: CommandMsg[]; failed: CommandMsg[] } {
    const resend: CommandMsg[] = [];
    const failed: CommandMsg[] = [];
    for (const [id, p] of this.pending) {
      if (now - p.at < RESEND_AFTER_MS) continue;
      if (p.sends >= MAX_SENDS) {
        failed.push(p.msg);
        this.pending.delete(id);
      } else {
        p.sends++;
        p.at = now;
        resend.push(p.msg);
      }
    }
    return { resend, failed };
  }
  get size(): number {
    return this.pending.size;
  }
}

/** Pilote : faut-il émettre un `state` maintenant ? Toujours à la minute près à l'arrêt. */
export function shouldSendState(lastSentAt: number | null, now: number, running: boolean): boolean {
  if (lastSentAt === null) return true;
  return now - lastSentAt >= (running ? STATE_INTERVAL_MS : 30_000);
}

/** Stand : l'affichage est-il périmé ? */
export function isStale(lastStateAt: number | null, now: number): boolean {
  return lastStateAt === null || now - lastStateAt > STALE_AFTER_MS;
}

/** Stand : consignes libres limitées à 1 toutes les 2 s. */
export function canSendCommand(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= STAND_MSG_MIN_INTERVAL_MS;
}

/** Reconnexion : 1, 2, 4, 8, 15 s (plafond) avec gigue de ±25 %. */
export function backoffMs(attempt: number, rand: () => number = Math.random): number {
  const base = Math.min(15_000, 1000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.75 + rand() * 0.5));
}

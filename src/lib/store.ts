// 状態：自分、関係リスト、予定、出欠、出席依頼、名前。端末の保存は表示を速くするためだけ（platform.safari）。

import type { Event, Filter } from 'nostr-tools'
import { BLOCKS_KIND, BlockBook } from './blocks'
import { openOwn, sign } from './keys'
import { publish, query, AGGREGATORS, FALLBACK } from './relays'
import { OTHERS_FULL, OWN_FULL, packPlaces, readNew, unpackPlaces, type Places } from './since'
import { newestOf, profileOf, relayList } from './feed'
import type { ProfileLike } from './format'
import { followsOf } from './people'
import { SERVER_LIST_KIND } from './upload'
import { forgetSnapshot, loadSnapshot, saveSnapshot } from './snapshot'
import {
  addDeletion,
  buildDeletion,
  buildEvent,
  buildRsvp,
  collect,
  DELETION,
  emptyDeletions,
  EVENT_KINDS,
  isValidEvent,
  latestRsvps,
  parseCoord,
  RSVP,
  type CalEvent,
  type Draft,
  type Rsvp,
  type RsvpStatus,
} from './nip52'

export interface State {
  me: string | null
  profile: ProfileLike | null
  read: string[]
  write: string[]
  /** 自分の予定と、自分が参加者に入っている・答えた他人の予定 */
  events: Map<string, CalEvent>
  rsvps: Map<string, Rsvp>
  names: Map<string, ProfileLike>
  /** フォロー（kind:3）。参加依頼受信者を選ぶときに読む */
  follows: string[]
  loaded: boolean
}

export const state: State = {
  me: null,
  profile: null,
  read: [],
  write: [],
  events: new Map(),
  rsvps: new Map(),
  names: new Map(),
  follows: [],
  loaded: false,
}

const listeners = new Set<() => void>()
export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
let queued = false
function emit() {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    for (const fn of listeners) fn()
  })
}

const uniq = (xs: string[]) => [...new Set(xs)]
export const readRelays = () => uniq([...state.read, ...state.write, FALLBACK]).slice(0, 12)
export const writeRelays = () => uniq([...state.write, FALLBACK]).slice(0, 10)

// ── ブロックした人（@twig のアプリで共通の一覧。読むだけ） ──────────
const blocks = new BlockBook('calendar', (payload) => openOwn(payload), emit)
export const isBlocked = (pubkey: string) => blocks.has(pubkey)

// ── 端末の保存（鍵ごと） ─────────────────────
const CACHE = (pk: string) => `calendar:cache:${pk}`
let raw: Event[] = []
/** どこまで読んだか（since）。raw と一緒に保存し、一緒に忘れる */
let places: Places = new Map()
const CACHE_MAX = 1500

// 保存しきれずに古い分を落とすときは、どこまで読んだかを残さない（次は、まるごと読む）
const cachedPlaces = () => (raw.length > CACHE_MAX ? [] : packPlaces(places))

function saveCache() {
  if (!state.me) return
  try {
    localStorage.setItem(CACHE(state.me), JSON.stringify({ events: raw.slice(-CACHE_MAX), places: cachedPlaces() }))
  } catch {
    /* いっぱいなら保存しない（表示は読み直せる） */
  }
}

function loadCache(pk: string): Event[] {
  places = new Map()
  try {
    const v = JSON.parse(localStorage.getItem(CACHE(pk)) ?? '[]')
    // 前の版は、イベントの並びだけ
    const saved: unknown[] = Array.isArray(v) ? v : Array.isArray(v?.events) ? v.events : []
    const events = saved.filter((e): e is Event => isValidEvent(e as Event))
    if (events.length === saved.length) places = unpackPlaces(v?.places)
    return events
  } catch {
    return []
  }
}

// 名前・フォロー・リレーは、前回の内容をすぐ出して、裏で読み直す（共通部品 snapshot）。表示を速くするためだけ。
const SNAPSHOT = (pk: string) => `calendar:people:${pk}`
let followsAt = 0
/** この起動でリレーから読んだ名前（保存から出しただけの人は、もう一度読む） */
const freshNames = new Set<string>()

function saveMine() {
  if (!state.me) return
  const { profile, follows, read, write } = state
  saveSnapshot(SNAPSHOT(state.me), { profile, follows, followsAt, read, write, names: [...state.names] })
}

function restoreMine(pk: string) {
  const s = loadSnapshot(SNAPSHOT(pk))
  state.profile = s.profile
  state.follows = s.follows
  followsAt = s.followsAt
  state.read = s.read
  state.write = s.write
  state.names.clear()
  freshNames.clear()
  for (const [k, p] of s.names) state.names.set(k, p)
}

export function forget(pk: string) {
  forgetSnapshot(SNAPSHOT(pk))
  blocks.forget(pk)
  followsAt = 0
  freshNames.clear()
  try {
    localStorage.removeItem(CACHE(pk))
  } catch {
    /* 消せなくても次のサインインで上書きする */
  }
  Object.assign(state, { me: null, profile: null, read: [], write: [], follows: [], loaded: false })
  peopleLoaded = null
  state.events.clear()
  state.rsvps.clear()
  state.names.clear()
  raw = []
  places = new Map()
}

function absorb(events: Event[]) {
  const seen = new Set(raw.map((e) => e.id))
  for (const e of events) if (!seen.has(e.id) && isValidEvent(e)) (raw.push(e), seen.add(e.id))
  rebuild()
}

function rebuild() {
  const me = state.me
  if (!me) return
  const dels = emptyDeletions()
  for (const e of raw) addDeletion(dels, e)
  state.events = collect(raw, dels)
  state.rsvps = latestRsvps(raw, me)
  emit()
}

// ── 読む ─────────────────────────────
/** 予定の削除かもしれないもの。種類（k）が書いてあって、予定ではない削除（投稿など）は、端末に残さない。 */
const mayDelete = (e: Event) => {
  const kinds = e.tags.filter((t) => t[0] === 'k').map((t) => Number(t[1]))
  return !kinds.length || kinds.some((k) => EVENT_KINDS.includes(k)) || e.tags.some((t) => t[0] === 'a' && EVENT_KINDS.includes(parseCoord(t[1] ?? '')?.kind ?? 0))
}

let lastLoad = 0

export function start(pk: string) {
  state.me = pk
  blocks.start(pk)
  restoreMine(pk)
  raw = loadCache(pk)
  rebuild()
}

export async function load() {
  const me = state.me
  if (!me) return
  lastLoad = Date.now()
  // フォロー（kind:3）も一緒に読む：写真を読み込んでよい人を決めるため（foundation.family）
  const meta = await query(AGGREGATORS, { kinds: [0, 3, 10002], authors: [me] }, 4000)
  if (state.me !== me) return
  const valid = meta.filter(isValidEvent)
  // 読めなかったものは、前回の内容を残す
  state.profile = profileOf(newestOf(valid, me, 0)) ?? state.profile
  const contacts = newestOf(valid, me, 3)
  if (contacts && contacts.created_at >= followsAt) {
    state.follows = followsOf(contacts).slice(0, 2000)
    followsAt = contacts.created_at
  }
  const list = newestOf(valid, me, 10002)
  if (list) {
    const rl = relayList(list)
    state.read = rl.read
    state.write = rl.write
  }
  saveMine()
  emit()

  const relays = readRelays()
  // 前に読んだところより新しい分だけを読む（since）
  const have = new Map(raw.map((e) => [e.id, e]))
  const read = (name: string, filter: Filter, every: number, maxWait: number) =>
    readNew(relays, { name, filter, every, maxWait }, places, (id) => have.get(id))
  const [mine, invited, blocked] = await Promise.all([
    read('mine', { kinds: [...EVENT_KINDS, RSVP, DELETION], authors: [me], limit: 1000 }, OWN_FULL, 6000),
    read('invited', { kinds: EVENT_KINDS, '#p': [me], limit: 500 }, OTHERS_FULL, 6000),
    query(relays, { kinds: [BLOCKS_KIND], authors: [me] }, 5000),
  ])
  if (state.me !== me) return
  blocks.take(blocked.filter(isValidEvent))
  absorb([...mine.events.filter((e) => e.pubkey === me), ...invited.events])

  // 答えた他人の予定で、まだ手元にないもの
  const missing = [...state.rsvps.keys()].filter((c) => !state.events.has(c))
  const byAuthor = new Map<string, string[]>()
  for (const c of missing) {
    const p = parseCoord(c)
    if (p) byAuthor.set(p.pubkey, [...(byAuthor.get(p.pubkey) ?? []), p.d])
  }
  const more = await Promise.all(
    [...byAuthor].map(([author, ds]) => query(relays, { kinds: EVENT_KINDS, authors: [author], '#d': ds }, 5000)),
  )
  // 他人の予定の削除（作者自身の kind:5）
  const authors = uniq([...state.events.values()].map((e) => e.pubkey).filter((p) => p !== me))
  // 相手が増えたら、名前が変わるので、まるごと読む
  const whose = authors.map((p) => p.slice(0, 16)).sort().join()
  const dels = authors.length ? await read(`dels:${whose}`, { kinds: [DELETION], authors, limit: 500 }, OTHERS_FULL, 5000) : null
  if (state.me !== me) return
  absorb([...more.flat(), ...(dels?.events.filter(mayDelete) ?? [])])
  // 取り込んでから進める
  for (const [key, p] of [mine, invited, dels].flatMap((x) => [...(x?.places ?? [])])) places.set(key, p)
  for (const key of places.keys()) if (key.startsWith('dels:') && !key.startsWith(`dels:${whose} `)) places.delete(key)
  state.loaded = true
  saveCache()
  emit()
  void loadNames()
}

/** 数分たって戻ってきたら読み直す。 */
export function refreshIfStale() {
  if (state.me && Date.now() - lastLoad > 60_000) void load()
}

/** 参加者と作った人の名前と写真の URL（写真を読み込むのは mayLoadPicture の人だけ）。 */
async function loadNames() {
  const pks = uniq([...state.events.values()].flatMap((e) => [e.pubkey, ...e.participants.map((p) => p.pubkey)]))
    .filter((p) => !freshNames.has(p))
    .slice(0, 300)
  if (!pks.length) return
  const got = (await query(AGGREGATORS, { kinds: [0], authors: pks }, 4000)).filter(isValidEvent)
  for (const pk of pks) {
    const p = profileOf(newestOf(got, pk, 0))
    if (p) (state.names.set(pk, p), freshNames.add(pk))
  }
  saveMine()
  emit()
}

/** 名前を読む（まだ知らない人だけ、まとめて）。 */
async function fetchNames(pubkeys: string[]) {
  const pks = uniq(pubkeys).filter((p) => !freshNames.has(p))
  for (let i = 0; i < pks.length && i < 1500; i += 300) {
    const chunk = pks.slice(i, i + 300)
    const got = (await query(AGGREGATORS, { kinds: [0], authors: chunk }, 4000)).filter(isValidEvent)
    for (const pk of chunk) {
      const p = profileOf(newestOf(got, pk, 0))
      if (p) (state.names.set(pk, p), freshNames.add(pk))
    }
    saveMine()
    emit()
  }
}

let peopleLoaded: Promise<void> | null = null

/** 参加依頼受信者の候補：これまで予定に入れた人、フォロー。開いたときに一度だけ読む。 */
export function loadPeople(): Promise<void> {
  const me = state.me
  if (!me) return Promise.resolve()
  peopleLoaded ??= (async () => {
    const got = (await query([...AGGREGATORS, ...readRelays()], { kinds: [3], authors: [me] }, 4000)).filter(isValidEvent)
    if (state.me !== me) return
    // 読めなかったときや、保存より古い版しか返らなかったときは、前回の一覧を残す
    const list = newestOf(got, me, 3)
    if (list && list.created_at >= followsAt) {
      state.follows = followsOf(list).slice(0, 2000)
      followsAt = list.created_at
      saveMine()
    }
    emit()
    await fetchNames(candidates())
  })().catch(() => {
    peopleLoaded = null
  })
  return peopleLoaded
}

/** 候補の並び：自分の予定に入れたことのある人（新しい予定から）、次にフォロー。自分は除く。 */
export function candidates(): string[] {
  const me = state.me
  const past = [...state.events.values()]
    .filter((e) => e.pubkey === me)
    .sort((a, b) => b.created_at - a.created_at)
    .flatMap((e) => e.participants.map((p) => p.pubkey))
  return uniq([...past, ...state.follows]).filter((p) => p !== me && !isBlocked(p))
}

export { fetchNames }

/** 写真を読み込んでよい人：自分と、自分がフォローしている人だけ（foundation.family、招待状と同じ）。 */
export function mayLoadPicture(pubkey: string): boolean {
  return !!state.me && (pubkey === state.me || followSet().has(pubkey))
}
let followCache: { list: string[]; set: Set<string> } | null = null
function followSet(): Set<string> {
  if (followCache?.list !== state.follows) followCache = { list: state.follows, set: new Set(state.follows) }
  return followCache.set
}

/** 添付ファイルの送り先の一覧（kind:10063、ご自身のリレーから）。 */
export async function serverList(): Promise<Event | null> {
  const me = state.me
  if (!me) return null
  const got = (await query(uniq([...readRelays(), ...writeRelays()]), { kinds: [SERVER_LIST_KIND], authors: [me] }, 4000)).filter(
    isValidEvent,
  )
  return newestOf(got, me, SERVER_LIST_KIND)
}

// ── 並べる ─────────────────────────────

/** 見せる予定：自分のもの、参加・未定と答えたもの。不参加と答えていないものは出席依頼。 */
export function visibleEvents(): CalEvent[] {
  const me = state.me
  return [...state.events.values()].filter((e) => {
    if (e.pubkey === me) return true
    const r = state.rsvps.get(e.coord)
    return r?.status === 'accepted' || r?.status === 'tentative'
  })
}

/** 答えていない、これからの出席依頼。ブロックした人からのものは出さない。 */
export function invitations(now = Date.now() / 1000): CalEvent[] {
  const me = state.me
  return [...state.events.values()]
    .filter((e) => e.pubkey !== me && !isBlocked(e.pubkey) && e.participants.some((p) => p.pubkey === me) && !state.rsvps.has(e.coord))
    .filter((e) => (e.allDay ? new Date(e.endDate! + 'T00:00:00').getTime() / 1000 : (e.end ?? e.start!)) > now)
    .sort((a, b) => (a.allDay ? 0 : a.start!) - (b.allDay ? 0 : b.start!))
}

export function statusOf(coord: string): RsvpStatus | null {
  return state.rsvps.get(coord)?.status ?? null
}

// ── 書く（人が押したときだけ） ──────────────────

async function signAndSend(template: Parameters<typeof sign>[0]): Promise<Event> {
  const ev = await sign(template)
  const ok = await publish(writeRelays(), ev)
  if (!ok.length) throw new Error('not delivered')
  absorb([ev])
  saveCache()
  return ev
}

/** 予定を保存する。終日と時刻つきを切り替えたら、元の予定の削除も依頼する。 */
export async function saveEvent(draft: Draft, prev?: CalEvent): Promise<CalEvent> {
  const ev = await signAndSend(buildEvent(draft, prev))
  if (prev && prev.kind !== ev.kind) {
    try {
      await signAndSend(buildDeletion(prev))
    } catch {
      /* 新しい予定は届いている。古いほうは次の保存で消せる */
    }
  }
  const saved = [...state.events.values()].find((e) => e.id === ev.id)
  if (!saved) throw new Error('not parsed')
  return saved
}

export async function deleteEvent(ev: CalEvent) {
  await signAndSend(buildDeletion(ev))
}

export async function answer(ev: CalEvent, status: RsvpStatus) {
  await signAndSend(await buildRsvp(ev, status))
}

/** リンクで開いた予定（手元にないとき）を読む。 */
export async function fetchOne(coord: string, hints: string[] = []): Promise<CalEvent | null> {
  const c = parseCoord(coord)
  if (!c) return null
  const got = await query(uniq([...hints, ...readRelays()]), { kinds: [c.kind], authors: [c.pubkey], '#d': [c.d] }, 5000)
  const dels = await query(uniq([...hints, ...readRelays()]), { kinds: [DELETION], authors: [c.pubkey], '#a': [coord] }, 4000)
  absorb([...got, ...dels].filter((e) => e.pubkey === c.pubkey))
  void loadNames()
  return state.events.get(coord) ?? null
}

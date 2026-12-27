// 動画の情報を消す部分（ポストの tests/unit/video.test.mjs と同じ確かめ方）。MP4 の箱を、ここで小さく組み立てる（絵としては再生できない）
import { describe, expect, it } from 'vitest'
import { prepareFile, uploadErrorText } from '../src/lib/upload'
import { isVideoFile, stripVideo } from '../src/lib/video'

const PLACE = '+35.6812+139.7671/'
type Bytes = Uint8Array<ArrayBuffer>
type Part = string | Bytes
const latin = (s: string): Bytes => Uint8Array.from(s, (c) => c.charCodeAt(0))
const textOf = (b: Bytes) => Array.from(b, (c) => String.fromCharCode(c)).join('')
const cat = (...parts: Part[]): Bytes => {
  const all = parts.map((p) => (typeof p === 'string' ? latin(p) : p))
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of all) (out.set(p, at), (at += p.length))
  return out
}
const u32 = (...values: number[]): Bytes => {
  const out = new Uint8Array(values.length * 4)
  values.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v))
  return out
}
const box = (type: string, ...parts: Part[]): Bytes => {
  const body = cat(...parts)
  return cat(u32(body.length + 8), type, body)
}

/** 1つの列。samples は中身の長さ、chunks は [場所, サンプルの数] の並び */
const track = (id: number, kind: string, samples: number[], chunks: [number, number][], extra: Bytes[] = []) =>
  box(
    'trak',
    box('tkhd', u32(0, 111, 222, id, 0)),
    ...extra,
    box(
      'mdia',
      box('mdhd', u32(0, 111, 222, 600, 600)),
      box('hdlr', u32(0, 0), kind, u32(0, 0, 0)),
      box(
        'minf',
        box(
          'stbl',
          box('stsz', u32(0, 0, samples.length, ...samples)),
          box('stsc', u32(0, chunks.length), ...chunks.map(([, count], i) => u32(i + 1, count, 1))),
          box('stco', u32(0, chunks.length, ...chunks.map(([at]) => at))),
        ),
      ),
    ),
  )

const FTYP = box('ftyp', 'qt  ', u32(0), 'qt  ')
const MDAT = FTYP.length + 8 // 絵と音の本体の始まり
const BODY = 'VIDEO-1GPS-AGPS-BBVIDEO-22GPS-CCC'
const video = (extra: Bytes[] = []) => track(1, 'vide', [7, 8], [[MDAT, 1], [MDAT + 18, 1]], extra)
const places = () => track(2, 'meta', [5, 6, 7], [[MDAT + 7, 2], [MDAT + 26, 1]])
const movie = (...moov: Bytes[]) => cat(FTYP, box('mdat', BODY), box('moov', box('mvhd', u32(0, 111, 222, 600, 600)), ...moov))
const fileOf = (bytes: Bytes, name = 'IMG_0001.MOV', type = 'video/quicktime') => new File([bytes], name, { type })
const outOf = async (blob: Blob): Promise<Bytes> => new Uint8Array(await blob.arrayBuffer())
const strip = async (bytes: Bytes) => outOf((await stripVideo(fileOf(bytes))).blob)

describe('動画の位置情報を消す', () => {
  const tagged = () => cat(movie(video([box('udta', box('\u00a9xyz', PLACE))]), box('udta', box('\u00a9xyz', PLACE)), box('meta', `make Apple ${PLACE}`)), box('uuid', PLACE))

  it('撮影場所と機種の情報は消え、長さと絵の中身は変わらない', async () => {
    const source = tagged()
    expect(textOf(source)).toContain(PLACE)
    const out = await strip(source)
    expect(out.length).toBe(source.length)
    expect(textOf(out)).not.toContain(PLACE)
    expect(textOf(out)).not.toContain('Apple')
    expect(textOf(out)).toContain(BODY)
  })

  it('撮影した日時は 0 になる', async () => {
    const out = await strip(movie(video()))
    for (const name of ['mvhd', 'tkhd', 'mdhd']) {
      const view = new DataView(out.buffer, textOf(out).indexOf(name) + 8)
      expect([view.getUint32(0), view.getUint32(4)]).toEqual([0, 0])
    }
  })

  it('時刻つきの記録の列（場所の軌跡）は、中身も消える。絵の場所は動かない', async () => {
    const out = textOf(await strip(movie(video(), places())))
    expect(out).not.toContain('GPS')
    expect(out).toContain('VIDEO-1')
    expect(out.indexOf('VIDEO-22')).toBe(MDAT + 18)
  })

  it('消せない形は private、動画でないものは read にして止める', async () => {
    await expect(strip(movie(video(), box('cmov', 'x')))).rejects.toMatchObject({ code: 'private' })
    await expect(strip(movie(video(), places(), box('mvex', 'x')))).rejects.toMatchObject({ code: 'private' })
    await expect(strip(latin('memo'))).rejects.toMatchObject({ code: 'read' })
    await expect(strip(cat(FTYP, box('mdat', BODY)))).rejects.toMatchObject({ code: 'read' })
  })

  it('添えるときに消す。大きさとハッシュは、消したあとのもの', async () => {
    const p = await prepareFile(fileOf(tagged()))
    expect(p.name).toBe('IMG_0001.MOV')
    expect(p.type).toBe('video/quicktime')
    const out = await outOf(p.blob)
    expect(textOf(out)).not.toContain(PLACE)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', out))
    expect(p.sha256).toBe([...digest].map((b) => b.toString(16).padStart(2, '0')).join(''))
  })

  it('消せない動画と、読めない形の動画は、添えない。種類がわからなくても、名前で見分ける', async () => {
    const hidden = prepareFile(fileOf(cat(movie(video(), box('cmov', 'x')), box('uuid', PLACE))))
    await expect(hidden).rejects.toMatchObject({ code: 'private' })
    await expect(prepareFile(fileOf(latin(PLACE), 'a.webm', 'video/webm'))).rejects.toMatchObject({ code: 'video' })
    await expect(prepareFile(fileOf(latin(PLACE), 'a.3gp', ''))).rejects.toMatchObject({ code: 'video' })
    expect(uploadErrorText(await hidden.catch((e: unknown) => e))).toBe('この動画からは、撮影場所などの情報を消せませんでした。ほかの動画を選んでください。')
  })

  it('動画かどうか', () => {
    expect(isVideoFile({ type: 'video/mp4', name: 'a' })).toBe(true)
    expect(isVideoFile({ type: 'image/jpeg', name: 'a.mov' })).toBe(false)
    expect(isVideoFile({ type: '', name: 'IMG_1.MOV' })).toBe(true)
    expect(isVideoFile({ type: 'application/octet-stream', name: 'a.mkv' })).toBe(true)
    expect(isVideoFile({ type: '', name: 'memo.txt' })).toBe(false)
  })
})

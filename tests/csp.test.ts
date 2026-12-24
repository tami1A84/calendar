import { describe, expect, it } from 'vitest'
// 型のない node:fs は使わない（Vercel のビルドの tsc には @types/node がない）。Vite の ?raw で読む
import raw from '../vercel.json?raw'

const csp = (() => {
  const v = JSON.parse(raw)
  const h = v.headers.flatMap((x: { headers: { key: string; value: string }[] }) => x.headers).find((x: { key: string }) => x.key === 'Content-Security-Policy')
  return Object.fromEntries(h.value.split(';').map((d: string) => d.trim().split(/\s+/)).map(([k, ...v]: string[]) => [k, v]))
})()

describe('CSP', () => {
  it('添付の写真を描き直すため、img-src に blob:（upload.ts の stripImage）', () => {
    expect(csp['img-src']).toContain('blob:')
  })
  it('Blossom への送信と NIP-05 の確認のため、connect-src に https:', () => {
    expect(csp['connect-src']).toEqual(expect.arrayContaining(['wss:', 'https:']))
  })
})

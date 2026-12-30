// サーバー（api/ics.ts）からつないでよいリレーか。/ics/ はだれでも呼べて、つなぐ先は naddr や相手の関係リストに書いてあるので、
// 外から見えるリレーだけに絞る。IP アドレス、名前が一つだけのホスト、内側の名前、ふつうと違うポートへはつながない（ポストの記事のページと同じ）。
export function isPublicRelay(url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  const host = u.hostname.replace(/\.+$/, '')
  if (u.protocol !== 'wss:' || u.port) return false
  if (host.startsWith('[') || /^[\d.]+$/.test(host) || !host.includes('.')) return false
  return !/\.(local|localhost|internal|home|lan|arpa)$/.test(host)
}

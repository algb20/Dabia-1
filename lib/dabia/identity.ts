// ═══════════════════════════════════════════════════════════════════════════
// هويّة واحدة قد يحملها أكثر من صفّ في جدول users — منطق نقيّ بلا شبكة
//
// Measured in production: one Pioneer held five `users` rows, four of them
// sharing a single pi_uid. Every lookup used .maybeSingle(), which treats two
// matches as an error and returns null — so the server answered "Unauthorized"
// to somebody who had just proved who they were, and their own posts could be
// neither edited nor deleted.
//
// A Pi uid is also per-app: registering the app again in the Developer Portal
// gives the same person a new uid, hence a new row, leaving everything they
// wrote before under the old one.
// ═══════════════════════════════════════════════════════════════════════════

export type AccountRow = { id: number | string; pi_uid?: string | null; username?: string | null }

/**
 * The account a verified uid acts as: the OLDEST row.
 * Rows are inserted from the client, so a stranger can add a later row that
 * quotes somebody else's uid. Newest-wins would hand them that identity.
 */
export function pickAccount<T extends AccountRow>(rows: T[] | null | undefined): T | null {
  if (!rows?.length) return null
  return rows.reduce((a, b) => (Number(b.id) < Number(a.id) ? b : a))
}

/**
 * Every row belonging to one verified Pioneer, as id strings.
 * `username` must be the one Pi returned for the token, never the one stored
 * in our table: Pi usernames are unique and cannot be chosen by the caller,
 * ours can be edited. Rows with no pi_uid never came from Pi and are not
 * matched by name.
 */
export function linkedAccountIds(rows: AccountRow[] | null | undefined, uid: string, username: string | null): string[] {
  if (!uid) return []
  const ids = new Set<string>()
  for (const r of rows ?? []) {
    if (!r.pi_uid) continue
    if (r.pi_uid === uid || (!!username && r.username === username)) ids.add(String(r.id))
  }
  return [...ids]
}

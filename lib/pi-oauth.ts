// ═══════════════════════════════════════════════════════════════════════════
// Pi Sign-In — الدخول بحساب Pi من متصفّح عادي (خارج Pi Browser)
//
// Still Pi authentication, so it stays inside the "Pi login only" listing
// rule. OAuth implicit flow is the only one Pi supports today: there is a
// client_id and no secret, which is why it can sit in the source.
// https://developers.minepi.com/docs/use-native-features/PiSignIn
// ═══════════════════════════════════════════════════════════════════════════
const AUTHORIZE_URL = "https://accounts.pinet.com/oauth/authorize"
const STATE_KEY = "pi_oauth_state"

export const PI_CLIENT_ID = process.env.NEXT_PUBLIC_PI_CLIENT_ID || "whQZoARVaY6sEcfYimKQ5A6JQgyBc_zGHXsiy4C_X2U"

/** Must match, character for character, a Redirect URI saved in the Developer Portal. */
export const PI_CALLBACK_PATH = "/signin/callback"

export function buildAuthorizeUrl(origin: string, state: string): string {
  const q = new URLSearchParams({
    response_type: "token",
    client_id: PI_CLIENT_ID,
    redirect_uri: `${origin}${PI_CALLBACK_PATH}`,
    scope: "username",
    state,
  })
  return `${AUTHORIZE_URL}?${q}`
}

export function startPiSignIn(): void {
  const state = crypto.randomUUID()
  sessionStorage.setItem(STATE_KEY, state)
  window.location.href = buildAuthorizeUrl(window.location.origin, state)
}

/** Reads and clears the state this tab started with: one use only. */
export function takeExpectedState(): string | null {
  const s = sessionStorage.getItem(STATE_KEY)
  sessionStorage.removeItem(STATE_KEY)
  return s
}

export type CallbackResult = { ok: true; token: string; expiresIn: number | null } | { ok: false; reason: string }

/** Pi answers in the URL fragment, which the browser never sends to a server. */
export function parseCallback(hash: string, expectedState: string | null): CallbackResult {
  const q = new URLSearchParams(hash.replace(/^#/, ""))
  // State first: a response this tab did not ask for is not trusted for anything.
  if (!expectedState || q.get("state") !== expectedState) {
    return { ok: false, reason: "This sign-in link has expired or was opened in another tab. Please start again." }
  }
  const error = q.get("error")
  if (error === "access_denied" || error === "cancelled") return { ok: false, reason: "Sign-in was cancelled." }
  if (error === "expired") return { ok: false, reason: "The sign-in request expired. Please start again." }
  if (error) return { ok: false, reason: "Pi could not complete the sign-in. Please try again." }
  const token = q.get("access_token")
  if (!token) return { ok: false, reason: "Pi did not return a sign-in. Please try again." }
  const exp = Number(q.get("expires_in"))
  return { ok: true, token, expiresIn: Number.isFinite(exp) && exp > 0 ? exp : null }
}

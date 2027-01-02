// نداء أدوات المتجر والمشتري من المتصفّح. الخطأ يعود بنصّه ليُعرض، لا يُبتلع.
import { buildAuthHeaders } from "@/lib/dabia/auth-headers"

export type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string }

async function call<T>(path: string, action: string, payload: object): Promise<ApiResult<T>> {
  try {
    const r = await fetch(path, { method: "POST", headers: await buildAuthHeaders(), body: JSON.stringify({ action, ...payload }) })
    const out = await r.json().catch(() => null)
    if (r.ok && out?.ok) return out
    return { ok: false, error: out?.error || "Something went wrong. Please try again." }
  } catch { return { ok: false, error: "No connection. Check your internet and try again." } }
}
export const storeApi = <T = {}>(action: string, payload: object = {}) => call<T>("/api/dabia/store", action, payload)
export const adminApi = <T = {}>(action: string, payload: object = {}) => call<T>("/api/dabia/admin", action, payload)

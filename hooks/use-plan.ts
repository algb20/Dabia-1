"use client"
import useSWR from "swr"
import { buildAuthHeaders } from "@/lib/dabia/auth-headers"
import type { CurrentPlan } from "@/lib/dabia/checkout"

const post = async (url: string, body: object = {}) => {
  const r = await fetch(url, { method: "POST", headers: await buildAuthHeaders(), body: JSON.stringify(body) })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

/** باقة صاحب الجلسة. لا تُطلب للزائر. */
export function usePlan(userId?: string | number | null) {
  const { data, mutate } = useSWR<CurrentPlan | null>(userId ? ["dabia-plan", String(userId)] : null,
    async () => (await post("/api/dabia/subscriptions")).subscription ?? null, { revalidateOnFocus: false })
  return { plan: data ?? null, refresh: mutate }
}

/** الخادم وحده يقرّر من هو المشرف؛ هذه للعرض فقط. undefined = لم يُعرف بعد. */
export function useIsAdmin(userId?: string | number | null): boolean | undefined {
  const { data, error } = useSWR<boolean>(userId ? ["dabia-admin", String(userId)] : null,
    async () => !!(await post("/api/dabia/admin", { action: "me" })).admin, { revalidateOnFocus: false })
  return error ? false : data
}

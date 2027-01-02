"use client"
import { useCallback, useEffect, useState } from "react"
import { connectPush, disconnectPush, pushState, type PushState } from "@/lib/dabia/push-client"

export function usePush() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => { pushState().then(setState) }, [])
  const set = useCallback(async (on: boolean) => {
    setBusy(true); setFailed(false)
    try { setState(on ? await connectPush(true) : await disconnectPush()) }
    catch { setFailed(true); setState(await pushState()) }
    setBusy(false)
  }, [])
  return { state, busy, failed, set }
}

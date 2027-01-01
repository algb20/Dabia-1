"use client"
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { useUserAuth } from "@/hooks/use-user-auth"
import { deleteAccount, deleteAllMyPosts } from "@/lib/dabia/db"
import { X, Loader2, CheckCircle2, AlertCircle, ShieldCheck, LogOut, Trash2, MessageSquareX } from "lucide-react"
import SignedOut from "@/components/signed-out"

export default function SecurityPage() {
  useDabiaTranslation()
  const router = useRouter()
  const { user, logout } = useUserAuth()
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [clearing, setClearing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (!user) return (
    <SignedOut
      icon={ShieldCheck}
      title="Security"
      description="Your Pi link, your posts and your account, in one place."
      points={["Check that your account is linked to Pi", "Delete your posts, or your whole account"]}
    />
  )

  const handleDeletePosts = async () => {
    if (!window.confirm("Delete every post you have published? This cannot be undone.")) return
    setError(""); setNotice(""); setClearing(true)
    const n = await deleteAllMyPosts()
    setClearing(false)
    if (n === null) setError("Could not delete your posts. Open Dabia in Pi Browser, sign in, and try again.")
    else setNotice(n === 0 ? "You have no posts to delete." : `Deleted ${n} post${n === 1 ? "" : "s"}.`)
  }

  const handleDeleteAccount = async () => {
    if (!window.confirm("This will permanently delete your account, products, and all data. This cannot be undone. Continue?")) return
    setDeleting(true)
    const ok = await deleteAccount(user.id!)
    setDeleting(false)
    if (ok) { logout() } else { setError("Failed to delete account") }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-3 pt-safe backdrop-blur">
        <button onClick={() => router.back()} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border active:scale-95"><X className="h-4 w-4" /></button>
        <p className="text-sm font-black flex-1">Security</p>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-20">
        {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2.5 text-[12px] text-red-400"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
        {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-2.5 text-[12px] text-emerald-400"><CheckCircle2 className="h-4 w-4 shrink-0" />{notice}</div>}

        {/* معلومات الحساب الأمنية */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
          <p className="text-sm font-bold flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400" />Account Verification</p>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted-foreground">Pi username</span>
            <span className="font-semibold">@{user.username}</span>
          </div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted-foreground">Pi Network ID</span>
            <span className="font-semibold">{user.pi_uid ? "✓ Linked" : "Not linked"}</span>
          </div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted-foreground">Account Status</span>
            <span className={`font-semibold ${user.status === "active" ? "text-emerald-400" : "text-amber-400"}`}>{user.status === "active" ? "Active" : "Pending review"}</span>
          </div>
        </div>

        {/* تسجيل الخروج */}
        <button onClick={() => logout()} className="w-full flex items-center justify-center gap-2 rounded-2xl border border-border py-3 text-sm font-bold">
          <LogOut className="h-4 w-4" />Sign Out
        </button>

        {/* حذف كل المنشورات */}
        <button onClick={handleDeletePosts} disabled={clearing} className="w-full flex items-center justify-center gap-2 rounded-2xl border border-red-400/30 py-3 text-sm font-bold text-red-400 disabled:opacity-50 active:scale-[0.98]">
          {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquareX className="h-4 w-4" />}
          Delete All My Posts
        </button>

        {/* حذف الحساب */}
        <button onClick={handleDeleteAccount} disabled={deleting} className="w-full flex items-center justify-center gap-2 rounded-2xl border border-red-400/20 bg-red-400/5 py-3 text-sm font-bold text-red-400 disabled:opacity-50">
          {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          Delete Account Permanently
        </button>
      </div>
    </div>
  )
}

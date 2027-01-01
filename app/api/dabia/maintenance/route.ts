// مؤقّت: ينفّذ تنظيفاً واحداً محدّداً طلبه صاحب المشروع، ثم يُحذف هذا الملف.
// لا يقبل أي مدخل سوى «معاينة» أو «تنفيذ»، ولا يعمل إلا على قاعدة دابيا.
import { NextRequest, NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { getAdminClient, serviceKeyFingerprint } from "@/lib/dabia/db/admin"

export const dynamic = "force-dynamic"
const TOKEN_SHA256 = "223deadbadec8f3ceb5e4750e908f177a90f6c93b6b8ca33df64287b46ec9876"
const DABIA_HOST = "fjeyhpasqhhqebqmhcmy.supabase.co"
const OWNER_IDS = [1, 2, 3, 5, 15]

export async function POST(req: NextRequest) {
  const given = createHash("sha256").update(req.headers.get("x-maintenance-token") ?? "").digest()
  if (!timingSafeEqual(given, Buffer.from(TOKEN_SHA256, "hex"))) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const admin = getAdminClient()
  if (!admin || new URL(serviceKeyFingerprint().url).host !== DABIA_HOST) return NextResponse.json({ error: "Not the Dabia database" }, { status: 409 })
  const run = (await req.json().catch(() => null))?.run === true

  const owners = await admin.from("users").select("id").in("id", OWNER_IDS).eq("username", "ALjbk")
  const lenovo = await admin.from("products").select("id, name, seller_user_id").eq("id", 31).eq("name", "Lenovo Legen 5 P").maybeSingle()
  const ids = (owners.data ?? []).map(u => Number(u.id))
  if (!ids.includes(15) || !lenovo.data) return NextResponse.json({ error: "Expected rows are missing" }, { status: 409 })

  const posts = await admin.from("posts").select("*").in("user_id", ids)
  const shares = await admin.from("product_shares").select("*").in("user_id", ids)
  const demo = await admin.from("products").select("id, name, active").is("seller_user_id", null).neq("id", 31).order("id")
  if (posts.error || shares.error || demo.error) return NextResponse.json({ error: "Could not read", detail: [posts.error, shares.error, demo.error] }, { status: 502 })
  const seen = new Set<string>()
  const duplicates = demo.data.filter(p => { const again = seen.has(p.name); seen.add(p.name); return again && p.active !== false }).map(p => p.id)
  const postIds = posts.data.map(p => p.id)
  const linked: Record<string, unknown> = {}
  for (const t of ["post_likes", "saved_posts", "post_shares", "mentions"]) {
    const r = await admin.from(t).select("*").in("post_id", postIds)
    linked[t] = r.error ? r.error.message : r.data
  }
  const reposts = await admin.from("posts").select("id, user_id").in("reposted_from", postIds)
  const schema = {
    payouts: !(await admin.from("seller_payouts").select("id").limit(1)).error,
    escrow: !(await admin.from("orders").select("escrow_status, pi_payment_id").limit(1)).error,
    auctions: !(await admin.from("auctions").select("id").limit(1)).error,
  }
  const before = { ids, lenovo: lenovo.data, posts: posts.data, shares: shares.data, duplicates, linked, reposts: reposts.data ?? reposts.error?.message, schema }
  if (!run) return NextResponse.json({ ran: false, ...before })

  const done = {
    posts: await admin.from("posts").delete().in("id", postIds).in("user_id", ids).select("id"),
    shares: await admin.from("product_shares").delete().in("user_id", ids).select("id"),
    hidden: await admin.from("products").update({ active: false }).in("id", duplicates).is("seller_user_id", null).select("id"),
    lenovo: await admin.from("products").update({ seller_user_id: 15 }).eq("id", 31).is("seller_user_id", null).select("id"),
  }
  return NextResponse.json({ ran: true, result: Object.fromEntries(Object.entries(done).map(([k, r]) => [k, r.error ? { error: r.error.message } : r.data?.length])) })
}

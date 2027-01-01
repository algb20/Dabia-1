// صور وفيديو المنتج: القواعد، ثم مسار إذن الرفع المنشور نفسه بشبكة مزيّفة
import { NextRequest } from "next/server"
import { checkUpload, gallery, mediaType, videoTooLong } from "../lib/dabia/media"
import { validateListing } from "../lib/dabia/listing"
import { POST } from "../app/api/dabia/upload/route"
let ok = 0, bad = 0
const t = (n: string, c: boolean, x: unknown = "") => { c ? ok++ : bad++; console.log(c ? "✅" : "❌", n, c ? "" : x) }

t("10.9 ثانية تُقبل", !videoTooLong(10.9)); t("11 ثانية تُرفض", videoTooLong(11))
t("مدّة مجهولة تُرفض", videoTooLong(NaN) && videoTooLong(Infinity) && videoTooLong(0))
t("نوع فارغ يُؤخذ من الامتداد", mediaType("", "CLIP.MP4") === "video/mp4" && mediaType("video/webm;codecs=vp9", "a") === "video/webm")
t("SVG وHTML ممنوعان", "error" in checkUpload("image", "image/svg+xml", 10) && "error" in checkUpload("image", "text/html", 10))
t("فيديو في خانة الصور يُرفض", "error" in checkUpload("image", "video/mp4", 10))
t("الأحجام محدودة", "error" in checkUpload("image", "image/png", 9e6) && "error" in checkUpload("video", "video/mp4", 6e7) && "error" in checkUpload("video", "video/mp4", 0))

const u = (n: number | string) => `https://x/${n}.jpg`
t("الغلاف لا يتكرّر والفيديو أخيراً", gallery(u(1), [u(1), u(2)], "https://x/v.mp4").map(m => m.kind).join() === "image,image,video")
t("رمز بلا صور = معرض فارغ", gallery("📦", null, null).length === 0)
t("رابط javascript لا يُعرض", gallery("📦", ["javascript:alert(1)"], "javascript:alert(1)").length === 0)
const L = (x: any) => validateListing({ name: "a", price: 1, ...x }).map(p => p.field).join()
t("5 صور وفيديو تُقبل", L({ images: [1, 2, 3, 4, 5].map(u), video_url: "https://x/v.mp4" }) === "")
t("6 صور تُرفض", L({ images: [1, 2, 3, 4, 5, 6].map(u) }) === "images"); t("رابط غير https يُرفض", L({ images: ["javascript:1"], video_url: "data:x" }) === "images,video_url")
t("حذف الوسائط مسموح", L({ images: null, video_url: null }) === "")

let signed = ""
globalThis.fetch = (async (input: any) => {
  const url = String(input?.url ?? input); const json = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } })
  if (url.endsWith("/me")) return json({ uid: "seller", username: "maya" })
  if (url.includes("/rest/v1/users")) return json([{ id: 15 }])
  if (url.includes("/upload/sign/")) { signed = url; return json({ url: url.split("/storage/v1")[1] + "?token=TT" }) }
  return json({}, 404)
}) as any
const up = async (body: any, token = "t") => { signed = ""; const r = await POST(new NextRequest("http://x/api/dabia/upload", { method: "POST", headers: token ? { "X-Pi-Token": token } : {}, body: JSON.stringify(body) })); return { s: r.status, b: await r.json() } }
let r = await up({ kind: "video", type: "video/mp4", size: 1000 })
t("بائع Pi يحصل على إذن في مجلّده هو", r.s === 200 && r.b.token === "TT" && /^videos\/15\/[0-9a-f-]{36}\.mp4$/.test(r.b.path), r)
r = await up({ kind: "image", type: "image/jpeg", size: 1000, path: "products/3/other.jpg", userId: 3 })
t("لا يمكن اختيار مجلّد شخص آخر", r.s === 200 && r.b.path.startsWith("products/15/"), r)
r = await up({ kind: "image", type: "image/jpeg", size: 1000 }, ""); t("غير المسجّل يُرفض", r.s === 401 && !signed, r)
r = await up({ kind: "image", type: "image/svg+xml", size: 1000 }); t("الخادم يرفض SVG", r.s === 400 && !signed, r)
console.log(`نجح ${ok} · فشل ${bad}`)
process.exit(bad ? 1 : 0)

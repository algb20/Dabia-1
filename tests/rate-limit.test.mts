import { rateLimit, callerKey, tooMany, LIMITS } from "../lib/dabia/rate-limit"
let pass=0, fail=0
const ok=(n:string,c:boolean)=>{console.log(`${c?"✅":"❌"} ${n}`); c?pass++:fail++}

// 1. يسمح حتى الحدّ ثم يمنع
let allowed=0
for (let i=0;i<15;i++) if (rateLimit("k1", 10, 60_000).ok) allowed++
ok("يسمح بـ10 من 15 بالضبط", allowed===10)

// 2. المفاتيح معزولة
ok("مفتاح آخر غير متأثّر", rateLimit("k2", 10, 60_000).ok)

// 3. Retry-After معقول
const v:any = rateLimit("k1", 10, 60_000)
ok("يعيد Retry-After موجباً", v.ok===false && v.retryAfter>0 && v.retryAfter<=60)

// 4. النافذة تنتهي
const short = () => rateLimit("k3", 2, 120)
short(); short()
ok("ممنوع داخل النافذة", !short().ok)
await new Promise(r=>setTimeout(r,170))
ok("مسموح بعد انتهاء النافذة", short().ok)

// 5. callerKey يفضّل الهوية
const req = new Request("https://x/", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } })
ok("يفضّل الهوية على العنوان", callerKey(req,"user_9")==="id:user_9")
ok("يأخذ أول عنوان موجَّه", callerKey(req)==="ip:1.2.3.4")
ok("يتعامل مع غياب العنوان", callerKey(new Request("https://x/"))==="ip:unknown")

// 6. استجابة 429 صحيحة
const r = tooMany(42)
ok("الحالة 429", r.status===429)
ok("ترويسة Retry-After", r.headers.get("Retry-After")==="42")

// 7. الحدود معقولة
ok("إنشاء الطلب أضيق من القراءة", LIMITS.orderCreate.limit < LIMITS.orderRead.limit)

console.log(`\nنجح ${pass} · فشل ${fail}`)
process.exit(fail?1:0)

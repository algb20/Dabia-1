// Pi Sign-In: رابط التفويض وقراءة الردّ
import { buildAuthorizeUrl, parseCallback, PI_CLIENT_ID } from "../lib/pi-oauth"
let pass = 0, fail = 0
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; console.log(`  ✅ ${name}`) }
  else { fail++; console.log(`  ❌ ${name}\n      توقّعت: ${JSON.stringify(want)}\n      وجدت: ${JSON.stringify(got)}`) }
}
const u = new URL(buildAuthorizeUrl("https://dabia-app.vercel.app", "s1"))
check("نقطة التفويض", u.origin + u.pathname, "https://accounts.pinet.com/oauth/authorize")
check("redirect_uri مطابق للبوابة", u.searchParams.get("redirect_uri"), "https://dabia-app.vercel.app/signin/callback")
check("response_type", u.searchParams.get("response_type"), "token")
check("client_id", u.searchParams.get("client_id"), PI_CLIENT_ID)
check("state", u.searchParams.get("state"), "s1")
check("نجاح", parseCallback("#access_token=T&token_type=Bearer&expires_in=3600&state=s1", "s1"), { ok: true, token: "T", expiresIn: 3600 })
check("بلا expires_in", parseCallback("#access_token=T&state=s1", "s1"), { ok: true, token: "T", expiresIn: null })
check("state مختلف يُرفض ولو معه رمز", parseCallback("#access_token=T&state=evil", "s1").ok, false)
check("بلا state متوقَّع يُرفض", parseCallback("#access_token=T&state=s1", null).ok, false)
check("state غائب من الطرفين يُرفض", parseCallback("#access_token=T", null).ok, false)
check("إلغاء", parseCallback("#error=access_denied&state=s1", "s1"), { ok: false, reason: "Sign-in was cancelled." })
check("ردّ فارغ", parseCallback("", "s1").ok, false)
console.log(`\nنجح ${pass} · فشل ${fail}`)
process.exit(fail ? 1 : 0)

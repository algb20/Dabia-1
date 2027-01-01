// ملف إثبات ملكية النطاق الخاصّ بالتطبيق التجريبي (ليس سرّاً: Pi تقرؤه علناً).
export const dynamic = "force-dynamic"
export const GET = () => new Response(process.env.PI_TESTNET_VALIDATION_KEY?.trim() ?? "", {
  status: process.env.PI_TESTNET_VALIDATION_KEY ? 200 : 404, headers: { "content-type": "text/plain; charset=utf-8" },
})

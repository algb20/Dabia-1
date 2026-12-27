"use client"
// Pi authentication only. The email and password form that stood here was
// removed to meet the Mainnet Listing Requirements — see components/pi-sign-in.tsx
// for the reasoning and why this route still exists.
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"
import PiSignIn from "@/components/pi-sign-in"

export default function LoginPage() {
  useDabiaTranslation() // يُفعِّل ترجمة هذه الصفحة عند فتحها بأي لغة مختارة
  return <PiSignIn mode="signin" />
}

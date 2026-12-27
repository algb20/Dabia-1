"use client"
// Pi authentication only. The previous multi-step flow collected an email, a
// password and an emailed one-time code — all three prohibited for a listed
// Pi app. With Pi there is no separate registration left to perform:
// loginWithPi() creates the account when the uid is new. Account type and
// store details are set afterwards from the seller upgrade flow.
import { useTranslation as useDabiaTranslation } from "@/hooks/use-translation"
import PiSignIn from "@/components/pi-sign-in"

export default function RegisterPage() {
  useDabiaTranslation()
  return <PiSignIn mode="create" />
}

"use client"

import {useEffect} from "react"
import {useSearchParams} from "next/navigation"
import {useRouter} from "@/shared/lib/navigation"
import {useSessionStore} from "@/store/sessionStore"
import {resolveAuthEntryContext,withPartnerEntry} from "@/shared/lib/partner-entry"

export function AuthEntryLoading() {
  return <div role="status" aria-live="polite" className="mx-auto max-w-md px-4 py-12 text-center text-meta text-ink-soft">계정 화면을 준비하고 있어요.</div>
}

// Shared query normalization and guest-only redirect; form bundles remain
// per-route so /login does not load signup/reset form JavaScript and vice versa.
export function useAuthEntryContext(redirectIfSignedIn=false) {
  const query=useSearchParams()
  const router=useRouter()
  const session=useSessionStore(state=>state.session)
  const isInitialLoad=useSessionStore(state=>state.isInitialLoad)
  const {next,partnerSource}=resolveAuthEntryContext({next:query.get("next")??undefined,from:query.get("from")??undefined})

  useEffect(()=>{
    if(redirectIfSignedIn && !isInitialLoad && session)router.replace(withPartnerEntry(next,partnerSource))
  },[redirectIfSignedIn,isInitialLoad,session,next,partnerSource,router])

  return {next,partnerSource,redirectPending:redirectIfSignedIn && (isInitialLoad||!!session),expiredLink:query.get("error_code")==="otp_expired"}
}

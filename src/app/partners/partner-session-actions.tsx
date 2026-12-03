"use client"

import Link from "@/components/kit/NavigationLink"
import { buttonVariants } from "@/components/ui/button"
import {useSessionStore} from "@/store/sessionStore"
import { authEntryHref, withPartnerEntry, type PartnerEntrySource } from "@/shared/lib/partner-entry"
import PartnerActionLink from "./partner-action-link"
import PartnerOnboardingForm from "./partner-onboarding-form"

type Segment = "creator" | "brand"
type Props = {segment:Segment,entry:PartnerEntrySource,sourcePath:"/partners/creators"|"/partners/brands",label:string}

// Public landing HTML is fully cacheable; only these client actions depend on
// the already-shared auth session. Private onboarding records are never SSR'ed.
export function PartnerHeroAction({segment,entry,sourcePath,label}:Props) {
  const user = useSessionStore(state=>state.session)
  const directNext="/recipes/new"
  const directHref=user ? withPartnerEntry(directNext,entry):authEntryHref("/signup",directNext,entry)
  const loginHref=authEntryHref("/login",sourcePath,entry)
  return <>
    <PartnerActionLink href={directHref} segment={segment}
      action={user?"hero_recipe_create_open":"hero_signup_to_recipe"}
      className={buttonVariants({variant:"default",size:"lg",className:"mt-4 w-full"})}>{label}</PartnerActionLink>
    {!user&&<p className="mt-3 text-center text-meta text-ink-soft">이미 계정이 있나요?{" "}
      <PartnerActionLink href={loginHref} segment={segment} action="login_open"
        className="text-ink underline underline-offset-4">로그인</PartnerActionLink></p>}
  </>
}

export function PartnerSetupAction({segment,entry,sourcePath,label}:Props) {
  const user = useSessionStore(state=>state.session)
  const setupNext = segment==="creator"?"/partners/creators/import":sourcePath+"?setup=1#setup"
  const setupButtonClass=buttonVariants({variant:"outline",size:"lg",className:"mt-4 w-full"})
  if (user && segment==="brand") return <PartnerOnboardingForm key={user.id} actorType="brand" initialRequests={[]} loadRequestsOnMount />
  if (user) return <Link href={setupNext} className={setupButtonClass}>{label}</Link>
  return <>
    <PartnerActionLink href={authEntryHref("/signup",setupNext,entry)} segment={segment}
      action="setup_signup_open" className={setupButtonClass}>{label}</PartnerActionLink>
    <p className="mt-2 text-center text-meta text-ink-soft">계정을 만든 뒤 기존 콘텐츠 주소를 보낼 수 있습니다.</p>
  </>
}

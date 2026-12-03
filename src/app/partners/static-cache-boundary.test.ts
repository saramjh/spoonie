import {describe,it,expect} from "vitest"
import {readFileSync} from "node:fs"
import {resolve} from "node:path"

const landing=readFileSync(resolve(import.meta.dirname,"partner-landing.tsx"),"utf8")
const actions=readFileSync(resolve(import.meta.dirname,"partner-session-actions.tsx"),"utf8")
const form=readFileSync(resolve(import.meta.dirname,"partner-onboarding-form.tsx"),"utf8")

describe("public partner landing cache without leaking private onboarding",()=>{
  it("renders only public marketing content on server",()=>{
    expect(landing).not.toContain("createSupabaseServerComponentClient")
    expect(landing).not.toContain("loadUserOnboardingRequests")
    expect(landing).toContain("<PartnerHeroAction")
    expect(landing).toContain("<PartnerSetupAction")
  })
  it("keeps brand statuses behind the authenticated browser/API boundary",()=>{
    expect(actions).toContain("useSessionStore")
    expect(actions).toContain("loadRequestsOnMount")
    expect(actions).toContain("authEntryHref")
    expect(form).toContain('fetch("/api/partner-onboarding"')
    expect(form).toContain('credentials: "same-origin"')
    expect(form).toContain('rightsConfirmed')
  })
})

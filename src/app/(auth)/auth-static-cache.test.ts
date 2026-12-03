import {describe,it,expect} from "vitest"
import {readFileSync} from "node:fs"
import {resolve} from "node:path"

const source=(path:string)=>readFileSync(resolve(import.meta.dirname,path),"utf8")

describe("public auth entry cache without removing features",()=>{
  it.each(["login","signup","forgot-password","reset-password"])("keeps %s a shared static shell and own form bundle",(route)=>{
    const page=source(`${route}/page.tsx`)
    const entry=source(`${route}/entry-client.tsx`)
    expect(page).toContain('Suspense fallback=')
    expect(page).toContain('import EntryClient from "./entry-client"')
    expect(page).not.toMatch(/\bsearchParams\s*[:?]/)
    expect(page).not.toMatch(/createSupabaseServerComponentClient|(?:cookies|headers|connection)\s*\(/)
    expect(entry).toContain("useAuthEntryContext(")
    expect(entry).toContain(`./${route}-client`)
  })
  it("retains query next/from/expired, login guards and all existing forms",()=>{
    const shared=source("auth-entry-client.tsx")
    expect(shared).toContain("useSearchParams()")
    expect(shared).toContain("resolveAuthEntryContext")
    expect(shared).toContain("withPartnerEntry(next,partnerSource)")
    expect(shared).toContain('query.get("error_code")==="otp_expired"')
    for(const route of ["login","signup"]){
      const entry=source(`${route}/entry-client.tsx`)
      expect(entry).toContain('useAuthEntryContext(true)')
      expect(entry).toContain('if(redirectPending)return <AuthEntryLoading />')
    }
    expect(source("forgot-password/entry-client.tsx")).toContain("<ForgotPasswordClient")
    expect(source("reset-password/entry-client.tsx")).toContain("expiredLink={expiredLink}")
  })
})

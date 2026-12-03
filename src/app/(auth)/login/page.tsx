import {Suspense} from "react"
import {AuthEntryLoading} from "../auth-entry-client"
import EntryClient from "./entry-client"

// The public shell contains no user cookies, per-request query or personal data.
export default function Page(){
  return <Suspense fallback={<AuthEntryLoading />}><EntryClient /></Suspense>
}

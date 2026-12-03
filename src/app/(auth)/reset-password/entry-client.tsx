"use client"

import {useAuthEntryContext} from "../auth-entry-client"
import ResetPasswordClient from "./reset-password-client"

export default function EntryClient(){
  const {next,partnerSource,expiredLink}=useAuthEntryContext(false)
  return <ResetPasswordClient next={next} partnerSource={partnerSource} expiredLink={expiredLink} />
}

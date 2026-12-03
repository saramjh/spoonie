"use client"

import {useAuthEntryContext} from "../auth-entry-client"
import ForgotPasswordClient from "./forgot-password-client"

export default function EntryClient(){
  const {next,partnerSource}=useAuthEntryContext(false)
  return <ForgotPasswordClient next={next} partnerSource={partnerSource} />
}

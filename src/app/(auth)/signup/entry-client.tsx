"use client"

import {AuthEntryLoading,useAuthEntryContext} from "../auth-entry-client"
import SignupClient from "./signup-client"

export default function EntryClient(){
  const {next,partnerSource,redirectPending}=useAuthEntryContext(true)
  if(redirectPending)return <AuthEntryLoading />
  return <SignupClient next={next} partnerSource={partnerSource} />
}

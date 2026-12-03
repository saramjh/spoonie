"use client"

import {AuthEntryLoading,useAuthEntryContext} from "../auth-entry-client"
import LoginClient from "./login-client"

export default function EntryClient(){
  const {next,partnerSource,redirectPending}=useAuthEntryContext(true)
  if(redirectPending)return <AuthEntryLoading />
  return <LoginClient next={next} partnerSource={partnerSource} />
}

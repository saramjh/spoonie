"use client"

import Link from "./NavigationLink"
import type { LinkProps } from "next/link"
import { forwardRef, type AnchorHTMLAttributes } from "react"

// Public discovery links navigate normally without speculative hover/focus RSC requests.
type IntentLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & LinkProps & { href: string }

export const IntentLink = forwardRef<HTMLAnchorElement, IntentLinkProps>(function IntentLink(
  { href, ...props }, ref
) {
  return <Link ref={ref} href={href} prefetch={false} {...props} />
})

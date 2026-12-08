import { siteConfig } from "@/config/site";

/** The public email address, as a link. */
export function ContactEmail() {
  const { email } = siteConfig.contact;
  return <a href={`mailto:${email}`}>{email}</a>;
}

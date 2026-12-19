/** Contact details from the environment. Read on the server; nothing is hardcoded. */

/** The address in two halves, so it is never written whole into a page. */
export function emailParts(raw: string | undefined): { user: string; domain: string } | null {
  const [user, domain, ...rest] = (raw ?? "").trim().split("@");
  return user && domain && !rest.length ? { user, domain } : null;
}

const SITES = {
  Instagram: { host: "instagram.com", profile: "https://www.instagram.com/" },
  LinkedIn: { host: "linkedin.com", profile: "https://www.linkedin.com/in/" },
};

/** A handle ("@name") or a link to the site, as a link. Anything else is ignored. */
export function socialLink(site: keyof typeof SITES, raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const { host, profile } = SITES[site];
  if (value.toLowerCase().includes(host)) {
    const url = URL.parse(value.includes("://") ? value : `https://${value}`);
    const ours = url && (url.hostname === host || url.hostname.endsWith(`.${host}`));
    return ours && url.protocol === "https:" ? url.href : null;
  }
  const handle = value.replace(/^@/, "");
  return /^[\w.-]+$/.test(handle) ? profile + handle : null;
}

import Link from "next/link";
import "./contact.css";
import { CopyEmail, EmailRow } from "./EmailTools";
import { Mascot } from "@/components/theme/Mascot";
import { activeTheme } from "@/lib/activeTheme";
import { emailParts, socialLink } from "@/lib/contact";
import { GAME_NAME } from "@/lib/share";
import { isReportCard } from "@/lib/tierThemes";

export const metadata = { title: `Contact · ${GAME_NAME}` };
/** Read the settings on each request, not once at build time. */
export const dynamic = "force-dynamic";

/** One row each. A `subject` opens an email; the one without goes to the results, where answers are reported. */
const ROWS = [
  { title: "Share an idea", line: "A question to add, or something to make better.", subject: `${GAME_NAME} idea` },
  { title: "My answer should have counted", line: "Finish the dive, then tap “Report a missed answer” on the question you missed." },
  { title: "Something’s broken", line: "What happened, and on what phone or browser?", subject: `${GAME_NAME} bug` },
  { title: "Sponsor a dive", line: "Sponsorships and ads.", subject: `${GAME_NAME} sponsorship` },
];

const SOCIALS = [
  { site: "Instagram", label: "Follow on Instagram" },
  { site: "LinkedIn", label: "Find me on LinkedIn" },
] as const;

function RowText({ title, line, email }: { title: string; line: string; email: boolean }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="contact-title font-display text-base font-semibold text-heading">{title}</span>
        <span className="text-sm text-fg">{line}</span>
      </span>
      <span className="contact-icon">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {email ? <path d="M2.5 4.5h15v11h-15zM3 5l7 6 7-6" /> : <path d="M4 10h12M11 5l5 5-5 5" />}
        </svg>
        <span className="sr-only">{email ? "Opens an email" : "Go to your results"}</span>
      </span>
    </>
  );
}

export default async function Contact() {
  const email = emailParts(process.env.CONTACT_EMAIL);
  const socials = SOCIALS.map((s) => ({ ...s, href: socialLink(s.site, process.env[`CONTACT_${s.site.toUpperCase()}`]) })).filter((s) => s.href);
  const bear = isReportCard(await activeTheme());
  return (
    <article className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        {bear && (
          <span className="shrink-0">
            <Mascot size={72} />
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-3xl font-medium text-heading">Get in touch</h1>
          <p className="text-base text-fg">{email ? "What’s on your mind?" : "Contact details coming soon."}</p>
        </div>
      </div>
      <ul className="contact-list paper main-card">
        {ROWS.filter((r) => email || !r.subject).map((r) => (
          <li key={r.title}>
            {email && r.subject ? (
              <EmailRow {...email} subject={r.subject}>
                <RowText title={r.title} line={r.line} email />
              </EmailRow>
            ) : (
              <Link href="/" className="contact-row">
                <RowText title={r.title} line={r.line} email={false} />
              </Link>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {email && <CopyEmail {...email} />}
        {socials.map((s) => (
          <a key={s.site} href={s.href!} target="_blank" rel="noopener noreferrer" className="chunk flex min-h-11 items-center bg-cream px-4 py-2 text-sm">
            {s.label}
          </a>
        ))}
      </div>
    </article>
  );
}

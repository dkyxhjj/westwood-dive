import { EmailButton } from "./EmailButton";
import { emailParts, socialLink } from "@/lib/contact";
import { GAME_NAME } from "@/lib/share";

export const metadata = { title: `Contact · ${GAME_NAME}` };
/** Read the settings on each request, not once at build time. */
export const dynamic = "force-dynamic";

const SECTIONS = [
  { title: "Sponsorships and ads", line: "Want to sponsor a dive or advertise here? Write to me.", subject: `${GAME_NAME} sponsorship` },
  { title: "Ideas and feedback", line: "Prompt ideas and things to improve are welcome.", subject: `${GAME_NAME} idea` },
  { title: "Report a problem with an answer", line: "Finish a dive, then use “Report a missed answer” on your results." },
];

export default function Contact() {
  const email = emailParts(process.env.CONTACT_EMAIL);
  const socials = (["Instagram", "LinkedIn"] as const)
    .map((site) => ({ site, href: socialLink(site, process.env[`CONTACT_${site.toUpperCase()}`]) }))
    .filter((s) => s.href);
  return (
    <article className="flex flex-col gap-5">
      <h1 className="text-3xl font-medium text-heading">Get in touch</h1>
      {SECTIONS.map((s) => (
        <section key={s.title} className="paper flex flex-col gap-2 p-4">
          <h2 className="text-lg font-medium">{s.title}</h2>
          <p className="text-sm">{s.line}</p>
          {email && s.subject && <EmailButton {...email} subject={s.subject} />}
        </section>
      ))}
      {!email && <p className="text-center text-fg">Contact details coming soon</p>}
      {socials.length > 0 && (
        <p className="flex flex-wrap justify-center gap-3">
          {socials.map((s) => (
            <a key={s.site} href={s.href!} target="_blank" rel="noopener noreferrer" className="chunk bg-cream px-4 py-2 text-sm font-semibold">
              {s.site}
            </a>
          ))}
        </p>
      )}
    </article>
  );
}

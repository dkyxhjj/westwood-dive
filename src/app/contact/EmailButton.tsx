"use client";

/** Puts the address together only when pressed, so it isn't in the page for scrapers to read. */
export function EmailButton({ user, domain, subject }: { user: string; domain: string; subject: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        window.location.href = `mailto:${user}@${domain}?subject=${encodeURIComponent(subject)}`;
      }}
      className="chunk self-start bg-gold px-4 py-2 text-sm font-medium text-navy"
    >
      Email me
    </button>
  );
}

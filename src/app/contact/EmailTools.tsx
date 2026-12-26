"use client";

import { useState } from "react";

/** The address in two halves. It is put together only when pressed, so scrapers can't read it off the page. */
type Address = { user: string; domain: string };

/** A whole row that opens the player's mail app with the subject filled in. */
export function EmailRow({ user, domain, subject, children }: Address & { subject: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        window.location.href = `mailto:${user}@${domain}?subject=${encodeURIComponent(subject)}`;
      }}
      className="contact-row"
    >
      {children}
    </button>
  );
}

/** For anyone whose browser opens no mail app: copies the address, and shows it either way. */
export function CopyEmail({ user, domain }: Address) {
  const [shown, setShown] = useState<{ address: string; copied: boolean } | null>(null);

  async function copy() {
    const address = `${user}@${domain}`;
    try {
      await navigator.clipboard.writeText(address);
      setShown({ address, copied: true });
    } catch {
      // no clipboard here: the address is on screen to select by hand
      setShown({ address, copied: false });
    }
  }

  return (
    <>
      <button type="button" onClick={copy} className="chunk min-h-11 bg-cream px-4 py-2 text-sm">
        Copy email address
      </button>
      <p role="status" className="order-last basis-full select-text break-all text-center text-sm text-fg empty:hidden">
        {shown && `${shown.copied ? "Copied: " : ""}${shown.address}`}
      </p>
    </>
  );
}

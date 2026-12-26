import Link from "next/link";
import { GAME_NAME } from "@/lib/share";

export const metadata = { title: `Page not found · ${GAME_NAME}` };

/** Every address that isn't a page ends here, admin ones included. */
export default function NotFound() {
  return (
    <article className="flex min-h-[55dvh] flex-col items-center justify-center gap-8 text-center">
      <div className="flex flex-col gap-3">
        <p className="font-grade text-[6rem] font-extrabold leading-none text-heading">404</p>
        <h1 className="text-balance text-base text-fg">You dove too deep. This page doesn’t exist.</h1>
      </div>
      <Link href="/" className="chunk bg-gold px-6 py-2.5 text-base text-navy">
        Back to home
      </Link>
    </article>
  );
}

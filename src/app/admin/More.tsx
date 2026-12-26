"use client";

import { useEffect, useRef } from "react";
import { btn } from "./shared";

/**
 * The end of a list drawn a part at a time: getting near it by scrolling asks for the next part,
 * and so does its button. `drawn` is how many rows are there now. With `boxed`, the list is its
 * own scroll box instead of scrolling with the page.
 */
export function More({ drawn, left, onMore, boxed }: { drawn: number; left: number; onMore: () => void; boxed?: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  const more = useRef(onMore);
  useEffect(() => {
    more.current = onMore;
  });
  // watched afresh after each part, so an end that is still in view asks again
  useEffect(() => {
    if (!end.current) return;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && more.current(), { root: boxed ? end.current.parentElement : null, rootMargin: "300px" });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [drawn, left, boxed]);
  if (left <= 0) return null;
  return (
    <li ref={end} className="shrink-0">
      <button type="button" className={btn} onClick={onMore}>
        Show more ({left} left)
      </button>
    </li>
  );
}

import { LibraryCard, StampMark, type TierProps } from "./shared";

const INK = "#1f5f99";

export function CommonGraphic(p: TierProps) {
  return <LibraryCard {...p} stamp="Common" ink={INK} />;
}

export function CommonMark() {
  return <StampMark label="Common" ink={INK} />;
}

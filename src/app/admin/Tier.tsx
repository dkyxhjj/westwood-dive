import { TierDot } from "@/components/tiers/DepthScene";
import { useTierTheme } from "@/components/theme/TierThemeProvider";
import { TIERS } from "@/lib/scoring";
import { CLASSIC, withLabel } from "@/lib/tierThemes";

/** The admin's own colours stay the Classic ones, whatever players see. */
const find = (name: string | null | undefined) => {
  const tier = TIERS.find((t) => t.name === name);
  return tier && { ...tier, color: CLASSIC.tiers[tier.name].color };
};
const fill = (color: string, share: number) => `color-mix(in srgb, ${color} ${share}%, white)`;

/** A tier with the icon and colour of the player's result cards. Anything else is plain text. */
export function TierChip({ name }: { name: string }) {
  const theme = useTierTheme();
  const tier = find(name);
  if (!tier) return <>{name}</>;
  return (
    <span className="tier-chip inline-flex items-center gap-1 py-px pl-0.5 pr-2 font-semibold text-navy" style={{ borderColor: tier.color, background: fill(tier.color, 22) }}>
      <span aria-hidden className="flex">
        <TierDot tier={tier.name} size={18} />
      </span>
      {withLabel(theme, tier.name)}
    </span>
  );
}

/** A tier dropdown that shows its tier's icon and colour. `children` are the choices that aren't tiers. */
export function TierSelect({ value, shown = value, onChange, children, className, ...rest }: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange" | "value"> & { value: string; shown?: string; onChange: (tier: string) => void }) {
  const theme = useTierTheme();
  const tier = find(shown);
  return (
    <span className="flex items-center gap-1.5">
      {tier && (
        <span aria-hidden className="flex shrink-0">
          <TierDot tier={tier.name} size={24} />
        </span>
      )}
      <select {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={`field min-w-0 flex-1 px-2 py-1 ${className ?? ""}`} style={tier ? { background: fill(tier.color, 35) } : undefined}>
        {children}
        {TIERS.map((t) => (
          <option key={t.name} value={t.name}>
            {withLabel(theme, t.name)}
          </option>
        ))}
      </select>
    </span>
  );
}

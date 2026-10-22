import Image from "next/image";

/**
 * The real Mattingly marks, held in public/brand.
 *
 * mark        the icon on its own, for tight spaces and the nav rail
 * horizontal  icon plus wordmark on one line, for headers
 * stacked     icon above wordmark, for the login card
 *
 * All three are transparent PNGs trimmed of their padding, so the height prop
 * is the true optical height. Do not add a background behind them.
 *
 * There are two tones. The supplied artwork is dark bronze, which is correct on
 * every light surface in the product and invisible on the one dark surface, the
 * sign in screen. The light set in public/brand/*-light.png is the same artwork
 * with its lightness lifted and its saturation pulled back, hue and transparency
 * untouched, so it reads as warm cream rather than white. Pass tone="light" only
 * on a dark background. Do not recolour them any other way.
 */

type Tone = "dark" | "light";

const SRC: Record<"mark" | "horizontal" | "stacked", Record<Tone, string>> = {
  mark: { dark: "/brand/mark.png", light: "/brand/mark-light.png" },
  horizontal: {
    dark: "/brand/horizontal.png",
    light: "/brand/horizontal-light.png",
  },
  stacked: { dark: "/brand/stacked.png", light: "/brand/stacked-light.png" },
};

export function LogoMark({
  size = 28,
  className = "",
  tone = "dark",
}: {
  size?: number;
  className?: string;
  tone?: Tone;
}) {
  return (
    <Image
      src={SRC.mark[tone]}
      alt="Mattingly"
      width={size}
      height={size}
      className={className}
      priority
    />
  );
}

export function LogoHorizontal({
  height = 26,
  className = "",
  tone = "dark",
}: {
  height?: number;
  className?: string;
  tone?: Tone;
}) {
  return (
    <Image
      src={SRC.horizontal[tone]}
      alt="Mattingly"
      width={Math.round(height * (1200 / 417))}
      height={height}
      className={className}
      priority
    />
  );
}

export function LogoStacked({
  height = 96,
  className = "",
  tone = "dark",
}: {
  height?: number;
  className?: string;
  tone?: Tone;
}) {
  return (
    <Image
      src={SRC.stacked[tone]}
      alt="Mattingly"
      width={Math.round(height * (800 / 885))}
      height={height}
      className={className}
      priority
    />
  );
}

/**
 * The product lockup. Mattingly owns the top line, Triggers sits under it in
 * olive. The product never outranks the firm.
 */
export function ProductLockup({ height = 24 }: { height?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoHorizontal height={height} />
      <span
        className="h-4 w-px"
        style={{ background: "var(--color-line)" }}
        aria-hidden
      />
      <span
        className="t-label"
        style={{ color: "var(--color-olive)" }}
      >
        Triggers
      </span>
    </span>
  );
}

import { useState } from "react";
import {
  imageFailed,
  markImageFailed,
  nhlHeadshot,
  nhlTeamLogo,
  useCustomImage,
  useImageSource,
  type ImageSource,
} from "./images";
import { tone } from "./ui";

type Size = "sm" | "md" | "lg";

/** Picks the image URL(s) for a subject under the current source; null means draw retro art. */
function useSourceImage(
  kind: "team" | "player",
  id: number,
  nhl: { light: string; dark?: string } | null,
): { source: ImageSource; light: string; dark?: string } | null {
  const source = useImageSource();
  const custom = useCustomImage(kind, id, source === "custom");
  if (source === "custom" && custom !== null) return { source, light: custom };
  if (source === "nhl" && nhl !== null && !imageFailed(nhl.light)) return { source, ...nhl };
  return null;
}

function Img({
  light,
  dark,
  external,
  onError,
}: {
  light: string;
  dark?: string;
  external: boolean;
  onError: () => void;
}) {
  const img = (
    <img
      src={light}
      alt=""
      // A fallback size for SVGs that declare none (the NHL logos); CSS sets the real size.
      width={64}
      height={64}
      loading="lazy"
      decoding="async"
      referrerPolicy={external ? "no-referrer" : undefined}
      onError={onError}
    />
  );
  if (dark === undefined) return img;
  return (
    <picture>
      <source srcSet={dark} media="(prefers-color-scheme: dark)" />
      {img}
    </picture>
  );
}

/** Team logo per the image-source setting, falling back to our round stamp. Decorative. */
export function TeamMark({
  id,
  abbrev,
  name,
  size = "md",
}: {
  id: number;
  abbrev: string | null;
  name: string;
  size?: Size;
}) {
  const nhl =
    abbrev === null
      ? null
      : { light: nhlTeamLogo(abbrev, "light"), dark: nhlTeamLogo(abbrev, "dark") };
  const image = useSourceImage("team", id, nhl);
  const [broken, setBroken] = useState<string | null>(null);
  if (image !== null && broken !== image.light) {
    return (
      <span className={`mark logo ${size}`} aria-hidden="true">
        <Img
          light={image.light}
          dark={image.dark}
          external={image.source === "nhl"}
          onError={() => {
            if (image.source === "nhl") markImageFailed(image.light);
            setBroken(image.light);
          }}
        />
      </span>
    );
  }
  return (
    <span className={`mark stamp ${size} ${tone(id)}`} aria-hidden="true">
      {abbrev ?? name.slice(0, 3).toUpperCase()}
    </span>
  );
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w !== "")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * Player picture per the image-source setting. "card" is the card-front portrait (monogram
 * fallback), "thumb" the round list picture (position stamp fallback). NHL headshots need a
 * season and team; without them, or when the CDN has none, the retro art shows.
 */
export function PlayerPhoto({
  id,
  name,
  position,
  seasonId,
  team,
  variant,
}: {
  id: number;
  name: string;
  position: string | null;
  seasonId: number | null;
  team: string | null;
  variant: "card" | "thumb";
}) {
  const nhl =
    seasonId !== null && team !== null ? { light: nhlHeadshot(id, seasonId, team) } : null;
  const image = useSourceImage("player", id, nhl);
  const [broken, setBroken] = useState<string | null>(null);
  const shown = image !== null && broken !== image.light ? image : null;
  const picture =
    shown === null ? null : (
      <Img
        light={shown.light}
        external={shown.source === "nhl"}
        onError={() => {
          if (shown.source === "nhl") markImageFailed(shown.light);
          setBroken(shown.light);
        }}
      />
    );

  if (variant === "thumb") {
    return picture === null ? (
      <span className="mark stamp md tone-1" aria-hidden="true">
        {position ?? "?"}
      </span>
    ) : (
      <span className="mark photo md" aria-hidden="true">
        {picture}
      </span>
    );
  }
  return (
    <div className={picture === null ? "monogram" : "monogram has-photo"} aria-hidden="true">
      {picture ?? initials(name)}
      {position !== null && <span className="stamp">{position}</span>}
    </div>
  );
}

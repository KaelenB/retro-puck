import type { TeamSummary } from "@retro-puck/api/views";
import { useId, useState } from "react";
import { apiFetch, UnauthorizedError } from "../auth";
import { useApi } from "../data";
import { count } from "../stats/format";
import {
  IMAGE_SOURCES,
  invalidateAssets,
  setImageSource,
  useAssetIndex,
  useCustomImage,
  useImageSource,
  type ImageSource,
} from "../images";
import { Status } from "../stats/Status";
import { Columns, PageHead, Panel, tone, usePageTitle } from "../ui";
import "./settings.css";

const HELP: Record<ImageSource, string> = {
  retro: "Our own stamps and monograms. No league or team marks.",
  nhl: "Logos and headshots loaded from the NHL's image server, for private viewing. Nothing is copied or stored.",
  custom:
    "Images in this app's own store, such as ones made by your generator. Original art fills any gaps.",
};

/** Max file size the API takes (MAX_ASSET_BYTES). */
const MAX_BYTES = 1024 * 1024;

function SourcePicker() {
  const source = useImageSource();
  const name = useId();
  return (
    <fieldset className="source-picker">
      <legend className="visually-hidden">Image source</legend>
      <div className="segmented">
        {IMAGE_SOURCES.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={source === value}
              onChange={() => {
                setImageSource(value);
              }}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className="muted">{HELP[source]}</p>
    </fieldset>
  );
}

function TeamImageRow({ team, has }: { team: TeamSummary; has: boolean }) {
  const url = useCustomImage("team", team.teamId, has);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const send = (init: RequestInit) => {
    setBusy(true);
    setError(null);
    apiFetch(`/api/assets/team/${String(team.teamId)}`, init)
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `upload failed: ${String(res.status)}`);
        }
        invalidateAssets("team", team.teamId);
      })
      .catch((e: unknown) => {
        if (!(e instanceof UnauthorizedError)) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <li className="asset-row">
      {url !== null ? (
        <span className="mark logo md" aria-hidden="true">
          <img src={url} alt="" />
        </span>
      ) : (
        <span className={`mark stamp md ${tone(team.teamId)}`} aria-hidden="true">
          {team.abbrev ?? "?"}
        </span>
      )}
      <div className="card-body">
        <span className="asset-name">{team.name}</span>
        <span className="card-meta">
          {has ? "Custom logo" : "Original art"}
          {error !== null && (
            <span className="error-text" role="alert">
              {" · "}
              {error}
            </span>
          )}
        </span>
      </div>
      <div className="asset-actions">
        <input
          id={inputId}
          className="visually-hidden"
          type="file"
          accept="image/png,image/webp,image/jpeg,image/svg+xml"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file === undefined) return;
            if (file.size > MAX_BYTES) {
              setError("that file is over 1 MB");
              return;
            }
            send({ method: "PUT", body: file, headers: { "Content-Type": file.type } });
          }}
        />
        <label htmlFor={inputId} className="btn small" aria-disabled={busy}>
          {has ? "Replace" : "Upload"}
          <span className="visually-hidden"> logo for {team.name}</span>
        </label>
        {has && (
          <button
            type="button"
            className="small"
            disabled={busy}
            aria-label={`Remove logo for ${team.name}`}
            onClick={() => {
              send({ method: "DELETE" });
            }}
          >
            Remove
          </button>
        )}
      </div>
    </li>
  );
}

function CustomImages() {
  const teams = useApi<TeamSummary[]>("/teams");
  const index = useAssetIndex();
  const withLogo = new Set(index?.team ?? []);
  return (
    <Panel
      title="Custom images"
      tone="blue"
      note={
        teams.data === null
          ? undefined
          : `${String(teams.data.filter((t) => withLogo.has(t.teamId)).length)} of ${String(teams.data.length)} teams`
      }
    >
      <div className="panel-body">
        <p className="muted">
          Your image generator pushes logos and portraits to the API (see
          docs/design/custom-assets.md). You can also upload or replace a team logo here: PNG, WebP,
          JPEG or SVG, square, up to 1 MB. Custom player portraits:{" "}
          {count(index?.player.length ?? 0)}.
        </p>
        <Status state={teams} what="teams" />
        {teams.data !== null && (
          <ul className="asset-list">
            {teams.data.map((t) => (
              <TeamImageRow key={t.teamId} team={t} has={withLogo.has(t.teamId)} />
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

export function SettingsPage() {
  usePageTitle("Settings");
  return (
    <section>
      <PageHead title="Settings" />
      <Columns layout="side-main">
        <Panel title="Logos and pictures" tone="ink">
          <div className="panel-body">
            <SourcePicker />
          </div>
        </Panel>
        <CustomImages />
      </Columns>
    </section>
  );
}

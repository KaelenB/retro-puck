import { useEffect, useState } from "react";
import { UnauthorizedError } from "../auth";
import { count } from "../stats/format";
import {
  fetchControl,
  updateControl,
  type AcquisitionControl,
  type ControlUpdate,
} from "./controlApi";

interface Props {
  /** Called after a change is saved, so the page can refresh its ETA. */
  onChange?: () => void;
}

export function Controls({ onChange }: Props) {
  const [control, setControl] = useState<AcquisitionControl | null>(null);
  const [nhlRate, setNhlRate] = useState(0);
  const [nstPct, setNstPct] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  const show = (c: AcquisitionControl) => {
    setControl(c);
    setNhlRate(c.nhlCallsPerHour);
    setNstPct(c.nstBudgetPct);
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchControl(controller.signal)
      .then(show)
      .catch((e: unknown) => {
        if (!controller.signal.aborted && !(e instanceof UnauthorizedError)) {
          setMessage(e instanceof Error ? e.message : String(e));
        }
      });
    return () => {
      controller.abort();
    };
  }, []);

  const change = (update: ControlUpdate) => {
    updateControl(update)
      .then((c) => {
        show(c);
        setMessage("Saved. Acquisition picks this up within one unit of work.");
        onChange?.();
      })
      .catch((e: unknown) => {
        if (!(e instanceof UnauthorizedError)) {
          setMessage(e instanceof Error ? e.message : String(e));
        }
      });
  };

  if (control === null) return message === null ? null : <p role="alert">{message}</p>;

  const changed = nhlRate !== control.nhlCallsPerHour || nstPct !== control.nstBudgetPct;
  return (
    <section className="panel ink controls" aria-label="Acquisition controls">
      <h3 className="panel-title">Acquisition</h3>
      <div className="panel-body">
        <div className="state">
          <p>
            Acquisition is{" "}
            <strong className={control.paused ? "pill paused" : "pill running"}>
              {control.paused ? "paused" : "running"}
            </strong>
          </p>
          <button
            type="button"
            className={control.paused ? "secondary" : undefined}
            onClick={() => {
              change({ paused: !control.paused });
            }}
          >
            {control.paused ? "Resume" : "Pause"}
          </button>
        </div>
        <div className="sliders">
          <label className="field">
            <span>
              NHL calls per hour <output>{count(nhlRate)}</output>
            </span>
            <input
              type="range"
              aria-label="NHL calls per hour"
              min={0}
              max={control.limits.nhlMaxCallsPerHour}
              step={60}
              value={nhlRate}
              onChange={(e) => {
                setNhlRate(Number(e.target.value));
              }}
            />
          </label>
          <label className="field">
            <span>
              NST budget used <output>{nstPct}%</output>
            </span>
            <input
              type="range"
              aria-label="NST budget used"
              min={0}
              max={control.limits.nstMaxPct}
              step={10}
              value={nstPct}
              onChange={(e) => {
                setNstPct(Number(e.target.value));
              }}
            />
            <small className="muted">Share of NST&apos;s token limit</small>
          </label>
        </div>
        <button
          type="button"
          className="primary apply"
          disabled={!changed}
          onClick={() => {
            change({ nhlCallsPerHour: nhlRate, nstBudgetPct: nstPct });
          }}
        >
          Apply speed
        </button>
        {message !== null && (
          <p className="banner" role="status">
            {message}
          </p>
        )}
      </div>
    </section>
  );
}

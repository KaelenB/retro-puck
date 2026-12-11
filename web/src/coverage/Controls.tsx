import { useEffect, useState } from "react";
import { UnauthorizedError } from "../auth";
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
    <section className="controls" aria-label="Acquisition controls">
      <p className="state">
        Acquisition is <strong>{control.paused ? "paused" : "running"}</strong>
        <button
          type="button"
          onClick={() => {
            change({ paused: !control.paused });
          }}
        >
          {control.paused ? "Resume" : "Pause"}
        </button>
      </p>
      <label>
        <span>
          NHL calls per hour: <output>{nhlRate.toLocaleString()}</output>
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
      <label>
        <span>
          NST budget used: <output>{nstPct}%</output> of NST&apos;s limit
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
      </label>
      <button
        type="button"
        disabled={!changed}
        onClick={() => {
          change({ nhlCallsPerHour: nhlRate, nstBudgetPct: nstPct });
        }}
      >
        Apply speed
      </button>
      {message !== null && <p role="status">{message}</p>}
    </section>
  );
}

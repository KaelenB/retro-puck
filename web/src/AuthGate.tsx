import { useEffect, useState, type ReactNode } from "react";
import { checkKey, saveKey, savedKey, UNAUTHORIZED_EVENT } from "./auth";
import { Panel } from "./ui";

/** Shows its children once the admin key is accepted, and a sign-in form (under `signedOut`,
 * the shell without section tabs) until then. */
export function AuthGate({ signedOut, children }: { signedOut: ReactNode; children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(savedKey() !== null);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onUnauthorized = () => {
      setSignedIn(false);
      setError("Your admin key was not accepted. Enter it again.");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  if (signedIn) return <>{children}</>;

  return (
    <>
      {signedOut}
      <main className="page">
        <Panel title="Sign in" tone="ink" className="sign-in">
          <form
            className="panel-body"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              checkKey(key)
                .then((ok) => {
                  if (ok) {
                    saveKey(key);
                    setKey("");
                    setError(null);
                    setSignedIn(true);
                  } else {
                    setError("That admin key was not accepted.");
                  }
                })
                .catch((err: unknown) => {
                  setError(err instanceof Error ? err.message : String(err));
                })
                .finally(() => {
                  setBusy(false);
                });
            }}
          >
            <p className="muted">
              This copy of retro-puck is private. Enter the admin key to continue.
            </p>
            <label className="field">
              Admin key
              <input
                type="password"
                autoComplete="current-password"
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                }}
              />
            </label>
            <button type="submit" className="primary" disabled={busy || key === ""}>
              Sign in
            </button>
            {error !== null && (
              <p className="banner error" role="alert">
                {error}
              </p>
            )}
          </form>
        </Panel>
      </main>
    </>
  );
}

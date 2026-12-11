import { useEffect, useState, type ReactNode } from "react";
import { checkKey, saveKey, savedKey, UNAUTHORIZED_EVENT } from "./auth";

export function AuthGate({ children }: { children: ReactNode }) {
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
    <form
      className="sign-in"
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
      <label>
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
      <button type="submit" disabled={busy || key === ""}>
        Sign in
      </button>
      {error !== null && <p role="alert">{error}</p>}
    </form>
  );
}

import { AuthGate } from "./AuthGate";
import { CoveragePage } from "./coverage/CoveragePage";

export function App() {
  return (
    <main>
      <h1>retro-puck</h1>
      <AuthGate>
        <CoveragePage />
      </AuthGate>
    </main>
  );
}

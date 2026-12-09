import { useEffect, useState } from "react";
import { HealthResponseSchema } from "@boit/shared";

type Health = { state: "loading" } | { state: "ok"; db: string } | { state: "error"; message: string };

export function App() {
  const [health, setHealth] = useState<Health>({ state: "loading" });

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((body) => {
        const parsed = HealthResponseSchema.parse(body);
        setHealth({ state: "ok", db: parsed.db });
      })
      .catch((err: unknown) => {
        setHealth({ state: "error", message: err instanceof Error ? err.message : "Unknown error" });
      });
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>Multi-Document Intelligence Workbench</h1>
      <p>
        API health:{" "}
        {health.state === "loading" && "checking…"}
        {health.state === "ok" && `ok (database: ${health.db})`}
        {health.state === "error" && `unreachable (${health.message})`}
      </p>
    </main>
  );
}

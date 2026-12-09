import { config } from "./config.js";
import { openDb } from "./db/index.js";
import { createApp } from "./app.js";
import { createProvider } from "./llm/index.js";

const db = openDb(config.dbPath);
const provider = createProvider(config);
const app = createApp({ db, config, provider });

app.listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port} (db: ${config.dbPath}, llm: ${provider.name})`);
});

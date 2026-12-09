import { config } from "./config.js";
import { openDb } from "./db/index.js";
import { createApp } from "./app.js";

const db = openDb(config.dbPath);
const app = createApp({ db, webOrigin: config.webOrigin, bodyLimitBytes: config.bodyLimitBytes });

app.listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port} (db: ${config.dbPath})`);
});

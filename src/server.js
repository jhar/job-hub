#!/usr/bin/env node
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const HOUR_MS = 3_600_000;

const config = loadConfig();
const app = createApp(config);

app.server.listen(config.port, config.host, () => {
  console.log(`Job hub on http://${config.host}:${config.port}`);
  console.log(`Data folder: ${config.dataDir}`);
});

// Snapshot records shortly after start, then hourly.
setTimeout(app.snapshot, 5_000).unref();
setInterval(app.snapshot, HOUR_MS).unref();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => app.close().then(() => process.exit(0)));
}

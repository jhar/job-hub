import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Runtime settings, read from the environment.
 *
 * JOB_SEARCH_DIR  folder holding your records (default: ./example)
 * HUB_DATA_DIR    where hub.db is kept (default: <JOB_SEARCH_DIR>/.hub)
 * HOST, PORT      where to listen (default: 127.0.0.1:4300; the app has no login)
 */
export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.JOB_SEARCH_DIR || path.join(ROOT, 'example'));
  return {
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT) || 4300,
    dataDir,
    stateDir: path.resolve(env.HUB_DATA_DIR || path.join(dataDir, '.hub')),
    publicDir: path.join(ROOT, 'public'),
  };
}

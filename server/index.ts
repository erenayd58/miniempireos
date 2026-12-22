import path from 'node:path';
import { serve } from '@hono/node-server';
import { getSetting, openDb, ROOT } from '../core/db.ts';
import * as S from '../core/org-store.ts';
import * as Q from '../core/queries.ts';
import { createApp } from './app.ts';
import { defaultProjectsDir, TranscriptWatcher } from './transcripts.ts';

/** Listens on 127.0.0.1 only. Change the port with STUDIO_PORT and the transcript folder with STUDIO_TRANSCRIPTS. */
const port = Number(process.env.STUDIO_PORT ?? 4317);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid STUDIO_PORT: ${process.env.STUDIO_PORT}`);

const migrated = S.ensureCoordinationTools(ROOT);
if (migrated.length) console.log(`Gave ${migrated.length} agent file(s) the SendMessage tool: ${migrated.join(', ')}`);
const db = openDb();
if (S.refreshCommunication(ROOT, getSetting(db, 'communication', null) === null ? null : Q.communication(db))) console.log('Updated the Communication section of CLAUDE.md.');
const transcripts = process.env.STUDIO_TRANSCRIPTS === 'off' ? null : new TranscriptWatcher(db, process.env.STUDIO_TRANSCRIPTS ?? defaultProjectsDir(ROOT));
const studio = createApp({ db, root: ROOT, webDist: path.join(ROOT, 'web', 'dist'), transcripts });

const server = serve({ fetch: studio.app.fetch, port, hostname: '127.0.0.1' }, (info) => {
  console.log(`MiniEmpireOS server listening on http://localhost:${info.port} (bound to 127.0.0.1 only)`);
  studio.start();
});
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use; another server may be running.` : error.message);
  process.exit(1);
});

const shutdown = () => {
  studio.stop();
  (server as import("node:http").Server).closeAllConnections?.();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

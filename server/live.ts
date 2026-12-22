import type { DatabaseSync } from 'node:sqlite';
import { eventsAfter } from '../core/db.ts';
import { emptyLive, reduceLive, type LiveState } from '../core/live.ts';

/**
 * Derives live state from events. Events are applied in id order; `reduceLive` itself ignores late, older events
 * (history imported from the transcript).
 */
export class LiveTracker {
  state: LiveState = emptyLive();
  #db: DatabaseSync;
  #cursor = 0;

  constructor(db: DatabaseSync) { this.#db = db; this.sync(); }

  /** Applies the events after the last one seen. */
  sync(): void {
    for (let batch; (batch = eventsAfter(this.#db, this.#cursor)).length;) {
      this.state = batch.reduce(reduceLive, this.state);
      this.#cursor = batch[batch.length - 1]!.id;
    }
  }
}

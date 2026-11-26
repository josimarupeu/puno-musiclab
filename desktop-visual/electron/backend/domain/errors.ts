import type { CollectionName } from '../../../src/shared/ipc.ts';
import { ConstraintFailure } from '../services/snapshotService.ts';

/** Conflicto de dominio: el comando no puede aplicarse sin sobrescribir datos distintos. */
export class DomainConflict extends ConstraintFailure {
  constructor(collection: CollectionName, id: string, reason: string) {
    super([{ collection, id, issues: [reason] }]);
    this.name = 'DomainConflict';
  }
}

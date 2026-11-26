import type { CollectionName } from '../../frontend/shared/ipc.ts';
import { ConstraintFailure } from '../services/snapshotService.ts';

export class DomainConflict extends ConstraintFailure {
  constructor(collection: CollectionName, id: string, reason: string) {
    super([{ collection, id, issues: [reason] }]);
    this.name = 'DomainConflict';
  }
}

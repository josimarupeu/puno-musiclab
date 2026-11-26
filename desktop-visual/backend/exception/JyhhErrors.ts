import type { JyhhCollectionName } from '../../frontend/shared/JyhhIpc.ts';
import { JyhhConstraintFailure } from '../service/JyhhSnapshotService.ts';

export class JyhhDomainConflict extends JyhhConstraintFailure {
  constructor(jyhhCollection: JyhhCollectionName, jyhhId: string, jyhhReason: string) {
    super([{ collection: jyhhCollection, id: jyhhId, issues: [jyhhReason] }]);
    this.name = 'DomainConflict';
  }
}

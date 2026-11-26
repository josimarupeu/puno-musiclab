export class JyhhBusyError extends Error {
  readonly code = 'RATE_LIMITED';
  constructor() {
    super('El sistema está ocupado verificando credenciales. Inténtalo de nuevo en unos segundos.');
    this.name = 'BusyError';
  }
}

export class JyhhCryptoPool {
  private running = 0;
  private readonly queue: Array<() => void> = [];

  constructor(
    readonly concurrency = 1,
    readonly maxQueue = 4,
  ) {}

  get pending(): number {
    return this.queue.length + this.running;
  }

  async run<T>(jyhhTask: () => Promise<T>): Promise<T> {
    if (this.running >= this.concurrency) {
      if (this.queue.length >= this.maxQueue) throw new JyhhBusyError();
      await new Promise<void>((jyhhResolve) => this.queue.push(jyhhResolve));
    }
    this.running += 1;
    try {
      return await jyhhTask();
    } finally {
      this.running -= 1;
      this.queue.shift()?.();
    }
  }
}

export const jyhhCryptoPool = new JyhhCryptoPool(1, 4);

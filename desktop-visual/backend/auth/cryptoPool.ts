// Puno MusicLab · Autor: JYHH · 2026
// Etapa 3 — Concurrencia de scrypt limitada (cada hash usa 128 MiB): 1 a la vez y una cola máxima.
// Si la cola está llena se responde RATE_LIMITED en lugar de agotar memoria o CPU.
export class BusyError extends Error {
  readonly code = 'RATE_LIMITED';
  constructor() {
    super('El sistema está ocupado verificando credenciales. Inténtalo de nuevo en unos segundos.');
    this.name = 'BusyError';
  }
}

export class CryptoPool {
  private running = 0;
  private readonly queue: Array<() => void> = [];

  constructor(
    readonly concurrency = 1,
    readonly maxQueue = 4,
  ) {}

  get pending(): number {
    return this.queue.length + this.running;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.concurrency) {
      if (this.queue.length >= this.maxQueue) throw new BusyError();
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.running += 1;
    try {
      return await task();
    } finally {
      this.running -= 1;
      this.queue.shift()?.();
    }
  }
}

/** Grupo único del proceso principal. */
export const cryptoPool = new CryptoPool(1, 4);

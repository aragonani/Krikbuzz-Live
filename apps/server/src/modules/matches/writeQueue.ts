// Single API writer. A submission and a first delivery cannot pass each other.
let pending = Promise.resolve();

export function queueWrite<T>(work: () => Promise<T>) {
  const next = pending.then(work);
  pending = next.then(
    () => {},
    () => {},
  );
  return next;
}

export function drainWrites() {
  return pending;
}

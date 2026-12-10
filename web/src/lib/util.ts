/** Narrows a value that must exist; throws a descriptive error instead of failing later. */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Expected ${what} to exist`);
  return value;
}

/** Adapts an async handler to a React event prop; the promise's result is handled inside it. */
export function fire<A extends unknown[]>(fn: (...args: A) => Promise<unknown>): (...args: A) => void {
  return (...args) => {
    void fn(...args);
  };
}

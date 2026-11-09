/** Lets heavy startup work wait until the opening animation is finished, so nothing makes the car stutter. */
let done = false;
const waiting = new Set<() => void>();

export function markLaunchDone() {
  done = true;
  waiting.forEach((fn) => fn());
  waiting.clear();
}

/** Runs now if the opening is over, otherwise right after. Returns a cancel. */
export function afterLaunch(fn: () => void): () => void {
  if (done) {
    fn();
    return () => {};
  }
  waiting.add(fn);
  return () => waiting.delete(fn);
}

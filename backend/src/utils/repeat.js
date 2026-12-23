/**
 * Runs an async job again and again, waiting `everyMs` after each run ends, so
 * runs never overlap. Returns a function that stops it and waits for the current run.
 */
export function repeat(name, everyMs, job) {
  let timer;
  let running = Promise.resolve();
  let stopped = false;

  const run = () => {
    running = job()
      .catch((error) => console.error(`${name} failed:`, error))
      .then(() => {
        if (!stopped) timer = setTimeout(run, everyMs);
      });
  };
  run();

  return () => {
    stopped = true;
    clearTimeout(timer);
    return running;
  };
}

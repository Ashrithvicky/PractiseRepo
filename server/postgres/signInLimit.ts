export function createSignInLimiter({
  attempts = 20,
  windowMs = 60_000,
  sources = 4096,
  now = () => performance.now(),
} = {}): (source: string) => number {
  const counts = new Map<string, number>();
  let resetAt = now() + windowMs;
  return (source) => {
    const time = now();
    if (time >= resetAt) {
      counts.clear();
      resetAt = time + windowMs;
    }
    const count = counts.get(source) ?? 0;
    if (count >= attempts || (count === 0 && counts.size >= sources)) {
      return Math.ceil((resetAt - time) / 1000);
    }
    counts.set(source, count + 1);
    return 0;
  };
}

function createThrottle(sweepThreshold = 1000, sweepAgeMs = 60000) {
  const attempts = new Map();

  return function throttled(key, gapMs) {
    const now = Date.now();
    if (attempts.size > sweepThreshold) {
      for (const [entry, time] of attempts) {
        if (now - time > sweepAgeMs) attempts.delete(entry);
      }
    }
    const previous = attempts.get(key);
    if (previous !== undefined && now - previous < gapMs) return true;
    attempts.set(key, now);
    return false;
  };
}

module.exports = { createThrottle };

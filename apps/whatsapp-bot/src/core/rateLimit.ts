/**
 * Limiteur de débit par contact sur fenêtre glissante (anti-boucle et anti-spam).
 */
export class ContactRateLimiter {
  private readonly maxMessages: number;
  private readonly windowMs: number;
  private readonly hits = new Map<string, number[]>();

  constructor(maxMessages = 15, windowMs = 10 * 60 * 1000) {
    this.maxMessages = maxMessages;
    this.windowMs = windowMs;
  }

  allow(tenantId: string, contactId: string, now = Date.now()): boolean {
    const key = `${tenantId}::${contactId}`;
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxMessages) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}

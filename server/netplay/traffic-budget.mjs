export class TrafficBudget {
  constructor(now = Date.now) { this.now = now; this.at = now(); this.bytes = 16 * 1024 * 1024; this.messages = 1024; }
  accept(bytes) {
    const now = this.now(); const elapsed = Math.max(0, now - this.at) / 1000; this.at = now;
    this.bytes = Math.min(16 * 1024 * 1024, this.bytes + elapsed * 16 * 1024 * 1024);
    this.messages = Math.min(1024, this.messages + elapsed * 1024);
    if (!Number.isSafeInteger(bytes) || bytes < 0 || this.bytes < bytes || this.messages < 1) return false;
    this.bytes -= bytes; this.messages -= 1; return true;
  }
}

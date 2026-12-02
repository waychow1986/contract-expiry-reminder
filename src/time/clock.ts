export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** 测试用的可调时钟 */
export class FixedClock implements Clock {
  constructor(private t: Date) {}
  now(): Date {
    return new Date(this.t.getTime());
  }
  set(t: Date | string): void {
    this.t = typeof t === 'string' ? new Date(t) : t;
  }
  advanceMinutes(m: number): void {
    this.t = new Date(this.t.getTime() + m * 60_000);
  }
}

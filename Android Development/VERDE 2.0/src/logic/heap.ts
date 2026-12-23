// A small "smallest first" queue (binary heap). Route finding takes the cheapest next junction from it, thousands of times.

export class MinHeap {
  private priorities: number[] = [];
  private values: number[] = [];

  get size(): number {
    return this.priorities.length;
  }

  push(priority: number, value: number): void {
    const p = this.priorities;
    const v = this.values;
    let i = p.length;
    p.push(priority);
    v.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (p[parent] <= priority) break;
      p[i] = p[parent];
      v[i] = v[parent];
      i = parent;
    }
    p[i] = priority;
    v[i] = value;
  }

  /** Remove and return the entry with the smallest priority, or undefined when empty. */
  pop(): { priority: number; value: number } | undefined {
    const p = this.priorities;
    const v = this.values;
    if (p.length === 0) return undefined;
    const top = { priority: p[0], value: v[0] };
    const lastP = p.pop() as number;
    const lastV = v.pop() as number;
    const n = p.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && p[child + 1] < p[child]) child += 1;
        if (p[child] >= lastP) break;
        p[i] = p[child];
        v[i] = v[child];
        i = child;
      }
      p[i] = lastP;
      v[i] = lastV;
    }
    return top;
  }
}

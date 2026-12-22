declare module 'node:test' {
  export default function test(name: string, fn: () => void | Promise<void>): void;
}

declare module 'node:assert/strict' {
  export interface AssertStrict {
    equal<T>(actual: T, expected: T, message?: string): void;
    notEqual<T>(actual: T, expected: T, message?: string): void;
    ok(value: unknown, message?: string): asserts value;
    deepEqual<T>(actual: T, expected: T, message?: string): void;
  }
  const assert: AssertStrict;
  export default assert;
}

/**
 * Offline type shim for Vitest.
 *
 * The repo ships the smoke-test suite but does NOT vendor `vitest` into
 * node_modules (installs run on the integrator's machine). Without the package,
 * `tsc --noEmit` — which type-checks every test file under src — would fail to
 * resolve the `vitest` and `vitest/config` modules. These minimal ambient
 * declarations keep `tsc` green offline.
 *
 * Once `npm install` pulls in vitest ^2, the real, fully-typed declarations in
 * node_modules take precedence and this shim is harmlessly redundant. It also
 * declares nothing that conflicts with vitest's own types (same shapes, looser).
 */

declare module "vitest" {
  type TestFn = () => void | Promise<void>;

  export function describe(name: string, fn: () => void): void;
  export function it(name: string, fn: TestFn): void;
  export function test(name: string, fn: TestFn): void;
  export function beforeEach(fn: TestFn): void;
  export function afterEach(fn: TestFn): void;

  export interface SpyInstance {
    mockReturnValue(value: unknown): SpyInstance;
  }

  export const vi: {
    mock(path: string, factory?: () => unknown): void;
    resetModules(): void;
    restoreAllMocks(): void;
    spyOn(obj: object, method: string): SpyInstance;
  };

  export interface Assertion {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeCloseTo(expected: number, numDigits?: number): void;
    toBeGreaterThan(expected: number): void;
    toBeGreaterThanOrEqual(expected: number): void;
    toBeLessThan(expected: number): void;
    toBeLessThanOrEqual(expected: number): void;
    toBeNull(): void;
    toBeDefined(): void;
    toBeUndefined(): void;
    toContain(expected: unknown): void;
    toMatch(expected: RegExp | string): void;
    toThrow(expected?: unknown): void;
    readonly not: Assertion;
  }

  export function expect(actual: unknown): Assertion;
}

declare module "vitest/config" {
  // Loosely typed: the config object is passed through untouched.
  export function defineConfig<T>(config: T): T;
}

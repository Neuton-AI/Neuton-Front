import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { transferableAbortController } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { server } from './mocks/server';

globalThis.AbortController = transferableAbortController().constructor as typeof AbortController;
globalThis.AbortSignal = transferableAbortController().signal.constructor as typeof AbortSignal;

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

afterEach(() => {
  cleanup();
});

if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:mock';
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {};

window.scrollTo = () => {};

if (!('idx' in (window.history.state ?? {}))) {
  window.history.replaceState({ idx: 0 }, '');
}

let previousHistory: { state: unknown; url: string };
beforeEach(() => {
  previousHistory = { state: window.history.state, url: window.location.href };
});
afterEach(() => {
  window.history.replaceState(previousHistory.state, '', previousHistory.url);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

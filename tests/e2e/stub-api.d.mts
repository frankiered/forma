export interface Stub { url: string; goodAnswer: string; close: () => Promise<void> }
export function startStub(options?: { port?: number; speed?: number }): Promise<Stub>;

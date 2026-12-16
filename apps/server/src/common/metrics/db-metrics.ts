export type DbQueryRecorder = (label: string, durationMs: number) => void;

let recorder: DbQueryRecorder | null = null;

export function setDbQueryRecorder(next: DbQueryRecorder | null): void {
  recorder = next;
}

export function recordDbQuery(label: string, durationMs: number): void {
  recorder?.(label, durationMs);
}

export function runInBackground(task: Promise<unknown>): void {
  task.catch((error: unknown) => {
    globalThis.reportError(error)
  })
}

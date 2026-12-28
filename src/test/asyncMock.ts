export function asyncMock<Args extends unknown[], Result>(
  implementation: (...args: Args) => Result,
): (...args: Args) => Promise<Result> {
  return (...args) =>
    new Promise<Result>((resolve) => {
      resolve(implementation(...args))
    })
}

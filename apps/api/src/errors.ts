/** Expected, user-facing error. Rendered as { error: { code, message } } with no stack trace. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

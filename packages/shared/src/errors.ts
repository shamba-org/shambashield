/** Base error with a stable machine-readable code. */
export class ShambaShieldError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ShambaShieldError";
    this.code = code;
  }
}

/** Thrown by scaffold methods that do not have a real implementation yet. */
export class NotImplementedError extends ShambaShieldError {
  constructor(feature: string) {
    super("NOT_IMPLEMENTED", `${feature} is not implemented yet.`);
    this.name = "NotImplementedError";
  }
}

/* Minimal type stubs for sns-validator (no types ship with the package).
 * Just enough surface for our webhook handler. */
declare module 'sns-validator' {
  type Cb = (err: Error | null, message?: Record<string, unknown>) => void;
  class MessageValidator {
    constructor(hostPattern?: RegExp, encoding?: string);
    validate(message: Record<string, unknown>, cb: Cb): void;
  }
  export default MessageValidator;
}

export class PharmacyError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

import type { Dict } from "@/i18n/dictionaries/en";

export type ErrorCode = keyof Dict["errors"];

export class ValidationError extends Error {
  readonly status = 400;
  readonly code = "validation";
}

export class MaintenanceError extends Error {
  readonly status = 503;
  readonly code = "maintenance";

  constructor() {
    super("maintenance");
  }
}

export class UserError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly vars?: Record<string, string | number>;

  constructor(code: ErrorCode, status = 400, vars?: Record<string, string | number>) {
    super(code);
    this.name = "UserError";
    this.code = code;
    this.status = status;
    this.vars = vars;
  }
}

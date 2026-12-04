const KIND = Object.freeze({
  auth: "auth",
  permission: "permission",
  notFound: "not_found",
  validation: "validation",
  rateLimit: "rate_limit",
  transient: "transient",
  suspended: "suspended",
  uninstalled: "uninstalled",
  request: "request",
});

const PEM_BLOCK = /-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g;
const AUTH_HEADER = /\b(Bearer|token)\s+[A-Za-z0-9._~+/=-]{16,}/gi;
const GITHUB_TOKEN = /\bgh[pousr]_[A-Za-z0-9_]{16,}/g;
const JWT_SHAPE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;

function redact(value) {
  return String(value ?? "")
    .replace(PEM_BLOCK, "[redacted]")
    .replace(AUTH_HEADER, "$1 [redacted]")
    .replace(GITHUB_TOKEN, "[redacted]")
    .replace(JWT_SHAPE, "[redacted]");
}

class GithubError extends Error {
  constructor(kind, message, { status = 0, retryAfter = 0 } = {}) {
    super(redact(message));
    this.name = "GithubError";
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }

  get retryable() {
    return this.kind === KIND.transient || this.kind === KIND.rateLimit;
  }
}

module.exports = { KIND, GithubError, redact };

class AppError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

const isConstraintError = (err) => String((err && err.code) || "").startsWith("SQLITE_CONSTRAINT");

module.exports = { AppError, isConstraintError };

// The logger lives in @argus/host-kit so extracted packages share its error sink.
export {
  createLogger,
  debug,
  error,
  info,
  log,
  setErrorSink,
  warn,
  type ErrorSink,
  type Logger,
  type LogLevel,
} from "@argus/host-kit";

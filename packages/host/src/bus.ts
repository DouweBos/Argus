// The bus lives in @argus/host-kit so extracted packages emit into the same sinks.
export {
  addHostEventSink,
  emitHostEvent,
  resetHostEventSinks,
  type HostEventSink,
} from "@argus/host-kit";

/** `on.workflow_dispatch.inputs` out of a GitHub workflow file. */

import type {
  CiDispatchForm,
  CiDispatchInput,
  CiDispatchInputType,
} from "@argus/remote-protocol";
import { parse } from "yaml";

const TYPES = new Set<CiDispatchInputType>([
  "string",
  "boolean",
  "number",
  "environment",
  "choice",
]);

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  !!v && typeof v === "object" && !Array.isArray(v);

const NOT_DISPATCHABLE: CiDispatchForm = {
  dispatchable: false,
  inputs: [],
  unreadable: false,
};

function scalar(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function input(name: string, raw: unknown): CiDispatchInput {
  const spec = isObject(raw) ? raw : {};
  const type = scalar(spec.type) as CiDispatchInputType;

  return {
    name,
    description: scalar(spec.description),
    required: spec.required === true || spec.required === "true",
    default: scalar(spec.default),
    type: TYPES.has(type) ? type : "string",
    options: Array.isArray(spec.options) ? spec.options.map(scalar) : [],
  };
}

export function parseDispatchForm(yaml: string): CiDispatchForm {
  let doc: unknown;
  try {
    doc = parse(yaml);
  } catch {
    return { dispatchable: false, inputs: [], unreadable: true };
  }
  if (!isObject(doc)) {
    return NOT_DISPATCHABLE;
  }
  // A YAML 1.1 reader turns a bare `on` key into `true`.
  const on = doc.on ?? doc.true;
  if (on === "workflow_dispatch") {
    return { dispatchable: true, inputs: [], unreadable: false };
  }
  if (Array.isArray(on)) {
    return on.includes("workflow_dispatch")
      ? { dispatchable: true, inputs: [], unreadable: false }
      : NOT_DISPATCHABLE;
  }
  if (!isObject(on) || !("workflow_dispatch" in on)) {
    return NOT_DISPATCHABLE;
  }
  const dispatch = on.workflow_dispatch;
  const inputs =
    isObject(dispatch) && isObject(dispatch.inputs)
      ? Object.entries(dispatch.inputs).map(([name, raw]) => input(name, raw))
      : [];

  return { dispatchable: true, inputs, unreadable: false };
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OutputLog, readLoggedLines } from "./outputLog";
import { PendingRequests } from "./pending";
import { LineSplitter, negotiateProtocol } from "./protocol";

describe("negotiateProtocol", () => {
  it("picks the newest version both speak", () => {
    expect(negotiateProtocol({ min: 1, max: 3 }, { min: 2, max: 5 })).toBe(3);
    expect(negotiateProtocol({ min: 1, max: 1 }, { min: 1, max: 1 })).toBe(1);
  });

  it("refuses when the ranges don't meet", () => {
    expect(
      negotiateProtocol({ min: 1, max: 1 }, { min: 2, max: 3 }),
    ).toBeNull();
    expect(
      negotiateProtocol({ min: 4, max: 6 }, { min: 1, max: 3 }),
    ).toBeNull();
  });
});

describe("lineSplitter", () => {
  it("holds a partial line until its newline arrives", () => {
    const split = new LineSplitter();
    expect(split.push("ab")).toEqual([]);
    expect(split.push("c\nd")).toEqual([{ line: "abc", bytes: 4 }]);
    expect(split.flush()).toEqual({ line: "d", bytes: 1 });
  });

  it("counts bytes, not characters", () => {
    const split = new LineSplitter();
    const euro = Buffer.from("€\n");
    // Split inside the multi-byte character.
    expect(split.push(euro.subarray(0, 2))).toEqual([]);
    expect(split.push(euro.subarray(2))).toEqual([{ line: "€", bytes: 4 }]);
  });
});

describe("outputLog", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agentd-log-"));

  it("replays from an offset exactly, never a line twice", () => {
    const file = path.join(dir, "a.log");
    const log = new OutputLog(file, { truncate: true });
    const first = log.append('{"n":1}');
    const second = log.append('{"n":"é"}');
    const third = log.append('{"n":3}');
    log.close();

    expect(first).toEqual({ offset: 0, end: 8, line: '{"n":1}' });
    expect(second.offset).toBe(first.end);
    expect(third.offset).toBe(second.end);
    expect(readLoggedLines(file, 0).map((l) => l.line)).toEqual([
      '{"n":1}',
      '{"n":"é"}',
      '{"n":3}',
    ]);
    expect(readLoggedLines(file, second.end)).toEqual([third]);
    expect(readLoggedLines(file, third.end)).toEqual([]);
  });

  it("keeps appending after a reopen", () => {
    const file = path.join(dir, "b.log");
    new OutputLog(file, { truncate: true }).append("one");
    const reopened = new OutputLog(file);
    expect(reopened.size).toBe(4);
    expect(reopened.append("two").offset).toBe(4);
    reopened.close();
  });
});

describe("pendingRequests", () => {
  it("tracks stream-json control requests until answered or cancelled", () => {
    const pending = new PendingRequests("stream-json");
    pending.fromChild(
      '{"type":"control_request","request_id":"a","request":{"subtype":"can_use_tool"}}',
      10,
    );
    pending.fromChild(
      '{"type":"control_request","request_id":"b","request":{}}',
      20,
    );
    pending.fromChild(
      '{"type":"control_request","request_id":"c","request":{}}',
      30,
    );
    pending.fromChild('{"type":"assistant","message":{}}', 40);
    expect(pending.offsets()).toEqual([10, 20, 30]);

    pending.toChild(
      '{"type":"control_response","response":{"subtype":"success","request_id":"a"}}',
    );
    pending.fromChild('{"type":"control_cancel_request","request_id":"c"}', 50);
    expect(pending.offsets()).toEqual([20]);
  });

  it("tracks JSON-RPC requests from the runner until the host responds", () => {
    const pending = new PendingRequests("jsonrpc");
    pending.fromChild(
      '{"jsonrpc":"2.0","id":7,"method":"item/commandExecution/requestApproval","params":{}}',
      0,
    );
    // A notification and the host's own request's response don't count.
    pending.fromChild('{"jsonrpc":"2.0","method":"turn/started"}', 90);
    pending.fromChild('{"jsonrpc":"2.0","id":1,"result":{}}', 120);
    expect(pending.offsets()).toEqual([0]);
    // The host's own request with the same id isn't an answer.
    pending.toChild('{"jsonrpc":"2.0","id":7,"method":"turn/start"}');
    expect(pending.offsets()).toEqual([0]);
    pending.toChild('{"jsonrpc":"2.0","id":7,"result":{"decision":"accept"}}');
    expect(pending.offsets()).toEqual([]);
  });
});

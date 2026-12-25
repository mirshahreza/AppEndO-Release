import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchMock, httpsRequestMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  httpsRequestMock: vi.fn(),
}));

vi.mock("node:https", () => ({ default: { request: httpsRequestMock } }));
vi.mock("../../../http/safeFetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../http/safeFetch")>();
  return { ...actual, outboundNetwork: { ...actual.outboundNetwork, fetch: fetchMock } };
});

import { executeHttpCall } from "../outboundHttpCall";

const url = new URL("https://api.example.com/x");

describe("executeHttpCall", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    httpsRequestMock.mockReset();
  });

  it("returns status, headers, time and the parsed JSON body", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 201, headers: { "X-Trace": "abc" } }));
    const result = await executeHttpCall("POST", url, { A: "1" }, "{}");
    expect(result).toMatchObject({ status: 201, body: { ok: true }, truncated: false });
    expect(result.headers["x-trace"]).toBe("abc");
    expect(typeof result.durationMs).toBe("number");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", headers: { A: "1" }, body: "{}" });
  });

  it("keeps a JSON string body as a string after one parse", async () => {
    const inner = JSON.stringify({ Result: true });
    fetchMock.mockResolvedValue(new Response(JSON.stringify(inner)));
    expect((await executeHttpCall("GET", url, {}, undefined)).body).toBe(inner);
  });

  it("falls back to plain text, cut at the size limit", async () => {
    fetchMock.mockResolvedValue(new Response("x".repeat(200_001)));
    const result = await executeHttpCall("GET", url, {}, undefined);
    expect(result.truncated).toBe(true);
    expect(result.body).toHaveLength(200_000);
  });

  describe("GET with a body, which fetch refuses", () => {
    const answerWith = (status: number, onWrite: (chunk: string) => void = () => undefined) => {
      httpsRequestMock.mockImplementation((_options, callback) => {
        const req = Object.assign(new EventEmitter(), { write: onWrite, end: vi.fn(), destroy: vi.fn() });
        setImmediate(() => {
          const res = Object.assign(new EventEmitter(), { statusCode: status, headers: {}, resume: vi.fn() });
          callback(res);
          res.emit("data", Buffer.from('{"from":"get-body"}'));
          res.emit("end");
        });
        return req;
      });
    };

    it("goes through node https", async () => {
      let written = "";
      answerWith(200, (chunk) => { written += chunk; });
      const result = await executeHttpCall("GET", url, {}, '{"a":1}');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(written).toBe('{"a":1}');
      expect(httpsRequestMock.mock.calls[0][0]).toMatchObject({ lookup: expect.any(Function), agent: false });
      expect(result.body).toEqual({ from: "get-body" });
    });

    it("does not follow a redirect", async () => {
      answerWith(302);
      await expect(executeHttpCall("GET", url, {}, "{}")).rejects.toThrow("redirect");
    });
  });
});

import { describe, expect, test } from "vitest";
import {
  timeFormat,
  parseArray,
  formatArray,
  isEmpty,
  isAlmostEmpty,
  jobIsIncomplete,
  guessContentType,
  parseRequestedQuotas,
  parseQuotaRequest,
  formatQuotaRequest,
  platformDecisions,
  awaitsDecision,
  isValidCollabId,
  getRequestedCollabId,
} from "../src/utils";
import { makeQuota, makeResourceRequest } from "./fixtures";

describe("timeFormat", () => {
  test("formats datetime string as expected", () => {
    expect(timeFormat("2023-11-17T10:36:35.080614+00:00")).toBe("2023/11/17 10:36:35");
  });

  test("formats datetime without timezone offset", () => {
    expect(timeFormat("2024-01-05T08:00:00")).toBe("2024/01/05 08:00:00");
  });
});

describe("parseArray", () => {
  test("splits comma-separated string into trimmed array", () => {
    expect(parseArray("foo, bar, baz")).toEqual(["foo", "bar", "baz"]);
  });

  test("handles string without commas", () => {
    expect(parseArray("single")).toEqual(["single"]);
  });

  test("trims whitespace from each element", () => {
    expect(parseArray("  a ,  b  , c  ")).toEqual(["a", "b", "c"]);
  });
});

describe("formatArray", () => {
  test("joins array with comma and space", () => {
    expect(formatArray(["foo", "bar", "baz"])).toBe("foo, bar, baz");
  });

  test("returns string as-is for non-array value", () => {
    expect(formatArray("hello")).toBe("hello");
  });

  test("returns empty string for null/undefined", () => {
    expect(formatArray(null)).toBe("");
    expect(formatArray(undefined)).toBe("");
  });

  test("handles single-element array", () => {
    expect(formatArray(["only"])).toBe("only");
  });
});

describe("isEmpty", () => {
  test("returns true for empty object", () => {
    expect(isEmpty({})).toBe(true);
  });

  test("returns false for object with keys", () => {
    expect(isEmpty({ a: 1 })).toBe(false);
  });
});

describe("isAlmostEmpty", () => {
  test("returns true for empty object", () => {
    expect(isAlmostEmpty({})).toBe(true);
  });

  test("returns true for object with one key", () => {
    expect(isAlmostEmpty({ a: 1 })).toBe(true);
  });

  test("returns false for object with two or more keys", () => {
    expect(isAlmostEmpty({ a: 1, b: 2 })).toBe(false);
  });
});

describe("jobIsIncomplete", () => {
  test("returns true for submitted jobs", () => {
    expect(jobIsIncomplete({ status: "submitted" })).toBe(true);
  });

  test("returns true for running jobs", () => {
    expect(jobIsIncomplete({ status: "running" })).toBe(true);
  });

  test("returns true for validated jobs", () => {
    expect(jobIsIncomplete({ status: "validated" })).toBe(true);
  });

  test("returns false for finished jobs", () => {
    expect(jobIsIncomplete({ status: "finished" })).toBe(false);
  });

  test("returns false for error jobs", () => {
    expect(jobIsIncomplete({ status: "error" })).toBe(false);
  });
});

describe("guessContentType", () => {
  test("returns image/png for .png files", () => {
    expect(guessContentType("output/result.png")).toBe("image/png");
  });

  test("returns image/jpeg for .jpg files", () => {
    expect(guessContentType("photo.jpg")).toBe("image/jpeg");
  });

  test("returns image/jpeg for .jpeg files", () => {
    expect(guessContentType("photo.jpeg")).toBe("image/jpeg");
  });

  test("returns text/plain for .txt files", () => {
    expect(guessContentType("log.txt")).toBe("text/plain");
  });

  test("returns text/plain for .out files", () => {
    expect(guessContentType("run.out")).toBe("text/plain");
  });

  test("returns text/plain for .err files", () => {
    expect(guessContentType("run.err")).toBe("text/plain");
  });

  test("returns null for unknown extensions", () => {
    expect(guessContentType("data.hdf5")).toBeUndefined();
  });

  test("is case-insensitive", () => {
    expect(guessContentType("IMAGE.PNG")).toBe("image/png");
  });
});

describe("parseRequestedQuotas", () => {
  test("returns the requested quotas as numbers", () => {
    const description = JSON.stringify({ requestedQuotas: { SpiNNaker: 5000, "BrainScaleS-2": "1.5" } });
    expect(parseRequestedQuotas(description)).toEqual({ SpiNNaker: 5000, "BrainScaleS-2": 1.5 });
  });

  test("drops limits that are not positive numbers", () => {
    const description = JSON.stringify({ requestedQuotas: { SpiNNaker: 0, Demo: "abc", Spikey: -1 } });
    expect(parseRequestedQuotas(description)).toEqual({});
  });

  test.each([undefined, null, "", "Some free text", "{}", "null", '{"requestedQuotas": 3}'])(
    "returns null for %j",
    (description) => {
      expect(parseRequestedQuotas(description)).toBeNull();
    }
  );
});

describe("parseQuotaRequest and formatQuotaRequest", () => {
  test("round-trip the requested quotas and declined platforms", () => {
    const description = formatQuotaRequest({ SpiNNaker: 5000, Demo: 1 }, ["Demo"]);
    expect(parseQuotaRequest(description)).toEqual({
      requested: { SpiNNaker: 5000, Demo: 1 },
      declined: ["Demo"],
      perPlatform: true,
    });
  });

  test("a request written by the user is not yet handled per platform", () => {
    const description = JSON.stringify({ requestedQuotas: { SpiNNaker: 5000 } });
    expect(parseQuotaRequest(description)).toEqual({
      requested: { SpiNNaker: 5000 },
      declined: [],
      perPlatform: false,
    });
  });
});

describe("platformDecisions and awaitsDecision", () => {
  const requestedQuotas = { SpiNNaker: 5000, "BrainScaleS-2": 2 };
  const states = (project: Parameters<typeof platformDecisions>[0]) =>
    Object.fromEntries(platformDecisions(project).map((d) => [d.platform, d.state]));

  test("every platform of a request under review is pending until decided", () => {
    const project = makeResourceRequest({
      status: "under review",
      description: JSON.stringify({ requestedQuotas, declinedPlatforms: ["BrainScaleS-2"] }),
    });
    expect(states(project)).toEqual({ SpiNNaker: "pending", "BrainScaleS-2": "declined" });
    expect(awaitsDecision(project)).toBe(true);
  });

  test("a platform with a quota is granted, whatever its limit", () => {
    const project = makeResourceRequest({
      status: "accepted",
      description: formatQuotaRequest(requestedQuotas, []),
      quotas: [makeQuota({ platform: "SpiNNaker", limit: 10 })],
    });
    const decisions = platformDecisions(project);
    expect(decisions[0]).toMatchObject({ platform: "SpiNNaker", state: "granted", requested: 5000 });
    expect(decisions[0].granted?.limit).toBe(10);
    expect(decisions[1].state).toBe("pending");
    expect(awaitsDecision(project)).toBe(true);
  });

  test("a request accepted before per-platform decisions is not awaiting one", () => {
    const project = makeResourceRequest({
      status: "accepted",
      description: JSON.stringify({ requestedQuotas }),
      quotas: [makeQuota({ platform: "SpiNNaker" })],
    });
    expect(states(project)).toEqual({ SpiNNaker: "granted", "BrainScaleS-2": "not granted" });
    expect(awaitsDecision(project)).toBe(false);
  });

  test("requests in preparation or rejected are not awaiting a decision", () => {
    const description = JSON.stringify({ requestedQuotas });
    expect(awaitsDecision(makeResourceRequest({ status: "in preparation", description }))).toBe(false);
    const rejected = makeResourceRequest({ status: "rejected", description });
    expect(states(rejected)).toEqual({ SpiNNaker: "declined", "BrainScaleS-2": "declined" });
    expect(awaitsDecision(rejected)).toBe(false);
  });

  test("a request under review awaits a decision even if it requested no quotas", () => {
    expect(awaitsDecision(makeResourceRequest({ status: "under review", description: "Some free text" }))).toBe(
      true
    );
  });

  test("a description without requested quotas has no platforms", () => {
    expect(platformDecisions(makeResourceRequest({ description: "Some free text" }))).toEqual([]);
  });
});

describe("isValidCollabId", () => {
  test.each(["neuromorphic-testing-private", "private-ada.lovelace", "my_collab", "Collab2"])(
    "accepts %j",
    (id) => {
      expect(isValidCollabId(id)).toBe(true);
    }
  );

  test.each([
    "",
    "/evil.example",
    "\\evil.example",
    "\t/evil.example",
    "a/b",
    "-start",
    "a b",
    "a?b",
    "http:x",
  ])("rejects %j", (id) => {
    expect(isValidCollabId(id)).toBe(false);
  });
});

describe("getRequestedCollabId", () => {
  const base = "https://job-manager.example/";

  test("returns a valid clb-collab-id", () => {
    expect(getRequestedCollabId(`${base}?clb-collab-id=neuromorphic-testing-private`)).toBe(
      "neuromorphic-testing-private"
    );
  });

  test("returns null without clb-collab-id", () => {
    expect(getRequestedCollabId(base)).toBeNull();
    expect(getRequestedCollabId(`${base}?clb-collab-id=`)).toBeNull();
  });

  test.each(["%09/evil.example", "%5Cevil.example", "/evil.example", "%2F%2Fevil.example"])(
    "ignores a clb-collab-id that could redirect elsewhere (%s)",
    (value) => {
      expect(getRequestedCollabId(`${base}?clb-collab-id=${value}`)).toBeNull();
    }
  );
});

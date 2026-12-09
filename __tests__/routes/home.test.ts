import { afterEach, describe, expect, test } from "vitest";

import { getLoader } from "../../src/routes/home";

function loadAt(url: string) {
  window.history.replaceState(null, "", url);
  return getLoader({ token: "t" })();
}

describe("home loader", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  test("redirects to the jobs of the collab requested by the Collaboratory", async () => {
    const response = (await loadAt("/?clb-collab-id=neuromorphic-testing-private")) as Response;
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/neuromorphic-testing-private/jobs/");
  });

  test("does not redirect for a collab id that could lead to another site", async () => {
    fetchMock.mockResponse(JSON.stringify([]));
    const result = await loadAt("/?clb-collab-id=%09/evil.example");
    expect(result).not.toBeInstanceOf(Response);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import ResourceRequestTable from "../../../src/components/admin/ResourceRequestTable";
import { makeQuota, makeResourceRequest, resourceRequests } from "../../fixtures";

const requestedQuotas = { SpiNNaker: 5000, "BrainScaleS-2": 2 };

describe("ResourceRequestTable", () => {
  beforeEach(() => {
    fetchMock.resetMocks();
    fetchMock.mockResponse(JSON.stringify(resourceRequests));
  });

  it("by default lists requests under review and accepted ones with a platform still to decide", async () => {
    fetchMock.mockResponse(
      JSON.stringify([
        makeResourceRequest({
          title: "Waiting for both",
          resource_uri: "/projects/a",
          description: JSON.stringify({ requestedQuotas }),
        }),
        makeResourceRequest({
          title: "Waiting for BrainScaleS-2",
          status: "accepted",
          resource_uri: "/projects/b",
          description: JSON.stringify({ requestedQuotas, declinedPlatforms: [] }),
          quotas: [makeQuota({ platform: "SpiNNaker", resource_uri: "/projects/b/quotas/1" })],
        }),
        makeResourceRequest({
          title: "All decided",
          status: "accepted",
          resource_uri: "/projects/c",
          description: JSON.stringify({ requestedQuotas, declinedPlatforms: ["BrainScaleS-2"] }),
          quotas: [makeQuota({ platform: "SpiNNaker", resource_uri: "/projects/c/quotas/1" })],
        }),
        makeResourceRequest({
          title: "Accepted before per-platform decisions",
          status: "accepted",
          resource_uri: "/projects/d",
          description: JSON.stringify({ requestedQuotas }),
          quotas: [makeQuota({ platform: "SpiNNaker", resource_uri: "/projects/d/quotas/1" })],
        }),
      ])
    );
    render(<ResourceRequestTable auth={{ token: "t" }} />);

    expect(await screen.findByText("Waiting for both")).toBeTruthy();
    const waitingRow = within(screen.getByText("Waiting for BrainScaleS-2").closest("tr") as HTMLElement);
    expect(waitingRow.getByText("BrainScaleS-2: pending")).toBeTruthy();
    expect(waitingRow.getByText("SpiNNaker: granted")).toBeTruthy();
    expect(screen.queryByText("All decided")).toBeNull();
    expect(screen.queryByText("Accepted before per-platform decisions")).toBeNull();
  });

  it("shows requests with the 'under review' status filter", async () => {
    render(<ResourceRequestTable auth={{ token: "t" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "under review" }));

    expect(await screen.findByText("Under review project")).toBeTruthy();
    expect(screen.queryByText("Accepted project")).toBeNull();
    expect(screen.queryByText("Rejected project")).toBeNull();
  });

  it("switches the visible requests when another status filter is selected", async () => {
    render(<ResourceRequestTable auth={{ token: "t" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "under review" }));
    await screen.findByText("Under review project");

    fireEvent.click(screen.getByRole("button", { name: "accepted" }));

    expect(await screen.findByText("Accepted project")).toBeTruthy();
    expect(screen.queryByText("Under review project")).toBeNull();
  });

  // Regression test for the original admin-app bug: when the default "under review"
  // filter matches no requests, the dialog is mounted with an undefined selection. The
  // table (and the dialog it renders) must still render rather than crash.
  it("renders without crashing when no requests match the default filter", async () => {
    const noUnderReview = [
      makeResourceRequest({ title: "Accepted project", status: "accepted", resource_uri: "/p/a" }),
      makeResourceRequest({ title: "Rejected project", status: "rejected", resource_uri: "/p/b" }),
    ];
    fetchMock.mockResponse(JSON.stringify(noUnderReview));
    render(<ResourceRequestTable auth={{ token: "t" }} />);

    // The filter bar appears even though the default-filtered list is empty, and switching
    // to "accepted" reveals a request — proving the table rendered rather than crashed.
    fireEvent.click(await screen.findByRole("button", { name: "accepted" }));
    expect(await screen.findByText("Accepted project")).toBeTruthy();
  });

  // The empty list must be distinguishable from "still loading": once the (empty)
  // response arrives, show an empty-state message rather than spinning forever.
  it("shows an empty-state message (not a perpetual spinner) when there are no requests", async () => {
    fetchMock.mockResponse(JSON.stringify([]));
    render(<ResourceRequestTable auth={{ token: "t" }} />);

    expect(await screen.findByText("No under review resource requests")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows a per-category message when the selected category has no requests", async () => {
    // The default fixture has no "in preparation" requests.
    render(<ResourceRequestTable auth={{ token: "t" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "under review" }));
    await screen.findByText("Under review project");

    fireEvent.click(screen.getByRole("button", { name: "in preparation" }));

    expect(await screen.findByText("No in preparation resource requests")).toBeTruthy();
  });

  it("filters the visible requests by the search field", async () => {
    render(<ResourceRequestTable auth={{ token: "t" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "under review" }));
    await screen.findByText("Under review project");

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nomatch" } });

    expect(screen.queryByText("Under review project")).toBeNull();
  });

  it("keeps the dialog on the same request after a decision removes it from the list", async () => {
    const before = makeResourceRequest({
      title: "Single platform",
      resource_uri: "/projects/a",
      description: JSON.stringify({ requestedQuotas: { SpiNNaker: 5000 } }),
    });
    const other = makeResourceRequest({
      title: "Another request",
      resource_uri: "/projects/b",
      submission_date: "2025-01-01",
      description: JSON.stringify({ requestedQuotas: { SpiNNaker: 10 } }),
    });
    let approved = false;
    fetchMock.mockResponse(async (req: Request) => {
      if (req.method === "PUT") {
        return { status: 200, body: "" };
      }
      if (req.method === "POST") {
        approved = true;
        return { status: 201, body: "" };
      }
      const after = {
        ...before,
        status: "accepted",
        description: JSON.stringify({ requestedQuotas: { SpiNNaker: 5000 }, declinedPlatforms: [] }),
        quotas: [makeQuota({ platform: "SpiNNaker", limit: 5000, resource_uri: "/projects/a/quotas/1" })],
      };
      return JSON.stringify(approved ? [after, other] : [before, other]);
    });
    render(<ResourceRequestTable auth={{ token: "t" }} />);

    fireEvent.click(await screen.findByText("Single platform"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Approve" }));

    // the request has left the "under review" list, but the dialog still shows it
    expect(await dialog.findByText("Granted 5000 core-hours")).toBeTruthy();
    await screen.findByText("Another request");
    expect(screen.queryAllByText("Single platform").length).toBe(1);
    expect(dialog.getByText("Single platform", { exact: false })).toBeTruthy();
  });
});

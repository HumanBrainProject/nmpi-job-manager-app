import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ResourceRequestDialog from "../../../src/components/admin/ResourceRequestDialog";
import type { Auth } from "../../../src/types";
import { makeResourceRequest } from "../../fixtures";

const auth: Auth = { token: "t" };

describe("ResourceRequestDialog", () => {
  beforeEach(() => {
    fetchMock.resetMocks();
  });

  it("shows the review actions for an 'under review' request", () => {
    const rr = makeResourceRequest({ status: "under review" });
    render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept with Requested Quotas" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept but Set Different Quotas" })).toBeTruthy();
  });

  it("shows the 'Add quota' action for an accepted request", () => {
    const rr = makeResourceRequest({ status: "accepted" });
    render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

    expect(screen.getByRole("button", { name: "Add quota" })).toBeTruthy();
  });

  it("posts a quota and closes when a valid limit is added", async () => {
    fetchMock.mockResponseOnce("", { status: 201 });
    const onClose = vi.fn();
    const rr = makeResourceRequest({ status: "accepted" });
    render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

    fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchMock.mock.calls.length).toBe(1);
  });

  it("does not post a quota when the limit is not a number", () => {
    const onClose = vi.fn();
    const rr = makeResourceRequest({ status: "accepted" });
    render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

    expect(fetchMock.mock.calls.length).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  // Regression test for the original admin-app bug: with the default "under review"
  // filter matching nothing, the table passes `filtered[0]` (undefined) to the dialog.
  // The dialog must render nothing rather than throw on the missing request.
  it("renders nothing (and does not throw) when no resource request is given", () => {
    const { container } = render(
      <ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={undefined} />
    );

    expect(container.firstChild).toBeNull();
  });

  it("posts the limit shown in the 'Add quota' row, not a hidden default", async () => {
    fetchMock.mockResponseOnce("", { status: 201 });
    const rr = makeResourceRequest({ status: "accepted" });
    render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

    const shown = (screen.getByRole("textbox") as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
    expect(Number(shown)).toBeGreaterThan(0);
    expect(requestBody(0).limit).toBe(Number(shown));
  });

  describe("accepting a request", () => {
    const description = JSON.stringify({ requestedQuotas: { SpiNNaker: 5000, "BrainScaleS-2": "2" } });

    it("shows the requested quotas rather than the raw description", () => {
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

      expect(screen.getByText("Requested quotas")).toBeTruthy();
      expect(screen.getByText("5000")).toBeTruthy();
      expect(screen.queryByText(description)).toBeNull();
    });

    it("shows a description that does not hold requested quotas", () => {
      const rr = makeResourceRequest({ status: "under review", description: "Some free text" });
      render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

      expect(screen.getByText("Some free text")).toBeTruthy();
    });

    it("creates the requested quotas with 'Accept with Requested Quotas'", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }], ["", { status: 201 }]);
      const onClose = vi.fn();
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept with Requested Quotas" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(fetchMock.mock.calls.length).toBe(3);
      expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
      expect(requestBody(0).status).toBe("accepted");
      expect(fetchMock.mock.calls[1][0]).toContain("/projects/proj-1/quotas/");
      expect([requestBody(1), requestBody(2)]).toEqual([
        { platform: "SpiNNaker", limit: 5000, units: "core-hours" },
        { platform: "BrainScaleS-2", limit: 2, units: "chip-hours" },
      ]);
    });

    it("only changes the status when no quotas were requested", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      const onClose = vi.fn();
      const rr = makeResourceRequest({ status: "under review", description: "" });
      render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept with Requested Quotas" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(fetchMock.mock.calls.length).toBe(1);
    });

    it("lets the admin change the quotas with 'Accept but Set Different Quotas'", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }], ["", { status: 201 }]);
      const onClose = vi.fn();
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept but Set Different Quotas" }));
      // pre-filled with the requested quotas
      expect((screen.getByLabelText("SpiNNaker limit") as HTMLInputElement).value).toBe("5000");
      expect(fetchMock.mock.calls.length).toBe(0);

      fireEvent.change(screen.getByLabelText("SpiNNaker limit"), { target: { value: "100" } });
      fireEvent.change(screen.getByLabelText("BrainScaleS-2 limit"), { target: { value: "" } });
      fireEvent.change(screen.getByLabelText("Demo limit"), { target: { value: "1" } });
      fireEvent.click(screen.getByRole("button", { name: "Accept with These Quotas" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(fetchMock.mock.calls.length).toBe(3);
      expect(requestBody(0).status).toBe("accepted");
      expect([requestBody(1), requestBody(2)]).toEqual([
        { platform: "SpiNNaker", limit: 100, units: "core-hours" },
        { platform: "Demo", limit: 1, units: "hours" },
      ]);
    });

    it("does not accept while a quota limit is invalid", () => {
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={vi.fn()} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept but Set Different Quotas" }));
      fireEvent.change(screen.getByLabelText("SpiNNaker limit"), { target: { value: "lots" } });

      expect(screen.getByRole("button", { name: "Accept with These Quotas" })).toHaveProperty("disabled", true);
    });

    it("stays open and reports quotas that could not be created", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }], ["", { status: 500 }]);
      const onClose = vi.fn();
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept with Requested Quotas" }));

      expect(await screen.findByText(/could not be created: BrainScaleS-2$/)).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("creates no quotas if the request could not be accepted", async () => {
      fetchMock.mockResponseOnce("", { status: 403 });
      const onClose = vi.fn();
      const rr = makeResourceRequest({ status: "under review", description });
      render(<ResourceRequestDialog auth={auth} open onClose={onClose} resourceRequest={rr} />);

      fireEvent.click(screen.getByRole("button", { name: "Accept with Requested Quotas" }));

      expect(await screen.findByText(/could not be accepted/)).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(1);
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

function requestBody(callIndex: number) {
  return JSON.parse(fetchMock.mock.calls[callIndex][1]?.body as string);
}

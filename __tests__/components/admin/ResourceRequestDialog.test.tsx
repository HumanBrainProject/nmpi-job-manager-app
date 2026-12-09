import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import ResourceRequestDialog from "../../../src/components/admin/ResourceRequestDialog";
import type { Auth, Project } from "../../../src/types";
import { makeQuota, makeResourceRequest } from "../../fixtures";

const auth: Auth = { token: "t" };

const requested = { SpiNNaker: 5000, "BrainScaleS-2": 2 };
const underReview = (overrides: Partial<Project> = {}) =>
  makeResourceRequest({
    status: "under review",
    description: JSON.stringify({ requestedQuotas: requested }),
    ...overrides,
  });
const acceptedPerPlatform = (declined: string[], overrides: Partial<Project> = {}) =>
  makeResourceRequest({
    status: "accepted",
    description: JSON.stringify({ requestedQuotas: requested, declinedPlatforms: declined }),
    ...overrides,
  });

function renderDialog(
  resourceRequest: Project | undefined,
  props: { onClose?: () => void; onChanged?: () => void } = {}
) {
  const onClose = props.onClose ?? vi.fn();
  const onChanged = props.onChanged ?? vi.fn();
  const result = render(
    <ResourceRequestDialog
      auth={auth}
      open
      onClose={onClose}
      onChanged={onChanged}
      resourceRequest={resourceRequest}
    />
  );
  return { ...result, onClose, onChanged };
}

function row(platform: string) {
  return within(
    // the decisions table comes before the table of existing quotas
    screen.getAllByRole("cell", { name: platform })[0].closest("tr") as HTMLElement
  );
}

function requestBody(callIndex: number) {
  return JSON.parse(fetchMock.mock.calls[callIndex][1]?.body as string);
}

describe("ResourceRequestDialog", () => {
  beforeEach(() => {
    fetchMock.resetMocks();
  });

  it("renders nothing (and does not throw) when no resource request is given", () => {
    const { container } = renderDialog(undefined);
    expect(container.firstChild).toBeNull();
  });

  describe("a request under review", () => {
    it("offers a decision for each requested platform", () => {
      renderDialog(underReview());

      for (const platform of Object.keys(requested)) {
        expect(row(platform).getByRole("button", { name: "Approve" })).toBeTruthy();
        expect(row(platform).getByRole("button", { name: "Decline" })).toBeTruthy();
      }
      expect(screen.getByRole("button", { name: "Reject request" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Approve all pending" })).toBeTruthy();
      expect(screen.queryByText(/requestedQuotas/)).toBeNull();
    });

    it("approving one platform accepts the request and creates only that quota", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }]);
      const { onClose, onChanged } = renderDialog(underReview());

      fireEvent.click(row("SpiNNaker").getByRole("button", { name: "Approve" }));

      expect(await screen.findByText("Granted 5000 core-hours")).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(2);
      expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
      expect(requestBody(0).status).toBe("accepted");
      // marks the request as decided per platform
      expect(JSON.parse(requestBody(0).description).declinedPlatforms).toEqual([]);
      expect(requestBody(1)).toEqual({ platform: "SpiNNaker", limit: 5000, units: "core-hours" });
      // the other platform is still waiting, and the dialog stays open
      expect(row("BrainScaleS-2").getByRole("button", { name: "Approve" })).toBeTruthy();
      expect(onChanged).toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("grants the limit entered by the admin", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }]);
      renderDialog(underReview());

      fireEvent.change(screen.getByLabelText("SpiNNaker limit"), { target: { value: "100" } });
      fireEvent.click(row("SpiNNaker").getByRole("button", { name: "Approve" }));

      expect(await screen.findByText("Granted 100 core-hours")).toBeTruthy();
      expect(requestBody(1).limit).toBe(100);
    });

    it("cannot approve an invalid limit", () => {
      renderDialog(underReview());

      fireEvent.change(screen.getByLabelText("SpiNNaker limit"), { target: { value: "lots" } });

      expect(row("SpiNNaker").getByRole("button", { name: "Approve" })).toHaveProperty("disabled", true);
      expect(screen.getByRole("button", { name: "Approve all pending" })).toHaveProperty("disabled", true);
    });

    it("declining one platform records it without changing the status", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      renderDialog(underReview());

      fireEvent.click(row("BrainScaleS-2").getByRole("button", { name: "Decline" }));

      expect(await row("BrainScaleS-2").findByText(/Declined/)).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(1);
      expect(requestBody(0).status).toBeUndefined();
      expect(JSON.parse(requestBody(0).description)).toEqual({
        requestedQuotas: requested,
        declinedPlatforms: ["BrainScaleS-2"],
      });
    });

    it("declining the last undecided platform rejects the request", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      const description = JSON.stringify({ requestedQuotas: requested, declinedPlatforms: ["SpiNNaker"] });
      renderDialog(underReview({ description }));

      fireEvent.click(row("BrainScaleS-2").getByRole("button", { name: "Decline" }));

      await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
      expect(requestBody(0).status).toBe("rejected");
      expect(JSON.parse(requestBody(0).description).declinedPlatforms).toEqual(["SpiNNaker", "BrainScaleS-2"]);
    });

    it("'Approve all pending' accepts the request and creates every quota", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }], ["", { status: 201 }]);
      renderDialog(underReview());

      fireEvent.click(screen.getByRole("button", { name: "Approve all pending" }));

      expect(await screen.findByText("Granted 2 chip-hours")).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(3);
      expect(requestBody(0).status).toBe("accepted");
      expect([requestBody(1), requestBody(2)]).toEqual([
        { platform: "SpiNNaker", limit: 5000, units: "core-hours" },
        { platform: "BrainScaleS-2", limit: 2, units: "chip-hours" },
      ]);
    });

    it("'Reject request' declines every platform and rejects the request", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      renderDialog(underReview());

      fireEvent.click(screen.getByRole("button", { name: "Reject request" }));

      await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
      expect(requestBody(0).status).toBe("rejected");
      expect(JSON.parse(requestBody(0).description).declinedPlatforms).toEqual(Object.keys(requested));
    });

    it("stays open and reports quotas that could not be created", async () => {
      fetchMock.mockResponses(["", { status: 200 }], ["", { status: 201 }], ["", { status: 500 }]);
      const { onClose } = renderDialog(underReview());

      fireEvent.click(screen.getByRole("button", { name: "Approve all pending" }));

      expect(await screen.findByText("These quotas could not be created: BrainScaleS-2")).toBeTruthy();
      expect(screen.getByText("Granted 5000 core-hours")).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("creates no quotas if the request could not be accepted", async () => {
      fetchMock.mockResponseOnce("", { status: 403, statusText: "Forbidden" });
      renderDialog(underReview());

      fireEvent.click(row("SpiNNaker").getByRole("button", { name: "Approve" }));

      expect(await screen.findByText("Forbidden")).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(1);
    });

    it("can be accepted without quotas when none were requested", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      renderDialog(underReview({ description: "Some free text" }));

      expect(screen.getByText("Some free text")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Accept without quotas" }));

      await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
      expect(requestBody(0)).toMatchObject({ status: "accepted" });
      expect(requestBody(0).description).toBeUndefined();
    });
  });

  describe("an accepted request", () => {
    it("approving a pending platform only creates its quota", async () => {
      fetchMock.mockResponseOnce("", { status: 201 });
      const quotas = [makeQuota({ platform: "SpiNNaker", limit: 5000 })];
      renderDialog(acceptedPerPlatform([], { quotas }));

      expect(row("SpiNNaker").getByText("Granted 5000 core-hours")).toBeTruthy();
      fireEvent.click(row("BrainScaleS-2").getByRole("button", { name: "Approve" }));

      expect(await screen.findByText("Granted 2 chip-hours")).toBeTruthy();
      expect(fetchMock.mock.calls.length).toBe(1);
      expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    });

    it("declining the last pending platform does not reject the request", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      renderDialog(acceptedPerPlatform(["SpiNNaker"]));

      fireEvent.click(row("BrainScaleS-2").getByRole("button", { name: "Decline" }));

      await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
      expect(requestBody(0).status).toBeUndefined();
    });

    it("a declined platform can be undone", async () => {
      fetchMock.mockResponseOnce("", { status: 200 });
      renderDialog(acceptedPerPlatform(["BrainScaleS-2"]));

      fireEvent.click(row("BrainScaleS-2").getByRole("button", { name: "undo" }));

      expect(await row("BrainScaleS-2").findByRole("button", { name: "Approve" })).toBeTruthy();
      expect(requestBody(0).status).toBeUndefined();
      expect(JSON.parse(requestBody(0).description).declinedPlatforms).toEqual([]);
    });

    it("treats ungranted platforms of a request accepted before per-platform decisions as decided", () => {
      const quotas = [makeQuota({ platform: "SpiNNaker", limit: 1000 })];
      renderDialog(
        makeResourceRequest({
          status: "accepted",
          quotas,
          description: JSON.stringify({ requestedQuotas: requested }),
        })
      );

      expect(row("BrainScaleS-2").getByText("Not granted")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    });

    it("shows the 'Add quota' action", () => {
      renderDialog(makeResourceRequest({ status: "accepted" }));
      expect(screen.getByRole("button", { name: "Add quota" })).toBeTruthy();
    });

    it("posts a quota and closes when a valid limit is added", async () => {
      fetchMock.mockResponseOnce("", { status: 201 });
      const { onClose } = renderDialog(makeResourceRequest({ status: "accepted" }));

      fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(fetchMock.mock.calls.length).toBe(1);
    });

    it("posts the limit shown in the 'Add quota' row, not a hidden default", async () => {
      fetchMock.mockResponseOnce("", { status: 201 });
      renderDialog(makeResourceRequest({ status: "accepted" }));

      const shown = (screen.getByRole("textbox") as HTMLInputElement).value;
      fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

      await waitFor(() => expect(fetchMock.mock.calls.length).toBe(1));
      expect(Number(shown)).toBeGreaterThan(0);
      expect(requestBody(0).limit).toBe(Number(shown));
    });

    it("does not post a quota when the limit is not a number", () => {
      const { onClose } = renderDialog(makeResourceRequest({ status: "accepted" }));

      fireEvent.change(screen.getByRole("textbox"), { target: { value: "abc" } });
      fireEvent.click(screen.getByRole("button", { name: "Add quota" }));

      expect(fetchMock.mock.calls.length).toBe(0);
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it("offers no decisions on a rejected request", () => {
    renderDialog(
      makeResourceRequest({ status: "rejected", description: JSON.stringify({ requestedQuotas: requested }) })
    );

    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject request" })).toBeNull();
  });
});

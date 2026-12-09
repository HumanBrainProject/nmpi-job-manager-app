import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";

import QuotasTable from "./QuotasTable";
import { addQuota, updateResourceRequest } from "../../datastore";
import { defaultQuotaSizes, platformUnits } from "../../globals";
import type { Auth, NewQuota, Project, ProjectStatus, Quota } from "../../types";
import { formatQuotaRequest, parseQuotaRequest, platformDecisions } from "../../utils";
import type { PlatformDecision } from "../../utils";

interface RRDialogProps {
  auth: Auth;
  open: boolean;
  resourceRequest: Project | undefined;
  onClose: () => void;
  // Called after each change, so the caller can reload the requests while the dialog stays open.
  onChanged?: () => void;
}

const chipColours: Record<string, string> = {
  accepted: "#99cc33",
  "under review": "#99cc33",
  "in preparation": "#ffcc00",
  rejected: "#ff9966",
};

function isValidNumber(value: string): boolean {
  return value.trim() !== "" && !isNaN(Number(value));
}

function isValidLimit(value: string): boolean {
  return isValidNumber(value) && Number(value) > 0;
}

// Changes made in this dialog, applied over the request passed in until the caller reloads it.
interface LocalChanges {
  resourceUri: string;
  status?: ProjectStatus;
  description?: string;
  quotas: Quota[];
}

function applyChanges(project: Project, changes: LocalChanges | null): Project {
  if (!changes || changes.resourceUri !== project.resource_uri) {
    return project;
  }
  // after a reload the new quotas are in the project itself, so don't add them twice
  const newQuotas = changes.quotas.filter((q) => !project.quotas.some((p) => p.platform === q.platform));
  return {
    ...project,
    status: changes.status ?? project.status,
    description: changes.description ?? project.description,
    quotas: [...project.quotas, ...newQuotas],
  };
}

interface PlatformRowProps {
  decision: PlatformDecision;
  limit: string;
  setLimit: (value: string) => void;
  editable: boolean;
  busy: boolean;
  onApprove: () => void;
  onDecline: () => void;
  onUndo: () => void;
}

function PlatformRow(props: PlatformRowProps) {
  const { decision, limit, editable, busy } = props;
  const units = platformUnits[decision.platform] || "";
  let outcome = <></>;
  switch (decision.state) {
    case "pending":
      outcome = editable ? (
        <>
          <Button
            size="small"
            variant="contained"
            disabled={busy || !isValidLimit(limit)}
            onClick={props.onApprove}
          >
            Approve
          </Button>
          &nbsp;
          <Button size="small" variant="outlined" disabled={busy} onClick={props.onDecline}>
            Decline
          </Button>
        </>
      ) : (
        <>Pending</>
      );
      break;
    case "granted":
      outcome = <>{`Granted ${decision.granted?.limit} ${decision.granted?.units}`}</>;
      break;
    case "declined":
      outcome = (
        <>
          Declined
          {editable && (
            <>
              {" "}
              (
              <Link component="button" disabled={busy} onClick={props.onUndo}>
                undo
              </Link>
              )
            </>
          )}
        </>
      );
      break;
    case "not granted":
      outcome = <>Not granted</>;
      break;
  }
  const valid = isValidLimit(limit);
  return (
    <TableRow>
      <TableCell>{decision.platform}</TableCell>
      <TableCell>{`${decision.requested} ${units}`}</TableCell>
      <TableCell>
        {decision.state === "pending" && editable ? (
          <TextField
            size="small"
            value={limit}
            slotProps={{ htmlInput: { "aria-label": `${decision.platform} limit` } }}
            onChange={(event: ChangeEvent<HTMLInputElement>) => props.setLimit(event.target.value)}
            error={!valid}
            helperText={valid ? "" : "Enter a positive number"}
          />
        ) : (
          ""
        )}
      </TableCell>
      <TableCell>{outcome}</TableCell>
    </TableRow>
  );
}

function ResourceRequestDialog(props: RRDialogProps) {
  const { auth, onClose, open } = props;
  const onChanged = props.onChanged ?? (() => {});
  const [newQuotaPlatform, setNewQuotaPlatform] = useState("SpiNNaker");
  const [newQuotaLimit, setNewQuotaLimit] = useState(defaultQuotaSizes.SpiNNaker);
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [changes, setChanges] = useState<LocalChanges | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const resourceUri = props.resourceRequest?.resource_uri;
  // Reset when a different request is shown.
  useEffect(() => {
    setLimits({});
    setChanges(null);
    setError("");
  }, [resourceUri]);
  // A reloaded request already includes the changes made here.
  useEffect(() => {
    setChanges((current) => (current ? { ...current, status: undefined, description: undefined } : null));
  }, [props.resourceRequest]);

  if (!props.resourceRequest) {
    return null;
  }
  const resourceRequest = applyChanges(props.resourceRequest, changes);
  const request = parseQuotaRequest(resourceRequest.description);
  const decisions = platformDecisions(resourceRequest);
  const pending = decisions.filter((d) => d.state === "pending");
  const editable = resourceRequest.status === "under review" || resourceRequest.status === "accepted";
  const limitFor = (d: PlatformDecision) => limits[d.platform] ?? String(d.requested);

  const recordChange = (change: Omit<Partial<LocalChanges>, "resourceUri">) => {
    setChanges((current) => {
      const base = current ?? { resourceUri: resourceRequest.resource_uri, quotas: [] };
      return { ...base, ...change, quotas: [...base.quotas, ...(change.quotas ?? [])] };
    });
  };

  const putRequest = async (status: ProjectStatus | undefined, declined: string[] | undefined) => {
    const description = declined && request ? formatQuotaRequest(request.requested, declined) : undefined;
    await updateResourceRequest(
      resourceRequest,
      {
        title: resourceRequest.title,
        abstract: resourceRequest.abstract,
        owner: resourceRequest.owner,
        ...(status ? { status } : {}),
        ...(description !== undefined ? { description } : {}),
      },
      auth
    );
    recordChange({ ...(status ? { status } : {}), ...(description !== undefined ? { description } : {}) });
  };

  // Runs one admin action: catches and reports errors, disables the buttons meanwhile, and lets the caller
  // reload afterwards, whether or not the action succeeded (it may have partly succeeded).
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      console.error(err);
      setError(String(err instanceof Error ? err.message : err) || "The request failed");
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  // Accepts the request if it is still under review, then creates the quotas. The API has no single call for
  // both, so if creating a quota fails the request stays accepted and the failure is reported.
  const approve = (toApprove: PlatformDecision[]) =>
    run(async () => {
      if (resourceRequest.status === "under review") {
        // declinedPlatforms is written now, which marks the request as handled per platform
        await putRequest("accepted", request?.declined ?? []);
      }
      const results = await Promise.allSettled(
        toApprove.map(async (d) => {
          const quota: NewQuota = {
            platform: d.platform,
            limit: Number(limitFor(d)),
            units: platformUnits[d.platform] || "",
          };
          await addQuota(resourceRequest, quota, auth);
          return quota;
        })
      );
      const created = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      recordChange({
        quotas: created.map((q) => ({
          ...q,
          usage: 0,
          project: resourceRequest.resource_uri,
          resource_uri: `${resourceRequest.resource_uri}/quotas/new-${q.platform}`,
        })),
      });
      const failed = toApprove.filter((_, i) => results[i].status === "rejected").map((d) => d.platform);
      if (failed.length > 0) {
        throw new Error(`These quotas could not be created: ${failed.join(", ")}`);
      }
    });

  // Declining the last undecided platform of a request under review, with nothing granted, rejects it.
  const decline = (platforms: string[]) =>
    run(async () => {
      const declined = [...(request?.declined ?? []), ...platforms];
      const nothingLeft = decisions.every((d) => d.state === "declined" || platforms.includes(d.platform));
      const reject = resourceRequest.status === "under review" && nothingLeft;
      await putRequest(reject ? "rejected" : undefined, declined);
    });

  const undoDecline = (platform: string) =>
    run(() =>
      putRequest(
        undefined,
        (request?.declined ?? []).filter((p) => p !== platform)
      )
    );

  const handleNewQuotaPlatform = (platform: string) => {
    setNewQuotaPlatform(platform);
    setNewQuotaLimit(defaultQuotaSizes[platform] ?? "");
  };

  const handleAddQuota = () => {
    if (!isValidNumber(newQuotaLimit)) {
      return;
    }
    const newQuota: NewQuota = {
      platform: newQuotaPlatform,
      limit: Number(newQuotaLimit),
      units: platformUnits[newQuotaPlatform] || "",
    };
    addQuota(resourceRequest, newQuota, auth)
      .then(onClose)
      .catch((err) => console.error(err));
  };

  const allPendingValid = pending.every((d) => isValidLimit(limitFor(d)));
  const actions = (
    <>
      <Button variant="contained" color="secondary" onClick={onClose}>
        Close
      </Button>
      {resourceRequest.status === "under review" && (
        <Button
          variant="contained"
          disabled={busy}
          onClick={() =>
            pending.length > 0
              ? decline(pending.map((d) => d.platform))
              : run(() => putRequest("rejected", undefined))
          }
        >
          Reject request
        </Button>
      )}
      {resourceRequest.status === "under review" && decisions.length === 0 && (
        <Button
          variant="contained"
          disabled={busy}
          onClick={() => run(() => putRequest("accepted", undefined))}
        >
          Accept without quotas
        </Button>
      )}
      {editable && pending.length > 1 && (
        <Button variant="contained" disabled={busy || !allPendingValid} onClick={() => approve(pending)}>
          Approve all pending
        </Button>
      )}
      {resourceRequest.status === "accepted" && (
        <Button variant="contained" onClick={handleAddQuota}>
          Add quota
        </Button>
      )}
    </>
  );

  let dateInformation = <></>;
  if (resourceRequest.status === "accepted") {
    dateInformation = (
      <Typography variant="caption">
        <b>Submitted</b>: {resourceRequest.submission_date}&nbsp;
        <b>Accepted</b>: {resourceRequest.decision_date ?? "today"}
      </Typography>
    );
  } else if (resourceRequest.submission_date) {
    dateInformation = (
      <Typography variant="caption">
        <b>Submitted</b>: {resourceRequest.submission_date}
      </Typography>
    );
  }

  return (
    <Dialog onClose={onClose} open={open} fullWidth maxWidth="lg">
      <DialogTitle>
        <Chip
          label={resourceRequest.status}
          size="small"
          sx={{ backgroundColor: chipColours[resourceRequest.status] }}
        />
        &nbsp;{resourceRequest.title}
        <br />
        {dateInformation}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ marginBottom: 1 }}>
          {resourceRequest.abstract}
        </Typography>
        {request === null && resourceRequest.description && (
          <Typography variant="caption" component="p" sx={{ marginBottom: 2 }}>
            {resourceRequest.description}
          </Typography>
        )}
        <Typography variant="subtitle1">Requested quotas</Typography>
        {decisions.length === 0 ? (
          <Typography variant="body2" sx={{ marginBottom: 2 }}>
            None
          </Typography>
        ) : (
          <Table size="small" sx={{ marginBottom: 2 }}>
            <TableHead>
              <TableRow>
                <TableCell>Platform</TableCell>
                <TableCell>Requested</TableCell>
                <TableCell>Limit to grant</TableCell>
                <TableCell>Decision</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {decisions.map((d) => (
                <PlatformRow
                  key={d.platform}
                  decision={d}
                  limit={limitFor(d)}
                  setLimit={(value) => setLimits({ ...limits, [d.platform]: value })}
                  editable={editable}
                  busy={busy}
                  onApprove={() => approve([d])}
                  onDecline={() => decline([d.platform])}
                  onUndo={() => undoDecline(d.platform)}
                />
              ))}
            </TableBody>
          </Table>
        )}
        <QuotasTable
          quotas={resourceRequest.quotas}
          newQuotaPlatform={newQuotaPlatform}
          setNewQuotaPlatform={handleNewQuotaPlatform}
          newQuotaLimit={newQuotaLimit}
          setNewQuotaLimit={setNewQuotaLimit}
          allowNew={resourceRequest.status === "accepted"}
        />
        {error && (
          <Typography color="error" variant="body2" sx={{ marginTop: 1 }}>
            {error}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>{actions}</DialogActions>
    </Dialog>
  );
}

export default ResourceRequestDialog;

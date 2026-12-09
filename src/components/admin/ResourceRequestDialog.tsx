import { useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
import type { Auth, NewQuota, Project } from "../../types";
import { parseRequestedQuotas } from "../../utils";

interface RRDialogProps {
  auth: Auth;
  open: boolean;
  resourceRequest: Project | undefined;
  onClose: () => void;
}

const chipColours: Record<string, string> = {
  accepted: "#99cc33",
  "under review": "#99cc33",
  "in preparation": "#ffcc00",
  rejected: "#ff9966",
};

const platforms = Object.keys(platformUnits);

function isValidNumber(value: string): boolean {
  return value.trim() !== "" && !isNaN(Number(value));
}

// An empty limit means "no quota for this platform".
function isValidLimit(value: string): boolean {
  return value.trim() === "" || (isValidNumber(value) && Number(value) >= 0);
}

interface AcceptedRequestActionsProps {
  onClose: () => void;
  onAddQuota: () => void;
}

interface UnderReviewRequestActionsProps {
  onClose: () => void;
  onAcceptRequest: () => void;
  onRejectRequest: () => void;
  onSetQuotas: () => void;
}

interface SetQuotasActionsProps {
  onBack: () => void;
  onAccept: () => void;
  canAccept: boolean;
}

function AcceptedRequestActions(props: AcceptedRequestActionsProps) {
  return (
    <>
      <Button variant="contained" color="secondary" onClick={props.onClose}>
        Cancel
      </Button>
      <Button variant="contained" onClick={props.onAddQuota}>
        Add quota
      </Button>
    </>
  );
}

function UnderReviewRequestActions(props: UnderReviewRequestActionsProps) {
  return (
    <>
      <Button variant="contained" color="secondary" onClick={props.onClose}>
        Cancel
      </Button>
      <Button variant="contained" onClick={props.onRejectRequest}>
        Reject
      </Button>
      <Button variant="contained" onClick={props.onAcceptRequest}>
        Accept with Requested Quotas
      </Button>
      <Button variant="contained" onClick={props.onSetQuotas}>
        Accept but Set Different Quotas
      </Button>
    </>
  );
}

function SetQuotasActions(props: SetQuotasActionsProps) {
  return (
    <>
      <Button variant="contained" color="secondary" onClick={props.onBack}>
        Back
      </Button>
      <Button variant="contained" onClick={props.onAccept} disabled={!props.canAccept}>
        Accept with These Quotas
      </Button>
    </>
  );
}

function DefaultActions({ onClose }: { onClose: () => void }) {
  return (
    <Button variant="contained" color="secondary" onClick={onClose}>
      Cancel
    </Button>
  );
}

function RequestedQuotasTable({ quotas }: { quotas: Record<string, number> }) {
  const entries = Object.entries(quotas);
  return (
    <>
      <Typography variant="subtitle1">Requested quotas</Typography>
      {entries.length === 0 ? (
        <Typography variant="body2">None</Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Platform</TableCell>
              <TableCell>Limit</TableCell>
              <TableCell>Units</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {entries.map(([platform, limit]) => (
              <TableRow key={platform}>
                <TableCell>{platform}</TableCell>
                <TableCell>{limit}</TableCell>
                <TableCell>{platformUnits[platform] || ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

interface QuotaLimitsFormProps {
  limits: Record<string, string>;
  setLimit: (platform: string, value: string) => void;
}

function QuotaLimitsForm({ limits, setLimit }: QuotaLimitsFormProps) {
  return (
    <>
      <Typography variant="subtitle1">Quotas to create on acceptance</Typography>
      <Typography variant="caption">Leave a limit empty to create no quota for that platform.</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Platform</TableCell>
            <TableCell>Limit</TableCell>
            <TableCell>Units</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {platforms.map((platform) => {
            const value = limits[platform] ?? "";
            const valid = isValidLimit(value);
            return (
              <TableRow key={platform}>
                <TableCell>{platform}</TableCell>
                <TableCell>
                  <TextField
                    size="small"
                    value={value}
                    slotProps={{ htmlInput: { "aria-label": `${platform} limit` } }}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => setLimit(platform, event.target.value)}
                    error={!valid}
                    helperText={valid ? "" : "Enter a number"}
                  />
                </TableCell>
                <TableCell>{platformUnits[platform]}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </>
  );
}

function ResourceRequestDialog(props: RRDialogProps) {
  const { auth, onClose, resourceRequest, open } = props;
  const [newQuotaPlatform, setNewQuotaPlatform] = useState("SpiNNaker");
  const [newQuotaLimit, setNewQuotaLimit] = useState(defaultQuotaSizes.SpiNNaker);
  const [settingQuotas, setSettingQuotas] = useState(false);
  const [quotaLimits, setQuotaLimits] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const requestedQuotas = parseRequestedQuotas(resourceRequest?.description);

  // Reset the per-request state whenever a different request is shown.
  useEffect(() => {
    setSettingQuotas(false);
    setError("");
  }, [resourceRequest]);

  if (!resourceRequest) {
    return null;
  }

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

  const updateStatus = (status: string) =>
    updateResourceRequest(
      resourceRequest,
      {
        title: resourceRequest.title,
        abstract: resourceRequest.abstract,
        owner: resourceRequest.owner,
        status,
      },
      auth
    );

  // Accept the request, then create the given quotas. The API has no single call for both, so if creating a
  // quota fails the request stays accepted; the error is shown, and missing quotas can be added with "Add quota".
  const accept = async (quotas: Record<string, number>) => {
    setError("");
    try {
      await updateStatus("accepted");
    } catch (err) {
      console.error(err);
      setError(`The request could not be accepted: ${err}`);
      return;
    }
    const results = await Promise.allSettled(
      Object.entries(quotas).map(([platform, limit]) =>
        addQuota(resourceRequest, { platform, limit, units: platformUnits[platform] || "" }, auth)
      )
    );
    const failed = Object.keys(quotas).filter((_, i) => results[i].status === "rejected");
    if (failed.length > 0) {
      setError(`The request was accepted, but these quotas could not be created: ${failed.join(", ")}`);
      return;
    }
    onClose();
  };

  const handleAcceptRequest = () => accept(requestedQuotas ?? {});
  const handleRejectRequest = () => {
    updateStatus("rejected")
      .then(onClose)
      .catch((err) => console.error(err));
  };

  const handleSetQuotas = () => {
    setQuotaLimits(
      Object.fromEntries(
        Object.entries(requestedQuotas ?? {}).map(([platform, limit]) => [platform, String(limit)])
      )
    );
    setError("");
    setSettingQuotas(true);
  };
  const quotaLimitsValid = Object.values(quotaLimits).every(isValidLimit);
  const handleAcceptWithQuotas = () => {
    const quotas: Record<string, number> = {};
    for (const [platform, value] of Object.entries(quotaLimits)) {
      if (value.trim() !== "" && Number(value) > 0) {
        quotas[platform] = Number(value);
      }
    }
    accept(quotas);
  };

  let actions = <DefaultActions onClose={onClose} />;
  let dateInformation = <></>;
  let requestedQuotasInformation = <></>;
  switch (resourceRequest.status) {
    case "accepted":
      actions = <AcceptedRequestActions onClose={onClose} onAddQuota={handleAddQuota} />;
      dateInformation = (
        <Typography variant="caption">
          <b>Submitted</b>: {resourceRequest.submission_date}&nbsp;
          <b>Accepted</b>: {resourceRequest.decision_date}
        </Typography>
      );
      break;
    case "under review":
      if (settingQuotas) {
        actions = (
          <SetQuotasActions
            onBack={() => setSettingQuotas(false)}
            onAccept={handleAcceptWithQuotas}
            canAccept={quotaLimitsValid}
          />
        );
        requestedQuotasInformation = (
          <QuotaLimitsForm
            limits={quotaLimits}
            setLimit={(platform, value) => setQuotaLimits({ ...quotaLimits, [platform]: value })}
          />
        );
      } else {
        actions = (
          <UnderReviewRequestActions
            onClose={onClose}
            onAcceptRequest={handleAcceptRequest}
            onRejectRequest={handleRejectRequest}
            onSetQuotas={handleSetQuotas}
          />
        );
        requestedQuotasInformation = <RequestedQuotasTable quotas={requestedQuotas ?? {}} />;
      }
      dateInformation = (
        <Typography variant="caption">
          <b>Submitted</b>: {resourceRequest.submission_date}
        </Typography>
      );
      break;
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
        {requestedQuotas === null && resourceRequest.description && (
          <Typography variant="caption" component="p" sx={{ marginBottom: 2 }}>
            {resourceRequest.description}
          </Typography>
        )}
        {requestedQuotasInformation}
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

import type { Project, Quota } from "./types";

function timeFormat(defaultFormatDate: string | null | undefined): string {
  const formattedDate =
    String(defaultFormatDate).slice(0, 4) +
    "/" +
    String(defaultFormatDate).slice(5, 7) +
    "/" +
    String(defaultFormatDate).slice(8, 10) +
    " " +
    String(defaultFormatDate).slice(11, 19);

  return formattedDate;
}

function parseArray(string: string): string[] {
  const parts = string.split(",");
  return parts.map((item) => item.trim());
}

function formatArray(arr: unknown): string {
  if (Array.isArray(arr)) {
    return arr.join(", ");
  } else if (arr) {
    return String(arr);
  } else {
    return "";
  }
}

function isEmpty(obj: object): boolean {
  return Object.keys(obj).length === 0;
}

function isAlmostEmpty(obj: object): boolean {
  return Object.keys(obj).length <= 1;
}

function jobIsIncomplete(job: { status: string }): boolean {
  return ["submitted", "running", "validated"].includes(job.status);
}

const EXTENSION_CONTENT_TYPE_MAP: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  txt: "text/plain",
  out: "text/plain",
  err: "text/plain",
  //zip: "application/zip",
  //pdf: "application/pdf",
};

function guessContentType(url: string): string | null | undefined {
  const parts = url.split(".");
  const extension = parts[parts.length - 1];
  if (extension) {
    return EXTENSION_CONTENT_TYPE_MAP[extension.toLowerCase()];
  } else {
    return null;
  }
}

// A resource request's quotas are stored in the project's description as JSON:
// {"requestedQuotas": {platform: limit}, "declinedPlatforms": [platform, ...]}.
// "requestedQuotas" is written by the user (see EditProjectDialog); "declinedPlatforms" is written by admins,
// who approve or decline each requested platform separately (see ResourceRequestDialog). Its presence, even
// when empty, marks a request handled per platform.
interface QuotaRequest {
  requested: Record<string, number>;
  declined: string[];
  perPlatform: boolean;
}

// Returns null if the description is not in that form. Keeps only positive numeric limits (the user's dialog
// may have stored them as strings).
function parseQuotaRequest(description: string | null | undefined): QuotaRequest | null {
  let parsed: { requestedQuotas?: unknown; declinedPlatforms?: unknown };
  try {
    parsed = JSON.parse(description || "");
  } catch {
    return null;
  }
  const requested = parsed?.requestedQuotas;
  if (typeof requested !== "object" || requested === null) {
    return null;
  }
  const quotas: Record<string, number> = {};
  for (const [platform, value] of Object.entries(requested)) {
    const limit = Number(value);
    if (Number.isFinite(limit) && limit > 0) {
      quotas[platform] = limit;
    }
  }
  const declined = Array.isArray(parsed.declinedPlatforms)
    ? parsed.declinedPlatforms.filter((platform): platform is string => typeof platform === "string")
    : [];
  return { requested: quotas, declined, perPlatform: Array.isArray(parsed.declinedPlatforms) };
}

function parseRequestedQuotas(description: string | null | undefined): Record<string, number> | null {
  return parseQuotaRequest(description)?.requested ?? null;
}

// Whether an admin still has to decide on this request: it is under review, or it was accepted when its first
// platform was approved and another platform is still pending.
function awaitsDecision(project: Project): boolean {
  return (
    project.status === "under review" ||
    (project.status === "accepted" && platformDecisions(project).some((d) => d.state === "pending"))
  );
}

function formatQuotaRequest(requested: Record<string, number>, declined: string[]): string {
  return JSON.stringify({ requestedQuotas: requested, declinedPlatforms: declined });
}

// "not granted" is for requests accepted before platforms were decided separately, whose quotas may have
// been added by hand under other platforms: a requested platform without a quota is not awaiting a decision.
type PlatformState = "pending" | "granted" | "declined" | "not granted";

interface PlatformDecision {
  platform: string;
  requested: number;
  state: PlatformState;
  granted?: Quota;
}

function platformDecisions(project: Project): PlatformDecision[] {
  const request = parseQuotaRequest(project.description);
  if (!request) {
    return [];
  }
  let undecided: PlatformState = "pending";
  if (project.status === "rejected") {
    undecided = "declined";
  } else if (project.status === "accepted" && !request.perPlatform) {
    undecided = "not granted";
  }
  return Object.entries(request.requested).map(([platform, requested]) => {
    const granted = project.quotas.find((quota) => quota.platform === platform);
    if (granted) {
      return { platform, requested, state: "granted", granted };
    }
    return { platform, requested, state: request.declined.includes(platform) ? "declined" : undecided };
  });
}

// Collab ids (e.g. "neuromorphic-testing-private", or "private-<username>" for a user's private space) are
// letters, digits, dots, underscores and hyphens. Anything else in a collab id taken from the URL, such as "/",
// "\" or a tab, could turn a path built from it into a redirect to another site.
const COLLAB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function isValidCollabId(collabId: string): boolean {
  return COLLAB_ID_PATTERN.test(collabId);
}

// The collab requested by the Collaboratory, which embeds the app as /?clb-collab-id=<collab>, or null if there
// is none or it is not a valid collab id.
function getRequestedCollabId(href: string): string | null {
  const requested = new URL(href).searchParams.get("clb-collab-id");
  if (requested && !isValidCollabId(requested)) {
    console.warn(`Ignoring invalid collab id in URL: ${JSON.stringify(requested)}`);
    return null;
  }
  return requested || null;
}

export {
  timeFormat,
  parseArray,
  formatArray,
  isEmpty,
  isAlmostEmpty,
  jobIsIncomplete,
  guessContentType,
  parseQuotaRequest,
  parseRequestedQuotas,
  formatQuotaRequest,
  platformDecisions,
  awaitsDecision,
  isValidCollabId,
  getRequestedCollabId,
};
export type { QuotaRequest, PlatformState, PlatformDecision };

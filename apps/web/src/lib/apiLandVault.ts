import type { LandAreaUnit, LandAssessment, LandDocKind, LandDocument } from "@buildora/shared";
import { request } from "./api";

/* The land document vault on a project. */

function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export interface LandVault {
  documents: LandDocument[];
  assessment: LandAssessment;
  /** Only the owner adds, corrects and removes papers. */
  canEdit: boolean;
}

export async function getLandVault(token: string, projectId: string): Promise<LandVault> {
  const res = await request<{ data: LandVault }>(`/api/projects/${projectId}/land-docs`, {
    headers: authed(token),
  });
  return res.data;
}

export async function addLandDoc(
  token: string,
  projectId: string,
  input: { kind: LandDocKind; fileUrl: string; title?: string }
): Promise<LandDocument> {
  const res = await request<{ data: { document: LandDocument } }>(
    `/api/projects/${projectId}/land-docs`,
    { method: "POST", headers: authed(token), body: JSON.stringify(input) }
  );
  return res.data.document;
}

export interface LandDocEdit {
  title?: string;
  ownerName?: string;
  dagNumber?: string;
  khatianNumber?: string;
  mouza?: string;
  areaValue?: number | null;
  areaUnit?: LandAreaUnit | null;
  taxPaidThrough?: string | null;
}

export async function updateLandDoc(
  token: string,
  projectId: string,
  docId: string,
  edit: LandDocEdit
): Promise<LandDocument> {
  const res = await request<{ data: { document: LandDocument } }>(
    `/api/projects/${projectId}/land-docs/${docId}`,
    { method: "PATCH", headers: authed(token), body: JSON.stringify(edit) }
  );
  return res.data.document;
}

export async function rereadLandDoc(
  token: string,
  projectId: string,
  docId: string
): Promise<LandDocument> {
  const res = await request<{ data: { document: LandDocument } }>(
    `/api/projects/${projectId}/land-docs/${docId}/read`,
    { method: "POST", headers: authed(token) }
  );
  return res.data.document;
}

export async function removeLandDoc(
  token: string,
  projectId: string,
  docId: string
): Promise<void> {
  await request(`/api/projects/${projectId}/land-docs/${docId}`, {
    method: "DELETE",
    headers: authed(token),
  });
}

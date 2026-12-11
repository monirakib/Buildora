import type { Aftercare, MaintenanceTask, WarrantyClaim } from "@buildora/shared";
import { request } from "./api";

/* Aftercare on a handed-over building: warranties, claims, maintenance. */

function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export async function getAftercare(token: string, projectId: string): Promise<Aftercare> {
  const res = await request<{ data: { aftercare: Aftercare } }>(
    `/api/projects/${projectId}/aftercare`,
    { headers: authed(token) }
  );
  return res.data.aftercare;
}

export async function addMaintenanceTask(
  token: string,
  projectId: string,
  input: { title: string; intervalMonths: number; note?: string }
): Promise<MaintenanceTask> {
  const res = await request<{ data: { task: MaintenanceTask } }>(
    `/api/projects/${projectId}/aftercare/tasks`,
    { method: "POST", headers: authed(token), body: JSON.stringify(input) }
  );
  return res.data.task;
}

export async function completeMaintenanceTask(
  token: string,
  projectId: string,
  taskId: string
): Promise<MaintenanceTask> {
  const res = await request<{ data: { task: MaintenanceTask } }>(
    `/api/projects/${projectId}/aftercare/tasks/${taskId}/done`,
    { method: "POST", headers: authed(token), body: JSON.stringify({}) }
  );
  return res.data.task;
}

export async function removeMaintenanceTask(
  token: string,
  projectId: string,
  taskId: string
): Promise<void> {
  await request(`/api/projects/${projectId}/aftercare/tasks/${taskId}`, {
    method: "DELETE",
    headers: authed(token),
  });
}

export interface ClaimInput {
  warrantyIndex: number;
  description: string;
  photoUrls: string[];
  notifyContractor: boolean;
  toEmail?: string;
}

export async function makeWarrantyClaim(
  token: string,
  projectId: string,
  input: ClaimInput
): Promise<WarrantyClaim> {
  const res = await request<{ data: { claim: WarrantyClaim } }>(
    `/api/projects/${projectId}/aftercare/claims`,
    { method: "POST", headers: authed(token), body: JSON.stringify(input) }
  );
  return res.data.claim;
}

export async function resolveWarrantyClaim(
  token: string,
  projectId: string,
  claimId: string,
  note: string
): Promise<WarrantyClaim> {
  const res = await request<{ data: { claim: WarrantyClaim } }>(
    `/api/projects/${projectId}/aftercare/claims/${claimId}/resolve`,
    { method: "POST", headers: authed(token), body: JSON.stringify({ note }) }
  );
  return res.data.claim;
}

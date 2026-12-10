import type { ProgressCertificate, PublicCertificate } from "@buildora/shared";
import { API_BASE_URL, request } from "./api";

/* Progress certificates: the owner issues them, a bank checks them. */

function authed(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export async function listCertificates(
  token: string,
  projectId: string
): Promise<ProgressCertificate[]> {
  const res = await request<{ data: { certificates: ProgressCertificate[] } }>(
    `/api/projects/${projectId}/certificates`,
    { headers: authed(token) }
  );
  return res.data.certificates;
}

export async function issueCertificate(
  token: string,
  projectId: string
): Promise<ProgressCertificate> {
  const res = await request<{ data: { certificate: ProgressCertificate } }>(
    `/api/projects/${projectId}/certificates`,
    { method: "POST", headers: authed(token) }
  );
  return res.data.certificate;
}

export async function revokeCertificate(
  token: string,
  projectId: string,
  certId: string
): Promise<ProgressCertificate> {
  const res = await request<{ data: { certificate: ProgressCertificate } }>(
    `/api/projects/${projectId}/certificates/${certId}/revoke`,
    { method: "POST", headers: authed(token) }
  );
  return res.data.certificate;
}

export async function sendCertificate(
  token: string,
  projectId: string,
  certId: string,
  input: { email: string; name?: string }
): Promise<ProgressCertificate> {
  const res = await request<{ data: { certificate: ProgressCertificate } }>(
    `/api/projects/${projectId}/certificates/${certId}/send`,
    { method: "POST", headers: authed(token), body: JSON.stringify(input) }
  );
  return res.data.certificate;
}

/**
 * The public check. Fetched directly rather than through `request`, because
 * that helper carries session handling a loan officer's browser has no use for.
 */
export async function fetchPublicCertificate(code: string): Promise<PublicCertificate> {
  const res = await fetch(`${API_BASE_URL}/api/public/certificates/${encodeURIComponent(code)}`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "No certificate has this code");
  return body.data.certificate as PublicCertificate;
}

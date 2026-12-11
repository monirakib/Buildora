import { Router } from "express";
import { UserRole } from "@buildora/shared";
import {
  createProject,
  deleteProject,
  getProject,
  listMyProjects,
  listOpenBriefs,
  postBrief,
  updateProject,
  setProjectCover,
  updateProjectStatus,
  PROFESSIONAL_ROLES,
} from "../controllers/projects.controller";
import { createProposal, listProjectProposals } from "../controllers/proposals.controller";
import { getProjectContract } from "../controllers/contracts.controller";
import {
  advanceEcpsApplication,
  getEcpsApplication,
  startEcpsApplication,
} from "../controllers/ecps.controller";
import {
  addProjectDocument,
  deleteProjectDocument,
  listProjectDocuments,
} from "../controllers/documents.controller";
import {
  deleteFloorPlan,
  floorPlanAdvice,
  listFloorPlans,
  saveFloorPlan,
} from "../controllers/floorplans.controller";
import {
  getStudioVersion,
  loadStudioDesign,
  saveStudioDesign,
  saveStudioVersion,
} from "../controllers/studio.controller";
import { createTender, getBoqTemplate, getProjectTender } from "../controllers/tenders.controller";
import { getProjectBuild } from "../controllers/build.controller";
import {
  createSiteDiaryEntry,
  deleteSiteDiaryEntry,
  draftDiaryFromVoice,
  getDiaryDigest,
  getSiteForecast,
  listSiteDiary,
  readDiaryAudio,
  updateSiteDiaryEntry,
} from "../controllers/sitediary.controller";
import {
  checkIn,
  checkOut,
  deleteCheckIn,
  listAttendance,
} from "../controllers/attendance.controller";
import { listProjectDisputes } from "../controllers/disputes.controller";
import { estimateProject, latestEstimate } from "../controllers/estimator.controller";
import { chooseFurniture } from "../controllers/furnish.controller";
import { getDesignMaterials } from "../controllers/materials.controller";
import {
  addDesignComment,
  deleteDesignComment,
  listDesignComments,
  resolveDesignComment,
} from "../controllers/designcomments.controller";
import { draftProposal } from "../controllers/aiCoach.controller";
import {
  disableProjectShare,
  enableProjectShare,
  getProjectShare,
} from "../controllers/publicshare.controller";
import { acceptHandover, getHandover, saveHandover } from "../controllers/handover.controller";
import {
  issueCertificate,
  listCertificates,
  revokeCertificate,
  sendCertificate,
} from "../controllers/certificate.controller";
import {
  addLandDoc,
  listLandDocs,
  removeLandDoc,
  rereadLandDoc,
  updateLandDoc,
} from "../controllers/landVault.controller";
import {
  addMaintenanceTask,
  completeMaintenanceTask,
  getAftercare,
  makeWarrantyClaim,
  removeMaintenanceTask,
  resolveWarrantyClaim,
} from "../controllers/aftercare.controller";
import { requireAuth } from "../middleware/auth";
import { requireRole } from "../middleware/roles";
import { requireVerified } from "../middleware/verified";
import { aiDailyBudget, aiInlineLimit } from "../middleware/aiRateLimit";

export const projectsRouter = Router();

// Everything under /projects is for signed-in users.
projectsRouter.use(requireAuth);

// Briefs + lifecycle. `/mine` and `/briefs` must come before `/:id`.
//
// Reading a brief is open to anyone signed in; creating, publishing and moving
// one is not. An unverified owner can draft nothing and post nothing, because
// a brief is the invitation professionals spend unpaid hours answering.
projectsRouter.post("/", requireRole(UserRole.LAND_OWNER), requireVerified, createProject);
projectsRouter.get("/mine", listMyProjects);
projectsRouter.get("/briefs", requireRole(...PROFESSIONAL_ROLES), listOpenBriefs);
projectsRouter.get("/:id", getProject);
projectsRouter.patch("/:id", requireRole(UserRole.LAND_OWNER), requireVerified, updateProject);
projectsRouter.patch("/:id/cover", requireRole(UserRole.LAND_OWNER), setProjectCover);
projectsRouter.delete("/:id", requireRole(UserRole.LAND_OWNER), requireVerified, deleteProject);
projectsRouter.post("/:id/post", requireRole(UserRole.LAND_OWNER), requireVerified, postBrief);
projectsRouter.patch(
  "/:id/status",
  requireRole(UserRole.LAND_OWNER),
  requireVerified,
  updateProjectStatus
);

// Proposals on a brief (architects pitch, the owner reads). The draft endpoint
// only writes text into the form — sending the pitch is still a separate POST.
//
// Pitching is gated: an unverified architect's proposal could never be accepted
// anyway (see proposals.controller), so letting them write one was a dead end
// that wasted their time. Now the wizard's promise and the rule agree.
projectsRouter.post(
  "/:id/proposals",
  requireRole(UserRole.ARCHITECT),
  requireVerified,
  createProposal
);
projectsRouter.get("/:id/proposals", listProjectProposals);
projectsRouter.post(
  "/:id/proposal-draft",
  requireRole(UserRole.ARCHITECT),
  aiInlineLimit,
  aiDailyBudget,
  draftProposal
);

// The project's design contract (participants only; checked in the handler).
projectsRouter.get("/:id/contract", getProjectContract);

// ECPS permit tracker.
projectsRouter.get("/:id/ecps", getEcpsApplication);
projectsRouter.post("/:id/ecps", startEcpsApplication);
projectsRouter.get("/:id/disputes", listProjectDisputes);
projectsRouter.post("/:id/estimate", aiInlineLimit, aiDailyBudget, estimateProject);
projectsRouter.get("/:id/estimate/latest", latestEstimate);
projectsRouter.get("/:id/attendance", listAttendance);
projectsRouter.post("/:id/attendance", checkIn);
projectsRouter.post("/:id/attendance/:checkInId/out", checkOut);
projectsRouter.delete("/:id/attendance/:checkInId", deleteCheckIn);
projectsRouter.get("/:id/share", getProjectShare);
projectsRouter.post("/:id/share", enableProjectShare);
projectsRouter.delete("/:id/share", disableProjectShare);
// Progress certificates for a bank (owner only; checked in the handler). Sending
// is limited per certificate, and each send is one email to one address.
projectsRouter.get("/:id/certificates", listCertificates);
projectsRouter.post("/:id/certificates", issueCertificate);
projectsRouter.post("/:id/certificates/:certId/revoke", revokeCertificate);
projectsRouter.post("/:id/certificates/:certId/send", sendCertificate);
// The land document vault. Adding a paper and reading it again both send it
// to Gemini, so both count against the AI budget.
projectsRouter.get("/:id/land-docs", listLandDocs);
projectsRouter.post("/:id/land-docs", aiDailyBudget, addLandDoc);
projectsRouter.patch("/:id/land-docs/:docId", updateLandDoc);
projectsRouter.post("/:id/land-docs/:docId/read", aiInlineLimit, aiDailyBudget, rereadLandDoc);
projectsRouter.delete("/:id/land-docs/:docId", removeLandDoc);
projectsRouter.get("/:id/handover", getHandover);
projectsRouter.put("/:id/handover", saveHandover);
projectsRouter.post("/:id/handover/accept", acceptHandover);
// Aftercare once the handover is accepted (owner only; checked in the handler).
projectsRouter.get("/:id/aftercare", getAftercare);
projectsRouter.post("/:id/aftercare/tasks", addMaintenanceTask);
projectsRouter.post("/:id/aftercare/tasks/:taskId/done", completeMaintenanceTask);
projectsRouter.delete("/:id/aftercare/tasks/:taskId", removeMaintenanceTask);
projectsRouter.post("/:id/aftercare/claims", makeWarrantyClaim);
projectsRouter.post("/:id/aftercare/claims/:claimId/resolve", resolveWarrantyClaim);
projectsRouter.post("/:id/ecps/advance", advanceEcpsApplication);

// 2D floor plans — one per level (participants view, architect edits).
projectsRouter.get("/:id/floor-plans", listFloorPlans);
// Before the /:level routes, or "advice" would be parsed as a floor number.
// Rate limited because it spends the same free-tier quota as everything else AI.
projectsRouter.post("/:id/floor-plans/advice", aiInlineLimit, aiDailyBudget, floorPlanAdvice);
projectsRouter.post("/:id/floor-plans/furnish", aiInlineLimit, aiDailyBudget, chooseFurniture);
projectsRouter.put("/:id/floor-plans/:level", requireVerified, saveFloorPlan);
projectsRouter.delete("/:id/floor-plans/:level", requireVerified, deleteFloorPlan);

// The 3D Design Studio. It keeps its own project format alongside the floor
// plans above rather than inside them — see studio.controller for why — and
// mirrors the rooms it detects back into /floor-plans/:level as it saves, so
// the FAR check, the cost estimate and the BOQ keep reading one source.
projectsRouter.get("/:id/studio", loadStudioDesign);
projectsRouter.put("/:id/studio", requireVerified, saveStudioDesign);
// Before "/:id/studio/versions/:vid", so "versions" is never read as an id.
projectsRouter.post("/:id/studio/versions", requireVerified, saveStudioVersion);
projectsRouter.get("/:id/studio/versions/:vid", getStudioVersion);

// Comments pinned on the design. The owner writes them too, though only the
// architect can change the drawing itself.
projectsRouter.get("/:id/studio/comments", listDesignComments);
projectsRouter.post("/:id/studio/comments", requireVerified, addDesignComment);
projectsRouter.patch("/:id/studio/comments/:commentId", requireVerified, resolveDesignComment);
projectsRouter.delete("/:id/studio/comments/:commentId", requireVerified, deleteDesignComment);

// The materials the drawing needs, matched to marketplace listings.
projectsRouter.get("/:id/materials", getDesignMaterials);

// Contractor tendering and the build contract that follows an award.
projectsRouter.get(
  "/:id/boq-template",
  requireRole(UserRole.LAND_OWNER),
  requireVerified,
  getBoqTemplate
);
projectsRouter.get("/:id/tender", getProjectTender);
projectsRouter.post("/:id/tender", requireRole(UserRole.LAND_OWNER), requireVerified, createTender);
projectsRouter.get("/:id/build", getProjectBuild);

// Site diary — one entry per day, weather-stamped. `/forecast` before
// `/:entryId` so the literal path isn't swallowed by the parameter.
projectsRouter.get("/:id/diary/forecast", getSiteForecast);
projectsRouter.get("/:id/diary/digest", aiInlineLimit, aiDailyBudget, getDiaryDigest);
projectsRouter.get("/:id/diary", listSiteDiary);
projectsRouter.post("/:id/diary", createSiteDiaryEntry);
// Spoken report -> transcript -> a draft for the form. The limiters run
// before the upload is read, so a refused caller costs no bandwidth.
projectsRouter.post(
  "/:id/diary/voice",
  aiInlineLimit,
  aiDailyBudget,
  readDiaryAudio,
  draftDiaryFromVoice
);
projectsRouter.patch("/:id/diary/:entryId", updateSiteDiaryEntry);
projectsRouter.delete("/:id/diary/:entryId", deleteSiteDiaryEntry);

// Document archive.
projectsRouter.get("/:id/documents", listProjectDocuments);
projectsRouter.post("/:id/documents", addProjectDocument);
projectsRouter.delete("/:id/documents/:docId", deleteProjectDocument);

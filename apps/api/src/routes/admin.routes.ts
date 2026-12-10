import { Router } from "express";
import { UserRole } from "@buildora/shared";
import {
  listPaymentsNeedingAttention,
  resolvePayment,
  retryPayment,
} from "../controllers/adminPayments.controller";
import {
  getMonitoring,
  getOverview,
  listAllOrders,
  listAllProducts,
  listBroadcasts,
  listUsers,
  revokeUserSessions,
  sendBroadcast,
  setProductActive,
  updateUserRole,
} from "../controllers/admin.controller";
import {
  deleteRuleDocument,
  listRuleDocuments,
  readRuleFile,
  uploadRuleDocument,
} from "../controllers/rulebook.controller";
import { requireAuth } from "../middleware/auth";
import { requireRole } from "../middleware/roles";

export const adminRouter = Router();

// Everything under /api/admin is supervisor-only.
adminRouter.use(requireAuth, requireRole(UserRole.ADMIN));

adminRouter.get("/overview", getOverview);
adminRouter.get("/monitoring", getMonitoring);
// The building rule documents the assistant answers from.
adminRouter.get("/rulebook", listRuleDocuments);
adminRouter.post("/rulebook", readRuleFile, uploadRuleDocument);
adminRouter.delete("/rulebook/:id", deleteRuleDocument);
adminRouter.get("/users", listUsers);
adminRouter.patch("/users/:id/role", updateUserRole);
adminRouter.post("/users/:id/revoke-sessions", revokeUserSessions);
adminRouter.get("/market/products", listAllProducts);
adminRouter.patch("/market/products/:id", setProductActive);
adminRouter.get("/market/orders", listAllOrders);
// Payments the gateway confirmed but the platform did not manage to apply.
adminRouter.get("/payments/attention", listPaymentsNeedingAttention);
adminRouter.post("/payments/:id/retry", retryPayment);
adminRouter.post("/payments/:id/resolve", resolvePayment);
adminRouter.post("/broadcasts", sendBroadcast);
adminRouter.get("/broadcasts", listBroadcasts);

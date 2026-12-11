import { Router } from "express";
import { UserRole } from "@buildora/shared";
import {
  acceptQuote,
  cancelRfq,
  closeRfq,
  createRfq,
  getRfq,
  listRfqs,
  submitQuote,
  withdrawQuote,
} from "../controllers/rfq.controller";
import { requireAuth } from "../middleware/auth";
import { requireRole } from "../middleware/roles";
import { requireVerified } from "../middleware/verified";

/** Supplier RFQ: land owners ask, verified sellers quote. */
export const rfqRouter = Router();

rfqRouter.use(requireAuth);

const buyer = requireRole(UserRole.LAND_OWNER);
// The same people who can list products: suppliers and contractors, verified.
const seller = [requireRole(UserRole.SUPPLIER, UserRole.CONTRACTOR), requireVerified];

rfqRouter.get("/", listRfqs);
rfqRouter.post("/", buyer, createRfq);
rfqRouter.get("/:id", getRfq);
rfqRouter.post("/:id/close", buyer, closeRfq);
rfqRouter.post("/:id/cancel", buyer, cancelRfq);
rfqRouter.post("/:id/quotes", ...seller, submitQuote);
rfqRouter.delete("/:id/quotes/mine", ...seller, withdrawQuote);
rfqRouter.post("/:id/quotes/:quoteId/accept", buyer, acceptQuote);

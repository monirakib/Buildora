import { Router } from "express";
import {
  callbackEnded,
  callbackSuccess,
  getConfig,
  handleIpn,
  startCheckout,
} from "../controllers/payments.controller";
import { requireAuth } from "../middleware/auth";
import { idempotent } from "../middleware/idempotency";

export const paymentsRouter = Router();

paymentsRouter.get("/config", getConfig);
// A double-clicked Pay button gets the same gateway session back instead of
// opening a second one (middleware/idempotency.ts).
paymentsRouter.post("/checkout", requireAuth, idempotent("payment-checkout"), startCheckout);

/**
 * Gateway callbacks. Deliberately unauthenticated: SSLCommerz posts these from
 * their servers (IPN) or bounces the payer's browser to them cross-site, and
 * neither carries our token. Security comes from the controller validating
 * every transaction directly with SSLCommerz before crediting anything — see
 * the note at the top of payments.controller.ts.
 *
 * Registered for POST and GET both: SSLCommerz posts a form, but some of their
 * flows (and any manual retry) come through as a plain GET.
 */
paymentsRouter.post("/callback/success", callbackSuccess);
paymentsRouter.get("/callback/success", callbackSuccess);
paymentsRouter.post("/callback/fail", callbackEnded);
paymentsRouter.get("/callback/fail", callbackEnded);
paymentsRouter.post("/callback/cancel", callbackEnded);
paymentsRouter.get("/callback/cancel", callbackEnded);
paymentsRouter.post("/ipn", handleIpn);

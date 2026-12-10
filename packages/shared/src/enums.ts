/** The six platform actors defined in the product plan (§3.1). */
export enum UserRole {
  LAND_OWNER = "LAND_OWNER",
  ARCHITECT = "ARCHITECT",
  STRUCTURAL_ENGINEER = "STRUCTURAL_ENGINEER",
  CONTRACTOR = "CONTRACTOR",
  SUPPLIER = "SUPPLIER",
  /**
   * The platform supervisor. Besides the day-to-day console (users, marketplace
   * moderation, verification, disputes, broadcasts), ADMIN also holds key
   * rotation — see `/api/keys/*` and `services/rotation.ts` — the ability to
   * re-encrypt every record onto a new key if one is ever suspected compromised.
   */
  ADMIN = "ADMIN",
}

/**
 * The roles that are actual product actors — everything a normal screen should
 * offer. Currently identical to every UserRole; kept as its own list so a
 * future operator-only role (no profile, no verification path) can be added to
 * UserRole without silently appearing in a role picker.
 */
export const ACTOR_ROLES: UserRole[] = [
  UserRole.LAND_OWNER,
  UserRole.ARCHITECT,
  UserRole.STRUCTURAL_ENGINEER,
  UserRole.CONTRACTOR,
  UserRole.SUPPLIER,
  UserRole.ADMIN,
];

/** Professional verification pipeline stages (§5.1). */
export enum VerificationStatus {
  PENDING_VERIFICATION = "PENDING_VERIFICATION",
  DOCUMENTS_SUBMITTED = "DOCUMENTS_SUBMITTED",
  UNDER_REVIEW = "UNDER_REVIEW",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

/**
 * RAJUK requires two separate approvals for a build. Planning Permit (formerly
 * called Land Use Clearance) confirms the plot's zoning/use; Construction
 * Permit is the actual building approval and normally comes after it.
 */
export enum PermitType {
  PLANNING_PERMIT = "PLANNING_PERMIT",
  CONSTRUCTION_PERMIT = "CONSTRUCTION_PERMIT",
}

/**
 * Status of a user's real-world RAJUK permit application, as they report it.
 * Buildora has no RAJUK integration — this tracks progress the user tells us
 * about, optionally confirmed by an admin.
 */
export enum PermitApplicationStatus {
  NOT_STARTED = "NOT_STARTED",
  SUBMITTED = "SUBMITTED",
  UNDER_REVIEW = "UNDER_REVIEW",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

/** Building type a land owner intends to construct (used in profile + briefs). */
export enum BuildingType {
  RESIDENTIAL = "RESIDENTIAL",
  COMMERCIAL = "COMMERCIAL",
  MIXED_USE = "MIXED_USE",
}

/** Lifecycle of a land owner's contact request to a professional. */
export enum InquiryStatus {
  /** Sent by the land owner, not yet opened by the professional. */
  SENT = "SENT",
  /** The professional has opened it. */
  READ = "READ",
  /** The professional is interested and wants to proceed. */
  ACCEPTED = "ACCEPTED",
  /** The professional declined. */
  DECLINED = "DECLINED",
}

/** High-level lifecycle of a construction project (§4.1 customer journey). */
export enum ProjectStatus {
  DRAFT = "DRAFT",
  BRIEF_POSTED = "BRIEF_POSTED",
  CONCEPT_STAGE = "CONCEPT_STAGE",
  DESIGN_IN_PROGRESS = "DESIGN_IN_PROGRESS",
  PERMIT_STAGE = "PERMIT_STAGE",
  BIDDING = "BIDDING",
  UNDER_CONSTRUCTION = "UNDER_CONSTRUCTION",
  COMPLETED = "COMPLETED",
  ARCHIVED = "ARCHIVED",
}

/** Lifecycle of an architect's proposal on a posted brief. */
export enum ProposalStatus {
  PENDING = "PENDING",
  ACCEPTED = "ACCEPTED",
  DECLINED = "DECLINED",
  WITHDRAWN = "WITHDRAWN",
}

/**
 * Lifecycle of a design contract (§4.1 steps 04–07): the client pays the
 * concept fee, reviews the concept, funds escrow, then reviews the full
 * design (≤3 revision rounds) — approval releases the escrow to the architect.
 */
export enum ContractStatus {
  AWAITING_CONCEPT_FEE = "AWAITING_CONCEPT_FEE",
  CONCEPT_IN_PROGRESS = "CONCEPT_IN_PROGRESS",
  AWAITING_ESCROW = "AWAITING_ESCROW",
  DESIGN_IN_PROGRESS = "DESIGN_IN_PROGRESS",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
}

/** What a ledger entry on a contract represents. */
export enum PaymentKind {
  CONCEPT_FEE = "CONCEPT_FEE",
  ESCROW_DEPOSIT = "ESCROW_DEPOSIT",
  ESCROW_RELEASE = "ESCROW_RELEASE",
  REFUND = "REFUND",
}

/** Payment channels named in the plan (§9.2). */
export enum PaymentMethod {
  BKASH = "BKASH",
  NAGAD = "NAGAD",
  BANK = "BANK",
  /**
   * Paid through the SSLCommerz gateway, which fronts bKash, Nagad, Rocket,
   * cards and internet banking behind one checkout page. The specific channel
   * the payer chose comes back from the gateway and is stored on the payment
   * session, not here — from the ledger's point of view it's one method.
   */
  SSLCOMMERZ = "SSLCOMMERZ",
}

/**
 * What a gateway payment is *for*. Every checkout in the app funnels through
 * one payment endpoint, and this is what tells it which domain object to
 * settle once the money confirms.
 */
export enum PaymentPurpose {
  /** The architect's concept-brief fee (plan §4.1 step 04). */
  CONTRACT_CONCEPT_FEE = "CONTRACT_CONCEPT_FEE",
  /** The design fee, into escrow. */
  CONTRACT_ESCROW = "CONTRACT_ESCROW",
  /** The structural engineer's fee, into escrow. */
  STRUCTURAL_ESCROW = "STRUCTURAL_ESCROW",
  /** A marketplace materials order. */
  MARKET_ORDER = "MARKET_ORDER",
  /** One construction milestone's tranche, into escrow. */
  MILESTONE_ESCROW = "MILESTONE_ESCROW",
}

/** Where one attempt at paying got to. */
export enum PaymentSessionStatus {
  /** Session created at the gateway; the payer is on the checkout page. */
  INITIATED = "INITIATED",
  /** Validated against the gateway and applied to the domain object. */
  PAID = "PAID",
  FAILED = "FAILED",
  CANCELLED = "CANCELLED",
}

/**
 * What happened after the gateway confirmed a payment, when the platform tried
 * to apply it to the thing it was for. Kept apart from `PaymentSessionStatus`
 * because "the money arrived" and "the money did its job" are different facts,
 * and the gap between them is exactly where a customer's payment can get lost.
 */
export enum SettlementState {
  /** The gateway confirmed the payment; applying it has not finished yet. */
  PENDING = "PENDING",
  /** Applied: the escrow, fee or order was credited. */
  APPLIED = "APPLIED",
  /** The payment arrived but nothing was owed (for example paid twice). It needs a refund. */
  NEEDS_REFUND = "NEEDS_REFUND",
  /** Applying it failed with an error. A supervisor can retry it or refund it. */
  FAILED = "FAILED",
  /** A supervisor dealt with it by hand (refunded or fixed it) and closed it. */
  RESOLVED = "RESOLVED",
}

/** Which phase of the contract a deliverable belongs to. */
export enum DeliverableKind {
  CONCEPT = "CONCEPT",
  DESIGN = "DESIGN",
}

/** Client review outcome for a submitted deliverable. */
export enum DeliverableStatus {
  PENDING_REVIEW = "PENDING_REVIEW",
  CHANGES_REQUESTED = "CHANGES_REQUESTED",
  APPROVED = "APPROVED",
}

/** DAP land-use classification for a zone (drives FAR/coverage rules). */
export enum LandUse {
  RESIDENTIAL = "RESIDENTIAL",
  COMMERCIAL = "COMMERCIAL",
  MIXED_USE = "MIXED_USE",
  INDUSTRIAL = "INDUSTRIAL",
  INSTITUTIONAL = "INSTITUTIONAL",
}

/**
 * Lifecycle of a contractor tender (plan §4.1 step 10).
 *
 * Bids stay sealed while the tender is OPEN — nobody, contractor or owner, can
 * read a submitted bid until bidding closes. That is what makes the comparison
 * fair, and it is enforced on the server, not by hiding things in the UI.
 */
export enum TenderStatus {
  /** Being written by the owner; no contractor can see it. */
  DRAFT = "DRAFT",
  /** Published and accepting sealed bids until the deadline. */
  OPEN = "OPEN",
  /** Deadline passed or closed early — bids are readable, none chosen yet. */
  CLOSED = "CLOSED",
  AWARDED = "AWARDED",
  CANCELLED = "CANCELLED",
}

/** Where one contractor's bid stands. */
export enum BidStatus {
  SUBMITTED = "SUBMITTED",
  /** Owner flagged it as a serious candidate while comparing. */
  SHORTLISTED = "SHORTLISTED",
  AWARDED = "AWARDED",
  REJECTED = "REJECTED",
  /** Pulled by the contractor before the deadline. */
  WITHDRAWN = "WITHDRAWN",
}

/**
 * The construction contract created when a bid is awarded.
 *
 * Unlike the design contract, the money is not escrowed in one lump: each
 * milestone is funded, inspected and released on its own, so an owner is never
 * holding the whole build cost against work that hasn't started.
 */
export enum BuildContractStatus {
  ACTIVE = "ACTIVE",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
}

/**
 * One construction milestone's journey. The order matters — money only moves
 * forward through it, and only an engineer's passing inspection opens the gate
 * between work being claimed done and the tranche being released.
 */
export enum MilestoneStatus {
  /** Defined, not yet paid for. */
  PENDING = "PENDING",
  /** Owner has escrowed this tranche; the contractor can start. */
  FUNDED = "FUNDED",
  /** Contractor says the work is finished and wants it inspected. */
  AWAITING_INSPECTION = "AWAITING_INSPECTION",
  /** An engineer inspected and passed it; the owner can release. */
  INSPECTION_PASSED = "INSPECTION_PASSED",
  /** An engineer failed it; the contractor fixes and resubmits. */
  INSPECTION_FAILED = "INSPECTION_FAILED",
  /** Tranche paid out to the contractor, minus commission. */
  RELEASED = "RELEASED",
}

/** Where the AI look at a stage's claim photos has got to. */
export enum PhotoCheckStatus {
  /** Photos were attached and the check is running. */
  PENDING = "PENDING",
  /** The check finished and its findings are stored. */
  DONE = "DONE",
  /** The photo reader couldn't be reached or gave no usable answer. */
  FAILED = "FAILED",
}

/** Whether the claim photos show the stage the contractor says is finished. */
export enum PhotoMatch {
  YES = "YES",
  NO = "NO",
  /** The photos don't show enough to tell. */
  UNCLEAR = "UNCLEAR",
}

/** An engineer's verdict on a milestone inspection. */
export enum InspectionVerdict {
  PASS = "PASS",
  /** Passed, but with defects the contractor must still put right. */
  PASS_WITH_NOTES = "PASS_WITH_NOTES",
  FAIL = "FAIL",
}

/** What a marketplace product is, for browsing filters. */
export enum ProductCategory {
  CEMENT = "CEMENT",
  STEEL = "STEEL",
  BRICKS = "BRICKS",
  SAND_AGGREGATE = "SAND_AGGREGATE",
  TILES = "TILES",
  PAINT = "PAINT",
  ELECTRICAL = "ELECTRICAL",
  PLUMBING = "PLUMBING",
  WOOD = "WOOD",
  OTHER = "OTHER",
}

/**
 * Lifecycle of a marketplace order. Land owners order freely (no approval
 * ladder) — the status only tracks fulfilment by the seller.
 */
export enum OrderStatus {
  PLACED = "PLACED",
  CONFIRMED = "CONFIRMED",
  /** Loaded and on the way — the state a buyer actually watches for. */
  DISPATCHED = "DISPATCHED",
  DELIVERED = "DELIVERED",
  CANCELLED = "CANCELLED",
}

/**
 * Lifecycle of a 1:1 voice call. A call rings, then either connects (ACCEPTED →
 * ENDED) or doesn't (REJECTED / MISSED / CANCELLED). The final status is what
 * shows in the call history.
 */
export enum CallStatus {
  /** Invite sent; the callee's device is ringing. */
  RINGING = "RINGING",
  /** Callee accepted — audio is connected. */
  ACCEPTED = "ACCEPTED",
  /** Callee declined the invite. */
  REJECTED = "REJECTED",
  /** Nobody picked up (callee offline, or it rang out). */
  MISSED = "MISSED",
  /** Caller gave up before the callee answered. */
  CANCELLED = "CANCELLED",
  /** Connected, then hung up normally. */
  ENDED = "ENDED",
}

/**
 * What a call was placed as. This is only the starting mode — either side can
 * turn their camera on or share their screen once a voice call is connected,
 * which is carried live over the signaling channel rather than stored here.
 */
export enum CallMedia {
  AUDIO = "AUDIO",
  VIDEO = "VIDEO",
}

/**
 * What kind of hole is cut into a wall on a 2D floor plan. Doors and windows
 * are drawn with different symbols but are otherwise the same thing: a gap of
 * a given width, sitting a given distance along a wall.
 */
export enum OpeningKind {
  DOOR = "DOOR",
  WINDOW = "WINDOW",
}

/**
 * What a room on a 2D floor plan is used for. This is only a presentation and
 * advice hint — it tints the room on the drawing and tells the layout advisor
 * what it is looking at. Area, and therefore the FAR check, does not care.
 *
 * Optional on `PlanRoom`, so plans drawn before room types existed still load.
 */
export enum RoomKind {
  BEDROOM = "BEDROOM",
  LIVING = "LIVING",
  KITCHEN = "KITCHEN",
  BATHROOM = "BATHROOM",
  DINING = "DINING",
  BALCONY = "BALCONY",
  CORRIDOR = "CORRIDOR",
  STORE = "STORE",
  OTHER = "OTHER",
}

/**
 * A piece of furniture placed on a 2D floor plan. Each kind has a standard
 * real-world size (see `FURNITURE_PRESETS`) so an architect can check a bed
 * actually fits before the wall goes up.
 *
 * Furniture is drawn on the plan but is **not** floor area: it never enters the
 * FAR or ground-coverage calculation.
 */
export enum FurnitureKind {
  BED_DOUBLE = "BED_DOUBLE",
  BED_SINGLE = "BED_SINGLE",
  SOFA = "SOFA",
  DINING_TABLE = "DINING_TABLE",
  WARDROBE = "WARDROBE",
  TV_UNIT = "TV_UNIT",
  TOILET = "TOILET",
  SINK = "SINK",
  SHOWER = "SHOWER",
  BATHTUB = "BATHTUB",
  DESK = "DESK",
  CHAIR = "CHAIR",
  // Added with the 3D studio. Every one of these needs three things or it will
  // not render: a row in FURNITURE_PRESETS, a 2D symbol in furnitureSymbols.tsx,
  // and a 3D builder in plan3d/furniture3d.ts.
  NIGHTSTAND = "NIGHTSTAND",
  SECTIONAL_SOFA = "SECTIONAL_SOFA",
  ARMCHAIR = "ARMCHAIR",
  COFFEE_TABLE = "COFFEE_TABLE",
  AREA_RUG = "AREA_RUG",
  KITCHEN_ISLAND = "KITCHEN_ISLAND",
  COUNTER_RUN = "COUNTER_RUN",
  REFRIGERATOR = "REFRIGERATOR",
  BOOKSHELF = "BOOKSHELF",
  PLANTER = "PLANTER",
  SPLIT_AC = "SPLIT_AC",
}

/**
 * A surface finish that can be put on a wall, a floor, a ceiling or a piece of
 * furniture in the 3D view.
 *
 * These are *named finishes*, not colours: each one carries a roughness, a
 * metalness and a real-world tile size (see `MATERIAL_TILE_FT`), because a
 * 600mm ceramic tile and a 4-foot plank have to repeat at their true size or
 * the room reads at the wrong scale. Purely a 3D concern — the 2D drawing keeps
 * using the room-type tints it always has.
 */
export enum PlanMaterial {
  PLASTER = "PLASTER",
  WARM_WHITE = "WARM_WHITE",
  CONCRETE = "CONCRETE",
  BRICK = "BRICK",
  OAK = "OAK",
  WALNUT = "WALNUT",
  MARBLE = "MARBLE",
  CERAMIC_TILE = "CERAMIC_TILE",
  TERRACOTTA = "TERRACOTTA",
  GRASS = "GRASS",
  DECK = "DECK",
  MOSAIC = "MOSAIC",
  GLASS = "GLASS",
  MATTE_BLACK = "MATTE_BLACK",
  BRUSHED_STEEL = "BRUSHED_STEEL",
  FABRIC_GREY = "FABRIC_GREY",
  FABRIC_BEIGE = "FABRIC_BEIGE",
  OAK_FURNITURE = "OAK_FURNITURE",
}

/** Which jamb a door is hinged on, looking along the wall from its start point. */
export enum HingeSide {
  LEFT = "LEFT",
  RIGHT = "RIGHT",
}

/** Which way a door leaf swings. Only meaningful in 3D and on the 2D swing arc. */
export enum DoorSwing {
  IN = "IN",
  OUT = "OUT",
}

/** Cross-section of a structural column. */
export enum ColumnShape {
  SQUARE = "SQUARE",
  ROUND = "ROUND",
}

/** Which side(s) of a stair run carry a railing. */
export enum StairRailSide {
  BOTH = "BOTH",
  LEFT = "LEFT",
  RIGHT = "RIGHT",
  NONE = "NONE",
}

/** Filing category for the project document archive. */
export enum DocumentCategory {
  DESIGN = "DESIGN",
  /** A 3D design model (.glb) viewable in the in-browser 3D viewer. */
  MODEL_3D = "MODEL_3D",
  PERMIT = "PERMIT",
  CONTRACT = "CONTRACT",
  SITE = "SITE",
  OTHER = "OTHER",
}

/**
 * What a notification is about. Drives the icon and accent colour in the bell
 * menu, and lets the user filter the feed down to one kind.
 */
export enum NotificationType {
  /** Someone sent you a chat message. */
  MESSAGE = "MESSAGE",
  /** A land owner sent you a contact request, or yours was answered. */
  INQUIRY = "INQUIRY",
  /** A proposal arrived on your brief, or yours was accepted/declined. */
  PROPOSAL = "PROPOSAL",
  /** A design contract moved on — a submission, a review, a cancellation. */
  CONTRACT = "CONTRACT",
  /** Money moved: concept fee, escrow deposit, escrow release. */
  PAYMENT = "PAYMENT",
  /** A marketplace order was placed, confirmed, delivered, or cancelled. */
  ORDER = "ORDER",
  /** A supervisor decided your verification request. */
  VERIFICATION = "VERIFICATION",
  /** You missed a call. */
  CALL = "CALL",
  /** A meeting was booked, rescheduled, cancelled, or its venue moved on. */
  MEETING = "MEETING",
  /** A site diary entry was logged on a project you're on. */
  SITE_DIARY = "SITE_DIARY",
  /** A tender opened, closed, or was awarded. */
  TENDER = "TENDER",
  /** A bid landed on your tender, or yours was shortlisted/awarded/rejected. */
  BID = "BID",
  /** A milestone was funded, claimed done, inspected, or released. */
  MILESTONE = "MILESTONE",
  /** A marketing announcement sent by an admin. */
  PROMOTION = "PROMOTION",
  /** A platform-wide notice sent by an admin (maintenance, policy, …). */
  SYSTEM = "SYSTEM",
  /** A material you watch moved by more than the share you chose. */
  PRICE_ALERT = "PRICE_ALERT",
  /** A request for quotes reached you, a quote came in, or one was accepted. */
  RFQ = "RFQ",
  /** The land tax receipt in the vault is about to stop being current, or has. */
  LAND_TAX = "LAND_TAX",
  /** A warranty about to run out, maintenance falling due, or a warranty claim. */
  AFTERCARE = "AFTERCARE",
}

/** A buyer's request for quotes on a list of materials. */
export enum RfqStatus {
  /** Taking quotes until the deadline; the quotes stay sealed until then. */
  OPEN = "OPEN",
  /** The buyer accepted a quote and its orders were placed. */
  AWARDED = "AWARDED",
  /** The buyer called it off. */
  CANCELLED = "CANCELLED",
}

/** The site tests the engineer records in the quality logbook. */
export enum QualityTestKind {
  /** Workability of fresh concrete, measured on site before the pour. */
  SLUMP = "SLUMP",
  /** Crushing strength of specimens at 7 days: an early warning. */
  STRENGTH_7 = "STRENGTH_7",
  /** Crushing strength at 28 days: the acceptance test. */
  STRENGTH_28 = "STRENGTH_28",
  /** Concrete cover over the reinforcement, measured before the pour. */
  REBAR_COVER = "REBAR_COVER",
}

export enum QuoteStatus {
  SUBMITTED = "SUBMITTED",
  ACCEPTED = "ACCEPTED",
  /** The buyer accepted someone else's quote. */
  NOT_CHOSEN = "NOT_CHOSEN",
}

/**
 * Who an admin broadcast goes to: everyone, or just the users holding one
 * role. Stored as a string so `"ALL"` and the role names share one field.
 */
export const BROADCAST_ALL = "ALL";
export type BroadcastAudience = UserRole | typeof BROADCAST_ALL;

/**
 * Lifecycle of a structural engineering engagement (plan §4.1 step 08).
 *
 * Shorter than the architect's ContractStatus on purpose: an engineer works
 * from an already-approved design, so there is no concept-brief stage to pay
 * for or review. Escrow in, drawings, approval, done.
 */
export enum StructuralStatus {
  /** Appointed, waiting for the owner to fund the escrow. */
  AWAITING_ESCROW = "AWAITING_ESCROW",
  /** Funded — the engineer submits drawings, the owner reviews them. */
  DRAWINGS_IN_PROGRESS = "DRAWINGS_IN_PROGRESS",
  /** Owner approved the set; escrow released and the project moves to permits. */
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
}

/**
 * The trades counted in a site diary's daily headcount. Deliberately the coarse
 * list a site supervisor would actually call out at muster — finer job titles
 * exist, but nobody counting heads at 8am distinguishes them.
 */
export enum LabourTrade {
  MASON = "MASON",
  HELPER = "HELPER",
  /** Rod/rebar binder — "rod mistri" on a Bangladeshi site. */
  STEEL_FIXER = "STEEL_FIXER",
  CARPENTER = "CARPENTER",
  ELECTRICIAN = "ELECTRICIAN",
  PLUMBER = "PLUMBER",
  PAINTER = "PAINTER",
  OPERATOR = "OPERATOR",
  SUPERVISOR = "SUPERVISOR",
  OTHER = "OTHER",
}

/**
 * Which Open-Meteo endpoint a weather snapshot came from. Worth storing: the
 * forecast endpoint covers today and the recent past from a live model, while
 * the archive is reanalysis data that lags a few days behind. A reader deciding
 * how much to trust a number should be able to see which one answered.
 */
export enum WeatherSource {
  FORECAST = "FORECAST",
  ARCHIVE = "ARCHIVE",
}

/** How a booked meeting is held. */
export enum MeetingMode {
  /** Over Buildora's built-in video call. */
  ONLINE = "ONLINE",
  /** Face to face — at the architect's office, or somewhere both sides agree. */
  IN_PERSON = "IN_PERSON",
}

/**
 * Lifecycle of a booked meeting.
 *
 * There is deliberately no "COMPLETED": a meeting is over when its end time has
 * passed, which the clock already tells us. Storing it would mean a background
 * job to flip the flag, and a status that lies whenever that job is down.
 */
export enum MeetingStatus {
  /**
   * The time is locked in but the *place* isn't: someone proposed a venue other
   * than the office and the other side hasn't answered yet. The slot is held,
   * so nobody else can take it while the two sides agree.
   */
  PENDING_VENUE = "PENDING_VENUE",
  /** Time and place both settled — the only state offered as a calendar export. */
  CONFIRMED = "CONFIRMED",
  CANCELLED = "CANCELLED",
}

/**
 * What a dispute is about.
 *
 * Escrow exists to protect both sides, but until now it only had happy paths:
 * the client approves and money is released, or the work is cancelled before
 * anything moved. A dispute is the third case — money is held, the work is
 * done or claimed done, and the two sides disagree about whether it counts.
 */
export enum DisputeScope {
  /** The architect's design contract (concept or full design). */
  DESIGN_CONTRACT = "DESIGN_CONTRACT",
  /** The structural engineer's engagement. */
  STRUCTURAL = "STRUCTURAL",
  /** One construction milestone on a build contract. */
  BUILD_MILESTONE = "BUILD_MILESTONE",
}

/** Where a dispute has got to. Only a supervisor can end one. */
export enum DisputeStatus {
  /** Raised, waiting for a supervisor to pick it up. */
  OPEN = "OPEN",
  /** A supervisor has it and is reading the evidence. */
  UNDER_REVIEW = "UNDER_REVIEW",
  RESOLVED = "RESOLVED",
  /** Pulled by whoever raised it, before a decision. */
  WITHDRAWN = "WITHDRAWN",
}

/**
 * How a supervisor settled it. The money follows this decision, which is why
 * a split carries its own figure rather than being inferred.
 */
export enum DisputeResolution {
  /** The professional was right — the held money is released to them. */
  RELEASE_TO_PROFESSIONAL = "RELEASE_TO_PROFESSIONAL",
  /** The client was right — the held money goes back to them. */
  REFUND_TO_CLIENT = "REFUND_TO_CLIENT",
  /** Partly each way; `refundBdt` says how much returns to the client. */
  SPLIT = "SPLIT",
  /** No money moves — the disagreement was resolved another way. */
  NO_ACTION = "NO_ACTION",
}

/**
 * A mid-construction variation: work nobody priced at tender time.
 *
 * Real builds change — a soil report forces a deeper foundation, an owner
 * upgrades the finishes. Without this the only options are an off-platform
 * side deal (which escrow can't protect) or cancelling the contract.
 */
export enum ChangeOrderStatus {
  /** Proposed by the contractor, waiting on the owner. */
  PROPOSED = "PROPOSED",
  /** Owner accepted; the contract sum and schedule have moved. */
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  /** Pulled by the contractor before a decision. */
  WITHDRAWN = "WITHDRAWN",
}

/**
 * How much a cost estimate is actually worth, which depends entirely on what it
 * was calculated from.
 *
 * The estimate exists from the moment a brief is posted and gets sharper as
 * real data lands: a guess from the plot size, then the architect's drawn floor
 * area, then the quantities in a published BOQ, then the prices contractors
 * actually bid. Each rung narrows the range, and the owner is shown which rung
 * they are on so a first guess is never mistaken for a quote.
 */
export enum EstimateTier {
  /** Brief only — floor area inferred from plot size and floor count. */
  PLOT_ONLY = "PLOT_ONLY",
  /** Measured off the floor plans the architect actually drew. */
  FLOOR_PLAN = "FLOOR_PLAN",
  /** Priced against a published Bill of Quantities, not derived from area. */
  BOQ = "BOQ",
  /** What contractors really bid, once bidding has closed. */
  BID_BACKED = "BID_BACKED",
}

/**
 * Where one observed material price came from.
 *
 * Every stored price carries this, because "cement is 520 a bag" means very
 * different things depending on who said so, and an owner reading an estimate is
 * entitled to know which. It is also what the staleness fallback keys off: a
 * MARKETPLACE price that has gone quiet falls back to a CURATED one, and the
 * estimate says out loud that it did.
 */
export enum PriceSource {
  /**
   * Typed in by an admin from a published figure — a TCB bulletin, the PWD rate
   * schedule, a manufacturer's own list. Slowest to move, never wrong by
   * accident, and the floor everything else falls back to.
   */
  CURATED = "CURATED",
  /**
   * The median of live supplier listings on Buildora's own marketplace. This is
   * first-party data: real sellers, real prices, no scraping and no third-party
   * terms of service in the way. It is the freshest source we have and the only
   * one that moves on its own.
   */
  MARKETPLACE = "MARKETPLACE",
  /**
   * Read by the weekly job from a manufacturer's public price page. Always
   * lands unapproved — a parser breaking on a redesigned page must never be
   * able to move an owner's estimate on its own.
   */
  FETCHED = "FETCHED",
}

/**
 * What one slice of a composite work rate actually pays for.
 *
 * This is the distinction that makes live pricing honest. A BoqRate line like
 * "RCC works (1:1.5:3) including shuttering" is not a material price — it
 * bundles cement, sand, labour and formwork into one figure. Multiplying the
 * whole thing by a cement price movement would be nonsense, which is exactly why
 * services/marketDrift refused to apply drift at all.
 *
 * Splitting the rate into kinds fixes that: a cement move repriced only the
 * MATERIAL slice that is actually cement, LABOUR moves on its own curated
 * index, and FIXED does not move at all.
 */
export enum CostComponentKind {
  /** Tracks a ProductCategory, so a live price movement can reprice it. */
  MATERIAL = "MATERIAL",
  /**
   * Wages. No Bangladeshi labour-rate feed is publicly automatable, so this is
   * admin-curated — but naming it at least makes it visible, where before it was
   * buried inside a composite rate with no way to see or adjust it.
   */
  LABOUR = "LABOUR",
  /** Plant, formwork, overhead — moves with neither materials nor wages. */
  FIXED = "FIXED",
}

/** A land paper kept in a project's vault, matched to the RAJUK checklist. */
export enum LandDocKind {
  /** Deed of ownership (dolil). */
  DEED = "DEED",
  /** Record of rights (CS/SA/RS/BS or city jorip). */
  KHATIAN = "KHATIAN",
  /** Mutation (namjari) certificate: the khatian moved into the owner's name. */
  MUTATION = "MUTATION",
  /** Land development tax (bhumi kor) receipt. */
  TAX_RECEIPT = "TAX_RECEIPT",
  /** Mouza map showing where the plot sits. */
  MOUZA_MAP = "MOUZA_MAP",
  /** Non-encumbrance certificate: no mortgage or claim on the plot. */
  NON_ENCUMBRANCE = "NON_ENCUMBRANCE",
}

/** Where the AI reading of a land paper has got to. */
export enum LandReadStatus {
  /** No reader configured: the owner types the details. */
  NOT_READ = "NOT_READ",
  READING = "READING",
  READ = "READ",
  /** Read, but the paper was illegible or not a land document. */
  UNREADABLE = "UNREADABLE",
  /** The reader couldn't be reached; it can be tried again. */
  FAILED = "FAILED",
}

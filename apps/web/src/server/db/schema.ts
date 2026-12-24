import type { Design, Option, OrderEvent, Rule } from "@atelier/domain";
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const created = () => at("created_at").notNull().defaultNow();
/** Whole paise. */
const paise = (name: string) => bigint(name, { mode: "number" });

// ---- people. Names of the first six tables follow Better Auth.

export const user = pgTable("user", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("customer"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: id(),
    token: text("token").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: at("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    /** When this session last passed the second step. The workshop needs it. */
    secondFactorAt: at("second_factor_at"),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.identifier)],
);

export const passkey = pgTable(
  "passkey",
  {
    id: id(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    aaguid: text("aaguid"),
    createdAt: created(),
  },
  (t) => [index().on(t.userId), index().on(t.credentialID)],
);

export const twoFactor = pgTable(
  "two_factor",
  {
    id: id(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: at("locked_until"),
  },
  (t) => [index().on(t.userId)],
);

export const address = pgTable(
  "address",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2").notNull().default(""),
    city: text("city").notNull(),
    state: text("state").notNull(),
    pin: text("pin").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.userId)],
);

/** Kept by Better Auth for its own routes. */
export const authRateLimit = pgTable("auth_rate_limit", {
  id: id(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Counts requests in fixed windows, for saving, uploads and checkout. */
export const rateLimit = pgTable("rate_limit", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: at("reset_at").notNull(),
});

// ---- catalogue. A published version never changes.

export const part = pgTable("part", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
});

export const catalogVersion = pgTable(
  "catalog_version",
  {
    id: serial("id").primaryKey(),
    status: text("status", { enum: ["draft", "published"] }).notNull(),
    basePrice: paise("base_price").notNull(),
    baseDays: integer("base_days").notNull(),
    engravingPrice: paise("engraving_price").notNull(),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: created(),
    publishedAt: at("published_at"),
  },
  // One draft at a time, so two people cannot publish different futures.
  (t) => [
    uniqueIndex("one_draft")
      .on(t.status)
      .where(sql`status = 'draft'`),
  ],
);

export const partOption = pgTable(
  "part_option",
  {
    version: integer("version")
      .notNull()
      .references(() => catalogVersion.id, { onDelete: "cascade" }),
    slot: text("slot")
      .notNull()
      .references(() => part.id),
    id: text("id").notNull(),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    price: paise("price").notNull(),
    days: integer("days").notNull(),
    status: text("status").$type<Option["status"]>().notNull(),
    nearest: text("nearest"),
    swatch: text("swatch"),
  },
  (t) => [
    primaryKey({ columns: [t.version, t.slot, t.id] }),
    check("price_not_negative", sql`${t.price} >= 0`),
    check("days_not_negative", sql`${t.days} >= 0`),
  ],
);

export const rule = pgTable(
  "rule",
  {
    version: integer("version")
      .notNull()
      .references(() => catalogVersion.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    position: integer("position").notNull(),
    body: jsonb("body").$type<Rule>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.version, t.id] })],
);

// ---- designs

export const design = pgTable(
  "design",
  {
    id: id(),
    /** Random, so a link cannot be guessed from another one. */
    slug: text("slug").notNull().unique(),
    ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
    /** Hash of the guest cookie, for designs saved before signing in. */
    guest: text("guest"),
    name: text("name").notNull(),
    visibility: text("visibility", { enum: ["private", "link", "public"] })
      .notNull()
      .default("private"),
    /** Shown in the collection. Empty for private and link designs. */
    byline: text("byline").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    // Copies of the newest revision, for filters.
    metal: text("metal").notNull(),
    dialColour: text("dial_colour").notNull(),
    strap: text("strap").notNull(),
    price: paise("price").notNull(),
    publishedAt: at("published_at"),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index().on(t.ownerId, t.updatedAt),
    index().on(t.guest),
    index("design_public")
      .on(t.publishedAt, t.id)
      .where(sql`visibility = 'public'`),
  ],
);

export const designRevision = pgTable(
  "design_revision",
  {
    designId: text("design_id")
      .notNull()
      .references(() => design.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    catalogVersion: integer("catalog_version")
      .notNull()
      .references(() => catalogVersion.id),
    selection: jsonb("selection").$type<Design>().notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.designId, t.number] })],
);

/** Preview pictures sent by the browser. Private until they were checked and made again. */
export const asset = pgTable(
  "asset",
  {
    id: id(),
    designId: text("design_id")
      .notNull()
      .references(() => design.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    status: text("status", { enum: ["pending", "ready", "refused"] })
      .notNull()
      .default("pending"),
    upload: text("upload").notNull(),
    /** Name of the finished picture on the asset origin. */
    file: text("file"),
    createdAt: created(),
  },
  (t) => [index().on(t.designId, t.revision)],
);

/** A design being edited by several people. The live state is kept by the edge. */
export const sharedSession = pgTable(
  "shared_session",
  {
    id: id(),
    designId: text("design_id")
      .notNull()
      .references(() => design.id, { onDelete: "cascade" }),
    /** Anyone with the link gets this. The owner always edits. */
    guests: text("guests", { enum: ["edit", "view"] })
      .notNull()
      .default("edit"),
    closedAt: at("closed_at"),
    createdAt: created(),
  },
  (t) => [index().on(t.designId)],
);

// ---- orders

export const stockItem = pgTable(
  "stock_item",
  {
    slot: text("slot").notNull(),
    option: text("option").notNull(),
    onHand: integer("on_hand").notNull(),
    /** Promised to orders that are not paid or not yet assembled. */
    reserved: integer("reserved").notNull().default(0),
    lowAt: integer("low_at").notNull().default(5),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.slot, t.option] }),
    check("stock_not_negative", sql`${t.onHand} >= 0 and ${t.reserved} >= 0 and ${t.reserved} <= ${t.onHand}`),
  ],
);

export const order = pgTable(
  "order",
  {
    id: id(),
    /** Random, used in links. Guests reach their order with it. */
    slug: text("slug").notNull().unique(),
    number: bigserial("number", { mode: "number" }).notNull(),
    /** Sent by the browser, so repeating a checkout returns the same order. */
    idempotencyKey: text("idempotency_key").notNull().unique(),
    /** What was asked for with that key. The same key with other content is refused. */
    requestHash: text("request_hash").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    guest: text("guest"),
    email: text("email").notNull(),
    state: text("state").notNull(),
    /** Last event applied. Guards against two writers. */
    version: integer("version").notNull().default(0),
    selection: jsonb("selection").$type<Design>().notNull(),
    catalogVersion: integer("catalog_version")
      .notNull()
      .references(() => catalogVersion.id),
    lines: jsonb("lines").$type<{ id: string; label: string; detail?: string; amount: number }[]>().notNull(),
    delivery: text("delivery").notNull(),
    address: jsonb("address").$type<Record<string, string>>().notNull(),
    coupon: text("coupon"),
    goods: paise("goods").notNull(),
    discount: paise("discount").notNull(),
    deliveryPrice: paise("delivery_price").notNull(),
    total: paise("total").notNull(),
    taxable: paise("taxable").notNull(),
    cgst: paise("cgst").notNull(),
    sgst: paise("sgst").notNull(),
    igst: paise("igst").notNull(),
    days: integer("days").notNull(),
    dueOn: date("due_on"),
    demo: boolean("demo").notNull().default(false),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.state, t.updatedAt), index().on(t.createdAt)],
);

/** Append only. The state of an order is what these events add up to. */
export const orderEvent = pgTable(
  "order_event",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    type: text("type").notNull(),
    body: jsonb("body").$type<OrderEvent>().notNull(),
    actor: text("actor").notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.number] })],
);

export const reservation = pgTable(
  "reservation",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    slot: text("slot").notNull(),
    option: text("option").notNull(),
    status: text("status", { enum: ["held", "used", "released"] }).notNull(),
    /** Empty once the order is paid, because a paid reservation does not expire. */
    expiresAt: at("expires_at"),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.slot, t.option] }),
    index("reservation_expiry")
      .on(t.expiresAt)
      .where(sql`status = 'held'`),
  ],
);

export const payment = pgTable(
  "payment",
  {
    id: id(),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    reference: text("reference").notNull(),
    status: text("status", { enum: ["pending", "paid", "failed", "refunded"] }).notNull(),
    amount: paise("amount").notNull(),
    createdAt: created(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.provider, t.reference), index().on(t.orderId)],
);

export const webhookEvent = pgTable(
  "webhook_event",
  {
    provider: text("provider").notNull(),
    id: text("id").notNull(),
    type: text("type").notNull(),
    body: jsonb("body").notNull(),
    result: text("result").notNull(),
    receivedAt: at("received_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.id] })],
);

/** Follow-up work, saved in the same transaction as the change that causes it. */
export const outbox = pgTable(
  "outbox",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    topic: text("topic").notNull(),
    body: jsonb("body").$type<Record<string, unknown>>().notNull(),
    /** Connects the job to the click that started it. */
    trace: text("trace"),
    attempts: integer("attempts").notNull().default(0),
    availableAt: at("available_at").notNull().defaultNow(),
    doneAt: at("done_at"),
    lastError: text("last_error"),
    createdAt: created(),
  },
  (t) => [
    index("outbox_open")
      .on(t.availableAt)
      .where(sql`done_at is null`),
  ],
);

export const coupon = pgTable(
  "coupon",
  {
    code: text("code").primaryKey(),
    kind: text("kind", { enum: ["percent", "amount"] }).notNull(),
    value: paise("value").notNull(),
    minimum: paise("minimum").notNull().default(0),
    cap: paise("cap"),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [check("uses_in_limit", sql`${t.maxUses} is null or ${t.uses} <= ${t.maxUses}`)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    actorId: text("actor_id"),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    subject: text("subject").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: created(),
  },
  (t) => [index().on(t.createdAt)],
);

/** The built-in payment simulator keeps its own books, as a real provider would. */
export const simulatorPayment = pgTable("simulator_payment", {
  reference: text("reference").primaryKey(),
  amount: paise("amount").notNull(),
  returnTo: text("return_to").notNull(),
  status: text("status", { enum: ["pending", "paid", "failed", "refunded"] })
    .notNull()
    .default("pending"),
  createdAt: created(),
});

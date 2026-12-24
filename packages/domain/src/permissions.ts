/** What people may do in the workshop. Customers have none of these. */
export const ROLES = ["customer", "viewer", "maker", "manager", "owner"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = {
  "workshop.view": "See the dashboard, orders, board and stock",
  "customer.view": "See names, addresses and email of customers",
  "order.advance": "Move an order along the production board",
  "order.cancel": "Cancel an order that is not finished",
  "payment.refund": "Refund a payment",
  "stock.adjust": "Change stock counts and low-stock limits",
  "catalog.edit": "Edit draft parts, prices and rules",
  "catalog.publish": "Publish a draft as the new catalogue",
  "coupon.edit": "Create and stop coupons",
  "audit.view": "Read the audit log",
  "role.assign": "Give and remove roles",
} as const;
export type Action = keyof typeof ACTIONS;

const viewer: Action[] = ["workshop.view"];
const maker: Action[] = [...viewer, "order.advance", "stock.adjust"];
const manager: Action[] = [
  ...maker,
  "customer.view",
  "order.cancel",
  "payment.refund",
  "catalog.edit",
  "coupon.edit",
  "audit.view",
];
const GRANTS: Record<Role, ReadonlySet<Action>> = {
  customer: new Set(),
  viewer: new Set(viewer),
  maker: new Set(maker),
  manager: new Set(manager),
  owner: new Set(Object.keys(ACTIONS) as Action[]),
};

export const can = (role: Role, action: Action): boolean => GRANTS[role].has(action);
export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

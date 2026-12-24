import { account } from "./account.ts";
import { designs } from "./designs.ts";
import { orders } from "./orders.ts";
import { together } from "./together.ts";
import { workshop } from "./workshop.ts";

export const router = { designs, account, orders, together, workshop };
export type Router = typeof router;

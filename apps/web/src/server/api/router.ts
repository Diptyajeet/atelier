import { account } from "./account.ts";
import { designs } from "./designs.ts";

import { orders } from "./orders.ts";

export const router = { designs, account, orders };
export type Router = typeof router;

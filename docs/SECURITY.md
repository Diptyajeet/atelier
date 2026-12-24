# Security

**Found a hole?** Please report it privately with [a security advisory](https://github.com/Diptyajeet/atelier/security/advisories/new), not in a public issue.

| Threat                                    | Protection                                                                                                                                                 | Where                                     |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Changing a price or total in the browser  | The server works out every sum again and refuses when the visitor saw another one                                                                          | `server/orders/place.ts`                  |
| Ordering twice by accident                | One key for each order, unique in the database, with a fingerprint of the content                                                                          | `server/orders/place.ts`                  |
| Two buyers of the last part               | Stock is locked, and a database check forbids negative stock                                                                                               | `server/orders/events.ts`, `db/schema.ts` |
| False or repeated payment messages        | Signature on the raw body, each event stored once, amount compared, older news ignored                                                                     | `api/webhooks`, `orders/news.ts`          |
| Looking at someone else's design or order | Checked in every service. The answer is "not found", as for something that does not exist                                                                  | `server/designs.ts`, `orders/read.ts`     |
| Staff doing more than their role          | One table of actions and roles, tested for every pair                                                                                                      | `domain/src/permissions.ts`               |
| A stolen staff mailbox                    | The workshop also needs a code from an authenticator app                                                                                                   | `server/workshop/open.ts`                 |
| Scripts put into a page                   | React escapes text, and the Content Security Policy only runs scripts with a new nonce for each page                                                       | `src/proxy.ts`                            |
| Requests from other sites                 | SameSite cookies, and the API checks the origin                                                                                                            | `server/request.ts`                       |
| Harmful uploads                           | Signed addresses for a short time, size limit, type read from the bytes, decoded and written again by the server, random names, served from another origin | `server/previews.ts`, `server/storage.ts` |
| Entering a shared session                 | A signed pass for one room, 60 seconds, plus a check of the origin                                                                                         | `edge/src/index.ts`                       |
| Viewers changing the shared design        | The room checks every update on a copy before others see it, and stamps names and rights itself                                                            | `edge/src/room.ts`                        |
| Too many requests                         | Limits on sign-in, saving, uploads, orders, coupons and passes, counted in the database. Rooms limit size and rate                                         | `server/limit.ts`, `edge/src/room.ts`     |
| Calls between web and edge                | Signed with a shared secret and a time                                                                                                                     | `packages/shared/src/sign.ts`             |
| Real money by mistake                     | The site refuses to start with a live Razorpay key                                                                                                         | `server/env.ts`                           |
| Changes without a trace                   | Every change in the workshop is written to a log in the same transaction                                                                                   | `server/workshop/audit.ts`                |

People can download their data and delete their account from the account page. Orders stay for the books without personal details.

## Known gaps

- **Styles may be inline.** The policy allows `unsafe-inline` for styles, because React and the canvas set style attributes.
- **The pass for a room is part of the connection's address.** Browsers cannot send headers there. It lasts 60 seconds, but a proxy could write it to a log.
- **Order links in mails work for whoever has them.** That is the point for guests, and the risk of a forwarded mail.
- **Limits by address trust the hosting platform** to set `x-forwarded-for`. Behind another proxy, check that visitors cannot set it themselves.
- **Secrets are not rotated.** Changing `EDGE_SECRET` ends running sessions and jobs that are on their way.
- **No outside review.** Nobody but the author has looked for holes.

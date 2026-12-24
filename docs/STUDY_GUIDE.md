# Study guide

## Reading order

1. `packages/domain/src/catalog.ts`, then `rules.ts` and `price.ts`. Small, and everything else leans on them
2. `packages/domain/test/`. The tests say what must always hold
3. `packages/domain/src/order.ts`, the life of an order
4. `apps/web/src/server/db/schema.ts`, with `orders/place.ts` and `orders/news.ts`
5. `apps/web/src/server/outbox.ts`, then `apps/edge/src/index.ts` and `production.ts`
6. `apps/web/src/studio/machine.ts` and `Options.tsx`
7. `packages/watch/src/dimensions.ts`, `assembly.ts`, `mesh.ts`, one file in `parts/`, `materials.ts`
8. `apps/web/src/stage/director.ts`
9. `packages/domain/src/together.ts`, `apps/edge/src/room.ts`, `apps/web/src/together/link.ts`

Try this while reading: change a rule in `catalog.ts`, run `pnpm --filter @atelier/domain test`, and see what complains.

## 25 questions

**1. Why is the domain a package of its own?**
Browser and server need the same rules. A pure package can be tested in milliseconds and cannot reach a database by accident. `packages/domain/src/index.ts`

**2. Why store money in paise?**
Decimals cannot hold 0.1 exactly, and small errors add up. Whole numbers do not have this problem. `packages/domain/src/money.ts`

**3. Three lines share a discount of one rupee. How do you split it?**
Give each its share rounded down, then hand the leftover paise to the largest remainders. The parts always add up. `allocate` in `money.ts`

**4. Rules are data and not code. What does that buy?**
Staff can change them without a deployment, a version can be stored with each design, and a program can check them for contradictions. `packages/domain/src/rules.ts`

**5. How is the smallest repair found?**
Search with one change, then two, and so on. Only parts named in a problem are tried. The first hit is therefore the smallest. `smallestRepair` in `rules.ts`

**6. What stops staff from publishing impossible rules?**
Before publishing, every part on sale must appear in at least one complete valid watch. `publishProblems` in `rules.ts`

**7. The browser already shows the price. Why calculate it again?**
Anything from a browser can be changed by its user. The server's sum counts, and the shown sum is only compared. `apps/web/src/server/orders/place.ts`

**8. Someone double-clicks "Place order". What happens?**
Both requests carry the same key, and the column is unique. The second insert waits, finds the first, and returns the same order. `placeOrder` in `place.ts`

**9. Two people want the last strap. Walk me through it.**
Both transactions try to lock the same stock row. The second waits, then sees that nothing is free, and its whole order is undone. A database check would stop negative stock even if the code were wrong. `orders/events.ts`, `schema.ts`

**10. How do you avoid deadlocks?**
Every transaction takes its locks in the same order: order, stock sorted by part, coupon. `orders/events.ts`

**11. Payment messages arrive twice and in the wrong order. Why is the result right?**
Each event is stored once under its id. A status has a rank, and only a higher one changes anything. A property test tries random orders. `orders/news.ts`, `laterPayment` in `order.ts`

**12. Why check the signature on the raw body?**
Reading and writing JSON again can change spaces or key order. The signature belongs to the exact bytes. `packages/shared/src/sign.ts`

**13. What is a transactional outbox, and which problem does it solve?**
Saving an order and sending a message are two systems, and either can fail alone. The message is saved in the same transaction and sent afterwards, again and again until it works. `apps/web/src/server/outbox.ts`

**14. So a job can run twice?**
Yes, delivery is at least once. Jobs must therefore be safe to repeat: mails have a key, stages only move forward, workflows are named after the order. `orders/jobs.ts`, `apps/edge/src/index.ts`

**15. Money arrives after the reservation ran out. What now?**
Try to hold the parts again. If they are there, the order goes on. If not, the payment is refunded. `hearNews` in `news.ts`

**16. Why a Workflow and not a timer?**
Production takes days in a real shop. A Workflow remembers where it was through restarts and repeats a failed step only. `apps/edge/src/production.ts`

**17. Private designs answer "not found" and not "forbidden". Why?**
"Forbidden" would confirm that the design exists. `getDesign` in `apps/web/src/server/designs.ts`

**18. Why Yjs for only 13 values?**
It merges work done offline and needs no server to decide. With one key for each part, changes to different parts never meet. `apps/web/src/together/link.ts`

**19. Two valid changes give an invalid watch. How does everyone end up with the same one?**
The shared choices stay as they are. Each browser runs the same calculation without time or chance on them and shows its result. Nobody writes a repair, so there is nothing to race. `settle` in `packages/domain/src/together.ts`

**20. How does the room stop a viewer who changes the client code?**
The right is in the signed pass, not in the client. The room applies an update to a copy, looks at what changed, and drops it. `apps/edge/src/room.ts`

**21. How can a pointer be right when everyone looks from another angle?**
It is sent as a part and a position in that part's own space. Each browser turns it into a screen position with its own camera. `pick` and `locate` in `stage/director.ts`

**22. Why does the metal look like metal without an environment picture?**
Metal shows what is around it. Here that is a few large soft panels, calculated in the shader, so the edges stay clean at any zoom. The highlight is stretched across the brushing lines. `studio-light.ts`, `materials.ts`

**23. How do you keep 60 frames a second in React?**
React decides what to show and does not run for each frame. One object changes the scene directly. Lighting that varies slowly is worked out for corners and not pixels, and new parts are built one each frame. `stage/director.ts`

**24. How are the wheels of the movement tested?**
The ratios follow from tooth counts, so a test compares them with what the hands must do: one turn a minute, an hour, twelve hours. `packages/watch/test/gears.test.ts`

**25. What would you change for real traffic?**
Count request limits in memory at the edge and not in Postgres. Put the public collection behind a cache. Move pictures to a job. Measure first: `docs/BENCHMARKS.md` has only one computer in it.

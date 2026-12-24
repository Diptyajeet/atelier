import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { nextStage, type OrderState } from "@atelier/domain";
import type { Env, ProductionInput } from "./env.ts";
import { callSite } from "./site.ts";

/** Takes one order through the workshop. It survives restarts, because each finished step is remembered. */
export class Production extends WorkflowEntrypoint<Env, ProductionInput> {
  override async run(event: WorkflowEvent<ProductionInput>, step: WorkflowStep) {
    const { order, trace } = event.payload;
    let to = nextStage("paid");
    while (to) {
      const stage: OrderState = to;
      await step.sleep(`work on ${stage}`, Number(this.env.STAGE_SECONDS) * 1000);
      // The web app ignores a step that someone at the board already took, or an order that was cancelled.
      await step.do(stage, { retries: { limit: 10, delay: "5 seconds", backoff: "exponential" } }, async () => {
        await callSite(
          this.env,
          "/api/jobs/run",
          { id: `${order}:${stage}`, topic: "production.advance", body: { order, to: stage }, trace },
          trace,
        );
      });
      to = nextStage(stage);
    }
  }
}

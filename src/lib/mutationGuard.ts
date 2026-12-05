import { MaintenanceError, UserError } from "./errors.ts";
import { isMaintenanceMode } from "./gameConfig.ts";
import { getBetxMode } from "./config.ts";

export function assertMutationsOpen() {
  if (isMaintenanceMode()) throw new MaintenanceError();
}

export function assertLiveDbMutationsAllowed() {
  assertMutationsOpen();
  if (getBetxMode() !== "live") {
    throw new UserError("demoLocalOnly", 403);
  }
}

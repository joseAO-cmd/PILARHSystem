import { Controller, Get } from "@nestjs/common";
import { Public } from "../auth/auth.decorators.js";

@Public()
@Controller("status")
export class StatusController {
  @Get()
  getStatus(): { service: string; status: string } {
    return {
      service: "DataComprehensiveMonitoring API",
      status: "available",
    };
  }
}

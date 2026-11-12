import { Controller, Get } from "@nestjs/common";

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

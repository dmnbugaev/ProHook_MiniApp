import { Module } from "@nestjs/common";
import { ReservationsModule } from "../reservations/reservations.module";
import { CatalogModule } from "../catalog/catalog.module";
import { LoyaltyApiService } from "./loyalty-api.service";
import { UpdatesService } from "./updates.service";

/** Витрина бота: команды, экраны + кнопки статусов заявок. */
@Module({
  imports: [ReservationsModule, CatalogModule],
  providers: [LoyaltyApiService, UpdatesService],
})
export class BotModule {}

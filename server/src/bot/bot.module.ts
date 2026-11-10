import { Module } from "@nestjs/common";
import { ReservationsModule } from "../reservations/reservations.module";
import { CatalogModule } from "../catalog/catalog.module";
import { UpdatesService } from "./updates.service";

/** Витрина бота: команды, экраны + кнопки статусов заявок. */
@Module({
  imports: [ReservationsModule, CatalogModule],
  providers: [UpdatesService],
})
export class BotModule {}

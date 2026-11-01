import { Module } from "@nestjs/common";
import { ReservationsModule } from "../reservations/reservations.module";
import { CatalogModule } from "../catalog/catalog.module";
import { PromosModule } from "../promos/promos.module";
import { UpdatesService } from "./updates.service";
import { SubscribersStore } from "./subscribers.store";
import { PromoWatcherService } from "./promo-watcher.service";

/** Витрина бота: команды, акции, подписки + кнопки статусов заявок. */
@Module({
  imports: [ReservationsModule, CatalogModule, PromosModule],
  providers: [UpdatesService, SubscribersStore, PromoWatcherService],
})
export class BotModule {}

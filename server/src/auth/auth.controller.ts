import {
  Body,
  Controller,
  Get,
  Logger,
  Post,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { config } from "../config/env";
import { parseInitData } from "./init-data";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { CurrentUser, type AuthenticatedUser } from "./current-user";

interface TelegramAuthBody {
  initData?: string;
}

@Controller("api/auth")
export class AuthController {
  private readonly logger = new Logger("Auth");

  constructor(private readonly jwt: JwtService) {}

  /**
   * Обмен валидного initData на JWT-сессию (7 дней). В DEV_MODE без
   * Telegram (пустой initData, браузерная отладка) доступен вход
   * тестовым пользователем; подделанная подпись не принимается никогда.
   */
  @Post("telegram")
  telegram(@Body() body: TelegramAuthBody): {
    token: string;
    user: AuthenticatedUser;
  } {
    const rawInitData = String(body?.initData ?? "");
    const result = parseInitData(
      rawInitData,
      config.telegramBotToken,
      config.initDataTtlHours,
    );
    if (result.data?.user) {
      const user: AuthenticatedUser = {
        telegramId: result.data.user.id,
        firstName: result.data.user.first_name,
        lastName: result.data.user.last_name,
        username: result.data.user.username,
        photoUrl: result.data.user.photo_url,
      };
      return { token: this.sign(user), user };
    }
    if (result.reject && result.reject !== "empty" && result.reject !== "parse") {
      // Причина отказа — в журнал; при несовпадении подписи сохраняем
      // сам initData (владельческий лог отладки; hash — не секрет).
      this.logger.warn(
        `initData отвергнут: ${result.reject}, поля=[${result.debug?.keys.join(",")}], ` +
          `auth_date=${result.debug?.authDate}, возраст=${result.debug?.ageSec}с`,
      );
      if (result.reject === "hash-mismatch" && rawInitData.length < 4096) {
        this.logger.warn(`initData-отладка: ${rawInitData}`);
      }
    } else {
      this.logger.warn(`initData отвергнут: ${result.reject ?? "no-user"}`);
    }
    if (config.devMode && !rawInitData.trim()) {
      const user: AuthenticatedUser = {
        telegramId: 999000111,
        firstName: "Тестовый",
        lastName: "Пользователь",
        username: "dev_user",
        dev: true,
      };
      return { token: this.sign(user), user };
    }
    throw new UnauthorizedException("initData не прошёл проверку");
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  private sign(user: AuthenticatedUser): string {
    return this.jwt.sign({
      sub: user.telegramId,
      first_name: user.firstName,
      last_name: user.lastName,
      username: user.username,
      photo_url: user.photoUrl,
      dev: user.dev ?? false,
    });
  }
}

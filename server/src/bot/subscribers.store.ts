import { Injectable, Logger } from "@nestjs/common";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { config } from "../config/env";

interface SubscribersFile {
  version: 1;
  /** Telegram id пользователей, подписавшихся на уведомления об акциях. */
  subscribers: number[];
}

/**
 * JSON-хранилище подписок на акции (атомарная запись). Подписка —
 * строго opt-in: только по кнопке или команде пользователя.
 */
@Injectable()
export class SubscribersStore {
  private readonly logger = new Logger(SubscribersStore.name);
  private file: SubscribersFile | null = null;
  private writing: Promise<void> = Promise.resolve();

  private get filePath(): string {
    return resolve(process.cwd(), config.reservationsDataDir, "subscribers.json");
  }

  async load(): Promise<SubscribersFile> {
    if (this.file) return this.file;
    if (!existsSync(this.filePath)) {
      this.file = { version: 1, subscribers: [] };
      return this.file;
    }
    try {
      const parsed = JSON.parse(
        await readFile(this.filePath, "utf8"),
      ) as SubscribersFile;
      this.file = {
        version: 1,
        subscribers: Array.isArray(parsed.subscribers)
          ? [...new Set(parsed.subscribers.filter((id) => Number.isInteger(id)))]
          : [],
      };
    } catch {
      this.logger.warn("subscribers.json не читается — начинаю с пустого списка");
      this.file = { version: 1, subscribers: [] };
    }
    return this.file;
  }

  async has(telegramId: number): Promise<boolean> {
    const file = await this.load();
    return file.subscribers.includes(telegramId);
  }

  async add(telegramId: number): Promise<void> {
    const file = await this.load();
    if (!file.subscribers.includes(telegramId)) {
      file.subscribers.push(telegramId);
      await this.persist();
    }
  }

  async remove(telegramId: number): Promise<void> {
    const file = await this.load();
    const index = file.subscribers.indexOf(telegramId);
    if (index >= 0) {
      file.subscribers.splice(index, 1);
      await this.persist();
    }
  }

  async all(): Promise<number[]> {
    return [...(await this.load()).subscribers];
  }

  private async persist(): Promise<void> {
    const store = this.file;
    if (!store) return;
    this.writing = this.writing.then(() => this.writeAtomic(store));
    await this.writing;
  }

  private async writeAtomic(store: SubscribersFile): Promise<void> {
    const target = this.filePath;
    const tmp = resolve(dirname(target), ".subscribers.tmp");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(tmp, JSON.stringify(store), "utf8");
    await rename(tmp, target);
  }
}

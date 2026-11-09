<script setup lang="ts">
import { computed } from "vue";
import type { PromoDto } from "@/lib/types";
import { apiUrl } from "@/api/client";
import AppIcon from "@/components/AppIcon.vue";

const props = defineProps<{ promo: PromoDto }>();

/** Ссылки карточек владельца ведут на страницы сайта — ведём внутрь приложения. */
const ctaTarget = computed(() => {
  const href = props.promo.ctaHref?.trim();
  if (!href) return null;
  if (href.startsWith("/")) return `#${href}`;
  if (href.startsWith("http")) return href;
  return `#${href}`;
});

function hideImage(event: Event): void {
  const target = event.currentTarget as HTMLElement | null;
  if (target) target.style.display = "none";
}
</script>

<template>
  <article class="promo" :class="promo.accent === 'yellow' ? 'accent' : ''">
    <div class="media">
      <img
        v-if="promo.hasImage"
        :src="apiUrl(`api/promos/${promo.id}/image`)"
        :alt="promo.title"
        loading="lazy"
        @error="hideImage"
      />
      <div v-else class="media-fallback">
        <AppIcon name="tag" :size="36" :stroke-width="1.5" />
      </div>
      <span v-if="promo.badge" class="badge">{{ promo.badge }}</span>
    </div>
    <div class="body">
      <h4>{{ promo.title }}</h4>
      <p v-if="promo.text">{{ promo.text }}</p>
      <a
        v-if="ctaTarget && promo.ctaLabel"
        class="cta"
        :href="ctaTarget"
      >
        {{ promo.ctaLabel }}
        <AppIcon name="arrow-right" :size="13" :stroke-width="2.2" />
      </a>
    </div>
  </article>
</template>

<style scoped>
.promo {
  flex-shrink: 0;
  width: 252px;
  border: 2px solid var(--brand-ink);
  border-radius: var(--radius-card);
  background: var(--tg-section);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-hard);
}
.promo.accent {
  background: var(--tg-section);
}
.media {
  position: relative;
  height: 132px;
  background: var(--brand-accent);
}
.media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.media-fallback {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(0, 0, 0, 0.75);
}
.badge {
  position: absolute;
  top: 10px;
  left: 10px;
  background: #000;
  color: var(--brand-accent);
  border-radius: 7px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.06em;
  padding: 4px 10px;
  text-transform: uppercase;
}
.body {
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}
h4 {
  margin: 0;
  font-size: 16px;
  line-height: 1.3;
  font-weight: 800;
}
p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--tg-hint);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.cta {
  margin-top: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 700;
  color: var(--tg-link);
  text-decoration: none;
  width: fit-content;
}
</style>

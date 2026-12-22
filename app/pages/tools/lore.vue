<script setup lang="ts">
// Lore du jeu : liens vers des sites externes consacrés à l'histoire de Sea of Thieves.
// Pour ajouter un site : une entrée dans LORE_SITES et sa description dans tools.lore.sites.
const { t } = useI18n()

useSeoMeta({
  title: () => `${t('tools.lore.title')} - SoT Reputations`,
  description: () => t('tools.lore.description')
})

interface LoreSite {
  key: string
  name: string
  url: string
  // Domaine affiché sous le nom
  domain: string
  // Langue du contenu du site (clé de tools.lore.languages)
  lang: string
  logo?: string
}

const LORE_SITES: LoreSite[] = [
  { key: 'sotlorefr', name: 'SoT Lore FR', url: 'https://sotlorefr.com', domain: 'sotlorefr.com', lang: 'fr', logo: 'https://sotlorefr.com/brand_assets/LOGO.png' }
]
</script>

<template>
  <UContainer class="py-8 max-w-5xl">
    <div class="mb-6">
      <UButton
        to="/tools"
        variant="ghost"
        icon="i-lucide-arrow-left"
        :label="$t('tools.title')"
        class="mb-4"
      />
      <h1 class="text-4xl font-pirate">
        {{ $t('tools.lore.title') }}
      </h1>
      <p class="text-muted mt-2">
        {{ $t('tools.lore.intro') }}
      </p>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <a
        v-for="site in LORE_SITES"
        :key="site.key"
        :href="site.url"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`${site.name} — ${$t('tools.lore.external')}`"
      >
        <UCard class="h-full transition hover:ring-primary hover:ring-2">
          <div class="flex items-start gap-4">
            <img
              v-if="site.logo"
              :src="site.logo"
              alt=""
              class="size-14 rounded-lg object-contain bg-elevated shrink-0"
              loading="lazy"
            >
            <UIcon
              v-else
              name="i-lucide-book-open"
              class="size-10 text-primary shrink-0"
            />
            <div class="min-w-0">
              <h2 class="font-semibold text-lg flex items-center gap-1.5">
                {{ site.name }}
                <UIcon
                  name="i-lucide-external-link"
                  class="size-4 text-muted"
                />
              </h2>
              <p class="text-xs text-muted">
                {{ site.domain }} · {{ $t('tools.lore.language', { lang: $t(`tools.lore.languages.${site.lang}`) }) }}
              </p>
              <p class="text-sm mt-2">
                {{ $t(`tools.lore.sites.${site.key}`) }}
              </p>
              <p class="text-sm text-primary mt-3 font-medium">
                {{ $t('tools.lore.visit') }} →
              </p>
            </div>
          </div>
        </UCard>
      </a>
    </div>
  </UContainer>
</template>

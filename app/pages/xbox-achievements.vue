<script setup lang="ts">
// Succès Xbox de Sea of Thieves : catalogue (public) et progression du joueur connecté avec
// Xbox, récupérée à chaque connexion Xbox ou via « Synchroniser ».
const { t, locale } = useI18n()
const { loginWithMicrosoft, saveRedirectUrl, isAuthenticated, user } = useAuth()

useSeoMeta({
  title: () => `${t('xboxAchievements.title')} - SoT Reputations`,
  description: () => t('xboxAchievements.intro')
})

interface Achievement {
  id: string
  name: string
  description: string
  lockedDescription: string
  isSecret: boolean
  icon: string | null
  gamerscore: number
  rarityPercent: number | null
}
interface Progress {
  state: 'achieved' | 'in_progress' | 'not_started'
  current: number | null
  target: number | null
  unlockedAt: string | null
}
interface XboxAchievementsData {
  catalog: Achievement[]
  user: { hasXbox: boolean, syncedAt: string | null, error: string | null } | null
  progress: Record<string, Progress>
}

const reqFetch = useRequestFetch()
const { data } = await useAsyncData(
  'xbox-achievements',
  () => reqFetch<XboxAchievementsData>('/api/xbox-achievements', { query: { locale: locale.value } }),
  { watch: [locale] }
)

const catalog = computed(() => data.value?.catalog ?? [])
const progress = computed(() => data.value?.progress ?? {})
const hasProgress = computed(() => Object.keys(progress.value).length > 0)
const stateOf = (a: Achievement) => progress.value[a.id]?.state ?? 'not_started'

// --- Statistiques ---
const stats = computed(() => {
  const list = catalog.value
  const achieved = list.filter(a => stateOf(a) === 'achieved')
  return {
    total: list.length,
    achieved: achieved.length,
    inProgress: list.filter(a => stateOf(a) === 'in_progress').length,
    gamerscore: achieved.reduce((n, a) => n + a.gamerscore, 0),
    totalGamerscore: list.reduce((n, a) => n + a.gamerscore, 0)
  }
})

// --- Filtres ---
// Filtres conservés dans l'URL (?status=achieved&q=…), comme sur les autres pages
type Filter = 'all' | 'achieved' | 'in_progress' | 'not_started'
const FILTERS: Filter[] = ['all', 'achieved', 'in_progress', 'not_started']
const route = useRoute()
const router = useRouter()
const queryText = (k: string) => typeof route.query[k] === 'string' ? route.query[k] as string : ''
const filter = ref<Filter>(FILTERS.includes(queryText('status') as Filter) ? queryText('status') as Filter : 'all')
const search = ref(queryText('q'))
watch([filter, search], () => {
  const query: Record<string, string> = {}
  if (filter.value !== 'all') query.status = filter.value
  if (search.value.trim()) query.q = search.value.trim()
  router.replace({ query })
})
const filterOptions = computed(() => [
  { value: 'all' as const, label: t('xboxAchievements.filterAll'), count: stats.value.total },
  { value: 'achieved' as const, label: t('xboxAchievements.filterAchieved'), count: stats.value.achieved },
  { value: 'in_progress' as const, label: t('xboxAchievements.filterInProgress'), count: stats.value.inProgress },
  { value: 'not_started' as const, label: t('xboxAchievements.filterNotStarted'), count: stats.value.total - stats.value.achieved - stats.value.inProgress }
])
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase()
const filtered = computed(() => {
  const q = normalize(search.value.trim())
  return catalog.value.filter(a => (filter.value === 'all' || stateOf(a) === filter.value)
    && (!q || normalize(`${a.name} ${a.description}`).includes(q)))
})

// Affichage progressif : les cartes sont ajoutées par paquets quand on approche du bas de la
// liste (les images, elles, ne se chargent qu'à l'approche de l'écran)
const PAGE_SIZE = 60
const shownCount = ref(PAGE_SIZE)
const shown = computed(() => filtered.value.slice(0, shownCount.value))
watch([filter, search], () => {
  shownCount.value = PAGE_SIZE
})
const moreSentinel = ref<HTMLElement | null>(null)
let moreObserver: IntersectionObserver | null = null
onMounted(() => {
  moreObserver = new IntersectionObserver((entries) => {
    if (entries.some(e => e.isIntersecting) && shownCount.value < filtered.value.length) shownCount.value += PAGE_SIZE
  }, { rootMargin: '800px 0px' })
  watch(moreSentinel, (el, old) => {
    if (old) moreObserver?.unobserve(old)
    if (el) moreObserver?.observe(el)
  }, { immediate: true })
})
onBeforeUnmount(() => moreObserver?.disconnect())

// Un succès secret non débloqué garde sa description masquée
const shownDescription = (a: Achievement) => a.isSecret && stateOf(a) !== 'achieved'
  ? (a.lockedDescription || t('xboxAchievements.secret'))
  : (a.description || a.lockedDescription)

const dateFmt = computed(() => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long', year: 'numeric' }))
const formatDate = (iso: string) => dateFmt.value.format(new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z'))
const percent = (n: number) => n.toLocaleString(locale.value, { maximumFractionDigits: 1 })

// --- Détail d'un succès (modale) et état chez les membres des groupes du joueur ---
interface GroupMate extends Progress { userId: number, username: string }
const selected = ref<Achievement | null>(null)
const detailOpen = computed({
  get: () => !!selected.value,
  set: (v) => {
    if (!v) selected.value = null
  }
})
const mates = ref<GroupMate[]>([])
const matesLoading = ref(false)
async function openDetail(a: Achievement) {
  selected.value = a
  mates.value = []
  if (!isAuthenticated.value) return
  matesLoading.value = true
  try {
    mates.value = (await $fetch<{ members: GroupMate[] }>(`/api/xbox-achievements/${encodeURIComponent(a.id)}/members`)).members
  } catch {
    mates.value = []
  } finally {
    matesLoading.value = false
  }
}
const stateLabel = (state: Progress['state']) => ({
  achieved: t('xboxAchievements.stateAchieved'),
  in_progress: t('xboxAchievements.stateInProgress'),
  not_started: t('xboxAchievements.stateNotStarted')
})[state]
const stateColor = (state: Progress['state']) => state === 'achieved' ? 'success' as const : state === 'in_progress' ? 'warning' as const : 'neutral' as const
const myId = computed(() => (user.value as { id?: number } | null)?.id)

function login() {
  saveRedirectUrl()
  loginWithMicrosoft()
}
function sync() {
  window.location.href = '/auth/microsoft?sync=1'
}
</script>

<template>
  <UContainer class="py-8">
    <div class="mb-6">
      <h1 class="text-4xl font-pirate">
        {{ $t('xboxAchievements.title') }}
      </h1>
      <p class="text-muted mt-2">
        {{ $t('xboxAchievements.intro') }}
      </p>
    </div>

    <!-- Connexion / synchronisation -->
    <UCard class="mb-6">
      <div class="flex flex-col sm:flex-row sm:items-center gap-3">
        <UIcon
          name="i-lucide-award"
          class="size-6 text-primary shrink-0"
        />
        <div class="flex-1 text-sm">
          <template v-if="!data?.user">
            {{ $t('xboxAchievements.loginHint') }}
          </template>
          <template v-else-if="!data.user.hasXbox">
            {{ $t('xboxAchievements.noXbox') }}
          </template>
          <template v-else>
            <p>
              {{ data.user.syncedAt ? $t('xboxAchievements.syncedAt', { date: formatDate(data.user.syncedAt) }) : $t('xboxAchievements.neverSynced') }}
            </p>
            <p class="text-muted text-xs mt-0.5">
              {{ $t('xboxAchievements.syncHint') }}
            </p>
          </template>
        </div>
        <UButton
          v-if="data?.user?.hasXbox"
          icon="i-lucide-refresh-cw"
          :label="$t('xboxAchievements.sync')"
          @click="sync"
        />
        <UButton
          v-else
          icon="i-simple-icons-xbox"
          :label="$t('xboxAchievements.login')"
          @click="login"
        />
      </div>
      <UAlert
        v-if="data?.user?.error"
        class="mt-3"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="data.user.error === 'no-title' ? $t('xboxAchievements.noTitle') : $t('xboxAchievements.syncError')"
      />
    </UCard>

    <UCard v-if="!catalog.length">
      <p class="text-center text-muted py-8">
        {{ $t('xboxAchievements.empty') }}
      </p>
    </UCard>

    <template v-else>
      <!-- Statistiques du joueur -->
      <div
        v-if="hasProgress"
        class="grid gap-3 grid-cols-1 sm:grid-cols-3 mb-6"
      >
        <UCard>
          <p class="text-xs text-muted">
            {{ $t('xboxAchievements.unlocked') }}
          </p>
          <p class="text-2xl font-semibold tabular-nums">
            {{ stats.achieved }} / {{ stats.total }}
          </p>
          <UProgress
            :model-value="stats.total ? (100 * stats.achieved) / stats.total : 0"
            size="sm"
            class="mt-2"
          />
        </UCard>
        <UCard>
          <p class="text-xs text-muted">
            {{ $t('xboxAchievements.gamerscore') }}
          </p>
          <p class="text-2xl font-semibold tabular-nums">
            {{ stats.gamerscore.toLocaleString(locale) }} / {{ stats.totalGamerscore.toLocaleString(locale) }}
          </p>
        </UCard>
        <UCard>
          <p class="text-xs text-muted">
            {{ $t('xboxAchievements.inProgress') }}
          </p>
          <p class="text-2xl font-semibold tabular-nums">
            {{ stats.inProgress }}
          </p>
        </UCard>
      </div>

      <!-- Filtres -->
      <div class="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <UInput
          v-model="search"
          icon="i-lucide-search"
          :placeholder="$t('xboxAchievements.search')"
          class="w-full sm:w-72"
        />
        <div
          v-if="hasProgress"
          class="flex flex-wrap gap-2"
        >
          <UButton
            v-for="opt in filterOptions"
            :key="opt.value"
            :label="`${opt.label} (${opt.count})`"
            size="sm"
            :color="filter === opt.value ? 'primary' : 'neutral'"
            :variant="filter === opt.value ? 'solid' : 'outline'"
            @click="filter = opt.value"
          />
        </div>
        <span class="text-sm text-muted sm:ml-auto">
          {{ $t('xboxAchievements.count', { count: filtered.length }) }}
        </span>
      </div>

      <p
        v-if="!filtered.length"
        class="text-center text-muted py-8"
      >
        {{ $t('xboxAchievements.noResult') }}
      </p>

      <!-- Liste des succès -->
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <UCard
          v-for="a in shown"
          :key="a.id"
          role="button"
          tabindex="0"
          :aria-label="`${a.name} — ${$t('xboxAchievements.open')}`"
          class="cursor-pointer transition hover:ring-2 hover:ring-primary/50"
          :class="hasProgress && stateOf(a) === 'achieved' ? 'ring-1 ring-success/40' : ''"
          @click="openDetail(a)"
          @keydown.enter="openDetail(a)"
        >
          <div class="flex gap-3">
            <div
              v-if="a.icon"
              class="relative shrink-0"
            >
              <img
                :src="a.icon"
                alt=""
                loading="lazy"
                class="size-16 rounded object-cover bg-elevated"
              >
              <span
                v-if="hasProgress && stateOf(a) !== 'achieved'"
                class="absolute -bottom-1 -right-1 rounded-full bg-default ring-1 ring-default p-0.5"
                :title="$t('xboxAchievements.stateNotStarted')"
              >
                <UIcon
                  name="i-lucide-lock"
                  class="size-3.5 block text-muted"
                />
              </span>
            </div>
            <div
              v-else
              class="size-16 rounded bg-elevated shrink-0 flex items-center justify-center"
            >
              <UIcon
                name="i-lucide-award"
                class="size-6 text-muted"
              />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-start gap-2">
                <p class="font-semibold leading-tight flex-1">
                  {{ a.isSecret && hasProgress && stateOf(a) !== 'achieved' && !a.name ? $t('xboxAchievements.secret') : a.name }}
                </p>
                <UTooltip :text="$t('xboxAchievements.gamerscoreHint')">
                  <UBadge
                    :label="`${a.gamerscore} G`"
                    variant="subtle"
                    size="sm"
                    class="shrink-0"
                  />
                </UTooltip>
              </div>
              <p class="text-sm text-muted mt-1">
                {{ shownDescription(a) }}
              </p>
              <template v-if="hasProgress">
                <p
                  v-if="stateOf(a) === 'achieved' && progress[a.id]?.unlockedAt"
                  class="text-xs text-success mt-2 flex items-center gap-1"
                >
                  <UIcon
                    name="i-lucide-circle-check"
                    class="size-3.5"
                  />
                  {{ $t('xboxAchievements.unlockedOn', { date: formatDate(progress[a.id]!.unlockedAt!) }) }}
                </p>
                <div
                  v-else-if="progress[a.id]?.target"
                  class="mt-2"
                >
                  <UProgress
                    :model-value="(100 * (progress[a.id]!.current ?? 0)) / progress[a.id]!.target!"
                    size="xs"
                  />
                  <p class="text-xs text-muted mt-1 tabular-nums">
                    {{ progress[a.id]!.current ?? 0 }} / {{ progress[a.id]!.target }}
                  </p>
                </div>
              </template>
              <p
                v-if="a.rarityPercent !== null"
                class="text-xs text-muted mt-1"
              >
                {{ $t('xboxAchievements.rarity', { percent: percent(a.rarityPercent) }) }}
              </p>
            </div>
          </div>
        </UCard>
      </div>
      <!-- Repère : approche du bas de la liste -> paquet suivant -->
      <div
        v-if="shownCount < filtered.length"
        :key="shownCount"
        ref="moreSentinel"
        class="h-px"
        aria-hidden="true"
      />
    </template>
    <!-- Détail d'un succès -->
    <UModal
      v-model:open="detailOpen"
      :title="selected?.name || $t('xboxAchievements.secret')"
      :ui="{ content: 'sm:max-w-2xl' }"
    >
      <template #body>
        <div
          v-if="selected"
          class="space-y-5"
        >
          <div class="flex flex-col sm:flex-row gap-5">
            <img
              v-if="selected.icon"
              :src="selected.icon"
              alt=""
              class="size-48 rounded-lg object-cover bg-elevated self-center sm:self-start shrink-0"
            >
            <div class="space-y-3 text-sm">
              <p>{{ shownDescription(selected) }}</p>
              <div>
                <UBadge
                  :label="$t('xboxAchievements.gamerscorePoints', { count: selected.gamerscore })"
                  variant="subtle"
                />
                <p class="text-xs text-muted mt-1">
                  {{ $t('xboxAchievements.gamerscoreExplain') }}
                </p>
              </div>
              <p
                v-if="selected.rarityPercent !== null"
                class="text-muted"
              >
                {{ $t('xboxAchievements.rarity', { percent: percent(selected.rarityPercent) }) }}
              </p>
              <div v-if="progress[selected.id]">
                <p class="text-xs text-muted">
                  {{ $t('xboxAchievements.yourState') }}
                </p>
                <UBadge
                  :label="stateLabel(progress[selected.id]!.state)"
                  :color="stateColor(progress[selected.id]!.state)"
                  variant="subtle"
                />
                <span
                  v-if="progress[selected.id]!.unlockedAt"
                  class="text-xs text-muted ml-2"
                >{{ $t('xboxAchievements.unlockedOn', { date: formatDate(progress[selected.id]!.unlockedAt!) }) }}</span>
                <span
                  v-else-if="progress[selected.id]!.target"
                  class="text-xs text-muted ml-2 tabular-nums"
                >{{ progress[selected.id]!.current ?? 0 }} / {{ progress[selected.id]!.target }}</span>
              </div>
            </div>
          </div>

          <!-- Membres des groupes du joueur -->
          <div class="border-t border-default pt-4">
            <p class="font-medium mb-1">
              {{ $t('xboxAchievements.groupMates') }}
            </p>
            <p
              v-if="!isAuthenticated"
              class="text-sm text-muted"
            >
              {{ $t('xboxAchievements.loginForMates') }}
            </p>
            <template v-else>
              <p class="text-xs text-muted mb-3">
                {{ $t('xboxAchievements.groupMatesHint') }}
              </p>
              <UIcon
                v-if="matesLoading"
                name="i-lucide-loader-2"
                class="size-5 animate-spin text-muted"
              />
              <p
                v-else-if="!mates.length"
                class="text-sm text-muted"
              >
                {{ $t('xboxAchievements.noGroupMates') }}
              </p>
              <ul
                v-else
                class="divide-y divide-default text-sm max-h-72 overflow-y-auto"
              >
                <li
                  v-for="m in mates"
                  :key="m.userId"
                  class="flex items-center gap-2 py-2"
                >
                  <span class="flex-1 min-w-0 truncate">
                    {{ m.username }}<span
                      v-if="m.userId === myId"
                      class="text-muted"
                    > ({{ $t('xboxAchievements.you') }})</span>
                  </span>
                  <span
                    v-if="m.state === 'achieved' && m.unlockedAt"
                    class="text-xs text-muted"
                  >{{ formatDate(m.unlockedAt) }}</span>
                  <span
                    v-else-if="m.state === 'in_progress' && m.target"
                    class="text-xs text-muted tabular-nums"
                  >{{ m.current ?? 0 }} / {{ m.target }}</span>
                  <UBadge
                    :label="stateLabel(m.state)"
                    :color="stateColor(m.state)"
                    variant="subtle"
                    size="sm"
                  />
                </li>
              </ul>
            </template>
          </div>
        </div>
      </template>
    </UModal>
  </UContainer>
</template>

<script setup lang="ts">
// Doublons du coffre : objets du catalogue de même nom, catégorie, sous-catégorie, nom anglais
// et description, sur des lignes distinctes. Fusion groupe par groupe (modale) ou de tous les groupes d'un coup.
const { isAdmin, isAuthenticated, saveRedirectUrl } = useAuth()
const toast = useToast()

useSeoMeta({
  title: 'Doublons du coffre - Administration'
})

// Redirection si non admin
watchEffect(() => {
  if (import.meta.client) {
    if (!isAuthenticated.value) {
      saveRedirectUrl()
      navigateTo('/')
    } else if (!isAdmin.value) {
      navigateTo('/')
    }
  }
})

interface DupItem { id: number, image: string | null, itemKey: string, enName: string | null, owners: number, hasCost: boolean, hasPrereqs: boolean }
interface DupGroup { name: string, category: string, subcategory: string | null, items: DupItem[] }

const dupGroups = ref<DupGroup[] | null>(null)
const isDetecting = ref(false)
const isMerging = ref(false)
const showMergeAllModal = ref(false)

// Nombre de lignes qui seront supprimées (toutes sauf la plus ancienne de chaque groupe).
const dupCount = computed(() => (dupGroups.value || []).reduce((n, g) => n + Math.max(0, g.items.length - 1), 0))

async function detectDuplicates(silent = false) {
  isDetecting.value = true
  try {
    const res = await $fetch<{ groups: DupGroup[] }>('/api/admin/chest-duplicates')
    dupGroups.value = res.groups
    if (!silent) {
      toast.add({
        title: res.groups.length ? `${res.groups.length} groupe(s) de doublons` : 'Aucun doublon',
        color: res.groups.length ? 'warning' : 'success'
      })
    }
  } catch {
    toast.add({ title: 'Erreur', description: 'Détection impossible', color: 'error' })
  } finally {
    isDetecting.value = false
  }
}

async function mergeAll() {
  showMergeAllModal.value = false
  isMerging.value = true
  try {
    const res = await $fetch<{ groups: number, deleted: number }>('/api/admin/chest-duplicates', { method: 'POST' })
    toast.add({
      title: 'Fusion terminée',
      description: `${res.groups} groupe(s) fusionné(s), ${res.deleted} doublon(s) supprimé(s)`,
      color: 'success'
    })
    await detectDuplicates(true)
  } catch {
    toast.add({ title: 'Erreur', description: 'Fusion impossible', color: 'error' })
  } finally {
    isMerging.value = false
  }
}

// --- Un groupe (modale) : choix de la ligne gardée, fusion de ce seul groupe ---
const group = ref<DupGroup | null>(null)
const keepId = ref<number | null>(null)
const groupOpen = computed({
  get: () => !!group.value,
  set: (v) => {
    if (!v) group.value = null
  }
})

function openGroup(g: DupGroup) {
  group.value = g
  // Par défaut : la ligne la plus ancienne (celle que garde la fusion de tous les groupes)
  keepId.value = g.items[0]?.id ?? null
}

async function mergeGroup() {
  const g = group.value
  if (!g || keepId.value === null) return
  isMerging.value = true
  try {
    const res = await $fetch<{ deleted: number }>('/api/admin/chest-duplicates', {
      method: 'POST',
      body: { keepId: keepId.value, ids: g.items.map(i => i.id) }
    })
    toast.add({ title: `« ${g.name} » fusionné`, description: `${res.deleted} doublon(s) supprimé(s)`, color: 'success' })
    group.value = null
    await detectDuplicates(true)
  } catch {
    toast.add({ title: 'Erreur', description: 'Fusion impossible', color: 'error' })
  } finally {
    isMerging.value = false
  }
}
</script>

<template>
  <UContainer class="py-8 max-w-4xl">
    <div class="mb-6">
      <UButton
        to="/admin"
        variant="ghost"
        icon="i-lucide-arrow-left"
        label="Administration"
        class="mb-4"
      />
      <h1 class="text-4xl font-pirate">
        Doublons du coffre
      </h1>
      <p class="text-muted mt-2">
        Objets du catalogue en double : même nom, catégorie et sous-catégorie, même nom anglais et
        même description, mais sur des lignes distinctes. Ces doublons éclatent la possession entre
        plusieurs lignes et masquent les co-membres d'un groupe. Des objets distincts qui partagent
        un nom français (titres de niveaux différents…) ne sont pas comptés. La fusion garde une ligne, y reporte possession, traductions, coût,
        prérequis, couleurs et image, puis supprime les autres.
      </p>
    </div>

    <UCard>
      <div class="flex flex-wrap gap-2">
        <UButton
          icon="i-lucide-search"
          label="Détecter les doublons"
          color="primary"
          variant="outline"
          :loading="isDetecting"
          @click="detectDuplicates()"
        />
        <UButton
          v-if="dupGroups && dupGroups.length"
          icon="i-lucide-merge"
          :label="`Tout fusionner (${dupCount})`"
          color="warning"
          variant="soft"
          :loading="isMerging && !group"
          @click="showMergeAllModal = true"
        />
      </div>

      <div
        v-if="dupGroups"
        class="mt-4"
      >
        <p
          v-if="!dupGroups.length"
          class="text-sm text-success"
        >
          Aucun doublon détecté.
        </p>
        <template v-else>
          <p class="text-xs text-muted mb-2">
            Cliquez sur un groupe pour le vérifier et ne fusionner que lui.
          </p>
          <ul class="space-y-2 text-sm">
            <li
              v-for="g in dupGroups"
              :key="`${g.category}/${g.subcategory}/${g.name}`"
            >
              <button
                type="button"
                class="w-full text-left border border-muted/20 rounded p-2 flex items-center gap-3 hover:ring-2 hover:ring-primary/50 transition"
                @click="openGroup(g)"
              >
                <img
                  v-if="g.items[0]?.image"
                  :src="g.items[0].image"
                  alt=""
                  loading="lazy"
                  class="w-10 h-10 object-contain rounded bg-elevated shrink-0"
                >
                <span class="min-w-0 flex-1">
                  <span class="font-medium block">{{ g.name }}</span>
                  <span class="text-xs text-muted">
                    {{ g.category }} / {{ g.subcategory || '—' }} · {{ g.items.length }} lignes ·
                    {{ g.items.reduce((n, i) => n + i.owners, 0) }} possesseur(s)
                  </span>
                </span>
                <UIcon
                  name="i-lucide-chevron-right"
                  class="w-4 h-4 text-muted shrink-0"
                />
              </button>
            </li>
          </ul>
        </template>
      </div>
    </UCard>

    <!-- Un groupe de doublons -->
    <UModal
      v-model:open="groupOpen"
      :title="group?.name ?? ''"
      :description="group ? `${group.category} / ${group.subcategory || '—'}` : ''"
      :ui="{ content: 'sm:max-w-2xl' }"
    >
      <template #body>
        <div
          v-if="group"
          class="space-y-3 text-sm"
        >
          <p class="text-muted">
            Choisissez la ligne à garder : les autres y sont fusionnées puis supprimées.
          </p>
          <label
            v-for="(it, idx) in group.items"
            :key="it.id"
            class="flex items-center gap-3 rounded-lg border p-3 cursor-pointer"
            :class="keepId === it.id ? 'border-success bg-success/5' : 'border-default'"
          >
            <input
              v-model="keepId"
              type="radio"
              :value="it.id"
              class="accent-[var(--ui-success)]"
            >
            <img
              v-if="it.image"
              :src="it.image"
              alt=""
              class="w-14 h-14 object-contain rounded bg-elevated shrink-0"
            >
            <span class="min-w-0 flex-1">
              <span class="font-medium block">
                #{{ it.id }}{{ idx === 0 ? ' · la plus ancienne' : '' }}
              </span>
              <span class="text-xs text-muted block">{{ it.enName || '—' }}</span>
              <span class="text-xs text-muted block truncate font-mono">{{ it.itemKey }}</span>
            </span>
            <span class="flex flex-col items-end gap-1 shrink-0">
              <UBadge
                :label="`${it.owners} possesseur(s)`"
                color="neutral"
                variant="subtle"
                size="sm"
              />
              <span class="flex gap-1">
                <UBadge
                  v-if="it.hasCost"
                  label="coût"
                  variant="subtle"
                  size="sm"
                />
                <UBadge
                  v-if="it.hasPrereqs"
                  label="prérequis"
                  variant="subtle"
                  size="sm"
                />
              </span>
            </span>
          </label>
          <p class="text-warning text-xs">
            Cette action ne peut pas être annulée.
          </p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Annuler"
            color="neutral"
            variant="outline"
            @click="group = null"
          />
          <UButton
            icon="i-lucide-merge"
            :label="`Fusionner ce groupe (${(group?.items.length ?? 1) - 1} doublon(s))`"
            color="warning"
            :loading="isMerging"
            :disabled="keepId === null"
            @click="mergeGroup"
          />
        </div>
      </template>
    </UModal>

    <!-- Confirmation : fusion de tous les groupes -->
    <UModal
      v-model:open="showMergeAllModal"
      title="Fusionner tous les doublons"
    >
      <template #body>
        <p class="mb-2">
          <strong>{{ dupCount }}</strong> doublon(s) seront supprimés et leur possession reportée
          sur la ligne la plus ancienne de chaque groupe.
        </p>
        <p class="text-warning font-medium">
          Cette action ne peut pas être annulée.
        </p>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Annuler"
            color="neutral"
            variant="outline"
            @click="showMergeAllModal = false"
          />
          <UButton
            label="Tout fusionner"
            color="warning"
            icon="i-lucide-merge"
            :loading="isMerging"
            @click="mergeAll"
          />
        </div>
      </template>
    </UModal>
  </UContainer>
</template>

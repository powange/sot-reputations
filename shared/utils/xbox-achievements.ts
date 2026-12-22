// Succès Xbox de Sea of Thieves : forme brute renvoyée par l'API Xbox Live (achievements v2)
// et forme normalisée stockée / affichée par le site. Le format exact n'étant pas documenté
// publiquement, les énumérations sont acceptées en texte (« Achieved ») comme en nombre (1).

export type XboxAchievementState = 'achieved' | 'in_progress' | 'not_started'

export interface XboxRawAchievement {
  id?: string | number
  name?: string
  description?: string
  lockedDescription?: string
  isSecret?: boolean
  progressState?: string | number
  progression?: {
    requirements?: Array<{ current?: string | number | null, target?: string | number | null }>
    timeUnlocked?: string
  }
  mediaAssets?: Array<{ name?: string, type?: string | number, url?: string }>
  rewards?: Array<{ type?: string | number, value?: string | number }>
  rarity?: { currentCategory?: string, currentPercentage?: number }
}

export interface XboxAchievement {
  id: string
  name: string
  description: string
  lockedDescription: string
  isSecret: boolean
  icon: string | null
  gamerscore: number
  rarityPercent: number | null
  state: XboxAchievementState
  // Progression chiffrée quand le jeu la fournit (ex. 3 / 10), sinon null
  current: number | null
  target: number | null
  unlockedAt: string | null
}

const STATE_BY_VALUE: Record<string, XboxAchievementState> = {
  achieved: 'achieved', 1: 'achieved',
  inprogress: 'in_progress', 2: 'in_progress',
  notstarted: 'not_started', 3: 'not_started'
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}
// Valeur d'énumération (texte ou nombre) en clé comparable
const enumKey = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export function normalizeXboxAchievement(raw: XboxRawAchievement): XboxAchievement | null {
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id)
  if (!id) return null
  const state = STATE_BY_VALUE[enumKey(raw.progressState)] ?? 'not_started'
  const icon = raw.mediaAssets?.find(m => ['icon', '0'].includes(enumKey(m.type)))?.url
    ?? raw.mediaAssets?.find(m => m.url)?.url ?? null
  const gamerscore = num(raw.rewards?.find(r => ['gamerscore', '1'].includes(enumKey(r.type)))?.value) ?? 0
  // Progression : une seule condition chiffrée avec une cible > 1 (sinon simple déblocage)
  const reqs = raw.progression?.requirements ?? []
  const target = reqs.length === 1 ? num(reqs[0]!.target) : null
  const current = reqs.length === 1 ? num(reqs[0]!.current) : null
  const hasCount = target !== null && target > 1
  const time = raw.progression?.timeUnlocked
  // Date « zéro » renvoyée pour un succès non débloqué
  const unlockedAt = state === 'achieved' && time && !time.startsWith('0001') ? time : null
  return {
    id,
    name: raw.name?.trim() ?? '',
    description: raw.description?.trim() ?? '',
    lockedDescription: raw.lockedDescription?.trim() ?? '',
    isSecret: !!raw.isSecret,
    icon,
    gamerscore,
    rarityPercent: num(raw.rarity?.currentPercentage),
    state,
    current: hasCount ? Math.min(current ?? 0, target) : null,
    target: hasCount ? target : null,
    unlockedAt
  }
}

/** Titre Sea of Thieves dans l'historique des jeux Xbox (titlehub) : nom, le plus complet. */
export function findSeaOfThievesTitle(titles: Array<{ titleId?: string | number, name?: string, achievement?: { totalAchievements?: number } }>): string | null {
  const sot = titles
    .filter(t => t.titleId !== undefined && /^sea of thieves/i.test(t.name?.trim() ?? ''))
    .sort((a, b) => (b.achievement?.totalAchievements ?? 0) - (a.achievement?.totalAchievements ?? 0))
  return sot[0] ? String(sot[0].titleId) : null
}

import { getUserXboxAchievements, getXboxAchievementCatalog } from '../utils/xbox-achievements'

/**
 * GET /api/xbox-achievements?locale=fr
 * Catalogue des succès Xbox de Sea of Thieves (public) et, pour un joueur connecté, sa
 * progression et l'état de sa dernière synchronisation.
 */
export default defineEventHandler(async (event) => {
  const localeRaw = String(getQuery(event).locale || 'fr')
  const locale = ['fr', 'en', 'es'].includes(localeRaw) ? localeRaw : 'fr'
  const session = await getUserSession(event)
  const sessionUser = session?.user as { id?: number, microsoftId?: string } | undefined
  const catalog = getXboxAchievementCatalog(locale)
  if (!sessionUser?.id) return { catalog, user: null, progress: {} }
  const { progress, syncedAt, error } = getUserXboxAchievements(sessionUser.id)
  return { catalog, user: { hasXbox: !!sessionUser.microsoftId, syncedAt, error }, progress }
})

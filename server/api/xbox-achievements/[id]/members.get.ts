import { getXboxAchievementGroupMates } from '../../../utils/xbox-achievements'

/**
 * GET /api/xbox-achievements/:id/members
 * État d'un succès chez les membres des groupes du joueur connecté (lui compris) qui ont
 * synchronisé leurs succès Xbox.
 */
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const userId = (session?.user as { id?: number } | undefined)?.id
  if (!userId) {
    throw createError({ statusCode: 401, message: 'Non authentifie' })
  }
  const id = getRouterParam(event, 'id') ?? ''
  return { members: getXboxAchievementGroupMates(userId, id) }
})

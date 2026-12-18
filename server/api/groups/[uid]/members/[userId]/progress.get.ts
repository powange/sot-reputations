import { getGroupByUid, getGroupMemberProgress, getGroupMembers, isGroupMember } from '../../../../../utils/reputation-db'

/**
 * GET /api/groups/:uid/members/:userId/progress
 * Progression d'un membre du groupe, pour mettre à jour la page en direct après son import
 * sans recharger les données de tout le groupe. Réservé aux membres du groupe.
 */
export default defineEventHandler((event) => {
  const user = event.context.user
  if (!user) {
    throw createError({ statusCode: 401, message: 'Non authentifie' })
  }
  const group = getGroupByUid(getRouterParam(event, 'uid') ?? '')
  if (!group) {
    throw createError({ statusCode: 404, message: 'Groupe non trouve' })
  }
  if (!isGroupMember(group.id, user.id)) {
    throw createError({ statusCode: 403, message: 'Acces refuse' })
  }
  const userId = Number(getRouterParam(event, 'userId'))
  const member = getGroupMembers(group.id).find(m => m.userId === userId)
  if (!member) {
    throw createError({ statusCode: 404, message: 'Membre non trouve' })
  }
  return {
    user: { id: member.userId, username: member.username, lastImportAt: member.lastImportAt },
    progress: getGroupMemberProgress(userId)
  }
})

import { requireAdmin } from '../../utils/admin'
import { mergeDuplicateChestItemGroup, mergeDuplicateChestItemGroups } from '../../utils/reputation-db'

/**
 * POST /api/admin/chest-duplicates  { keepId?, ids? }
 * Avec keepId + ids : fusionne ce seul groupe de doublons dans keepId. Sans corps : fusionne
 * tous les doublons résiduels du catalogue (garde la ligne la plus ancienne de chaque groupe).
 * Réaiguille possession + traductions, supprime les doublons. Destructif.
 */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const body = await readBody<{ keepId?: unknown, ids?: unknown }>(event).catch(() => null)
  if (body?.keepId !== undefined) {
    const keepId = Number(body.keepId)
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isInteger) : []
    const res = Number.isInteger(keepId) ? mergeDuplicateChestItemGroup(keepId, ids) : null
    if (!res) throw createError({ statusCode: 400, message: 'Ces objets ne forment pas un groupe de doublons' })
    return res
  }
  return mergeDuplicateChestItemGroups()
})

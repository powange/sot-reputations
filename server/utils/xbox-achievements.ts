import { findSeaOfThievesTitle, normalizeXboxAchievement, type XboxAchievement, type XboxAchievementState, type XboxRawAchievement } from '#shared/utils/xbox-achievements'
import { getReputationDb } from './reputation-db'
import { getSetting, setSetting } from './settings-db'

// Succès Xbox de Sea of Thieves. Récupérés à la connexion Xbox (et via « Synchroniser ») avec
// le jeton XSTS de la connexion, qui n'est jamais conservé : on stocke le catalogue des succès
// (commun à tous, en FR / EN / ES) et la progression de chaque joueur.

// Identifiant Xbox du jeu, retrouvé dans l'historique des jeux d'un joueur puis mémorisé
const TITLE_ID_SETTING = 'xbox_sot_title_id'
const LOCALES = [{ code: 'fr', header: 'fr-FR' }, { code: 'en', header: 'en-US' }, { code: 'es', header: 'es-ES' }] as const

export interface XboxAuth { xuid: string, userHash: string, xstsToken: string }

let initialized = false
function db() {
  const d = getReputationDb()
  if (!initialized) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS xbox_achievements (
        title_id TEXT NOT NULL,
        achievement_id TEXT NOT NULL,
        gamerscore INTEGER NOT NULL DEFAULT 0,
        icon TEXT,
        is_secret INTEGER NOT NULL DEFAULT 0,
        rarity_percent REAL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (title_id, achievement_id)
      );
      CREATE TABLE IF NOT EXISTS xbox_achievement_translations (
        title_id TEXT NOT NULL,
        achievement_id TEXT NOT NULL,
        locale TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        locked_description TEXT,
        PRIMARY KEY (title_id, achievement_id, locale)
      );
      CREATE TABLE IF NOT EXISTS user_xbox_achievements (
        user_id INTEGER NOT NULL,
        title_id TEXT NOT NULL,
        achievement_id TEXT NOT NULL,
        state TEXT NOT NULL,
        current INTEGER,
        target INTEGER,
        unlocked_at TEXT,
        PRIMARY KEY (user_id, title_id, achievement_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS user_xbox_sync (
        user_id INTEGER PRIMARY KEY,
        synced_at DATETIME,
        error TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `)
    // Migration : l'icône vient-elle d'un joueur qui a débloqué le succès (version couleur) ?
    const cols = d.prepare('PRAGMA table_info(xbox_achievements)').all() as Array<{ name: string }>
    if (!cols.some(c => c.name === 'icon_unlocked')) {
      d.exec('ALTER TABLE xbox_achievements ADD COLUMN icon_unlocked INTEGER NOT NULL DEFAULT 0')
    }
    initialized = true
  }
  return d
}

function xboxGet<T>(url: string, auth: XboxAuth, locale = 'fr-FR'): Promise<T> {
  return $fetch<T>(url, {
    headers: {
      'Authorization': `XBL3.0 x=${auth.userHash};${auth.xstsToken}`,
      'x-xbl-contract-version': '2',
      'Accept-Language': locale,
      'Accept': 'application/json'
    },
    timeout: 15000
  })
}

/** Identifiant Xbox de Sea of Thieves : historique des jeux du joueur, sinon celui mémorisé. */
async function resolveTitleId(auth: XboxAuth): Promise<string | null> {
  try {
    const res = await xboxGet<{ titles?: Array<{ titleId?: string, name?: string, achievement?: { totalAchievements?: number } }> }>(
      `https://titlehub.xboxlive.com/users/xuid(${auth.xuid})/titles/titlehistory/decoration/achievement`, auth
    )
    const titleId = findSeaOfThievesTitle(res.titles ?? [])
    if (titleId) {
      setSetting(TITLE_ID_SETTING, titleId)
      return titleId
    }
  } catch (err) {
    console.error('[xbox] historique des jeux indisponible', err instanceof Error ? err.message : err)
  }
  return getSetting<string>(TITLE_ID_SETTING)?.value ?? null
}

/** Tous les succès du jeu pour ce joueur (débloqués ou non), dans une langue, pages comprises. */
async function fetchAchievements(auth: XboxAuth, titleId: string, locale: string): Promise<XboxAchievement[]> {
  const out: XboxAchievement[] = []
  let token: string | null = null
  for (let page = 0; page < 20; page++) {
    const url = `https://achievements.xboxlive.com/users/xuid(${auth.xuid})/achievements?titleId=${titleId}&maxItems=1000${token ? `&continuationToken=${encodeURIComponent(token)}` : ''}`
    const res: { achievements?: XboxRawAchievement[], pagingInfo?: { continuationToken?: string | null, continueToken?: string | null } } = await xboxGet(url, auth, locale)
    for (const raw of res.achievements ?? []) {
      const a = normalizeXboxAchievement(raw)
      if (a) out.push(a)
    }
    token = res.pagingInfo?.continuationToken ?? res.pagingInfo?.continueToken ?? null
    if (!token) break
  }
  return out
}

/**
 * Récupère et enregistre les succès Sea of Thieves d'un joueur (progression) et le catalogue
 * (noms et descriptions FR / EN / ES). Ne lève jamais : l'erreur est mémorisée pour la page.
 */
export async function syncXboxAchievements(userId: number, auth: XboxAuth): Promise<boolean> {
  const d = db()
  const setStatus = d.prepare(`
    INSERT INTO user_xbox_sync (user_id, synced_at, error) VALUES (?, CASE WHEN ? IS NULL THEN CURRENT_TIMESTAMP END, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      synced_at = CASE WHEN excluded.error IS NULL THEN CURRENT_TIMESTAMP ELSE user_xbox_sync.synced_at END,
      error = excluded.error
  `)
  try {
    const titleId = await resolveTitleId(auth)
    if (!titleId) {
      setStatus.run(userId, 'no-title', 'no-title')
      return false
    }
    const byLocale = new Map<string, XboxAchievement[]>()
    for (const l of LOCALES) {
      try {
        byLocale.set(l.code, await fetchAchievements(auth, titleId, l.header))
      } catch (err) {
        // Le français porte la progression : sans lui, échec ; les autres langues sont facultatives
        if (l.code === 'fr') throw err
        console.error(`[xbox] succès en ${l.code} indisponibles`, err instanceof Error ? err.message : err)
      }
    }
    const base = byLocale.get('fr') ?? []
    if (!base.length) {
      setStatus.run(userId, 'empty', 'empty')
      return false
    }

    const upsertAchievement = d.prepare(`
      INSERT INTO xbox_achievements (title_id, achievement_id, gamerscore, icon, icon_unlocked, is_secret, rarity_percent, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(title_id, achievement_id) DO UPDATE SET gamerscore = excluded.gamerscore,
        -- Image d'un joueur qui a débloqué le succès (en couleur) : prioritaire et conservée ;
        -- celle d'un joueur qui ne l'a pas débloqué (grisée) ne sert qu'à défaut
        icon = CASE
          WHEN excluded.icon IS NOT NULL AND (excluded.icon_unlocked = 1 OR xbox_achievements.icon_unlocked = 0) THEN excluded.icon
          ELSE xbox_achievements.icon END,
        icon_unlocked = MAX(xbox_achievements.icon_unlocked, CASE WHEN excluded.icon IS NOT NULL THEN excluded.icon_unlocked ELSE 0 END),
        is_secret = excluded.is_secret,
        rarity_percent = COALESCE(excluded.rarity_percent, xbox_achievements.rarity_percent),
        sort_order = excluded.sort_order, updated_at = CURRENT_TIMESTAMP
    `)
    const upsertTranslation = d.prepare(`
      INSERT INTO xbox_achievement_translations (title_id, achievement_id, locale, name, description, locked_description)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(title_id, achievement_id, locale) DO UPDATE SET name = excluded.name,
        description = excluded.description, locked_description = excluded.locked_description
    `)
    const insertTranslationIfMissing = d.prepare(`
      INSERT OR IGNORE INTO xbox_achievement_translations (title_id, achievement_id, locale, name, description, locked_description)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const clearProgress = d.prepare('DELETE FROM user_xbox_achievements WHERE user_id = ? AND title_id = ?')
    const insertProgress = d.prepare(`
      INSERT INTO user_xbox_achievements (user_id, title_id, achievement_id, state, current, target, unlocked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    d.transaction(() => {
      base.forEach((a, i) => upsertAchievement.run(titleId, a.id, a.gamerscore, a.icon, a.state === 'achieved' ? 1 : 0, a.isSecret ? 1 : 0, a.rarityPercent, i))
      for (const [locale, list] of byLocale) {
        for (const a of list) {
          if (!a.name) continue
          // Un succès secret non débloqué n'a pas son vrai nom pour ce joueur : il ne remplace
          // pas un nom déjà connu (venant d'un joueur qui l'a débloqué)
          const stmt = a.isSecret && a.state !== 'achieved' ? insertTranslationIfMissing : upsertTranslation
          stmt.run(titleId, a.id, locale, a.name, a.description || null, a.lockedDescription || null)
        }
      }
      clearProgress.run(userId, titleId)
      for (const a of base) insertProgress.run(userId, titleId, a.id, a.state, a.current, a.target, a.unlockedAt)
      setStatus.run(userId, null, null)
    })()
    console.log(`[xbox] ${base.length} succès synchronisés pour l'utilisateur ${userId} (titre ${titleId})`)
    return true
  } catch (err) {
    console.error('[xbox] synchronisation des succès impossible', err instanceof Error ? err.message : err)
    setStatus.run(userId, 'error', 'error')
    return false
  }
}

export interface XboxAchievementView {
  id: string
  name: string
  description: string
  lockedDescription: string
  isSecret: boolean
  icon: string | null
  gamerscore: number
  rarityPercent: number | null
}

export interface XboxAchievementProgressView {
  state: XboxAchievementState
  current: number | null
  target: number | null
  unlockedAt: string | null
}

/** Catalogue des succès dans une langue (repli français puis anglais), dans l'ordre du jeu. */
export function getXboxAchievementCatalog(locale: string): XboxAchievementView[] {
  const titleId = getSetting<string>(TITLE_ID_SETTING)?.value
  if (!titleId) return []
  const rows = db().prepare(`
    SELECT a.achievement_id AS id, a.gamerscore, a.icon, a.is_secret AS isSecret, a.rarity_percent AS rarityPercent,
      COALESCE(l.name, f.name, e.name) AS name,
      COALESCE(l.description, f.description, e.description) AS description,
      COALESCE(l.locked_description, f.locked_description, e.locked_description) AS lockedDescription
    FROM xbox_achievements a
    LEFT JOIN xbox_achievement_translations l ON l.title_id = a.title_id AND l.achievement_id = a.achievement_id AND l.locale = ?
    LEFT JOIN xbox_achievement_translations f ON f.title_id = a.title_id AND f.achievement_id = a.achievement_id AND f.locale = 'fr'
    LEFT JOIN xbox_achievement_translations e ON e.title_id = a.title_id AND e.achievement_id = a.achievement_id AND e.locale = 'en'
    WHERE a.title_id = ?
    ORDER BY a.sort_order, a.achievement_id
  `).all(locale, titleId) as Array<Omit<XboxAchievementView, 'isSecret'> & { isSecret: number }>
  return rows.map(r => ({ ...r, name: r.name ?? '', description: r.description ?? '', lockedDescription: r.lockedDescription ?? '', isSecret: !!r.isSecret }))
}

/** Progression d'un joueur et état de sa dernière synchronisation. */
export function getUserXboxAchievements(userId: number): { progress: Record<string, XboxAchievementProgressView>, syncedAt: string | null, error: string | null } {
  const d = db()
  const titleId = getSetting<string>(TITLE_ID_SETTING)?.value
  const progress: Record<string, XboxAchievementProgressView> = {}
  if (titleId) {
    for (const r of d.prepare(`
      SELECT achievement_id AS id, state, current, target, unlocked_at AS unlockedAt
      FROM user_xbox_achievements WHERE user_id = ? AND title_id = ?
    `).all(userId, titleId) as Array<XboxAchievementProgressView & { id: string }>) {
      const { id, ...rest } = r
      progress[id] = rest
    }
  }
  const status = d.prepare('SELECT synced_at AS syncedAt, error FROM user_xbox_sync WHERE user_id = ?').get(userId) as { syncedAt: string | null, error: string | null } | undefined
  return { progress, syncedAt: status?.syncedAt ?? null, error: status?.error ?? null }
}

export interface XboxGroupMateProgress extends XboxAchievementProgressView {
  userId: number
  username: string
}

/**
 * État d'un succès chez les joueurs qui partagent au moins un groupe avec `userId` (lui compris)
 * et qui ont synchronisé leurs succès Xbox : débloqués d'abord (par date), puis en cours.
 */
export function getXboxAchievementGroupMates(userId: number, achievementId: string): XboxGroupMateProgress[] {
  const titleId = getSetting<string>(TITLE_ID_SETTING)?.value
  if (!titleId) return []
  const rows = db().prepare(`
    SELECT u.id AS userId, u.username, COALESCE(p.state, 'not_started') AS state, p.current, p.target, p.unlocked_at AS unlockedAt
    FROM users u
    JOIN user_xbox_sync s ON s.user_id = u.id AND s.synced_at IS NOT NULL
    LEFT JOIN user_xbox_achievements p ON p.user_id = u.id AND p.title_id = ? AND p.achievement_id = ?
    WHERE u.id = ? OR u.id IN (
      SELECT mate.user_id FROM group_members me JOIN group_members mate ON mate.group_id = me.group_id WHERE me.user_id = ?
    )
  `).all(titleId, achievementId, userId, userId) as XboxGroupMateProgress[]
  const rank = { achieved: 0, in_progress: 1, not_started: 2 } as const
  const ratio = (r: XboxGroupMateProgress) => r.target ? (r.current ?? 0) / r.target : 0
  return rows.sort((a, b) => rank[a.state] - rank[b.state]
    || (a.state === 'achieved' ? (a.unlockedAt ?? '').localeCompare(b.unlockedAt ?? '') : ratio(b) - ratio(a))
    || a.username.localeCompare(b.username))
}

/** Dernière synchronisation des succès Xbox de chaque joueur (admin), avec l'échec éventuel. */
export function getXboxSyncStatuses(): Map<number, { syncedAt: string | null, error: string | null }> {
  const rows = db().prepare('SELECT user_id AS userId, synced_at AS syncedAt, error FROM user_xbox_sync').all() as Array<{ userId: number, syncedAt: string | null, error: string | null }>
  return new Map(rows.map(r => [r.userId, { syncedAt: r.syncedAt, error: r.error }]))
}

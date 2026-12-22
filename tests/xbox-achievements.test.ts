import { describe, expect, it } from 'vitest'
import { findSeaOfThievesTitle, normalizeXboxAchievement } from '../shared/utils/xbox-achievements'

describe('normalizeXboxAchievement', () => {
  it('succès débloqué (énumérations en texte)', () => {
    expect(normalizeXboxAchievement({
      id: '12', name: ' Pirate légendaire ', description: 'Devenez légende', lockedDescription: '???', isSecret: false,
      progressState: 'Achieved',
      progression: { requirements: [{ current: '1', target: '1' }], timeUnlocked: '2025-03-01T10:00:00.000Z' },
      mediaAssets: [{ name: 'x', type: 'Icon', url: 'https://img/12.png' }],
      rewards: [{ type: 'Gamerscore', value: '50' }],
      rarity: { currentCategory: 'Rare', currentPercentage: 3.2 }
    })).toEqual({
      id: '12', name: 'Pirate légendaire', description: 'Devenez légende', lockedDescription: '???', isSecret: false,
      icon: 'https://img/12.png', gamerscore: 50, rarityPercent: 3.2, state: 'achieved',
      current: null, target: null, unlockedAt: '2025-03-01T10:00:00.000Z'
    })
  })

  it('succès en cours avec progression chiffrée (énumérations en nombre)', () => {
    const a = normalizeXboxAchievement({
      id: 7, progressState: 2,
      progression: { requirements: [{ current: '3', target: '10' }], timeUnlocked: '0001-01-01T00:00:00.000Z' },
      mediaAssets: [{ type: 0, url: 'https://img/7.png' }], rewards: [{ type: 1, value: 20 }]
    })!
    expect([a.state, a.current, a.target, a.unlockedAt, a.gamerscore, a.icon]).toEqual(['in_progress', 3, 10, null, 20, 'https://img/7.png'])
  })

  it('succès non commencé, sans id : ignoré', () => {
    expect(normalizeXboxAchievement({ id: '1', progressState: 'NotStarted' })!.state).toBe('not_started')
    expect(normalizeXboxAchievement({ name: 'sans id' })).toBeNull()
  })
})

describe('findSeaOfThievesTitle', () => {
  it('retrouve Sea of Thieves dans l’historique (le plus complet)', () => {
    expect(findSeaOfThievesTitle([
      { titleId: '1', name: 'Forza' },
      { titleId: '2', name: 'Sea of Thieves', achievement: { totalAchievements: 10 } },
      { titleId: 3, name: 'Sea of Thieves: 2025 Edition', achievement: { totalAchievements: 300 } }
    ])).toBe('3')
    expect(findSeaOfThievesTitle([{ titleId: '1', name: 'Halo' }])).toBeNull()
  })
})

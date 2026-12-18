// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxt/image',
    '@nuxt/fonts',
    'nuxt-auth-utils',
    '@nuxtjs/i18n'
  ],

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    public: {
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'https://achievements-sot.powange.com'
    },
    oauth: {
      microsoft: {
        clientId: '',
        clientSecret: '',
        tenant: 'consumers', // Pour les comptes Microsoft personnels (Xbox)
        scope: ['openid', 'profile', 'email', 'User.Read'],
        authorizationURL: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize',
        tokenURL: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token'
      }
    },
    session: {
      // Même valeur par défaut que nuxt-auth-utils : surchargée à l'exécution par NUXT_SESSION_PASSWORD.
      password: '',
      maxAge: 60 * 60 * 24 * 7 // 7 jours
    }
  },

  // Anciennes URLs (avant unification public/connecté) -> nouveaux slugs anglais uniques.
  routeRules: {
    '/mes-reputations': { redirect: { to: '/reputations', statusCode: 301 } },
    '/your-chest': { redirect: { to: '/chest', statusCode: 301 } },
    '/coffre': { redirect: { to: '/chest', statusCode: 301 } },
    '/admin/chest-item-translations': { redirect: { to: '/admin/chest-items', statusCode: 301 } },
    '/api': { redirect: { to: '/api-docs', statusCode: 301 } }
  },

  compatibilityDate: '2025-01-15',

  // Pas de sourcemaps en production : le build Docker dépassait ~2 Go de tas Node
  // (heap out of memory) ; elles ne servent pas en prod
  sourcemap: { server: false, client: false },

  nitro: {
    experimental: {
      tasks: true
    },
    scheduledTasks: {
      // Tous les jours à 15h (heure du serveur) : importe la dernière release note
      '0 15 * * *': ['release-notes:sync']
    }
  },

  vite: {
    server: {
      allowedHosts: ['dev.achievements-sot.powange.com'],
      origin: 'https://dev.achievements-sot.powange.com',
      hmr: {
        protocol: 'wss',
        host: 'dev.achievements-sot.powange.com',
        clientPort: 443
      },
      fs: {
        strict: false
      }
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  fonts: {
    families: [
      { name: 'DM Sans', provider: 'google' },
      { name: 'Pirata One', provider: 'google' }
    ],
    defaults: {
      preload: true
    },
    assets: {
      // Les polices sont exposées comme assets publics dans le build (seule stratégie supportée)
      strategy: 'public'
    }
  },

  i18n: {
    locales: [
      { code: 'fr', name: 'Français', file: 'fr.json' },
      { code: 'en', name: 'English', file: 'en.json' },
      { code: 'es', name: 'Español', file: 'es.json' }
    ],
    defaultLocale: 'fr',
    strategy: 'no_prefix',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_locale',
      fallbackLocale: 'fr'
    }
  },

  image: {
    // Optimisation des images distantes du coffre (CDN officiel Sea of Thieves) :
    // le domaine doit être explicitement autorisé pour passer par IPX. Les images du
    // wiki n'y passent pas (wiki.gg limite notre serveur, cf. app/utils/wiki-image.ts).
    domains: ['athenawebsiteassets-a9awftf5fyfxandj.b01.azurefd.net'],
    format: ['webp']
  }
})

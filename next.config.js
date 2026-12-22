/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // No Next.js guide block in AGENTS.md: the project guide is CLAUDE.md. `next build` still writes its security-upgrade reminder there (gitignored).
  agentRules: false,
  // `DM_SOURCEMAPS=1 npm run build:bench` + `npm run bench -- --profile DIR`:
  // the CPU profile names source files instead of minified chunks.
  productionBrowserSourceMaps: process.env.DM_SOURCEMAPS === '1',
  // Turbopack is the default bundler since Next 16. It also reads tsconfig
  // `paths`; this alias mirrors `@shared/*` there so both stay in step.
  turbopack: {
    resolveAlias: {
      '@shared/*': './shared/*',
    },
  },
  // Painted art (public/art) has stable, unhashed names, so Next serves it with
  // `max-age=0` and every visit revalidates ~80 files. A day of freshness plus a
  // week of stale-while-revalidate keeps repeat loads off the network while a
  // replaced painting still shows up the next day.
  // [clean-urls] English paths (8 Dec 2026); the old Turkish ones keep working.
  async redirects() {
    return [
      { source: '/liderlik', destination: '/leaderboard', permanent: true },
      { source: '/profil', destination: '/profile', permanent: true },
      { source: '/profil/:id', destination: '/profile/:id', permanent: true },
      { source: '/kunye', destination: '/credits', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/art/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
    ];
  },
};

module.exports = nextConfig;

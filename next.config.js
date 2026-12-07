/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // `DM_SOURCEMAPS=1 npm run build:bench` + `npm run bench -- --profile DIR`:
  // the CPU profile names source files instead of minified chunks.
  productionBrowserSourceMaps: process.env.DM_SOURCEMAPS === '1',
  webpack: (config) => {
    config.resolve.alias['@shared'] = require('path').resolve(__dirname, 'shared');
    return config;
  },
  // Painted art (public/art) has stable, unhashed names, so Next serves it with
  // `max-age=0` and every visit revalidates ~80 files. A day of freshness plus a
  // week of stale-while-revalidate keeps repeat loads off the network while a
  // replaced painting still shows up the next day.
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

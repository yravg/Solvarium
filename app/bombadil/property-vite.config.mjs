import config from '../vite.config.js';

const startup = '  socket = setupWebSocket(socketProtocol, socketHost, fallback);';

export default {
  ...config,
  server: { ...config.server, hmr: false },
  plugins: [
    ...config.plugins,
    {
      name: 'property-fixture-without-vite-hot-transport',
      enforce: 'post',
      transform(code, id) {
        if (!id.endsWith('/vite/dist/client/client.mjs')) return null;
        const parts = code.split(startup);
        if (parts.length !== 2) throw new Error('Expected exactly one Vite hot transport startup');
        return parts.join('');
      },
    },
  ],
};

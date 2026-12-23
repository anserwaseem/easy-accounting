declare let __webpack_public_path__: string;

if (typeof window !== 'undefined') {
  try {
    const { protocol, origin, href } = window.location;
    // http(s) chunks are served from the origin root; using the current
    // route as a directory makes /reports/ledger-report 404 lazy chunks
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    __webpack_public_path__ =
      protocol === 'http:' || protocol === 'https:'
        ? `${origin}/`
        : new URL('.', href).href;
  } catch (error) {
    console.error('Unable to set __webpack_public_path__', error);
  }
}

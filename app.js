import('./backend/dist/index.js').catch((err) => {
  console.error('Failed to start backend app from ./backend/dist/index.js');
  console.error(err);
  process.exit(1);
});

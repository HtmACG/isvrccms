// Node publishes this event before dispatching requests to Next. Never trust a supplied peer header.
require('node:diagnostics_channel').subscribe('http.server.request.start', ({ request }) => {
  request.headers['x-socket-ip'] = request.socket.remoteAddress || '';
});

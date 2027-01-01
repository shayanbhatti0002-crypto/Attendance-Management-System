// Serves the app page (app.html) and fills in the current domain inside the
// link-preview (Open Graph) tags, so WhatsApp / Instagram / Telegram always get
// a working absolute image URL, whichever Vercel domain the site is opened on.
var fs = require('fs');
var path = require('path');
var cached = null;

module.exports = function (req, res) {
  try {
    if (!cached) cached = fs.readFileSync(path.join(__dirname, '..', 'app.html'), 'utf8');
    var host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (!/^[a-z0-9.\-:]+$/i.test(host)) host = 'localhost';
    var html = cached.split('{{ORIGIN}}').join('https://' + host);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.end(req.method === 'HEAD' ? undefined : html);
  } catch (e) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Could not load the app: ' + (e && e.message));
  }
};

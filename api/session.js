const { getSession } = require('../lib/auth');

module.exports = function handler(req, res) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ authenticated: false });
  }
  res.status(200).json({ authenticated: true, user: session.user });
};

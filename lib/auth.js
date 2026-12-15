// The ADMIN_TOKEN check shared by the endpoints that only the owner may use.
function checkAuth(req) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  return (req.headers.authorization || '').replace(/^Bearer\s+/, '') === token;
}

module.exports = { checkAuth };

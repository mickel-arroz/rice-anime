/**
 * Se carga en la API local con `node --import`: responde por la ruta de tokens de Google e impide
 * cualquier otra petición hacia afuera.
 */
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

globalThis.fetch = async (input) => {
  const { url } = new Request(input);
  if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Petición a ${url}`);
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: "google-ana",
    email: "ana@example.com",
    email_verified: true,
    name: "Ana Pérez",
    iat: now,
    exp: now + 3600,
  };
  return Response.json({
    access_token: "token-de-google",
    id_token: `${encode({ alg: "RS256", kid: "k1" })}.${encode(claims)}.firma`,
    token_type: "Bearer",
    expires_in: 3600,
    scope: "openid email profile",
  });
};

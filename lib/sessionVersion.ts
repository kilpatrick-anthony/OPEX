const version =
  process.env.OPEX_SESSION_VERSION || '2026-11-04-opex-session';

export const OPEX_SESSION_VERSION = process.env.CLIENT_PROFILE_ID
  ? version + '/' + process.env.CLIENT_PROFILE_ID
  : version;

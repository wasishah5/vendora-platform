import { asyncHandler } from '../utils/asyncHandler.js';
import {
  registerUser,
  loginUser,
  refreshSession,
  logoutSession,
  getCurrentUser,
} from '../services/auth.service.js';
import {
  setRefreshCookie,
  clearRefreshCookie,
  REFRESH_COOKIE_NAME,
} from '../utils/cookies.js';

const userAgentOf = (req) => req.headers['user-agent']?.slice(0, 256);

export const register = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await registerUser(req.body, {
    userAgent: userAgentOf(req),
  });
  setRefreshCookie(res, refreshToken);
  res.status(201).json({ success: true, data: { user, accessToken } });
});

export const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await loginUser(req.body, {
    userAgent: userAgentOf(req),
  });
  setRefreshCookie(res, refreshToken);
  res.json({ success: true, data: { user, accessToken } });
});

export const refresh = asyncHandler(async (req, res) => {
  const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const { user, accessToken, refreshToken } = await refreshSession(cookieToken, {
    userAgent: userAgentOf(req),
  });
  setRefreshCookie(res, refreshToken);
  res.json({ success: true, data: { user, accessToken } });
});

export const logout = asyncHandler(async (req, res) => {
  const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await logoutSession(cookieToken);
  clearRefreshCookie(res);
  res.json({ success: true, data: { loggedOut: true } });
});

export const me = asyncHandler(async (req, res) => {
  const user = await getCurrentUser(req.user.id);
  res.json({ success: true, data: { user } });
});

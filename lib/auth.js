/**
 * Authentication & Password Hashing Helpers for Vux (Node.js built-in crypto only).
 */

import crypto from 'node:crypto';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Hashes a plain-text password using scrypt and a random 16-byte salt.
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return {
    passwordSalt: salt,
    passwordHash: hash
  };
}

/**
 * Verifies a plain-text password against stored salt and scrypt hex hash using timingSafeEqual.
 */
export function verifyPassword(password, salt, expectedHash) {
  if (typeof password !== 'string' || !password || !salt || !expectedHash) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, String(salt), 64);
    const expected = Buffer.from(String(expectedHash), 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Generates a cryptographically strong random session token (24 bytes -> 48 hex chars).
 */
export function generateSessionToken() {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Strips sensitive credential fields before sending a user object to clients.
 */
export function sanitizeUser(user) {
  if (!user || typeof user !== 'object') return null;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName || '',
    className: user.className || '',
    studentCode: user.studentCode || '',
    role: user.role === 'teacher' ? 'teacher' : 'student',
    locked: Boolean(user.locked),
    createdAt: user.createdAt || null
  };
}

/**
 * Extracts bearer or X-Vux-Token from HTTP request headers.
 */
export function extractTokenFromRequest(req) {
  const headers = req?.headers || {};
  const auth = headers.authorization;
  if (typeof auth === 'string') {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  const vuxToken = headers['x-vux-token'];
  if (typeof vuxToken === 'string' && vuxToken.trim()) {
    return vuxToken.trim();
  }
  return null;
}

/**
 * Validates account registration / creation input fields.
 */
export function validateAccountInput({
  username,
  password,
  fullName,
  className = '',
  studentCode = '',
  requirePassword = true
} = {}) {
  const cleanUsername = String(username ?? '').trim();
  if (cleanUsername.length < 3) {
    return { error: 'Tên đăng nhập phải có ít nhất 3 ký tự.' };
  }
  if (/\s/.test(cleanUsername)) {
    return { error: 'Tên đăng nhập không được chứa khoảng trắng.' };
  }

  const rawPassword = password === undefined || password === null ? '' : String(password);
  if (requirePassword || rawPassword.length > 0) {
    if (rawPassword.length < 4) {
      return { error: 'Mật khẩu phải có ít nhất 4 ký tự.' };
    }
  }

  const cleanFullName = String(fullName ?? '').trim();
  if (!cleanFullName) {
    return { error: 'Vui lòng nhập họ và tên.' };
  }

  return {
    error: null,
    value: {
      username: cleanUsername,
      password: rawPassword,
      fullName: cleanFullName,
      className: String(className ?? '').trim(),
      studentCode: String(studentCode ?? '').trim()
    }
  };
}

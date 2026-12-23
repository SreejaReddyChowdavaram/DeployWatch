import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/apiResponse.js';

export const requireAuth = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication token is required.', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication token is required.', 401, 'UNAUTHORIZED');
    }

    if (!env.jwtSecret) {
      throw new AppError('Server authentication is not configured.', 500, 'CONFIG_ERROR');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtSecret);
    } catch {
      throw new AppError('Invalid or expired authentication token.', 401, 'TOKEN_INVALID');
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      throw new AppError('Authenticated user no longer exists.', 401, 'UNAUTHORIZED');
    }

    // Tokens issued before tokenVersion existed count as version 0
    if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) {
      throw new AppError('Invalid or expired authentication token.', 401, 'TOKEN_INVALID');
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole = (...allowedRoles) => (req, _res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return next(new AppError('Insufficient permissions for this resource.', 403, 'FORBIDDEN'));
  }
  return next();
};

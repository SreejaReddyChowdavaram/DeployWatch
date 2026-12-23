import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

const signToken = (user) => {
  if (!env.jwtSecret) {
    throw new AppError('JWT_SECRET is not configured on the server.', 500, 'CONFIG_ERROR');
  }
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
};

export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: 'user',
    });

    const token = signToken(user);
    return sendSuccess(res, { token, user: user.toSafeJSON() }, 201);
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const token = signToken(user);
    return sendSuccess(res, { token, user: user.toSafeJSON() });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      throw new AppError('User not found.', 404, 'NOT_FOUND');
    }
    return sendSuccess(res, { user: user.toSafeJSON() });
  } catch (error) {
    next(error);
  }
};

export const updateMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      throw new AppError('User not found.', 404, 'NOT_FOUND');
    }

    if (req.body.name !== undefined) {
      user.name = req.body.name;
    }

    if (req.body.preferences) {
      user.preferences = {
        ...user.preferences?.toObject?.(),
        ...user.preferences,
        ...req.body.preferences,
      };
    }

    await user.save();
    return sendSuccess(res, { user: user.toSafeJSON() });
  } catch (error) {
    next(error);
  }
};

/** Signs the user out everywhere: every token issued so far stops working. */
export const logout = async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user.id }, { $inc: { tokenVersion: 1 } });
    return sendSuccess(res, { loggedOut: true });
  } catch (error) {
    next(error);
  }
};

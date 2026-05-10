const User = require('../models/user.model');
const { sendTokenResponse } = require('../utils/jwt.utils');

// POST /api/auth/signup
const signup = async (req, res, next) => {
  try {
    const { first_name, last_name, username, email, password, bio } = req.body;

    const existing = await User.findOne({ $or: [{ email }, { username }] });
    if (existing) {
      const field = existing.email === email ? 'email' : 'username';
      return res.status(409).json({
        status: 'error',
        message: `A user with that ${field} already exists.`,
      });
    }

    const user = await User.create({ first_name, last_name, username, email, password, bio });
    sendTokenResponse(user, 201, res);
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/signin
const signin = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid email or password.',
      });
    }

    sendTokenResponse(user, 200, res);
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  res.status(200).json({
    status: 'success',
    data: { user: req.user },
  });
};

module.exports = { signup, signin, getMe };

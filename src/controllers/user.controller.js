const User = require('../models/user.model');
const Follow = require('../models/follow.model');
const { paginate, paginatedResponse } = require('../utils/response.utils');

// GET /api/users/:username — public profile
const getUserProfile = async (req, res, next) => {
  try {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) return res.status(404).json({ status: 'error', message: 'User not found.' });

    res.status(200).json({ status: 'success', data: { user } });
  } catch (error) {
    next(error);
  }
};

// POST /api/users/:username/follow
const followUser = async (req, res, next) => {
  try {
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) return res.status(404).json({ status: 'error', message: 'User not found.' });

    if (targetUser._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ status: 'error', message: 'You cannot follow yourself.' });
    }

    const existingFollow = await Follow.findOne({ follower: req.user._id, following: targetUser._id });
    if (existingFollow) {
      return res.status(409).json({ status: 'error', message: 'You are already following this user.' });
    }

    await Follow.create({ follower: req.user._id, following: targetUser._id });

    // Update counts
    await User.findByIdAndUpdate(req.user._id, { $inc: { following_count: 1 } });
    await User.findByIdAndUpdate(targetUser._id, { $inc: { followers_count: 1 } });

    res.status(200).json({ status: 'success', message: `You are now following @${targetUser.username}.` });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/users/:username/follow
const unfollowUser = async (req, res, next) => {
  try {
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) return res.status(404).json({ status: 'error', message: 'User not found.' });

    const follow = await Follow.findOneAndDelete({ follower: req.user._id, following: targetUser._id });
    if (!follow) {
      return res.status(404).json({ status: 'error', message: 'You are not following this user.' });
    }

    await User.findByIdAndUpdate(req.user._id, { $inc: { following_count: -1 } });
    await User.findByIdAndUpdate(targetUser._id, { $inc: { followers_count: -1 } });

    res.status(200).json({ status: 'success', message: `You have unfollowed @${targetUser.username}.` });
  } catch (error) {
    next(error);
  }
};

// GET /api/users/:username/followers — users following :username
const getFollowers = async (req, res, next) => {
  try {
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) return res.status(404).json({ status: 'error', message: 'User not found.' });

    const { page, limit } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const [follows, total] = await Promise.all([
      Follow.find({ following: targetUser._id })
        .populate('follower', 'first_name last_name username avatar_url bio')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Follow.countDocuments({ following: targetUser._id }),
    ]);

    const followers = follows.map((f) => f.follower);
    paginatedResponse(res, 200, followers, total, pageNum, limitNum);
  } catch (error) {
    next(error);
  }
};

// GET /api/users/:username/following — users that :username follows
const getFollowing = async (req, res, next) => {
  try {
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) return res.status(404).json({ status: 'error', message: 'User not found.' });

    const { page, limit } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const [follows, total] = await Promise.all([
      Follow.find({ follower: targetUser._id })
        .populate('following', 'first_name last_name username avatar_url bio')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Follow.countDocuments({ follower: targetUser._id }),
    ]);

    const following = follows.map((f) => f.following);
    paginatedResponse(res, 200, following, total, pageNum, limitNum);
  } catch (error) {
    next(error);
  }
};

// GET /api/users/:username/posts — public published posts of a user
const getUserPosts = async (req, res, next) => {
  try {
    const Post = require('../models/post.model');
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) return res.status(404).json({ status: 'error', message: 'User not found.' });

    const { page, limit } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const filter = { author: targetUser._id, state: 'published' };

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'first_name last_name username avatar_url')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Post.countDocuments(filter),
    ]);

    paginatedResponse(res, 200, posts, total, pageNum, limitNum);
  } catch (error) {
    next(error);
  }
};

// PATCH /api/users/me — update own profile
const updateProfile = async (req, res, next) => {
  try {
    const allowed = ['first_name', 'last_name', 'bio', 'avatar_url'];
    const updates = {};
    allowed.forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true });
    res.status(200).json({ status: 'success', data: { user } });
  } catch (error) {
    next(error);
  }
};

module.exports = { getUserProfile, followUser, unfollowUser, getFollowers, getFollowing, getUserPosts, updateProfile };

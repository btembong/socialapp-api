const Post = require('../models/post.model');
const Like = require('../models/like.model');
const User = require('../models/user.model');
const Follow = require('../models/follow.model');
const { paginate, paginatedResponse } = require('../utils/response.utils');

// ─── Public: GET /api/posts ───────────────────────────────────────────────────
// Accessible by all. Returns published posts only.
// Query: page, limit, search, author, tags, orderBy
const getAllPublishedPosts = async (req, res, next) => {
  try {
    const { page, limit, search, author, tags, orderBy } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const filter = { state: 'published' };

    // Search by title or tags (text index)
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } },
      ];
    }

    // Filter by author username
    if (author) {
      const authorUser = await User.findOne({ username: new RegExp(`^${author}$`, 'i') });
      if (authorUser) {
        filter.author = authorUser._id;
      } else {
        return paginatedResponse(res, 200, [], 0, pageNum, limitNum);
      }
    }

    // Filter by tags (comma-separated)
    if (tags) {
      const tagList = tags.split(',').map((t) => t.trim().toLowerCase());
      filter.tags = { $in: tagList };
    }

    // Ordering
    const sortOptions = {
      like_count: { like_count: -1 },
      comment_count: { comment_count: -1 },
      timestamp: { createdAt: -1 },
      oldest: { createdAt: 1 },
    };
    const sort = sortOptions[orderBy] || { createdAt: -1 };

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'first_name last_name username avatar_url')
        .sort(sort)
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

// ─── Public: GET /api/posts/:id ───────────────────────────────────────────────
const getPublishedPost = async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, state: 'published' })
      .populate('author', 'first_name last_name username bio avatar_url followers_count following_count')
      .lean();

    if (!post) {
      return res.status(404).json({ status: 'error', message: 'Post not found.' });
    }

    res.status(200).json({ status: 'success', data: { post } });
  } catch (error) {
    next(error);
  }
};

// ─── Private: POST /api/posts ─────────────────────────────────────────────────
const createPost = async (req, res, next) => {
  try {
    const { title, content, tags } = req.body;

    const post = await Post.create({
      title,
      content,
      tags: tags || [],
      author: req.user._id,
      state: 'draft',
    });

    const populated = await post.populate('author', 'first_name last_name username');
    res.status(201).json({ status: 'success', data: { post: populated } });
  } catch (error) {
    next(error);
  }
};

// ─── Private: PATCH /api/posts/:id ───────────────────────────────────────────
const updatePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ status: 'error', message: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ status: 'error', message: 'You are not authorized to edit this post.' });
    }

    const allowedFields = ['title', 'content', 'tags', 'state'];
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        post[field] = req.body[field];
      }
    });

    await post.save();
    const populated = await post.populate('author', 'first_name last_name username');
    res.status(200).json({ status: 'success', data: { post: populated } });
  } catch (error) {
    next(error);
  }
};

// ─── Private: DELETE /api/posts/:id ──────────────────────────────────────────
const deletePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ status: 'error', message: 'Post not found.' });
    }

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ status: 'error', message: 'You are not authorized to delete this post.' });
    }

    await Promise.all([
      Post.findByIdAndDelete(req.params.id),
      Like.deleteMany({ post: req.params.id }),
    ]);

    res.status(200).json({ status: 'success', message: 'Post deleted successfully.' });
  } catch (error) {
    next(error);
  }
};

// ─── Private: GET /api/posts/my-posts ────────────────────────────────────────
// Owner's own posts — filterable by state, paginated
const getMyPosts = async (req, res, next) => {
  try {
    const { page, limit, state, orderBy } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const filter = { author: req.user._id };
    if (state && ['draft', 'published'].includes(state)) {
      filter.state = state;
    }

    const sortOptions = {
      like_count: { like_count: -1 },
      comment_count: { comment_count: -1 },
      timestamp: { createdAt: -1 },
    };
    const sort = sortOptions[orderBy] || { createdAt: -1 };

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .populate('author', 'first_name last_name username avatar_url')
        .sort(sort)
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

// ─── Private: GET /api/posts/feed ────────────────────────────────────────────
// Feed: published posts from self + followed users
const getFeed = async (req, res, next) => {
  try {
    const { page, limit } = req.query;
    const { skip, limit: limitNum, page: pageNum } = paginate(page, limit, 20);

    const follows = await Follow.find({ follower: req.user._id }).select('following');
    const followingIds = follows.map((f) => f.following);
    const authorIds = [req.user._id, ...followingIds];

    const filter = { author: { $in: authorIds }, state: 'published' };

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

// ─── Private: POST /api/posts/:id/like ───────────────────────────────────────
const likePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ status: 'error', message: 'Post not found.' });

    const existingLike = await Like.findOne({ user: req.user._id, post: post._id });
    if (existingLike) {
      return res.status(409).json({ status: 'error', message: 'You have already liked this post.' });
    }

    await Like.create({ user: req.user._id, post: post._id });
    post.like_count += 1;
    await post.save();

    res.status(200).json({ status: 'success', message: 'Post liked.', data: { like_count: post.like_count } });
  } catch (error) {
    next(error);
  }
};

// ─── Private: DELETE /api/posts/:id/like ─────────────────────────────────────
const unlikePost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ status: 'error', message: 'Post not found.' });

    const like = await Like.findOneAndDelete({ user: req.user._id, post: post._id });
    if (!like) {
      return res.status(404).json({ status: 'error', message: 'You have not liked this post.' });
    }

    post.like_count = Math.max(0, post.like_count - 1);
    await post.save();

    res.status(200).json({ status: 'success', message: 'Post unliked.', data: { like_count: post.like_count } });
  } catch (error) {
    next(error);
  }
};

// ─── Private: PATCH /api/posts/:id/publish ───────────────────────────────────
const publishPost = async (req, res, next) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ status: 'error', message: 'Post not found.' });

    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ status: 'error', message: 'You are not authorized to publish this post.' });
    }

    post.state = 'published';
    await post.save();

    res.status(200).json({ status: 'success', message: 'Post published.', data: { post } });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllPublishedPosts,
  getPublishedPost,
  createPost,
  updatePost,
  deletePost,
  getMyPosts,
  getFeed,
  likePost,
  unlikePost,
  publishPost,
};

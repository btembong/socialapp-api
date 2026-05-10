const express = require('express');
const { body } = require('express-validator');
const {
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
} = require('../controllers/post.controller');
const { protect, optionalAuth } = require('../middleware/auth.middleware');
const validate = require('../middleware/validate.middleware');

const router = express.Router();

// ── Public / Optional Auth ──────────────────────────────────────────────────
router.get('/', optionalAuth, getAllPublishedPosts);
router.get('/feed', protect, getFeed);
router.get('/my-posts', protect, getMyPosts);
router.get('/:id', optionalAuth, getPublishedPost);

// ── Private ─────────────────────────────────────────────────────────────────
router.post(
  '/',
  protect,
  [
    body('title').trim().notEmpty().withMessage('Title is required'),
    body('content').trim().notEmpty().withMessage('Content is required'),
    body('tags').optional().isArray().withMessage('Tags must be an array'),
  ],
  validate,
  createPost
);

router.patch(
  '/:id',
  protect,
  [
    body('title').optional().trim().notEmpty().withMessage('Title cannot be empty'),
    body('content').optional().trim().notEmpty().withMessage('Content cannot be empty'),
    body('tags').optional().isArray().withMessage('Tags must be an array'),
    body('state')
      .optional()
      .isIn(['draft', 'published'])
      .withMessage('State must be draft or published'),
  ],
  validate,
  updatePost
);

router.patch('/:id/publish', protect, publishPost);
router.delete('/:id', protect, deletePost);

// ── Likes ────────────────────────────────────────────────────────────────────
router.post('/:id/like', protect, likePost);
router.delete('/:id/like', protect, unlikePost);

module.exports = router;

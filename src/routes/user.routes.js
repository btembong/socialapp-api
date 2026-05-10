const express = require('express');
const {
  getUserProfile,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  getUserPosts,
  updateProfile,
} = require('../controllers/user.controller');
const { protect } = require('../middleware/auth.middleware');

const router = express.Router();

// Own profile update
router.patch('/me', protect, updateProfile);

// Public profile
router.get('/:username', getUserProfile);
router.get('/:username/posts', getUserPosts);
router.get('/:username/followers', getFollowers);
router.get('/:username/following', getFollowing);

// Follow actions (private)
router.post('/:username/follow', protect, followUser);
router.delete('/:username/follow', protect, unfollowUser);

module.exports = router;

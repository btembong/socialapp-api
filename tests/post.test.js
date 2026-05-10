const request = require('supertest');
const app = require('../src/app');
const { connect, closeDatabase, clearDatabase } = require('./setup');

beforeAll(async () => await connect());
afterEach(async () => await clearDatabase());
afterAll(async () => await closeDatabase());

// ── Helpers ───────────────────────────────────────────────────────────────────
const registerAndLogin = async (overrides = {}) => {
  const user = {
    first_name: 'Jane',
    last_name: 'Smith',
    username: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    email: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`,
    password: 'password123',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/signup').send(user);
  return { token: res.body.token, user: res.body.data.user };
};

const createPost = async (token, overrides = {}) => {
  const res = await request(app)
    .post('/api/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Test Post', content: 'Test content', tags: ['tech'], ...overrides });
  return res.body.data?.post;
};

const publishPost = async (token, postId) => {
  return request(app)
    .patch(`/api/posts/${postId}/publish`)
    .set('Authorization', `Bearer ${token}`);
};

// ─────────────────────────────────────────────────────────────────────────────

describe('Post Endpoints', () => {

  // ── Create Post ─────────────────────────────────────────────────────────────
  describe('POST /api/posts', () => {
    it('should create a post in draft state', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Hello World', content: 'My first post', tags: ['intro'] });

      expect(res.statusCode).toBe(201);
      expect(res.body.data.post.state).toBe('draft');
      expect(res.body.data.post.title).toBe('Hello World');
      expect(res.body.data.post.like_count).toBe(0);
      expect(res.body.data.post.comment_count).toBe(0);
      expect(res.body.data.post.author).toBeDefined();
    });

    it('should require authentication', async () => {
      const res = await request(app)
        .post('/api/posts')
        .send({ title: 'Hello', content: 'World' });
      expect(res.statusCode).toBe(401);
    });

    it('should return 400 if title is missing', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({ content: 'Content without title' });
      expect(res.statusCode).toBe(400);
    });

    it('should return 400 if content is missing', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Title without content' });
      expect(res.statusCode).toBe(400);
    });

    it('should create a post with no tags (defaults to empty array)', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'No Tags', content: 'Content here' });
      expect(res.statusCode).toBe(201);
      expect(res.body.data.post.tags).toEqual([]);
    });
  });

  // ── Publish Post ────────────────────────────────────────────────────────────
  describe('PATCH /api/posts/:id/publish', () => {
    it('should allow the owner to publish a draft post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await publishPost(token, post._id);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.post.state).toBe('published');
    });

    it('should not allow another user to publish the post', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: otherToken } = await registerAndLogin();
      const post = await createPost(ownerToken);

      const res = await publishPost(otherToken, post._id);
      expect(res.statusCode).toBe(403);
    });

    it('should return 404 for non-existent post', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .patch('/api/posts/64f0000000000000000000aa/publish')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });
  });

  // ── Get All Published Posts (public) ───────────────────────────────────────
  describe('GET /api/posts', () => {
    it('should return only published posts without auth', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);
      await createPost(token, { title: 'Draft post', content: 'still draft' }); // stays draft

      const res = await request(app).get('/api/posts');
      expect(res.statusCode).toBe(200);
      expect(res.body.data.every((p) => p.state === 'published')).toBe(true);
      expect(res.body.data.length).toBe(1);
    });

    it('should return published posts with auth', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app)
        .get('/api/posts')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
    });

    it('should include pagination metadata', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app).get('/api/posts?page=1&limit=10');
      expect(res.statusCode).toBe(200);
      expect(res.body.pagination).toBeDefined();
      expect(res.body.pagination.page).toBe(1);
      expect(res.body.pagination.limit).toBe(10);
      expect(res.body.pagination.total).toBeDefined();
    });

    it('should default to 20 posts per page', async () => {
      const res = await request(app).get('/api/posts');
      expect(res.body.pagination.limit).toBe(20);
    });

    it('should search by title', async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'JavaScript Tips', content: 'JS content' });
      const p2 = await createPost(token, { title: 'Python Guide', content: 'PY content' });
      await publishPost(token, p1._id);
      await publishPost(token, p2._id);

      const res = await request(app).get('/api/posts?search=javascript');
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].title).toBe('JavaScript Tips');
    });

    it('should search by tags', async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'Post A', content: 'A', tags: ['nodejs'] });
      const p2 = await createPost(token, { title: 'Post B', content: 'B', tags: ['python'] });
      await publishPost(token, p1._id);
      await publishPost(token, p2._id);

      const res = await request(app).get('/api/posts?tags=nodejs');
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].tags).toContain('nodejs');
    });

    it('should filter by author username', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { token: t2 } = await registerAndLogin();

      const p1 = await createPost(t1, { title: 'User1 Post', content: 'c' });
      const p2 = await createPost(t2, { title: 'User2 Post', content: 'c' });
      await publishPost(t1, p1._id);
      await publishPost(t2, p2._id);

      const res = await request(app).get(`/api/posts?author=${u1.username}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].title).toBe('User1 Post');
    });

    it('should return empty array for unknown author', async () => {
      const res = await request(app).get('/api/posts?author=ghostuser999');
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should order by like_count descending', async () => {
      const { token } = await registerAndLogin();
      const { token: t2 } = await registerAndLogin();

      const p1 = await createPost(token, { title: 'Low Likes', content: 'c' });
      const p2 = await createPost(token, { title: 'High Likes', content: 'c' });
      await publishPost(token, p1._id);
      await publishPost(token, p2._id);

      // Like p2 with t2
      await request(app)
        .post(`/api/posts/${p2._id}/like`)
        .set('Authorization', `Bearer ${t2}`);

      const res = await request(app).get('/api/posts?orderBy=like_count');
      expect(res.statusCode).toBe(200);
      expect(res.body.data[0].title).toBe('High Likes');
    });

    it('should order by timestamp (newest first by default)', async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'First', content: 'c' });
      const p2 = await createPost(token, { title: 'Second', content: 'c' });
      await publishPost(token, p1._id);
      await publishPost(token, p2._id);

      const res = await request(app).get('/api/posts?orderBy=timestamp');
      expect(res.statusCode).toBe(200);
      expect(res.body.data[0].title).toBe('Second');
    });

    it('should include author info in each post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app).get('/api/posts');
      expect(res.body.data[0].author).toBeDefined();
      expect(res.body.data[0].author.username).toBeDefined();
    });
  });

  // ── Get Single Published Post ───────────────────────────────────────────────
  describe('GET /api/posts/:id', () => {
    it('should return a published post with author info', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app).get(`/api/posts/${post._id}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.post.title).toBe('Test Post');
      expect(res.body.data.post.author.username).toBeDefined();
      expect(res.body.data.post.author.bio).toBeDefined();
    });

    it('should return 404 for a draft post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app).get(`/api/posts/${post._id}`);
      expect(res.statusCode).toBe(404);
    });

    it('should return 404 for non-existent post', async () => {
      const res = await request(app).get('/api/posts/64f0000000000000000000aa');
      expect(res.statusCode).toBe(404);
    });

    it('should return 400 for invalid post ID', async () => {
      const res = await request(app).get('/api/posts/not-a-valid-id');
      expect(res.statusCode).toBe(400);
    });
  });

  // ── Update Post ─────────────────────────────────────────────────────────────
  describe('PATCH /api/posts/:id', () => {
    it('should allow the owner to update a draft post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Updated Title' });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.post.title).toBe('Updated Title');
    });

    it('should allow the owner to update a published post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ content: 'Updated content for published post' });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.post.content).toBe('Updated content for published post');
    });

    it('should not allow non-owner to update a post', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: otherToken } = await registerAndLogin();
      const post = await createPost(ownerToken);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ title: 'Hijacked Title' });
      expect(res.statusCode).toBe(403);
    });

    it('should allow owner to change state via update', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ state: 'published' });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.post.state).toBe('published');
    });

    it('should reject invalid state values', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ state: 'archived' });
      expect(res.statusCode).toBe(400);
    });

    it('should require authentication', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app)
        .patch(`/api/posts/${post._id}`)
        .send({ title: 'No auth' });
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Delete Post ─────────────────────────────────────────────────────────────
  describe('DELETE /api/posts/:id', () => {
    it('should allow the owner to delete a draft post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
    });

    it('should allow the owner to delete a published post', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
    });

    it('should not allow non-owner to delete the post', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: otherToken } = await registerAndLogin();
      const post = await createPost(ownerToken);

      const res = await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(res.statusCode).toBe(403);
    });

    it('should return 404 after deletion', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Authorization', `Bearer ${token}`);

      const res = await request(app).get(`/api/posts/${post._id}`);
      expect(res.statusCode).toBe(404);
    });

    it('should require authentication', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);

      const res = await request(app).delete(`/api/posts/${post._id}`);
      expect(res.statusCode).toBe(401);
    });
  });

  // ── My Posts (owner) ────────────────────────────────────────────────────────
  describe('GET /api/posts/my-posts', () => {
    it("should return the authenticated user's own posts (all states)", async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'Draft Post', content: 'c' });
      const p2 = await createPost(token, { title: 'Published Post', content: 'c' });
      await publishPost(token, p2._id);

      const res = await request(app)
        .get('/api/posts/my-posts')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(2);
    });

    it('should filter my posts by state=draft', async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'Draft', content: 'c' });
      const p2 = await createPost(token, { title: 'Published', content: 'c' });
      await publishPost(token, p2._id);

      const res = await request(app)
        .get('/api/posts/my-posts?state=draft')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.every((p) => p.state === 'draft')).toBe(true);
    });

    it('should filter my posts by state=published', async () => {
      const { token } = await registerAndLogin();
      const p1 = await createPost(token, { title: 'Draft', content: 'c' });
      const p2 = await createPost(token, { title: 'Published', content: 'c' });
      await publishPost(token, p2._id);

      const res = await request(app)
        .get('/api/posts/my-posts?state=published')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.every((p) => p.state === 'published')).toBe(true);
    });

    it('should not return posts from other users', async () => {
      const { token: t1 } = await registerAndLogin();
      const { token: t2 } = await registerAndLogin();
      await createPost(t2, { title: 'Other user post', content: 'c' });

      const res = await request(app)
        .get('/api/posts/my-posts')
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should be paginated', async () => {
      const { token } = await registerAndLogin();
      await createPost(token, { title: 'Post 1', content: 'c' });
      await createPost(token, { title: 'Post 2', content: 'c' });

      const res = await request(app)
        .get('/api/posts/my-posts?page=1&limit=1')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination.total).toBe(2);
    });

    it('should require authentication', async () => {
      const res = await request(app).get('/api/posts/my-posts');
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Feed ───────────────────────────────────────────────────────────────────
  describe('GET /api/posts/feed', () => {
    it("should return posts from followed users and self", async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { token: t2, user: u2 } = await registerAndLogin();
      const { token: t3 } = await registerAndLogin();

      // u1 follows u2
      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      // u2 publishes a post
      const p2 = await createPost(t2, { title: 'U2 Post', content: 'c' });
      await publishPost(t2, p2._id);

      // u3 (not followed) publishes a post
      const p3 = await createPost(t3, { title: 'U3 Post', content: 'c' });
      await publishPost(t3, p3._id);

      // u1 publishes own post
      const p1 = await createPost(t1, { title: 'My Post', content: 'c' });
      await publishPost(t1, p1._id);

      const res = await request(app)
        .get('/api/posts/feed')
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(200);
      const titles = res.body.data.map((p) => p.title);
      expect(titles).toContain('U2 Post');
      expect(titles).toContain('My Post');
      expect(titles).not.toContain('U3 Post');
    });

    it('should not include draft posts in feed', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { token: t2, user: u2 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      await createPost(t2, { title: 'Draft by U2', content: 'c' }); // stays draft

      const res = await request(app)
        .get('/api/posts/feed')
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should require authentication', async () => {
      const res = await request(app).get('/api/posts/feed');
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Like & Unlike ──────────────────────────────────────────────────────────
  describe('POST /api/posts/:id/like and DELETE /api/posts/:id/like', () => {
    it('should allow a user to like a post', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: likerToken } = await registerAndLogin();
      const post = await createPost(ownerToken);
      await publishPost(ownerToken, post._id);

      const res = await request(app)
        .post(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${likerToken}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.like_count).toBe(1);
    });

    it('should not allow a user to like the same post twice', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: likerToken } = await registerAndLogin();
      const post = await createPost(ownerToken);
      await publishPost(ownerToken, post._id);

      await request(app)
        .post(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${likerToken}`);

      const res = await request(app)
        .post(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${likerToken}`);
      expect(res.statusCode).toBe(409);
    });

    it('should allow a user to unlike a post', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: likerToken } = await registerAndLogin();
      const post = await createPost(ownerToken);
      await publishPost(ownerToken, post._id);

      await request(app)
        .post(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${likerToken}`);

      const res = await request(app)
        .delete(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${likerToken}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.like_count).toBe(0);
    });

    it('should return 404 when unliking a post that was not liked', async () => {
      const { token: ownerToken } = await registerAndLogin();
      const { token: otherToken } = await registerAndLogin();
      const post = await createPost(ownerToken);
      await publishPost(ownerToken, post._id);

      const res = await request(app)
        .delete(`/api/posts/${post._id}/like`)
        .set('Authorization', `Bearer ${otherToken}`);
      expect(res.statusCode).toBe(404);
    });

    it('should return 404 when liking a non-existent post', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/posts/64f0000000000000000000aa/like')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });

    it('should require auth to like', async () => {
      const { token } = await registerAndLogin();
      const post = await createPost(token);
      await publishPost(token, post._id);

      const res = await request(app).post(`/api/posts/${post._id}/like`);
      expect(res.statusCode).toBe(401);
    });
  });
});

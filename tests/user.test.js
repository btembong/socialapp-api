const request = require('supertest');
const app = require('../src/app');
const { connect, closeDatabase, clearDatabase } = require('./setup');

beforeAll(async () => await connect());
afterEach(async () => await clearDatabase());
afterAll(async () => await closeDatabase());

// ── Helpers ───────────────────────────────────────────────────────────────────
const registerAndLogin = async (overrides = {}) => {
  const user = {
    first_name: 'Test',
    last_name: 'User',
    username: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    email: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@test.com`,
    password: 'password123',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/signup').send(user);
  return { token: res.body.token, user: res.body.data.user };
};

const createAndPublishPost = async (token, overrides = {}) => {
  const post = await request(app)
    .post('/api/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Test Post', content: 'Content', tags: ['dev'], ...overrides });
  const postId = post.body.data.post._id;
  await request(app)
    .patch(`/api/posts/${postId}/publish`)
    .set('Authorization', `Bearer ${token}`);
  return post.body.data.post;
};

// ─────────────────────────────────────────────────────────────────────────────

describe('User Endpoints', () => {

  // ── Profile ─────────────────────────────────────────────────────────────────
  describe('GET /api/users/:username', () => {
    it('should return a public user profile', async () => {
      const { user } = await registerAndLogin();
      const res = await request(app).get(`/api/users/${user.username}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.user.username).toBe(user.username);
      expect(res.body.data.user.password).toBeUndefined();
    });

    it('should return 404 for a non-existent username', async () => {
      const res = await request(app).get('/api/users/ghostuser12345');
      expect(res.statusCode).toBe(404);
    });

    it('should be case-insensitive for username lookup', async () => {
      const { user } = await registerAndLogin();
      const upper = user.username.toUpperCase();
      const res = await request(app).get(`/api/users/${upper}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.user.username).toBe(user.username);
    });
  });

  // ── Update Profile ──────────────────────────────────────────────────────────
  describe('PATCH /api/users/me', () => {
    it('should allow a user to update their own profile', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ bio: 'Hello I am updated!' });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.user.bio).toBe('Hello I am updated!');
    });

    it('should not allow updating username or password via this endpoint', async () => {
      const { token, user } = await registerAndLogin();
      await request(app)
        .patch('/api/users/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ username: 'hacker123', password: 'newpass' });

      // username should be unchanged
      const profile = await request(app).get(`/api/users/${user.username}`);
      expect(profile.statusCode).toBe(200);
    });

    it('should require authentication', async () => {
      const res = await request(app)
        .patch('/api/users/me')
        .send({ bio: 'No auth update' });
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Follow ──────────────────────────────────────────────────────────────────
  describe('POST /api/users/:username/follow', () => {
    it('should allow a user to follow another user', async () => {
      const { token: t1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      const res = await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.message).toMatch(/following/i);
    });

    it('should increment follower/following counts', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const u1Profile = await request(app).get(`/api/users/${u1.username}`);
      const u2Profile = await request(app).get(`/api/users/${u2.username}`);

      expect(u1Profile.body.data.user.following_count).toBe(1);
      expect(u2Profile.body.data.user.followers_count).toBe(1);
    });

    it('should not allow a user to follow themselves', async () => {
      const { token, user } = await registerAndLogin();
      const res = await request(app)
        .post(`/api/users/${user.username}/follow`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/yourself/i);
    });

    it('should not allow following the same user twice', async () => {
      const { token: t1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const res = await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(409);
    });

    it('should return 404 for non-existent user', async () => {
      const { token } = await registerAndLogin();
      const res = await request(app)
        .post('/api/users/nobody999/follow')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(404);
    });

    it('should require authentication', async () => {
      const { user } = await registerAndLogin();
      const res = await request(app).post(`/api/users/${user.username}/follow`);
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Unfollow ────────────────────────────────────────────────────────────────
  describe('DELETE /api/users/:username/follow', () => {
    it('should allow a user to unfollow someone they follow', async () => {
      const { token: t1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const res = await request(app)
        .delete(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.message).toMatch(/unfollowed/i);
    });

    it('should decrement follower/following counts after unfollow', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      await request(app)
        .delete(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const u1Profile = await request(app).get(`/api/users/${u1.username}`);
      const u2Profile = await request(app).get(`/api/users/${u2.username}`);

      expect(u1Profile.body.data.user.following_count).toBe(0);
      expect(u2Profile.body.data.user.followers_count).toBe(0);
    });

    it('should return 404 when unfollowing a user not followed', async () => {
      const { token: t1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();

      const res = await request(app)
        .delete(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      expect(res.statusCode).toBe(404);
    });

    it('should require authentication', async () => {
      const { user } = await registerAndLogin();
      const res = await request(app).delete(`/api/users/${user.username}/follow`);
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Followers List ──────────────────────────────────────────────────────────
  describe('GET /api/users/:username/followers', () => {
    it('should return the list of followers for a user', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { token: t2, user: u2 } = await registerAndLogin();

      // u1 and t2 both follow u2... wait, let's have t1 follow u2
      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const res = await request(app).get(`/api/users/${u2.username}/followers`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].username).toBe(u1.username);
    });

    it('should return empty list if user has no followers', async () => {
      const { user } = await registerAndLogin();
      const res = await request(app).get(`/api/users/${user.username}/followers`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should be paginated', async () => {
      const { token: t1 } = await registerAndLogin();
      const { token: t2 } = await registerAndLogin();
      const { user: u3 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u3.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      await request(app)
        .post(`/api/users/${u3.username}/follow`)
        .set('Authorization', `Bearer ${t2}`);

      const res = await request(app).get(
        `/api/users/${u3.username}/followers?page=1&limit=1`
      );
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination.total).toBe(2);
    });
  });

  // ── Following List ──────────────────────────────────────────────────────────
  describe('GET /api/users/:username/following', () => {
    it('should return the list of users a user is following', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();
      const { user: u3 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      await request(app)
        .post(`/api/users/${u3.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const res = await request(app).get(`/api/users/${u1.username}/following`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(2);
      const usernames = res.body.data.map((u) => u.username);
      expect(usernames).toContain(u2.username);
      expect(usernames).toContain(u3.username);
    });

    it('should return empty list if user follows nobody', async () => {
      const { user } = await registerAndLogin();
      const res = await request(app).get(`/api/users/${user.username}/following`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should be paginated', async () => {
      const { token: t1, user: u1 } = await registerAndLogin();
      const { user: u2 } = await registerAndLogin();
      const { user: u3 } = await registerAndLogin();

      await request(app)
        .post(`/api/users/${u2.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);
      await request(app)
        .post(`/api/users/${u3.username}/follow`)
        .set('Authorization', `Bearer ${t1}`);

      const res = await request(app).get(
        `/api/users/${u1.username}/following?page=1&limit=1`
      );
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination.total).toBe(2);
    });
  });

  // ── User's Public Posts ─────────────────────────────────────────────────────
  describe('GET /api/users/:username/posts', () => {
    it("should return only published posts of a user", async () => {
      const { token, user } = await registerAndLogin();
      await createAndPublishPost(token, { title: 'Published Post 1' });
      await createAndPublishPost(token, { title: 'Published Post 2' });
      // draft post (not published)
      await request(app)
        .post('/api/posts')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Draft', content: 'still draft' });

      const res = await request(app).get(`/api/users/${user.username}/posts`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data.every((p) => p.state === 'published')).toBe(true);
    });

    it('should not return posts from other users', async () => {
      const { user: u1 } = await registerAndLogin();
      const { token: t2 } = await registerAndLogin();
      await createAndPublishPost(t2, { title: 'Other user post' });

      const res = await request(app).get(`/api/users/${u1.username}/posts`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('should be paginated', async () => {
      const { token, user } = await registerAndLogin();
      await createAndPublishPost(token, { title: 'Post A' });
      await createAndPublishPost(token, { title: 'Post B' });

      const res = await request(app).get(
        `/api/users/${user.username}/posts?page=1&limit=1`
      );
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination.total).toBe(2);
    });

    it('should return 404 for a non-existent user', async () => {
      const res = await request(app).get('/api/users/nobody12345/posts');
      expect(res.statusCode).toBe(404);
    });
  });
});

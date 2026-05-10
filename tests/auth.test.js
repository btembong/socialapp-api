const request = require('supertest');
const app = require('../src/app');
const { connect, closeDatabase, clearDatabase } = require('./setup');

beforeAll(async () => await connect());
afterEach(async () => await clearDatabase());
afterAll(async () => await closeDatabase());

describe('Auth Endpoints', () => {
  const testUser = {
    first_name: 'John',
    last_name: 'Doe',
    username: 'johndoe',
    email: 'john@example.com',
    password: 'password123',
  };

  // ── Signup ─────────────────────────────────────────────────────────────────
  describe('POST /api/auth/signup', () => {
    it('should register a new user and return a token', async () => {
      const res = await request(app).post('/api/auth/signup').send(testUser);
      expect(res.statusCode).toBe(201);
      expect(res.body.status).toBe('success');
      expect(res.body.token).toBeDefined();
      expect(res.body.data.user.email).toBe(testUser.email);
      expect(res.body.data.user.password).toBeUndefined();
    });

    it('should return 400 for missing required fields', async () => {
      const res = await request(app).post('/api/auth/signup').send({ email: 'x@x.com' });
      expect(res.statusCode).toBe(400);
      expect(res.body.status).toBe('error');
    });

    it('should return 400 for invalid email', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ ...testUser, email: 'not-an-email' });
      expect(res.statusCode).toBe(400);
    });

    it('should return 400 for short password', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ ...testUser, password: '123' });
      expect(res.statusCode).toBe(400);
    });

    it('should return 409 for duplicate email', async () => {
      await request(app).post('/api/auth/signup').send(testUser);
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ ...testUser, username: 'other' });
      expect(res.statusCode).toBe(409);
    });

    it('should return 409 for duplicate username', async () => {
      await request(app).post('/api/auth/signup').send(testUser);
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ ...testUser, email: 'other@example.com' });
      expect(res.statusCode).toBe(409);
    });

    it('should reject invalid username characters', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .send({ ...testUser, username: 'bad name!' });
      expect(res.statusCode).toBe(400);
    });
  });

  // ── Signin ─────────────────────────────────────────────────────────────────
  describe('POST /api/auth/signin', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/signup').send(testUser);
    });

    it('should sign in with valid credentials and return a token', async () => {
      const res = await request(app)
        .post('/api/auth/signin')
        .send({ email: testUser.email, password: testUser.password });
      expect(res.statusCode).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.data.user.email).toBe(testUser.email);
    });

    it('should return 401 for wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/signin')
        .send({ email: testUser.email, password: 'wrongpass' });
      expect(res.statusCode).toBe(401);
    });

    it('should return 401 for unknown email', async () => {
      const res = await request(app)
        .post('/api/auth/signin')
        .send({ email: 'nobody@example.com', password: 'password123' });
      expect(res.statusCode).toBe(401);
    });
  });

  // ── Get Me ─────────────────────────────────────────────────────────────────
  describe('GET /api/auth/me', () => {
    it('should return the authenticated user', async () => {
      const signup = await request(app).post('/api/auth/signup').send(testUser);
      const token = signup.body.token;

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.user.email).toBe(testUser.email);
    });

    it('should return 401 without token', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.statusCode).toBe(401);
    });

    it('should return 401 with invalid token', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalidtoken');
      expect(res.statusCode).toBe(401);
    });
  });
});

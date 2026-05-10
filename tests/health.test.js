const request = require('supertest');
const app = require('../src/app');
const { connect, closeDatabase } = require('./setup');

beforeAll(async () => await connect());
afterAll(async () => await closeDatabase());

describe('Health Check', () => {
  it('GET /api/health should return 200', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('success');
  });

  it('should return 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nonexistent-route-xyz');
    expect(res.statusCode).toBe(404);
    expect(res.body.status).toBe('error');
  });
});

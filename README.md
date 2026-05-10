# Social App API 🚀

A full-featured social media REST API built with **Node.js**, **Express.js**, and **MongoDB** — with a built-in documentation site and interactive demo app.

---

## Live Pages

| Route  | Description                                      |
|--------|--------------------------------------------------|
| `/`    | API documentation hub (endpoints, schemas, etc.) |
| `/app` | Interactive demo — sign up, post, follow, like   |

---

## Tech Stack

| Layer       | Technology                                           |
|-------------|------------------------------------------------------|
| Runtime     | Node.js                                              |
| Framework   | Express.js                                           |
| Database    | MongoDB + Mongoose                                   |
| Auth        | JSON Web Tokens (JWT, 1 hr expiry)                   |
| Validation  | express-validator                                    |
| UI          | Vanilla HTML/CSS/JS (zero dependencies)              |
| Testing     | Jest + Supertest + mongodb-memory-server             |

---

## Quick Start

### 1. Clone & Install

```bash
git clone <your-repo-url>
cd social-app-api
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and fill in:
#   MONGODB_URI  — your MongoDB connection string
#   JWT_SECRET   — any long random string
```

### 3. Run

```bash
npm run dev      # nodemon (hot-reload)
npm start        # production
```

Visit **http://localhost:5000** to see the docs, or **http://localhost:5000/app** for the demo.

### 4. Tests

```bash
# Requires MongoDB running locally, or set MONGODB_TEST_URI
MONGODB_TEST_URI=mongodb://localhost:27017/social-app-test npm test

# With coverage
npm run test:coverage
```

---

## Project Structure

```
social-app-api/
├── src/
│   ├── app.js                   # Express entry — routes + static serving
│   ├── config/
│   │   └── database.js          # Mongoose connection helper
│   ├── controllers/
│   │   ├── auth.controller.js   # signup · signin · getMe
│   │   ├── post.controller.js   # CRUD · publish · feed · likes
│   │   └── user.controller.js   # profile · follow · unfollow · followers
│   ├── middleware/
│   │   ├── auth.middleware.js   # protect (required) + optionalAuth
│   │   └── validate.middleware.js
│   ├── models/
│   │   ├── user.model.js        # bcrypt hashing, virtuals
│   │   ├── post.model.js        # indexes for search/sort/filter
│   │   ├── follow.model.js      # unique compound index
│   │   └── like.model.js        # unique compound index
│   ├── routes/
│   │   ├── auth.routes.js
│   │   ├── post.routes.js
│   │   └── user.routes.js
│   ├── utils/
│   │   ├── jwt.utils.js         # token generation (1 hr)
│   │   └── response.utils.js    # pagination helper
│   └── public/
│       ├── index.html           # API docs landing page
│       └── app.html             # Full interactive demo app
└── tests/
    ├── setup.js                 # In-memory MongoDB helpers
    ├── health.test.js
    ├── auth.test.js             # 11 tests
    ├── post.test.js             # 33 tests
    └── user.test.js             # 22 tests
```

---

## API Reference

### Base URL
```
http://localhost:5000/api
```

All responses follow this envelope:
```json
{ "status": "success | error", "data": {}, "message": "" }
```

### Authentication

Pass the JWT in every protected request:
```
Authorization: Bearer <token>
```

Tokens expire after **1 hour**.

---

### Auth Endpoints

| Method | Endpoint         | Auth     | Description              |
|--------|------------------|----------|--------------------------|
| POST   | `/auth/signup`   | None     | Register + receive token |
| POST   | `/auth/signin`   | None     | Login + receive token    |
| GET    | `/auth/me`       | Required | Current user profile     |

**POST `/auth/signup`**
```json
{
  "first_name": "Jane",
  "last_name":  "Doe",
  "username":   "janedoe",
  "email":      "jane@example.com",
  "password":   "password123"
}
```

---

### Post Endpoints

| Method | Endpoint                  | Auth     | Description                                      |
|--------|---------------------------|----------|--------------------------------------------------|
| GET    | `/posts`                  | Optional | All published posts — paginated, searchable      |
| GET    | `/posts/:id`              | Optional | Single published post with author                |
| GET    | `/posts/feed`             | Required | Feed from self + followed users                  |
| GET    | `/posts/my-posts`         | Required | Own posts, all states — filterable               |
| POST   | `/posts`                  | Required | Create post (starts as draft)                    |
| PATCH  | `/posts/:id`              | Required | Edit post — owner only                           |
| PATCH  | `/posts/:id/publish`      | Required | Publish draft — owner only                       |
| DELETE | `/posts/:id`              | Required | Delete post — owner only                         |
| POST   | `/posts/:id/like`         | Required | Like a post                                      |
| DELETE | `/posts/:id/like`         | Required | Unlike a post                                    |

**`GET /posts` query params**

| Param     | Description                                                 |
|-----------|-------------------------------------------------------------|
| `page`    | Page number (default `1`)                                   |
| `limit`   | Per page (default `20`, max `100`)                          |
| `search`  | Search title or tags                                        |
| `author`  | Filter by username                                          |
| `tags`    | Comma-separated e.g. `nodejs,react`                         |
| `orderBy` | `like_count` \| `comment_count` \| `timestamp`             |

**`GET /posts/my-posts` query params**

| Param     | Description                             |
|-----------|-----------------------------------------|
| `state`   | `draft` \| `published`                  |
| `page`    | Page number                             |
| `limit`   | Per page                                |
| `orderBy` | `like_count` \| `comment_count` \| `timestamp` |

---

### User & Social Endpoints

| Method | Endpoint                       | Auth     | Description                          |
|--------|--------------------------------|----------|--------------------------------------|
| GET    | `/users/:username`             | None     | Public profile                       |
| PATCH  | `/users/me`                    | Required | Update own profile                   |
| GET    | `/users/:username/posts`       | None     | Published posts of a user            |
| POST   | `/users/:username/follow`      | Required | Follow a user                        |
| DELETE | `/users/:username/follow`      | Required | Unfollow a user                      |
| GET    | `/users/:username/followers`   | None     | Users following `:username`          |
| GET    | `/users/:username/following`   | None     | Users `:username` follows            |

---

## Pagination Response

```json
{
  "status": "success",
  "results": 5,
  "pagination": {
    "total": 47,
    "page": 2,
    "limit": 5,
    "totalPages": 10,
    "hasNextPage": true,
    "hasPrevPage": true
  },
  "data": [...]
}
```

---

## Business Rules

- Posts are created as **draft** — only the owner can publish
- Only the **owner** can edit or delete a post (in any state)
- A user **cannot follow themselves**
- A user **cannot follow the same person twice**
- A user **cannot like the same post twice**
- Draft posts are **invisible** to public feed and explore
- The personal feed includes self + followed users (published only)

---

## Deployment (Render / Railway / Fly.io)

1. Push to GitHub
2. Create a new web service pointing to the repo
3. Set environment variables:
   - `MONGODB_URI` — MongoDB Atlas connection string
   - `JWT_SECRET`  — long random secret
   - `NODE_ENV`    — `production`
   - `PORT`        — (usually set automatically)
4. Build command: `npm install`
5. Start command: `npm start`


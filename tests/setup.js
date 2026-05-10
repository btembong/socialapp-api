const mongoose = require('mongoose');

let mongod;
let usingMemoryServer = false;

const connect = async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_key_123';
  process.env.JWT_EXPIRES_IN = '1h';

  // Use an external test DB if provided (CI / local dev with MongoDB installed)
  if (process.env.MONGODB_TEST_URI) {
    await mongoose.connect(process.env.MONGODB_TEST_URI);
    console.log('[test] Connected to external MongoDB');
    return;
  }

  // Fall back to in-memory server
  const { MongoMemoryServer } = require('mongodb-memory-server');
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  usingMemoryServer = true;
  console.log('[test] Connected to in-memory MongoDB');
};

const closeDatabase = async () => {
  if (process.env.MONGODB_TEST_URI) {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
    return;
  }
  if (mongod) {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
    await mongod.stop();
  }
};

const clearDatabase = async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
};

module.exports = { connect, closeDatabase, clearDatabase };

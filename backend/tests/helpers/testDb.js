import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * Starts an isolated single-node MongoDB replica set for integration tests
 * that require multi-document ACID transactions.
 */
export async function createTestReplicaSet() {
  return MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger',
    },
  });
}

/**
 * Optional MongoDB persistence layer with honest zero-config fallback.
 *
 * If MONGODB_URI is set AND the optional `mongodb` driver is installed,
 * BriefReady stores drafts server-side. Otherwise the API transparently
 * reports `local_only` mode so the client uses browser localStorage without
 * accounts or external setup.
 */

import crypto from 'node:crypto';

let client = null;
let collection = null;
let storageMode = 'local_only';
let initMessage = 'No MONGODB_URI configured — drafts persist locally in your browser.';

export async function initStorage() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    storageMode = 'local_only';
    return getStorageStatus();
  }

  try {
    const { MongoClient } = await import('mongodb');
    const dbName = process.env.MONGODB_DB?.trim() || 'briefready';
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
    await client.connect();
    await client.db(dbName).command({ ping: 1 });
    collection = client.db(dbName).collection('drafts');
    await collection.createIndex({ updatedAt: -1 });
    storageMode = 'mongodb';
    initMessage = `Connected to MongoDB database "${dbName}".`;
  } catch (err) {
    client = null;
    collection = null;
    storageMode = 'local_only';
    initMessage = `MongoDB unavailable (${err?.message || 'driver not installed'}). Running in browser-local mode.`;
  }

  return getStorageStatus();
}

export function getStorageStatus() {
  return {
    mode: storageMode,
    connected: storageMode === 'mongodb' && collection !== null,
    message: initMessage,
  };
}

export async function listDrafts() {
  if (!collection) return null;
  const docs = await collection
    .find({}, { projection: { _id: 0 } })
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray();
  return docs;
}

export async function saveDraft(draft) {
  if (!collection) return null;
  const now = new Date().toISOString();
  const id = typeof draft.id === 'string' && draft.id.trim() ? draft.id.trim() : crypto.randomUUID();
  const record = {
    ...draft,
    id,
    updatedAt: now,
    createdAt: draft.createdAt || now,
  };
  await collection.replaceOne({ id }, record, { upsert: true });
  return record;
}

export async function deleteDraft(id) {
  if (!collection) return null;
  const result = await collection.deleteOne({ id });
  return result.deletedCount > 0;
}

export async function closeStorage() {
  if (client) {
    await client.close();
    client = null;
    collection = null;
  }
}

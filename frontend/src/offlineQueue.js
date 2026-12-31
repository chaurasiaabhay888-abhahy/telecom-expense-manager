const QUEUE_KEY = 'tem_offline_sync_queue';

export function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function enqueueOfflineTransaction(payload) {
  const queue = getOfflineQueue();
  const item = {
    localId: `offline_${Date.now()}`,
    queuedAt: new Date().toISOString(),
    payload
  };
  queue.push(item);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return item;
}

export function clearOfflineQueue() {
  localStorage.removeItem(QUEUE_KEY);
}

export async function syncOfflineQueue(submitFn) {
  const queue = getOfflineQueue();
  if (!queue.length) return { synced: 0, remaining: 0 };

  const failed = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await submitFn(item.payload);
      synced++;
    } catch {
      failed.push(item);
    }
  }

  localStorage.setItem(QUEUE_KEY, JSON.stringify(failed));
  return { synced, remaining: failed.length };
}

import { addStartingSubcategories } from "./categories";
import type { Workspace } from "./model";
import { addMissingSamplePrices, sampleWorkspace } from "./seed";

const STORE = "workspace";
const KEY = "current";

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("xyric-sphere-prototype", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Unable to open browser storage."));
  });
}

export async function updateWorkspace(update: (current: Workspace) => Workspace): Promise<Workspace> {
  const database = await openStorage();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    const request = store.get(KEY);
    let workspace: Workspace;
    let failure: unknown;

    request.onsuccess = () => {
      try {
        const current: Workspace = request.result ?? sampleWorkspace();
        const categories = addStartingSubcategories(current.categories);
        workspace = update(addMissingSamplePrices(categories === current.categories ? current : { ...current, categories }));
        store.put(workspace, KEY);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => {
      database.close();
      resolve(workspace);
    };
    transaction.onabort = () => {
      database.close();
      reject(failure ?? new Error("This change could not be saved in browser storage."));
    };
  });
}

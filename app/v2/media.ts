export type Pack = Record<string, string[]>;
export function media<T>(key: string, save?: T): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("dq-local-media", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction(
          "files",
          save === undefined ? "readonly" : "readwrite",
        ),
        st = tx.objectStore("files");
      const op = save === undefined ? st.get(key) : st.put(save, key);
      tx.oncomplete = () => {
        db.close();
        resolve(save === undefined ? op.result : save);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function readPack(file: File) {
  if (file.size > 15000000) throw Error("File too large");
  const data = JSON.parse(await file.text()) as Pack;
  if (
    !data ||
    !Object.keys(data).length ||
    !Object.entries(data).every(
      ([k, p]) =>
        /^\d+$/.test(k) &&
        Array.isArray(p) &&
        p.length === 2 &&
        p.every(
          (v) =>
            typeof v === "string" &&
            /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(v),
        ),
    )
  )
    throw Error("Invalid photo pack");
  await media("guide", data);
  return data;
}

(function (global) {
  "use strict";

  // Fetch metadata separately so periodic checks never download draft contents.
  const pageSize = 200;
  const keyBatchSize = 100;
  function create(client) {
    function checkUser(userId) {
      if (typeof userId !== "string" || !userId) throw new TypeError("User is required");
    }
    function checkKey(key) {
      if (typeof key !== "string" || !key || key.length > 200) throw new TypeError("Invalid item key");
    }
    async function pages(query) {
      const rows = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await query().order("item_key", { ascending: true }).range(offset, offset + pageSize - 1);
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("Invalid sync response");
        rows.push(...data);
        if (data.length < pageSize) return rows;
      }
    }
    async function list(userId) {
      checkUser(userId);
      return pages(() => client.from("personal_sync").select("item_key,version").eq("user_id", userId));
    }
    async function get(userId, keys) {
      checkUser(userId);
      if (!Array.isArray(keys)) throw new TypeError("Item keys are required");
      keys.forEach(checkKey);
      const unique = [...new Set(keys)];
      const rows = [];
      for (let i = 0; i < unique.length; i += keyBatchSize) {
        const batch = unique.slice(i, i + keyBatchSize);
        rows.push(...await pages(() => client.from("personal_sync")
          .select("item_key,version,payload").eq("user_id", userId).in("item_key", batch)));
      }
      return rows;
    }
    async function save(userId, key, expectedVersion, payload) {
      checkUser(userId);
      checkKey(key);
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 2147483647) {
        throw new TypeError("Invalid version");
      }
      if (payload !== null && (typeof payload !== "object" || Array.isArray(payload))) throw new TypeError("Invalid payload");
      const version = expectedVersion + 1;
      const table = client.from("personal_sync");
      const result = expectedVersion === 0
        ? await table.insert({ user_id: userId, item_key: key, version, payload }).select("version")
        : await table.update({ version, payload }).eq("user_id", userId).eq("item_key", key)
          .eq("version", expectedVersion).select("version");
      if (result.error) {
        if (expectedVersion === 0 && result.error.code === "23505") return null;
        throw result.error;
      }
      if (!Array.isArray(result.data)) throw new Error("Invalid sync response");
      if (!result.data.length) return null;
      if (result.data.length !== 1 || result.data[0].version !== version) throw new Error("Invalid sync response");
      return version;
    }
    return { list, get, save };
  }
  const api = { create };
  global.SHUKATSU_PERSONAL_DB = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

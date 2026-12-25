// Run in an extension document. The background worker restores only previously approved packages.
export async function folders(root) {
  const dir = await new Promise((resolve, reject) =>
    root.getDirectory('module', { create: false }, resolve, reject));
  const reader = dir.createReader();
  const ids = [];
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return ids.sort();
    for (const entry of batch) if (entry.isDirectory) ids.push(entry.name);
  }
}

export async function discover(root, readJson) {
  const found = [];
  for (const id of await folders(root)) {
    try {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw Error('请用小写字母开头，限小写字母、数字和短横线，最长 40 字符');
      const meta = await readJson('module/' + id + '/module.json');
      if (meta?.id !== id || meta.api !== 1 || typeof meta.title !== 'string' || !meta.title.trim())
        throw Error('请检查 module.json 的 id、api 和 title');
      found.push({id, title:meta.title});
    } catch (error) {
      found.push({id, error:error.message});
    }
  }
  return found;
}

export async function scanChrome() {
  return discover(await chrome.runtime.getPackageDirectoryEntry(), async path => {
    const res = await fetch(chrome.runtime.getURL(path), { cache:'no-store' });
    if (!res.ok) throw Error('无法读取 ' + path);
    return res.json();
  });
}

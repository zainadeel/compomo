// A tiny application-owned transfer queue for the installed framework fixtures.
export function createUploadOwner(render) {
  let items = [];
  let sequence = 0;
  function commit(next) {
    items = next;
    render(items);
  }
  function update(id, status) {
    commit(items.map(item => (item.id === id ? { ...item, status } : item)));
  }
  return {
    select({ detail }) {
      const added = detail.files.map(file => ({
        id: String(++sequence),
        name: file.name,
        type: file.type,
        size: file.size,
        status: 'uploading',
        progress: 35,
      }));
      commit([...items, ...added]);
    },
    action({ detail: { id, action } }) {
      if (action === 'remove') commit(items.filter(item => item.id !== id));
      if (action === 'retry') update(id, 'uploading');
      if (action === 'cancel') update(id, 'cancelled');
    },
    update,
  };
}

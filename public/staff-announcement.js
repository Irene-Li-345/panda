(() => {
  const form = document.getElementById('announcement-editor');
  const fields = form.querySelector('fieldset');
  const title = form.elements.namedItem('title');
  const message = form.elements.namedItem('message');
  const status = document.getElementById('announcement-editor-status');

  async function sync(announcement) {
    fields.disabled = true;
    status.textContent = '';
    try {
      const response = await fetch('/api/announcement', announcement ? {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(announcement),
      } : {cache: 'no-store'});
      const saved = await response.json();
      if (!response.ok) throw new Error(saved.error || 'Could not save the announcement.');
      title.value = saved.title;
      message.value = saved.message;
      if (announcement) status.textContent = saved.title || saved.message
        ? 'Announcement published.' : 'Default banner restored.';
      fields.disabled = false;
    } catch (error) {
      status.textContent = announcement ? error.message : 'Could not load the announcement. Reload the page to try again.';
      if (announcement) fields.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    sync({title: title.value, message: message.value});
  });
  document.getElementById('clear-announcement').addEventListener('click', () => {
    sync({title: '', message: ''});
  });
  sync();
})();
